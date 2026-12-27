import type { ChannelInfo, PlaylistEntry, PlaylistInfo, PrivacyStatus, VideoItem } from '../types';

function makeThumbSvg(label: string, accent: string, sub: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#18181b"/>
        <stop offset="100%" stop-color="${accent}"/>
      </linearGradient>
    </defs>
    <rect width="320" height="180" fill="url(#g)"/>
    <circle cx="280" cy="40" r="60" fill="#ffffff" fill-opacity="0.06"/>
    <text x="18" y="34" fill="#e4e4e7" font-family="system-ui,sans-serif" font-size="11" font-weight="600" letter-spacing="1.2">${sub}</text>
    <text x="18" y="102" fill="#ffffff" font-family="system-ui,sans-serif" font-size="22" font-weight="700">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const ACCENTS = ['#7f1d1d', '#1e3a8a', '#14532d', '#581c87', '#7c2d12', '#134e4a'];

const STREAM_TOPICS = [
  'Building a Retro Synth Engine',
  'Late Night Shader Coding',
  'Rust Async Internals Deep Dive',
  'Speedrunning Refactor Day',
  'Live Q&A: Architecture Reviews',
  'Designing a Custom PCB',
  'WebGPU Particle Lab',
  'Weekend Game Jam Sprint',
  'Linux Kernel Module Hacking',
  'UI Motion & Micro-interactions',
  'Debugging Memory Leaks Live',
  'Full-Stack Auth Walkthrough',
];

export const DEMO_CHANNEL: ChannelInfo = {
  id: 'UC_DEMO_CHANNEL',
  title: 'NightShift Streams',
  customUrl: '@nightshiftstreams',
  thumbnailUrl: makeThumbSvg('NS', '#9f1239', 'CHANNEL'),
  uploadsPlaylistId: 'UU_DEMO_UPLOADS',
  videoCount: 72,
};

export function generateDemoVideos(): VideoItem[] {
  const now = Date.now();
  const list: VideoItem[] = [];
  const privacies: PrivacyStatus[] = ['unlisted', 'private', 'public', 'unlisted', 'private'];

  for (let i = 0; i < 72; i++) {
    const daysAgo = i * 3 + (i % 4);
    const published = new Date(now - daysAgo * 86_400_000).toISOString();
    const isRegularUpload = i % 7 === 6;
    const isUpcoming = i === 0;
    const topic = STREAM_TOPICS[i % STREAM_TOPICS.length];
    const ep = 72 - i;
    const hours = 1 + (i % 4);
    const mins = (i * 13) % 60;
    const secs = (i * 29) % 60;

    list.push({
      id: `demo-vid-${String(i + 1).padStart(3, '0')}`,
      title: isUpcoming
        ? `UPCOMING: ${topic} — Stream #${ep}`
        : isRegularUpload
          ? `${topic} (Highlight Clip #${ep})`
          : `${topic} — VOD #${ep}`,
      description: `Recorded live stream archive #${ep}. Chapters and resources will be added after cleanup.`,
      publishedAt: published,
      thumbnailUrl: makeThumbSvg(
        isUpcoming ? 'UPCOMING' : isRegularUpload ? `CLIP #${ep}` : `VOD #${ep}`,
        ACCENTS[i % ACCENTS.length],
        isRegularUpload ? 'UPLOAD' : 'LIVE STREAM'
      ),
      privacyStatus: isUpcoming ? 'private' : privacies[i % privacies.length],
      categoryId: '28',
      tags: ['live', 'coding', 'stream'],
      duration: isUpcoming ? 'P0D' : isRegularUpload ? `PT${10 + (i % 20)}M${secs}S` : `PT${hours}H${mins}M${secs}S`,
      viewCount: isUpcoming ? 0 : 180 + ((i * 397) % 14_200),
      likeCount: isUpcoming ? 0 : 12 + ((i * 53) % 820),
      isLiveStream: !isRegularUpload,
      liveBroadcastContent: isUpcoming ? 'upcoming' : 'none',
      actualStartTime: isRegularUpload || isUpcoming ? undefined : published,
      scheduledStartTime: isUpcoming ? new Date(now + 86_400_000 * 2).toISOString() : undefined,
    });
  }
  return list;
}

export function generateDemoPlaylists(videos: VideoItem[]): {
  playlists: PlaylistInfo[];
  entriesByPlaylist: Record<string, PlaylistEntry[]>;
} {
  const streams = videos.filter((v) => v.isLiveStream && v.liveBroadcastContent === 'none');
  const makeEntry = (v: VideoItem, pos: number, idx: number): PlaylistEntry => ({
    playlistItemId: `demo-pi-${idx}-${v.id}`,
    videoId: v.id,
    title: v.title,
    thumbnailUrl: v.thumbnailUrl,
    position: pos,
    videoPublishedAt: v.publishedAt,
    addedToPlaylistAt: new Date(Date.now() - (pos + 1) * 3600_000).toISOString(),
    privacyStatus: v.privacyStatus,
    duration: v.duration,
  });

  // Deliberately shuffled so the user can immediately test sorting by upload date!
  const p1Raw = [streams[6], streams[1], streams[11], streams[3], streams[8], streams[0], streams[5], streams[2]].filter(Boolean);
  const p2Raw = [streams[14], streams[9], streams[20], streams[4], streams[17], streams[10]].filter(Boolean);
  const p3Raw = [streams[25], streams[18], streams[12], streams[22], streams[15]].filter(Boolean);

  const playlists: PlaylistInfo[] = [
    {
      id: 'demo-pl-1',
      title: 'Live Coding VODs (Unlisted)',
      description: 'Archived programming streams kept out of the main channel feed.',
      thumbnailUrl: p1Raw[0]?.thumbnailUrl,
      itemCount: p1Raw.length,
      privacyStatus: 'unlisted',
      publishedAt: streams[12]?.publishedAt || new Date().toISOString(),
    },
    {
      id: 'demo-pl-2',
      title: 'Graphics & Shaders Series',
      description: 'WebGPU, raymarching, and shader experiments.',
      thumbnailUrl: p2Raw[0]?.thumbnailUrl,
      itemCount: p2Raw.length,
      privacyStatus: 'public',
      publishedAt: streams[20]?.publishedAt || new Date().toISOString(),
    },
    {
      id: 'demo-pl-3',
      title: 'Hardware & Synth Streams',
      description: 'Custom PCBs and DSP audio builds.',
      thumbnailUrl: p3Raw[0]?.thumbnailUrl,
      itemCount: p3Raw.length,
      privacyStatus: 'private',
      publishedAt: streams[25]?.publishedAt || new Date().toISOString(),
    },
  ];

  const entriesByPlaylist: Record<string, PlaylistEntry[]> = {
    'demo-pl-1': p1Raw.map((v, i) => makeEntry(v, i, 1)),
    'demo-pl-2': p2Raw.map((v, i) => makeEntry(v, i, 2)),
    'demo-pl-3': p3Raw.map((v, i) => makeEntry(v, i, 3)),
  };

  return { playlists, entriesByPlaylist };
}
