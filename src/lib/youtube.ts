import type {
  ChannelInfo,
  PlaylistEntry,
  PlaylistInfo,
  PrivacyStatus,
  VideoItem,
} from '../types';

const BASE = 'https://www.googleapis.com/youtube/v3';

export class YouTubeApiError extends Error {
  status: number;
  reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'YouTubeApiError';
    this.status = status;
    this.reason = reason;
  }
}

export interface QuotaTracker {
  add: (units: number) => void;
}

function getBestThumbnail(thumbs?: Record<string, { url?: string }>): string {
  if (!thumbs) return '';
  return (
    thumbs.medium?.url ||
    thumbs.high?.url ||
    thumbs.standard?.url ||
    thumbs.default?.url ||
    thumbs.maxres?.url ||
    ''
  );
}

async function apiFetch<T>(
  token: string,
  path: string,
  options: RequestInit = {},
  quota?: QuotaTracker,
  quotaCost = 1
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (quota) quota.add(quotaCost);

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const err = json?.error;
    const reason = err?.errors?.[0]?.reason;
    const msg =
      err?.message ||
      `YouTube API request failed (${res.status} ${res.statusText})`;
    throw new YouTubeApiError(msg, res.status, reason);
  }

  return json as T;
}

export async function fetchMyChannel(
  token: string,
  quota?: QuotaTracker
): Promise<ChannelInfo> {
  const data = await apiFetch<any>(
    token,
    '/channels?part=snippet,contentDetails,statistics&mine=true',
    {},
    quota,
    1
  );
  const item = data?.items?.[0];
  if (!item) {
    throw new YouTubeApiError(
      'No YouTube channel found for this Google account.',
      404
    );
  }
  return {
    id: item.id,
    title: item.snippet?.title || 'Untitled Channel',
    customUrl: item.snippet?.customUrl,
    thumbnailUrl: getBestThumbnail(item.snippet?.thumbnails),
    uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads || '',
    videoCount: parseInt(item.statistics?.videoCount || '0', 10),
  };
}

export interface VideosPageResult {
  videos: VideoItem[];
  nextPageToken?: string;
  totalResults: number;
}

/**
 * Loads a page of up to 50 videos from the channel's Uploads playlist
 * (2 quota units total: 1 for playlistItems.list + 1 for videos.list),
 * enriched with liveStreamingDetails so we can cleanly filter live streams.
 */
export async function fetchUploadsPage(
  token: string,
  uploadsPlaylistId: string,
  pageToken?: string,
  quota?: QuotaTracker
): Promise<VideosPageResult> {
  const params = new URLSearchParams({
    part: 'contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: '50',
  });
  if (pageToken) params.set('pageToken', pageToken);

  const listData = await apiFetch<any>(
    token,
    `/playlistItems?${params.toString()}`,
    {},
    quota,
    1
  );

  const ids: string[] = (listData?.items || [])
    .map((it: any) => it.contentDetails?.videoId)
    .filter(Boolean);

  if (ids.length === 0) {
    return {
      videos: [],
      nextPageToken: listData?.nextPageToken,
      totalResults: listData?.pageInfo?.totalResults || 0,
    };
  }

  const vParams = new URLSearchParams({
    part: 'snippet,status,contentDetails,liveStreamingDetails,statistics',
    id: ids.join(','),
  });

  const vData = await apiFetch<any>(
    token,
    `/videos?${vParams.toString()}`,
    {},
    quota,
    1
  );

  const byId = new Map<string, VideoItem>();
  for (const item of vData?.items || []) {
    const liveDetails = item.liveStreamingDetails;
    const liveBroadcastContent = (item.snippet?.liveBroadcastContent || 'none') as
      | 'none'
      | 'upcoming'
      | 'live';
    byId.set(item.id, {
      id: item.id,
      title: item.snippet?.title || '',
      description: item.snippet?.description || '',
      publishedAt: item.snippet?.publishedAt || '',
      thumbnailUrl: getBestThumbnail(item.snippet?.thumbnails),
      privacyStatus: (item.status?.privacyStatus || 'private') as PrivacyStatus,
      categoryId: item.snippet?.categoryId || '22',
      tags: item.snippet?.tags,
      defaultLanguage: item.snippet?.defaultLanguage,
      defaultAudioLanguage: item.snippet?.defaultAudioLanguage,
      duration: item.contentDetails?.duration || '',
      viewCount: parseInt(item.statistics?.viewCount || '0', 10),
      likeCount: parseInt(item.statistics?.likeCount || '0', 10),
      isLiveStream: Boolean(liveDetails) || liveBroadcastContent !== 'none',
      liveBroadcastContent,
      actualStartTime: liveDetails?.actualStartTime,
      actualEndTime: liveDetails?.actualEndTime,
      scheduledStartTime: liveDetails?.scheduledStartTime,
    });
  }

  // Preserve uploads playlist order
  const ordered = ids.map((id) => byId.get(id)).filter((v): v is VideoItem => Boolean(v));

  return {
    videos: ordered,
    nextPageToken: listData?.nextPageToken,
    totalResults: listData?.pageInfo?.totalResults || ordered.length,
  };
}

/**
 * Updates video metadata (title, description, privacy, category, tags) while
 * carefully preserving existing snippet fields so YouTube doesn't clear them.
 */
export async function updateVideoDetails(
  token: string,
  video: VideoItem,
  patch: {
    title?: string;
    description?: string;
    privacyStatus?: PrivacyStatus;
    categoryId?: string;
    tags?: string[];
  },
  quota?: QuotaTracker
): Promise<VideoItem> {
  const nextCategoryId = patch.categoryId ?? video.categoryId ?? '22';
  const nextTags = patch.tags !== undefined ? patch.tags : video.tags;
  const snippet: Record<string, any> = {
    title: patch.title ?? video.title,
    description: patch.description ?? video.description,
    categoryId: nextCategoryId,
  };
  if (nextTags && nextTags.length > 0) snippet.tags = nextTags;
  if (video.defaultLanguage) snippet.defaultLanguage = video.defaultLanguage;
  if (video.defaultAudioLanguage) snippet.defaultAudioLanguage = video.defaultAudioLanguage;

  const status: Record<string, any> = {
    privacyStatus: patch.privacyStatus ?? video.privacyStatus,
  };

  const res = await apiFetch<any>(
    token,
    '/videos?part=snippet,status',
    {
      method: 'PUT',
      body: JSON.stringify({
        id: video.id,
        snippet,
        status,
      }),
    },
    quota,
    50
  );

  return {
    ...video,
    title: res?.snippet?.title ?? snippet.title,
    description: res?.snippet?.description ?? snippet.description,
    categoryId: res?.snippet?.categoryId ?? nextCategoryId,
    tags: res?.snippet?.tags ?? nextTags,
    privacyStatus: (res?.status?.privacyStatus ?? status.privacyStatus) as PrivacyStatus,
  };
}

/**
 * Permanently deletes a video from the user's YouTube channel.
 * Costs 50 quota units.
 */
export async function deleteVideo(
  token: string,
  videoId: string,
  quota?: QuotaTracker
): Promise<void> {
  await apiFetch<void>(
    token,
    `/videos?id=${encodeURIComponent(videoId)}`,
    { method: 'DELETE' },
    quota,
    50
  );
}

/**
 * Fetches all playlists owned by the signed-in user.
 */
export async function fetchAllPlaylists(
  token: string,
  quota?: QuotaTracker
): Promise<PlaylistInfo[]> {
  const playlists: PlaylistInfo[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      part: 'snippet,status,contentDetails',
      mine: 'true',
      maxResults: '50',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await apiFetch<any>(
      token,
      `/playlists?${params.toString()}`,
      {},
      quota,
      1
    );

    for (const item of data?.items || []) {
      playlists.push({
        id: item.id,
        title: item.snippet?.title || 'Untitled Playlist',
        description: item.snippet?.description || '',
        thumbnailUrl: getBestThumbnail(item.snippet?.thumbnails),
        itemCount: item.contentDetails?.itemCount ?? 0,
        privacyStatus: (item.status?.privacyStatus || 'private') as PrivacyStatus,
        publishedAt: item.snippet?.publishedAt || '',
      });
    }

    pageToken = data?.nextPageToken;
  } while (pageToken);

  return playlists;
}

export async function createPlaylist(
  token: string,
  input: { title: string; description?: string; privacyStatus: PrivacyStatus },
  quota?: QuotaTracker
): Promise<PlaylistInfo> {
  const data = await apiFetch<any>(
    token,
    '/playlists?part=snippet,status',
    {
      method: 'POST',
      body: JSON.stringify({
        snippet: {
          title: input.title,
          description: input.description || '',
        },
        status: {
          privacyStatus: input.privacyStatus,
        },
      }),
    },
    quota,
    50
  );

  return {
    id: data.id,
    title: data.snippet?.title || input.title,
    description: data.snippet?.description || input.description || '',
    thumbnailUrl: getBestThumbnail(data.snippet?.thumbnails),
    itemCount: 0,
    privacyStatus: (data.status?.privacyStatus || input.privacyStatus) as PrivacyStatus,
    publishedAt: data.snippet?.publishedAt || new Date().toISOString(),
  };
}

/**
 * Fetches every item in a playlist and enriches with actual video publish date.
 */
export async function fetchPlaylistEntries(
  token: string,
  playlistId: string,
  quota?: QuotaTracker
): Promise<PlaylistEntry[]> {
  const raw: PlaylistEntry[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      part: 'snippet,contentDetails,status',
      playlistId,
      maxResults: '50',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await apiFetch<any>(
      token,
      `/playlistItems?${params.toString()}`,
      {},
      quota,
      1
    );

    for (const item of data?.items || []) {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      if (!videoId) continue;
      raw.push({
        playlistItemId: item.id,
        videoId,
        title: item.snippet?.title || 'Untitled Video',
        thumbnailUrl: getBestThumbnail(item.snippet?.thumbnails),
        position: item.snippet?.position ?? raw.length,
        videoPublishedAt:
          item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
        addedToPlaylistAt: item.snippet?.publishedAt || '',
        privacyStatus: item.status?.privacyStatus as PrivacyStatus | undefined,
      });
    }

    pageToken = data?.nextPageToken;
  } while (pageToken);

  // Enrich in batches of 50 with exact videos.list publishedAt & duration
  for (let i = 0; i < raw.length; i += 50) {
    const batch = raw.slice(i, i + 50);
    const ids = batch.map((b) => b.videoId).join(',');
    try {
      const vData = await apiFetch<any>(
        token,
        `/videos?part=snippet,contentDetails,status&id=${ids}`,
        {},
        quota,
        1
      );
      const map = new Map<string, any>();
      for (const v of vData?.items || []) {
        map.set(v.id, v);
      }
      for (const entry of batch) {
        const v = map.get(entry.videoId);
        if (v) {
          entry.title = v.snippet?.title || entry.title;
          entry.videoPublishedAt = v.snippet?.publishedAt || entry.videoPublishedAt;
          entry.duration = v.contentDetails?.duration;
          entry.privacyStatus = (v.status?.privacyStatus || entry.privacyStatus) as PrivacyStatus;
        }
      }
    } catch {
      // Keep playlistItems metadata if videos.list fails for deleted/private items
    }
  }

  return raw.sort((a, b) => a.position - b.position);
}

export async function addVideoToPlaylist(
  token: string,
  playlistId: string,
  videoId: string,
  quota?: QuotaTracker
): Promise<string> {
  const data = await apiFetch<any>(
    token,
    '/playlistItems?part=snippet',
    {
      method: 'POST',
      body: JSON.stringify({
        snippet: {
          playlistId,
          resourceId: {
            kind: 'youtube#video',
            videoId,
          },
        },
      }),
    },
    quota,
    50
  );
  return data.id;
}

export async function removeVideoFromPlaylist(
  token: string,
  playlistItemId: string,
  quota?: QuotaTracker
): Promise<void> {
  await apiFetch<void>(
    token,
    `/playlistItems?id=${encodeURIComponent(playlistItemId)}`,
    { method: 'DELETE' },
    quota,
    50
  );
}

export async function movePlaylistItem(
  token: string,
  playlistId: string,
  playlistItemId: string,
  videoId: string,
  newPosition: number,
  quota?: QuotaTracker
): Promise<void> {
  await apiFetch<any>(
    token,
    '/playlistItems?part=snippet',
    {
      method: 'PUT',
      body: JSON.stringify({
        id: playlistItemId,
        snippet: {
          playlistId,
          position: newPosition,
          resourceId: {
            kind: 'youtube#video',
            videoId,
          },
        },
      }),
    },
    quota,
    50
  );
}
