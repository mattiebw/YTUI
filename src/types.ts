export type PrivacyStatus = 'public' | 'unlisted' | 'private';

export interface ChannelInfo {
  id: string;
  title: string;
  customUrl?: string;
  thumbnailUrl?: string;
  uploadsPlaylistId: string;
  videoCount: number;
}

export interface VideoItem {
  id: string;
  title: string;
  description: string;
  publishedAt: string; // upload/publish ISO timestamp
  thumbnailUrl: string;
  privacyStatus: PrivacyStatus;
  categoryId: string;
  tags?: string[];
  defaultLanguage?: string;
  defaultAudioLanguage?: string;
  duration: string; // ISO 8601 e.g. PT2H14M32S
  viewCount: number;
  likeCount: number;
  isLiveStream: boolean;
  liveBroadcastContent: 'none' | 'upcoming' | 'live';
  actualStartTime?: string;
  actualEndTime?: string;
  scheduledStartTime?: string;
}

export interface PlaylistInfo {
  id: string;
  title: string;
  description: string;
  thumbnailUrl?: string;
  itemCount: number;
  privacyStatus: PrivacyStatus;
  publishedAt: string;
}

export interface PlaylistEntry {
  playlistItemId: string; // required for update/delete
  videoId: string;
  title: string;
  thumbnailUrl: string;
  position: number;
  videoPublishedAt: string; // actual video upload/publish date
  addedToPlaylistAt: string;
  privacyStatus?: PrivacyStatus;
  duration?: string;
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

export type VideoTypeFilter = 'live' | 'all' | 'upcoming';
export type PrivacyFilter = 'all' | PrivacyStatus;
export type FeedFilter = 'all' | 'unchecked' | 'suppressed';
export type SortDirection = 'newest' | 'oldest';

export interface PendingVideoPatch {
  title?: string;
  description?: string;
  privacyStatus?: PrivacyStatus;
  categoryId?: string;
  tags?: string[];
  gameName?: string; // stored locally (YouTube API doesn't expose Studio's Game Title entity)
  editCount: number; // tracks how many individual edits were merged into this single API call
}

export interface StoredSession {
  token: string;
  expiresAt: number; // epoch ms
  channel: ChannelInfo;
}
