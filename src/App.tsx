import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff,
  Check,
  Clock,
  ExternalLink,
  Gamepad2,
  Info,
  Layers,
  ListVideo,
  Loader2,
  LogOut,
  Pencil,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  StopCircle,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  ChannelInfo,
  FeedFilter,
  PendingVideoPatch,
  PlaylistEntry,
  PlaylistInfo,
  PrivacyFilter,
  PrivacyStatus,
  ToastMessage,
  VideoItem,
  VideoTypeFilter,
} from './types';
import {
  addVideoToPlaylist,
  createPlaylist,
  deleteVideo,
  fetchAllPlaylists,
  fetchMyChannel,
  fetchPlaylistEntries,
  fetchUploadsPage,
  movePlaylistItem,
  removeVideoFromPlaylist,
  updateVideoDetails,
  YouTubeApiError,
} from './lib/youtube';
import { DEMO_CHANNEL, generateDemoPlaylists, generateDemoVideos } from './lib/demoData';
import {
  addGameToHistory,
  clearStoredSession,
  getAdvanceDirection,
  getBatchMode,
  getDismissedApiNotice,
  getRemindBeforePublic,
  getStoredClientId,
  getStoredGameHistory,
  getStoredGameNames,
  getStoredSession,
  getSuppressedSet,
  saveStoredGameNames,
  saveStoredSession,
  saveSuppressedSet,
  setAdvanceDirection as persistAdvanceDirection,
  setBatchMode as persistBatchMode,
  setDismissedApiNotice,
  setRemindBeforePublic,
} from './lib/storage';
import { formatCount, formatDuration, formatShortDate, getStudioEditUrl, getYouTubeWatchUrl } from './lib/format';
import { computeMinimalMoves } from './lib/sortMoves';
import { LoginScreen } from './components/LoginScreen';
import { QuickEditDialog } from './components/QuickEditDialog';
import { ConfirmDeleteDialog } from './components/ConfirmDeleteDialog';
import { BulkActionBar } from './components/BulkActionBar';
import { BulkRenameDialog } from './components/BulkRenameDialog';
import { PlaylistPopover } from './components/PlaylistPopover';
import { PlaylistsView } from './components/PlaylistsView';
import { Toasts } from './components/Toasts';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube';
const DEMO_PAGE_SIZE = 24;

type ActiveTab = 'videos' | 'playlists';

export function App() {
  // Restore saved OAuth session if still valid
  const initialSession = useMemo(() => getStoredSession(), []);

  // Auth state
  const [token, setToken] = useState<string | null>(initialSession?.token ?? null);
  const [tokenExpiresAt, setTokenExpiresAt] = useState<number | null>(initialSession?.expiresAt ?? null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [channel, setChannel] = useState<ChannelInfo | null>(initialSession?.channel ?? null);

  // Minute ticker for session countdown
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!tokenExpiresAt || isDemo) return;
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [tokenExpiresAt, isDemo]);

  const minutesLeft =
    tokenExpiresAt && !isDemo ? Math.max(0, Math.round((tokenExpiresAt - nowMs) / 60_000)) : null;

  useEffect(() => {
    if (tokenExpiresAt && !isDemo && nowMs >= tokenExpiresAt - 15_000) {
      setSessionExpired(true);
    }
  }, [tokenExpiresAt, isDemo, nowMs]);

  // Navigation
  const [activeTab, setActiveTab] = useState<ActiveTab>('videos');

  // Quota tracking
  const [quotaUsed, setQuotaUsed] = useState(0);
  const quotaRef = useRef({
    add: (units: number) => setQuotaUsed((q) => q + units),
  });

  // Batch Mode & staged edits
  const [batchMode, setBatchModeState] = useState<boolean>(getBatchMode);
  const [advanceDirection, setAdvanceDirection] = useState<'down' | 'up'>(getAdvanceDirection);
  const [pendingChanges, setPendingChanges] = useState<Record<string, PendingVideoPatch>>({});
  const [applyingBatch, setApplyingBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const cancelBatchRef = useRef(false);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkRename, setShowBulkRename] = useState(false);
  const lastSelectedIdxRef = useRef<number | null>(null);

  const toggleAdvanceDirection = useCallback(() => {
    setAdvanceDirection((prev) => {
      const next = prev === 'down' ? 'up' : 'down';
      persistAdvanceDirection(next);
      return next;
    });
  }, []);

  const toggleBatchMode = () => {
    setBatchModeState((prev) => {
      const next = !prev;
      persistBatchMode(next);
      return next;
    });
  };

  // Local Game Names & autocomplete history
  const [gameNames, setGameNames] = useState<Record<string, string>>(getStoredGameNames);
  const [gameHistory, setGameHistory] = useState<string[]>(getStoredGameHistory);

  // Videos & pagination
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [totalResults, setTotalResults] = useState(0);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const demoAllVideosRef = useRef<VideoItem[]>([]);
  const didAutoLoadSessionRef = useRef(false);

  // Playlists
  const [playlists, setPlaylists] = useState<PlaylistInfo[]>([]);
  const [playlistsLoaded, setPlaylistsLoaded] = useState(false);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [entriesByPlaylist, setEntriesByPlaylist] = useState<Record<string, PlaylistEntry[]>>({});

  // Membership index: videoId -> { playlistId: playlistItemId }
  const [membership, setMembership] = useState<Record<string, Record<string, string>>>({});

  // Filters
  const [typeFilter, setTypeFilter] = useState<VideoTypeFilter>('live');
  const [privacyFilter, setPrivacyFilter] = useState<PrivacyFilter>('all');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Dialogs
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<VideoItem | null>(null);
  const [busyPrivacyId, setBusyPrivacyId] = useState<string | null>(null);

  // Local tracker for "Publish to subscriptions feed" disabled in Studio
  const [suppressedIds, setSuppressedIds] = useState<Set<string>>(getSuppressedSet);
  const [remindPublic, setRemindPublic] = useState<boolean>(getRemindBeforePublic);
  const [apiNoticeDismissed, setApiNoticeDismissed] = useState<boolean>(getDismissedApiNotice);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const addToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleApiError = useCallback(
    (err: any, fallback: string) => {
      if (err instanceof YouTubeApiError && err.status === 401) {
        setSessionExpired(true);
        addToast('warning', 'Your Google session expired — click Reconnect in the header (staged changes are safe).');
        return;
      }
      addToast('error', err?.message || fallback);
    },
    [addToast]
  );

  // Build membership lookup whenever entriesByPlaylist changes
  useEffect(() => {
    const next: Record<string, Record<string, string>> = {};
    for (const [plId, entries] of Object.entries(entriesByPlaylist)) {
      for (const e of entries) {
        if (!next[e.videoId]) next[e.videoId] = {};
        next[e.videoId][plId] = e.playlistItemId;
      }
    }
    setMembership(next);
  }, [entriesByPlaylist]);

  // Toggle local feed-suppressed state
  const handleToggleSuppressed = useCallback((videoId: string) => {
    setSuppressedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      saveSuppressedSet(next);
      return next;
    });
  }, []);

  // Load initial playlists
  const loadPlaylists = useCallback(
    async (activeToken: string | null, demo: boolean) => {
      setLoadingPlaylists(true);
      try {
        if (demo) {
          setPlaylistsLoaded(true);
          setLoadingPlaylists(false);
          return;
        }
        if (!activeToken) return;
        const list = await fetchAllPlaylists(activeToken, quotaRef.current);
        setPlaylists(list);
        setPlaylistsLoaded(true);
      } catch (err: any) {
        handleApiError(err, 'Failed to load playlists.');
      } finally {
        setLoadingPlaylists(false);
      }
    },
    [handleApiError]
  );

  // Load a page of videos
  const loadMoreVideos = useCallback(
    async (reset = false, overrideToken?: string, overrideUploadsId?: string, overrideDemo?: boolean) => {
      const demo = overrideDemo ?? isDemo;
      const activeToken = overrideToken ?? token;
      const uploadsId = overrideUploadsId ?? channel?.uploadsPlaylistId;

      if (loadingVideos && !reset) return;
      if (!demo && (!activeToken || !uploadsId)) return;

      setLoadingVideos(true);
      try {
        if (demo) {
          await new Promise((r) => setTimeout(r, reset ? 180 : 260));
          const all = demoAllVideosRef.current;
          const start = reset ? 0 : videos.length;
          const slice = all.slice(start, start + DEMO_PAGE_SIZE);
          setVideos((prev) => (reset ? slice : [...prev, ...slice]));
          setTotalResults(all.length);
          setHasMore(start + slice.length < all.length);
          return;
        }

        const pageTok = reset ? undefined : nextPageToken;
        const res = await fetchUploadsPage(activeToken!, uploadsId!, pageTok, quotaRef.current);
        setVideos((prev) => {
          if (reset) return res.videos;
          const existingIds = new Set(prev.map((v) => v.id));
          const deduped = res.videos.filter((v) => !existingIds.has(v.id));
          return [...prev, ...deduped];
        });
        setNextPageToken(res.nextPageToken);
        setTotalResults(res.totalResults);
        setHasMore(Boolean(res.nextPageToken));
      } catch (err: any) {
        handleApiError(err, 'Failed to load videos.');
      } finally {
        setLoadingVideos(false);
      }
    },
    [isDemo, token, channel?.uploadsPlaylistId, loadingVideos, videos.length, nextPageToken, handleApiError]
  );

  // Auto-load videos & playlists when restoring a valid saved session
  useEffect(() => {
    if (didAutoLoadSessionRef.current) return;
    if (initialSession && !isDemo) {
      didAutoLoadSessionRef.current = true;
      void loadMoreVideos(true, initialSession.token, initialSession.channel.uploadsPlaylistId, false);
      void loadPlaylists(initialSession.token, false);
    }
  }, [initialSession, isDemo, loadMoreVideos, loadPlaylists]);

  // OAuth Login / Reconnect
  const handleOAuthLogin = useCallback(
    (clientId: string, reconnectOnly = false) => {
      setAuthError(null);
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2) {
        const msg =
          'Google Sign-In script failed to load. Check your internet connection or ad blocker and reload the page.';
        setAuthError(msg);
        if (reconnectOnly) addToast('error', msg);
        return;
      }

      setIsSigningIn(true);
      try {
        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: YOUTUBE_SCOPE,
          callback: async (resp) => {
            if (resp.error || !resp.access_token) {
              setIsSigningIn(false);
              const msg = resp.error_description || resp.error || 'OAuth sign-in was cancelled.';
              setAuthError(msg);
              if (reconnectOnly) addToast('warning', msg);
              return;
            }
            const accessToken = resp.access_token;
            const expiresInSec = resp.expires_in ?? 3500;
            const expiresAt = Date.now() + expiresInSec * 1000;
            try {
              const ch = reconnectOnly && channel ? channel : await fetchMyChannel(accessToken, quotaRef.current);
              saveStoredSession({ token: accessToken, expiresAt, channel: ch });
              setToken(accessToken);
              setTokenExpiresAt(expiresAt);
              setSessionExpired(false);
              setIsDemo(false);
              setChannel(ch);
              setIsSigningIn(false);

              if (reconnectOnly) {
                addToast('success', 'Session refreshed — you can continue right where you left off.');
              } else {
                setVideos([]);
                setEntriesByPlaylist({});
                setPlaylists([]);
                setPlaylistsLoaded(false);
                setPendingChanges({});
                setQuotaUsed(1);
                addToast('success', `Signed in as ${ch.title}`);
                void loadMoreVideos(true, accessToken, ch.uploadsPlaylistId, false);
                void loadPlaylists(accessToken, false);
              }
            } catch (err: any) {
              setIsSigningIn(false);
              setAuthError(err?.message || 'Failed to fetch YouTube channel info.');
            }
          },
        });
        client.requestAccessToken({ prompt: '' });
      } catch (err: any) {
        setIsSigningIn(false);
        setAuthError(err?.message || 'Could not initialize Google OAuth client.');
      }
    },
    [addToast, channel, loadMoreVideos, loadPlaylists]
  );

  // Enter Demo Mode
  const handleDemoMode = useCallback(() => {
    const allVideos = generateDemoVideos();
    const { playlists: demoPlaylists, entriesByPlaylist: demoEntries } = generateDemoPlaylists(allVideos);
    demoAllVideosRef.current = allVideos;
    setToken('DEMO_TOKEN');
    setTokenExpiresAt(null);
    setSessionExpired(false);
    setIsDemo(true);
    setChannel(DEMO_CHANNEL);
    setVideos(allVideos.slice(0, DEMO_PAGE_SIZE));
    setTotalResults(allVideos.length);
    setHasMore(allVideos.length > DEMO_PAGE_SIZE);
    setPlaylists(demoPlaylists);
    setEntriesByPlaylist(demoEntries);
    setPlaylistsLoaded(true);
    setPendingChanges({});
    setQuotaUsed(0);
    setActiveTab('videos');
    addToast('info', 'Demo mode active — Batch Mode is ON so multiple edits merge into 1 API call per video.');
  }, [addToast]);

  // Sign out
  const handleSignOut = useCallback(() => {
    if (token && !isDemo) {
      try {
        window.google?.accounts?.oauth2?.revoke(token);
      } catch {
        // ignore
      }
    }
    clearStoredSession();
    setToken(null);
    setTokenExpiresAt(null);
    setSessionExpired(false);
    setIsDemo(false);
    setChannel(null);
    setVideos([]);
    setPlaylists([]);
    setEntriesByPlaylist({});
    setPendingChanges({});
    setNextPageToken(undefined);
    setHasMore(false);
    setQuotaUsed(0);
    setEditingVideoId(null);
    setDeletingVideo(null);
    setSelectedIds(new Set());
    setActiveTab('videos');
  }, [token, isDemo]);

  // Infinite scroll sentinel
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!channel || activeTab !== 'videos' || !hasMore || loadingVideos) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMoreVideos(false);
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [channel, activeTab, hasMore, loadingVideos, loadMoreVideos]);

  // Filtered videos
  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      const staged = pendingChanges[v.id];
      const effectiveTitle = staged?.title ?? v.title;
      const effectivePrivacy = staged?.privacyStatus ?? v.privacyStatus;
      if (typeFilter === 'live' && !v.isLiveStream) return false;
      if (
        typeFilter === 'upcoming' &&
        v.liveBroadcastContent !== 'upcoming' &&
        v.liveBroadcastContent !== 'live'
      ) {
        return false;
      }
      if (privacyFilter !== 'all' && effectivePrivacy !== privacyFilter) return false;
      if (feedFilter === 'suppressed' && !suppressedIds.has(v.id)) return false;
      if (feedFilter === 'unchecked' && suppressedIds.has(v.id)) return false;
      if (
        q &&
        !effectiveTitle.toLowerCase().includes(q) &&
        !v.id.toLowerCase().includes(q) &&
        !(staged?.gameName ?? gameNames[v.id] ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [videos, pendingChanges, gameNames, typeFilter, privacyFilter, feedFilter, searchQuery, suppressedIds]);

  const editingIndex = useMemo(
    () => (editingVideoId ? filteredVideos.findIndex((v) => v.id === editingVideoId) : -1),
    [editingVideoId, filteredVideos]
  );
  const editingVideo = editingIndex >= 0 ? filteredVideos[editingIndex] : null;

  // Helper to commit a local game name & history entry
  const saveLocalGameName = useCallback((videoId: string, name?: string) => {
    if (name === undefined) return;
    const clean = name.trim();
    setGameNames((prev) => {
      const next = { ...prev };
      if (clean) next[videoId] = clean;
      else delete next[videoId];
      saveStoredGameNames(next);
      return next;
    });
    if (clean) {
      setGameHistory(addGameToHistory(clean));
    }
  }, []);

  // Immediately push a single merged video update to YouTube (or Demo)
  const commitVideoPatch = useCallback(
    async (
      video: VideoItem,
      patch: {
        title?: string;
        description?: string;
        privacyStatus?: PrivacyStatus;
        categoryId?: string;
        tags?: string[];
        gameName?: string;
      }
    ): Promise<boolean> => {
      try {
        let updated: VideoItem;
        if (isDemo) {
          updated = {
            ...video,
            title: patch.title ?? video.title,
            description: patch.description ?? video.description,
            privacyStatus: patch.privacyStatus ?? video.privacyStatus,
            categoryId: patch.categoryId ?? video.categoryId,
            tags: patch.tags !== undefined ? patch.tags : video.tags,
          };
          demoAllVideosRef.current = demoAllVideosRef.current.map((v) =>
            v.id === video.id ? updated : v
          );
        } else {
          if (!token) return false;
          updated = await updateVideoDetails(token, video, patch, quotaRef.current);
        }
        saveLocalGameName(video.id, patch.gameName);
        setVideos((prev) => prev.map((v) => (v.id === video.id ? updated : v)));
        setEntriesByPlaylist((prev) => {
          const next = { ...prev };
          for (const [plId, list] of Object.entries(next)) {
            if (list.some((e) => e.videoId === video.id)) {
              next[plId] = list.map((e) =>
                e.videoId === video.id
                  ? { ...e, title: updated.title, privacyStatus: updated.privacyStatus }
                  : e
              );
            }
          }
          return next;
        });
        return true;
      } catch (err: any) {
        handleApiError(err, 'Failed to update video.');
        return false;
      }
    },
    [isDemo, token, handleApiError, saveLocalGameName]
  );

  // Stage OR immediately apply edits depending on batchMode
  const handleUpdateVideo = useCallback(
    async (
      video: VideoItem,
      patch: {
        title?: string;
        description?: string;
        privacyStatus?: PrivacyStatus;
        categoryId?: string;
        tags?: string[];
        gameName?: string;
      }
    ): Promise<boolean> => {
      if (batchMode) {
        setPendingChanges((prev) => {
          const existing = prev[video.id];
          const merged: PendingVideoPatch = {
            title: patch.title ?? existing?.title,
            description: patch.description ?? existing?.description,
            privacyStatus: patch.privacyStatus ?? existing?.privacyStatus,
            categoryId: patch.categoryId ?? existing?.categoryId,
            tags: patch.tags !== undefined ? patch.tags : existing?.tags,
            gameName: patch.gameName !== undefined ? patch.gameName : existing?.gameName,
            editCount: (existing?.editCount ?? 0) + 1,
          };

          // Strip fields identical to current saved video to avoid no-op API calls
          const next: PendingVideoPatch = { editCount: merged.editCount };
          if (merged.title !== undefined && merged.title !== video.title) next.title = merged.title;
          if (merged.description !== undefined && merged.description !== video.description) {
            next.description = merged.description;
          }
          if (merged.privacyStatus !== undefined && merged.privacyStatus !== video.privacyStatus) {
            next.privacyStatus = merged.privacyStatus;
          }
          if (merged.categoryId !== undefined && merged.categoryId !== video.categoryId) {
            next.categoryId = merged.categoryId;
          }
          if (merged.tags !== undefined) next.tags = merged.tags;
          if (merged.gameName !== undefined && merged.gameName !== (gameNames[video.id] ?? '')) {
            next.gameName = merged.gameName;
          }

          const hasApiField =
            next.title !== undefined ||
            next.description !== undefined ||
            next.privacyStatus !== undefined ||
            next.categoryId !== undefined ||
            next.tags !== undefined;

          if (!hasApiField) {
            // Only local gameName changed — save immediately with 0 quota cost!
            if (patch.gameName !== undefined) {
              saveLocalGameName(video.id, patch.gameName);
            }
            const copy = { ...prev };
            delete copy[video.id];
            return copy;
          }

          return { ...prev, [video.id]: next };
        });

        addToast('info', 'Staged for batch save (0 quota used yet).');
        return true;
      }

      const ok = await commitVideoPatch(video, patch);
      if (ok) {
        addToast(
          'success',
          `Saved "${(patch.title ?? video.title).slice(0, 38)}${(patch.title ?? video.title).length > 38 ? '…' : ''}"`
        );
      }
      return ok;
    },
    [batchMode, gameNames, saveLocalGameName, commitVideoPatch, addToast]
  );

  // Batch stats
  const pendingIds = useMemo(() => Object.keys(pendingChanges), [pendingChanges]);
  const pendingQuotaCost = pendingIds.length * 50;
  const pendingTotalEdits = useMemo(
    () => pendingIds.reduce((sum, id) => sum + (pendingChanges[id]?.editCount ?? 1), 0),
    [pendingIds, pendingChanges]
  );
  const quotaSavedByBatching = Math.max(0, (pendingTotalEdits - pendingIds.length) * 50);

  // Apply all staged edits in one pass
  const handleApplyAllPending = useCallback(async () => {
    const ids = Object.keys(pendingChanges);
    if (ids.length === 0 || applyingBatch) return;
    cancelBatchRef.current = false;
    setApplyingBatch(true);
    setBatchProgress({ done: 0, total: ids.length });

    let succeeded = 0;
    const failed: Record<string, PendingVideoPatch> = {};

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const patch = pendingChanges[id];
      const video = videos.find((v) => v.id === id);
      if (!video || !patch) continue;

      if (cancelBatchRef.current) {
        for (let j = i; j < ids.length; j++) {
          const restId = ids[j];
          failed[restId] = pendingChanges[restId];
        }
        break;
      }

      if (isDemo) {
        await new Promise((r) => setTimeout(r, 120));
      }

      const ok = await commitVideoPatch(video, patch);
      if (ok) {
        succeeded++;
      } else {
        failed[id] = patch;
      }
      setBatchProgress({ done: i + 1, total: ids.length });
    }

    setPendingChanges(failed);
    setApplyingBatch(false);

    if (succeeded > 0) {
      addToast(
        'success',
        `Applied batch update to ${succeeded} video${succeeded === 1 ? '' : 's'}${
          quotaSavedByBatching > 0 ? ` (saved ${quotaSavedByBatching} quota units!)` : '.'
        }`
      );
    }
  }, [pendingChanges, applyingBatch, videos, isDemo, commitVideoPatch, addToast, quotaSavedByBatching]);

  const handleDiscardOne = useCallback((videoId: string) => {
    setPendingChanges((prev) => {
      const next = { ...prev };
      delete next[videoId];
      return next;
    });
  }, []);

  const handleInlinePrivacy = useCallback(
    async (video: VideoItem, nextPrivacy: PrivacyStatus) => {
      const currentEffective = pendingChanges[video.id]?.privacyStatus ?? video.privacyStatus;
      if (nextPrivacy === currentEffective) return;
      if (remindPublic && nextPrivacy === 'public' && !suppressedIds.has(video.id)) {
        addToast(
          'warning',
          'Reminder: this video is not marked as suppressed in Studio yet — making it Public may notify subscribers.'
        );
      }
      setBusyPrivacyId(video.id);
      await handleUpdateVideo(video, { privacyStatus: nextPrivacy });
      setBusyPrivacyId(null);
    },
    [pendingChanges, handleUpdateVideo, remindPublic, suppressedIds, addToast]
  );

  // Permanently delete a video
  const handleDeleteVideo = useCallback(
    async (video: VideoItem): Promise<boolean> => {
      try {
        if (isDemo) {
          await new Promise((r) => setTimeout(r, 200));
          demoAllVideosRef.current = demoAllVideosRef.current.filter((v) => v.id !== video.id);
        } else {
          if (!token) return false;
          await deleteVideo(token, video.id, quotaRef.current);
        }

        setVideos((prev) => prev.filter((v) => v.id !== video.id));
        setTotalResults((prev) => Math.max(0, prev - 1));
        handleDiscardOne(video.id);
        if (editingVideoId === video.id) {
          setEditingVideoId(null);
        }

        const removedCounts = new Map<string, number>();
        setEntriesByPlaylist((prev) => {
          const next = { ...prev };
          for (const [plId, list] of Object.entries(next)) {
            const filtered = list.filter((e) => e.videoId !== video.id);
            if (filtered.length !== list.length) {
              removedCounts.set(plId, list.length - filtered.length);
              next[plId] = filtered.map((e, i) => ({ ...e, position: i }));
            }
          }
          return next;
        });
        if (removedCounts.size > 0) {
          setPlaylists((prev) =>
            prev.map((p) => {
              const dec = removedCounts.get(p.id);
              return dec ? { ...p, itemCount: Math.max(0, p.itemCount - dec) } : p;
            })
          );
        }

        setSuppressedIds((prev) => {
          if (!prev.has(video.id)) return prev;
          const next = new Set(prev);
          next.delete(video.id);
          saveSuppressedSet(next);
          return next;
        });

        addToast('success', `Deleted "${video.title.slice(0, 40)}${video.title.length > 40 ? '…' : ''}"`);
        return true;
      } catch (err: any) {
        handleApiError(err, 'Failed to delete video.');
        return false;
      }
    },
    [isDemo, token, editingVideoId, handleDiscardOne, handleApiError, addToast]
  );

  // Playlist operations
  const handleLoadPlaylistEntries = useCallback(
    async (playlistId: string) => {
      if (isDemo || !token) return;
      try {
        const entries = await fetchPlaylistEntries(token, playlistId, quotaRef.current);
        setEntriesByPlaylist((prev) => ({ ...prev, [playlistId]: entries }));
      } catch (err: any) {
        handleApiError(err, 'Failed to load playlist items.');
      }
    },
    [isDemo, token, handleApiError]
  );

  const handleTogglePlaylistMembership = useCallback(
    async (playlistId: string, videoId: string, add: boolean) => {
      const video = videos.find((v) => v.id === videoId);
      try {
        if (add) {
          let newItemId = `demo-pi-${Date.now()}-${videoId}`;
          if (!isDemo) {
            if (!token) return;
            newItemId = await addVideoToPlaylist(token, playlistId, videoId, quotaRef.current);
          }
          setEntriesByPlaylist((prev) => {
            const existing = prev[playlistId] || [];
            const entry: PlaylistEntry = {
              playlistItemId: newItemId,
              videoId,
              title: video?.title || 'Untitled',
              thumbnailUrl: video?.thumbnailUrl || '',
              position: existing.length,
              videoPublishedAt: video?.publishedAt || new Date().toISOString(),
              addedToPlaylistAt: new Date().toISOString(),
              privacyStatus: video?.privacyStatus,
              duration: video?.duration,
            };
            return { ...prev, [playlistId]: [...existing, entry] };
          });
          setPlaylists((prev) =>
            prev.map((p) => (p.id === playlistId ? { ...p, itemCount: p.itemCount + 1 } : p))
          );
          const plName = playlists.find((p) => p.id === playlistId)?.title || 'playlist';
          addToast('success', `Added to "${plName}"`);
        } else {
          const itemId = membership[videoId]?.[playlistId];
          if (!itemId) return;
          if (!isDemo) {
            if (!token) return;
            await removeVideoFromPlaylist(token, itemId, quotaRef.current);
          }
          setEntriesByPlaylist((prev) => ({
            ...prev,
            [playlistId]: (prev[playlistId] || []).filter((e) => e.playlistItemId !== itemId),
          }));
          setPlaylists((prev) =>
            prev.map((p) =>
              p.id === playlistId ? { ...p, itemCount: Math.max(0, p.itemCount - 1) } : p
            )
          );
          const plName = playlists.find((p) => p.id === playlistId)?.title || 'playlist';
          addToast('info', `Removed from "${plName}"`);
        }
      } catch (err: any) {
        handleApiError(err, 'Could not update playlist.');
      }
    },
    [videos, isDemo, token, membership, playlists, handleApiError, addToast]
  );

  const handleCreatePlaylist = useCallback(
    async (title: string, description: string, privacyStatus: PrivacyStatus): Promise<PlaylistInfo | null> => {
      try {
        let created: PlaylistInfo;
        if (isDemo) {
          created = {
            id: `demo-pl-${Date.now()}`,
            title,
            description,
            itemCount: 0,
            privacyStatus,
            publishedAt: new Date().toISOString(),
          };
          setEntriesByPlaylist((prev) => ({ ...prev, [created.id]: [] }));
        } else {
          if (!token) return null;
          created = await createPlaylist(token, { title, description, privacyStatus }, quotaRef.current);
          setEntriesByPlaylist((prev) => ({ ...prev, [created.id]: [] }));
        }
        setPlaylists((prev) => [created, ...prev]);
        addToast('success', `Created playlist "${created.title}"`);
        return created;
      } catch (err: any) {
        handleApiError(err, 'Failed to create playlist.');
        return null;
      }
    },
    [isDemo, token, handleApiError, addToast]
  );

  const handleCreatePlaylistAndAdd = useCallback(
    async (title: string, privacyStatus: PrivacyStatus, videoId: string) => {
      const created = await handleCreatePlaylist(title, '', privacyStatus);
      if (created) {
        await handleTogglePlaylistMembership(created.id, videoId, true);
      }
    },
    [handleCreatePlaylist, handleTogglePlaylistMembership]
  );

  const handleApplySortMoves = useCallback(
    async (
      playlistId: string,
      targetEntries: PlaylistEntry[],
      onProgress: (done: number, total: number) => void,
      shouldCancel: () => boolean
    ): Promise<{ moved: number; cancelled: boolean }> => {
      const current = entriesByPlaylist[playlistId] || [];
      const moves = computeMinimalMoves(current, targetEntries);
      if (moves.length === 0) return { moved: 0, cancelled: false };

      let done = 0;
      let cancelled = false;
      for (const m of moves) {
        if (shouldCancel()) {
          cancelled = true;
          break;
        }
        try {
          if (isDemo) {
            await new Promise((r) => setTimeout(r, 90));
          } else {
            if (!token) break;
            await movePlaylistItem(
              token,
              playlistId,
              m.entry.playlistItemId,
              m.entry.videoId,
              m.targetPosition,
              quotaRef.current
            );
          }
          done++;
          onProgress(done, moves.length);
        } catch (err: any) {
          handleApiError(err, 'Error while reordering playlist.');
          cancelled = true;
          break;
        }
      }

      if (!cancelled) {
        setEntriesByPlaylist((prev) => ({
          ...prev,
          [playlistId]: targetEntries.map((e, i) => ({ ...e, position: i })),
        }));
        addToast('success', `Sorted playlist with ${done} optimized move${done === 1 ? '' : 's'}.`);
      } else {
        if (!isDemo) {
          await handleLoadPlaylistEntries(playlistId);
        }
        addToast('warning', `Sorting stopped after ${done} move${done === 1 ? '' : 's'}.`);
      }

      return { moved: done, cancelled };
    },
    [entriesByPlaylist, isDemo, token, handleApiError, addToast, handleLoadPlaylistEntries]
  );

  const suppressedCount = useMemo(
    () => videos.filter((v) => suppressedIds.has(v.id)).length,
    [videos, suppressedIds]
  );

  // Selection helpers (supports Shift-click range selection)
  const handleToggleSelect = useCallback(
    (videoId: string, idx: number, shiftKey: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastSelectedIdxRef.current !== null) {
          const start = Math.min(lastSelectedIdxRef.current, idx);
          const end = Math.max(lastSelectedIdxRef.current, idx);
          const shouldSelect = !prev.has(videoId);
          for (let i = start; i <= end; i++) {
            const id = filteredVideos[i]?.id;
            if (!id) continue;
            if (shouldSelect) next.add(id);
            else next.delete(id);
          }
        } else {
          if (next.has(videoId)) next.delete(videoId);
          else next.add(videoId);
        }
        return next;
      });
      lastSelectedIdxRef.current = idx;
    },
    [filteredVideos]
  );

  const allVisibleSelected =
    filteredVideos.length > 0 && filteredVideos.every((v) => selectedIds.has(v.id));

  const handleToggleSelectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const v of filteredVideos) next.delete(v.id);
      } else {
        for (const v of filteredVideos) next.add(v.id);
      }
      return next;
    });
  }, [allVisibleSelected, filteredVideos]);

  // Bulk handlers
  const handleBulkPrivacy = useCallback(
    async (privacy: PrivacyStatus) => {
      const targets = videos.filter((v) => selectedIds.has(v.id));
      if (targets.length === 0) return;
      if (remindPublic && privacy === 'public') {
        const unchecked = targets.filter((v) => !suppressedIds.has(v.id)).length;
        if (unchecked > 0) {
          addToast(
            'warning',
            `${unchecked} selected video${unchecked === 1 ? '' : 's'} not marked suppressed in Studio yet.`
          );
        }
      }
      for (const v of targets) {
        await handleUpdateVideo(v, { privacyStatus: privacy });
      }
      addToast(
        'success',
        `${batchMode ? 'Staged' : 'Updated'} privacy → ${privacy} for ${targets.length} video${targets.length === 1 ? '' : 's'}.`
      );
    },
    [videos, selectedIds, remindPublic, suppressedIds, addToast, handleUpdateVideo, batchMode]
  );

  const handleBulkGame = useCallback(
    async (gameName: string, addAsTag: boolean) => {
      const clean = gameName.trim();
      const targets = videos.filter((v) => selectedIds.has(v.id));
      if (!clean || targets.length === 0) return;
      for (const v of targets) {
        let nextTags = pendingChanges[v.id]?.tags ?? v.tags;
        if (addAsTag) {
          const existing = nextTags ? [...nextTags] : [];
          if (!existing.some((t) => t.toLowerCase() === clean.toLowerCase())) {
            nextTags = [...existing, clean];
          }
        }
        await handleUpdateVideo(v, {
          categoryId: '20',
          tags: nextTags,
          gameName: clean,
        });
      }
      addToast(
        'success',
        `${batchMode ? 'Staged' : 'Updated'} game "${clean}" + Gaming category for ${targets.length} video${targets.length === 1 ? '' : 's'}.`
      );
    },
    [videos, selectedIds, pendingChanges, handleUpdateVideo, addToast, batchMode]
  );

  const handleBulkAddToPlaylist = useCallback(
    async (playlistId: string) => {
      const ids = [...selectedIds];
      const toAdd = ids.filter((id) => !membership[id]?.[playlistId]);
      const skipped = ids.length - toAdd.length;
      if (toAdd.length === 0) {
        addToast('info', 'All selected videos are already in that playlist.');
        return;
      }
      for (const id of toAdd) {
        await handleTogglePlaylistMembership(playlistId, id, true);
      }
      const plName = playlists.find((p) => p.id === playlistId)?.title || 'playlist';
      addToast(
        'success',
        `Added ${toAdd.length} video${toAdd.length === 1 ? '' : 's'} to "${plName}"${
          skipped > 0 ? ` (skipped ${skipped} already added)` : ''
        }.`
      );
    },
    [selectedIds, membership, handleTogglePlaylistMembership, playlists, addToast]
  );

  const handleBulkCreatePlaylistAndAdd = useCallback(
    async (title: string, privacy: PrivacyStatus) => {
      const created = await handleCreatePlaylist(title, '', privacy);
      if (!created) return;
      for (const id of selectedIds) {
        await handleTogglePlaylistMembership(created.id, id, true);
      }
    },
    [handleCreatePlaylist, selectedIds, handleTogglePlaylistMembership]
  );

  const handleBulkSuppressed = useCallback(
    (suppressed: boolean) => {
      setSuppressedIds((prev) => {
        const next = new Set(prev);
        for (const id of selectedIds) {
          if (suppressed) next.add(id);
          else next.delete(id);
        }
        saveSuppressedSet(next);
        return next;
      });
      addToast(
        'info',
        `${suppressed ? 'Marked' : 'Unmarked'} ${selectedIds.size} video${selectedIds.size === 1 ? '' : 's'} as feed suppressed.`
      );
    },
    [selectedIds, addToast]
  );

  const handleOpenSelectedInStudio = useCallback(() => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    if (ids.length > 10) {
      const ok = window.confirm(
        `Open ${ids.length} YouTube Studio tabs at once?\n\nTip: your browser may block popups after the first tab unless popups are allowed for this site.`
      );
      if (!ok) return;
    }
    let blocked = 0;
    for (const id of ids) {
      const win = window.open(getStudioEditUrl(id), '_blank', 'noopener,noreferrer');
      if (!win) blocked++;
    }
    if (blocked > 0) {
      addToast(
        'warning',
        `Opened ${ids.length - blocked} of ${ids.length} tabs — your browser blocked ${blocked} popup${blocked === 1 ? '' : 's'}. Allow popups for this site to open all at once.`
      );
    } else {
      addToast('info', `Opened ${ids.length} YouTube Studio tab${ids.length === 1 ? '' : 's'}.`);
    }
  }, [selectedIds, addToast]);

  const handleBulkRenameApply = useCallback(
    async (renames: { video: VideoItem; newTitle: string }[]) => {
      for (const r of renames) {
        await handleUpdateVideo(r.video, { title: r.newTitle });
      }
      addToast(
        'success',
        `${batchMode ? 'Staged' : 'Renamed'} ${renames.length} video${renames.length === 1 ? '' : 's'} from pattern.`
      );
    },
    [handleUpdateVideo, batchMode, addToast]
  );

  const selectedVideos = useMemo(
    () => videos.filter((v) => selectedIds.has(v.id)),
    [videos, selectedIds]
  );

  const effectiveTitleById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const v of videos) {
      map[v.id] = pendingChanges[v.id]?.title ?? v.title;
    }
    return map;
  }, [videos, pendingChanges]);

  const effectiveGameById = useMemo(() => {
    const map: Record<string, string> = { ...gameNames };
    for (const [id, patch] of Object.entries(pendingChanges)) {
      if (patch.gameName !== undefined) map[id] = patch.gameName;
    }
    return map;
  }, [gameNames, pendingChanges]);

  // If not signed in, show LoginScreen
  if (!channel || !token) {
    return (
      <>
        <LoginScreen
          onOAuthLogin={(cid) => handleOAuthLogin(cid, false)}
          onDemoMode={handleDemoMode}
          isSigningIn={isSigningIn}
          error={authError}
        />
        <Toasts toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top sticky header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: Brand & Channel */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-500 to-rose-700 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0 hidden sm:block">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white truncate">{channel.title}</span>
                {isDemo && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                    <Sparkles className="w-2.5 h-2.5" />
                    DEMO
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Center: Tabs */}
          <nav className="flex items-center gap-1 rounded-xl bg-zinc-900 border border-zinc-800 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('videos')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1 text-xs font-medium transition cursor-pointer ${
                activeTab === 'videos'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Streams &amp; Videos
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('playlists');
                if (!playlistsLoaded) void loadPlaylists(token, isDemo);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1 text-xs font-medium transition cursor-pointer ${
                activeTab === 'playlists'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ListVideo className="w-3.5 h-3.5" />
              Playlists
              <span className="text-[10px] text-zinc-500 tabular-nums">{playlists.length}</span>
            </button>
          </nav>

          {/* Right: Session, Quota & Sign Out */}
          <div className="flex items-center gap-2">
            {!isDemo && sessionExpired ? (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => handleOAuthLogin(getStoredClientId(), true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-xs font-medium text-amber-200 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSigningIn ? 'animate-spin' : ''}`} />
                Reconnect
              </button>
            ) : (
              !isDemo &&
              minutesLeft !== null && (
                <div
                  title="Browser OAuth tokens stay saved for ~1 hour before Google requires a quick reconnect"
                  className="hidden lg:flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-400 tabular-nums"
                >
                  <Clock className="w-3 h-3 text-zinc-500" />
                  <span>{minutesLeft}m</span>
                </div>
              )
            )}

            {!isDemo && (
              <div
                title="Estimated YouTube Data API v3 quota units used this session (daily free limit: 10,000)"
                className="hidden md:flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 tabular-nums"
              >
                <span>Quota:</span>
                <span className={quotaUsed > 7000 ? 'text-amber-400 font-medium' : 'text-zinc-200'}>
                  {quotaUsed.toLocaleString()}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 hover:border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-4 ${
          pendingIds.length > 0 ? 'pb-28' : ''
        }`}
      >
        {activeTab === 'videos' ? (
          <>
            {/* Honest API Notice about "Publish to subscriptions feed" */}
            {!apiNoticeDismissed && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 flex items-start gap-3">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-zinc-300 leading-relaxed flex-1">
                  <span className="font-semibold text-amber-200">
                    About &ldquo;Publish to subscriptions feed&rdquo;:
                  </span>{' '}
                  YouTube&apos;s Data API only exposes this option during initial video upload. Use each row&apos;s{' '}
                  <span className="text-white font-medium">Studio</span> button to uncheck it in YouTube Studio, then toggle the{' '}
                  <span className="text-emerald-300 font-medium">check mark</span> here ({suppressedCount} of {videos.length} checked).
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setApiNoticeDismissed(true);
                    setDismissedApiNotice(true);
                  }}
                  className="text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
                  title="Dismiss notice"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Filter Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Type pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'live', label: 'Live Streams' },
                    { id: 'all', label: 'All Uploads' },
                    { id: 'upcoming', label: 'Upcoming / Live' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTypeFilter(t.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      typeFilter === t.id
                        ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}

                <div className="h-4 w-px bg-zinc-800 mx-1 hidden sm:block" />

                <select
                  value={privacyFilter}
                  onChange={(e) => setPrivacyFilter(e.target.value as PrivacyFilter)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-zinc-600 cursor-pointer"
                >
                  <option value="all">All Privacy</option>
                  <option value="public">Public</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="private">Private</option>
                </select>

                <select
                  value={feedFilter}
                  onChange={(e) => setFeedFilter(e.target.value as FeedFilter)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-zinc-600 cursor-pointer"
                >
                  <option value="all">Feed: All</option>
                  <option value="unchecked">Feed: Needs check</option>
                  <option value="suppressed">Feed: Suppressed</option>
                </select>

                <button
                  type="button"
                  onClick={toggleBatchMode}
                  title="When ON, edits are staged and merged into 1 API call per video (50 units instead of 50 per edit)"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                    batchMode
                      ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Batch: {batchMode ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Right: Search + Refresh */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter loaded videos…"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-8 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void loadMoreVideos(true)}
                  disabled={loadingVideos}
                  title="Reload from YouTube"
                  className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1.5 text-zinc-400 hover:text-white transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingVideos ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Count, Select All & preference strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 px-0.5">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={handleToggleSelectAllVisible}
                    disabled={filteredVideos.length === 0}
                    className="rounded border-zinc-700 bg-zinc-900 accent-rose-600 cursor-pointer"
                  />
                  <span>Select all</span>
                </label>
                <span className="tabular-nums">
                  Showing <span className="text-zinc-300 font-medium">{filteredVideos.length}</span>{' '}
                  {typeFilter === 'live' ? 'streams' : 'videos'} · Loaded{' '}
                  <span className="text-zinc-300 font-medium">{videos.length}</span> of{' '}
                  <span className="text-zinc-300 font-medium">{totalResults || videos.length}</span>
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-zinc-300">
                <input
                  type="checkbox"
                  checked={remindPublic}
                  onChange={(e) => {
                    setRemindPublic(e.target.checked);
                    setRemindBeforePublic(e.target.checked);
                  }}
                  className="rounded border-zinc-700 bg-zinc-900 accent-rose-600"
                />
                Warn when switching unchecked videos to Public
              </label>
            </div>

            {/* Bulk Actions Bar (appears when 1+ videos selected) */}
            {selectedIds.size > 0 && (
              <BulkActionBar
                selectedCount={selectedIds.size}
                batchMode={batchMode}
                playlists={playlists}
                gameHistory={gameHistory}
                onClearSelection={() => setSelectedIds(new Set())}
                onBulkPrivacy={handleBulkPrivacy}
                onBulkGame={handleBulkGame}
                onBulkAddToPlaylist={handleBulkAddToPlaylist}
                onBulkCreatePlaylistAndAdd={handleBulkCreatePlaylistAndAdd}
                onBulkSuppressed={handleBulkSuppressed}
                onOpenBulkRename={() => setShowBulkRename(true)}
                onOpenSelectedInStudio={handleOpenSelectedInStudio}
                onLoadPlaylistsIfNeeded={() => {
                  if (!playlistsLoaded) void loadPlaylists(token, isDemo);
                }}
              />
            )}

            {/* Video list */}
            <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 divide-y divide-zinc-800/80">
              {filteredVideos.length === 0 && !loadingVideos ? (
                <div className="py-16 px-4 text-center space-y-2">
                  <p className="text-sm text-zinc-400">No matching videos loaded yet.</p>
                  {hasMore && (
                    <button
                      type="button"
                      onClick={() => void loadMoreVideos(false)}
                      className="text-xs text-rose-400 hover:text-rose-300 underline cursor-pointer"
                    >
                      Load more videos from channel
                    </button>
                  )}
                </div>
              ) : (
                filteredVideos.map((video, idx) => {
                  const staged = pendingChanges[video.id];
                  const isSelected = selectedIds.has(video.id);
                  const effectiveTitle = staged?.title ?? video.title;
                  const effectivePrivacy = staged?.privacyStatus ?? video.privacyStatus;
                  const effectiveCat = staged?.categoryId ?? video.categoryId;
                  const effectiveGame = staged?.gameName ?? gameNames[video.id] ?? '';
                  const isSuppressed = suppressedIds.has(video.id);
                  const memberPlIds = new Set(Object.keys(membership[video.id] || {}));
                  const busyPriv = busyPrivacyId === video.id;

                  return (
                    <div
                      key={video.id}
                      className={`group flex flex-col sm:flex-row sm:items-center gap-3 px-3.5 py-3 transition ${
                        isSelected
                          ? 'bg-rose-500/[0.07] hover:bg-rose-500/[0.11]'
                          : staged
                            ? 'bg-indigo-500/[0.06] hover:bg-indigo-500/[0.1]'
                            : 'hover:bg-zinc-900/85'
                      }`}
                    >
                      {/* Checkbox + Thumbnail + Info */}
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            const shift = (e.nativeEvent as MouseEvent).shiftKey;
                            handleToggleSelect(video.id, idx, shift);
                          }}
                          aria-label={`Select ${effectiveTitle}`}
                          className="mt-6 sm:mt-0 w-4 h-4 rounded border-zinc-700 bg-zinc-900 accent-rose-600 cursor-pointer shrink-0"
                        />
                        <a
                          href={getYouTubeWatchUrl(video.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="group/thumb relative w-28 sm:w-32 aspect-video rounded-lg overflow-hidden bg-zinc-800 shrink-0 border border-zinc-800 focus:outline-none focus:ring-2 focus:ring-rose-500/60"
                          title="Open video watch page on YouTube"
                        >
                          {video.thumbnailUrl && (
                            <img
                              src={video.thumbnailUrl}
                              alt=""
                              loading="lazy"
                              className="w-full h-full object-cover group-hover/thumb:scale-[1.04] transition-transform duration-200"
                            />
                          )}
                          <span className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/40 flex items-center justify-center transition-colors">
                            <span className="w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 scale-90 group-hover/thumb:scale-100 transition-all">
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </span>
                          </span>
                          <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
                            {formatDuration(video.duration)}
                          </span>
                          {video.liveBroadcastContent === 'live' && (
                            <span className="absolute top-1 left-1 rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase tracking-wide">
                              Live
                            </span>
                          )}
                        </a>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => setEditingVideoId(video.id)}
                              className="text-left text-sm font-medium text-zinc-100 hover:text-rose-300 transition line-clamp-2 sm:line-clamp-1 cursor-pointer"
                              title="Click to rename & edit"
                            >
                              {effectiveTitle}
                            </button>
                            {staged && (
                              <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                                Staged
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-[11px] text-zinc-500">
                            <span>{formatShortDate(video.publishedAt)}</span>
                            <span>·</span>
                            <span className="tabular-nums">{formatCount(video.viewCount)} views</span>
                            {video.isLiveStream && (
                              <>
                                <span>·</span>
                                <span className="text-rose-400/90 font-medium">
                                  {video.liveBroadcastContent === 'upcoming' ? 'Upcoming' : 'Stream VOD'}
                                </span>
                              </>
                            )}
                            {(effectiveGame || effectiveCat === '20') && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 text-indigo-300/90">
                                  <Gamepad2 className="w-3 h-3" />
                                  {effectiveGame || 'Gaming'}
                                </span>
                              </>
                            )}
                            {isSuppressed && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-0.5 text-emerald-400 font-medium">
                                  <BellOff className="w-3 h-3" /> Feed suppressed
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quick Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 pl-[126px] sm:pl-0">
                        {staged && (
                          <button
                            type="button"
                            onClick={() => handleDiscardOne(video.id)}
                            title="Discard staged changes for this video"
                            className="inline-flex items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 p-1.5 text-indigo-300 transition cursor-pointer"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Inline Privacy Selector */}
                        <select
                          value={effectivePrivacy}
                          disabled={busyPriv}
                          onChange={(e) =>
                            void handleInlinePrivacy(video, e.target.value as PrivacyStatus)
                          }
                          aria-label="Privacy setting"
                          className={`rounded-lg border px-2 py-1.5 text-xs font-medium focus:outline-none cursor-pointer disabled:opacity-50 ${
                            effectivePrivacy === 'public'
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : effectivePrivacy === 'unlisted'
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                                : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
                          }`}
                        >
                          <option value="public" className="bg-zinc-900 text-zinc-100">
                            Public
                          </option>
                          <option value="unlisted" className="bg-zinc-900 text-zinc-100">
                            Unlisted
                          </option>
                          <option value="private" className="bg-zinc-900 text-zinc-100">
                            Private
                          </option>
                        </select>

                        {/* Feed suppressed local toggle */}
                        <button
                          type="button"
                          onClick={() => handleToggleSuppressed(video.id)}
                          title={
                            isSuppressed
                              ? 'Marked: "Publish to subscriptions feed" disabled in Studio'
                              : 'Mark as feed-suppressed after disabling in Studio'
                          }
                          className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition cursor-pointer ${
                            isSuppressed
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>

                        {/* Open in YouTube Studio */}
                        <a
                          href={getStudioEditUrl(video.id)}
                          target="_blank"
                          rel="noreferrer"
                          title="Open in YouTube Studio"
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/70 hover:bg-zinc-700 px-2 py-1.5 text-xs text-zinc-300 hover:text-white transition"
                        >
                          <span className="hidden lg:inline">Studio</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        {/* Playlist Popover */}
                        <PlaylistPopover
                          videoId={video.id}
                          playlists={playlists}
                          memberPlaylistIds={memberPlIds}
                          onTogglePlaylist={handleTogglePlaylistMembership}
                          onCreatePlaylistAndAdd={handleCreatePlaylistAndAdd}
                          onLoadPlaylistsIfNeeded={() => {
                            if (!playlistsLoaded) void loadPlaylists(token, isDemo);
                          }}
                        />

                        {/* Quick Rename Button */}
                        <button
                          type="button"
                          onClick={() => setEditingVideoId(video.id)}
                          title="Rename, set game, & edit video"
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/70 hover:bg-rose-600 hover:border-rose-500 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">Edit</span>
                        </button>

                        {/* Delete Button */}
                        <button
                          type="button"
                          onClick={() => setDeletingVideo(video)}
                          title="Delete video permanently"
                          className="inline-flex items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800/70 hover:bg-rose-600/20 hover:border-rose-500/50 p-1.5 text-zinc-400 hover:text-rose-300 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Infinite scroll sentinel & loader */}
            <div ref={sentinelRef} className="py-6 flex flex-col items-center justify-center gap-3">
              {loadingVideos && (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
                  Loading more videos…
                </div>
              )}
              {!loadingVideos && hasMore && (
                <button
                  type="button"
                  onClick={() => void loadMoreVideos(false)}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 transition cursor-pointer"
                >
                  Load more ({totalResults - videos.length} remaining)
                </button>
              )}
              {!loadingVideos && !hasMore && videos.length > 0 && (
                <p className="text-xs text-zinc-600">All {videos.length} videos loaded.</p>
              )}
            </div>
          </>
        ) : (
          <PlaylistsView
            playlists={playlists}
            loadingPlaylists={loadingPlaylists}
            entriesByPlaylist={entriesByPlaylist}
            onRefreshPlaylists={() => void loadPlaylists(token, isDemo)}
            onCreatePlaylist={async (title, desc, privacy) => {
              await handleCreatePlaylist(title, desc, privacy);
            }}
            onLoadPlaylistEntries={handleLoadPlaylistEntries}
            onApplySortMoves={handleApplySortMoves}
          />
        )}
      </main>

      {/* Floating Batch Changes Bar */}
      {pendingIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl rounded-2xl border border-indigo-500/40 bg-zinc-900/95 backdrop-blur-md shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 animate-scale-in">
          <div className="text-xs">
            <div className="font-semibold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              {pendingIds.length} video{pendingIds.length === 1 ? '' : 's'} with staged changes
            </div>
            <div className="text-zinc-400 mt-0.5 tabular-nums">
              Est. cost: <span className="text-amber-300 font-medium">{pendingQuotaCost} quota units</span>
              {quotaSavedByBatching > 0 && (
                <span className="text-emerald-400 ml-2">
                  (saving {quotaSavedByBatching} units by merging edits)
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {applyingBatch ? (
              <>
                <div className="text-xs text-zinc-300 tabular-nums">
                  {batchProgress.done} / {batchProgress.total}
                </div>
                <div className="w-24 h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 transition-all duration-150"
                    style={{
                      width: `${batchProgress.total ? (batchProgress.done / batchProgress.total) * 100 : 0}%`,
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    cancelBatchRef.current = true;
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 cursor-pointer"
                >
                  <StopCircle className="w-3.5 h-3.5 text-rose-400" />
                  Stop
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setPendingChanges({})}
                  className="rounded-xl px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
                >
                  Discard All
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyAllPending()}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-medium text-white transition cursor-pointer"
                >
                  Apply All ({pendingIds.length})
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick Edit Dialog */}
      <QuickEditDialog
        video={editingVideo}
        pendingPatch={editingVideo ? pendingChanges[editingVideo.id] : undefined}
        currentIndex={editingIndex}
        totalCount={filteredVideos.length}
        isSuppressed={editingVideo ? suppressedIds.has(editingVideo.id) : false}
        gameName={editingVideo ? gameNames[editingVideo.id] ?? '' : ''}
        gameHistory={gameHistory}
        batchMode={batchMode}
        advanceDirection={advanceDirection}
        onToggleAdvanceDirection={toggleAdvanceDirection}
        onToggleSuppressed={handleToggleSuppressed}
        onSave={(video, patch) => handleUpdateVideo(video, patch)}
        onClose={() => setEditingVideoId(null)}
        onPrev={() => {
          if (editingIndex > 0) setEditingVideoId(filteredVideos[editingIndex - 1].id);
        }}
        onNext={() => {
          if (editingIndex < filteredVideos.length - 1) {
            setEditingVideoId(filteredVideos[editingIndex + 1].id);
          }
        }}
        hasPrev={editingIndex > 0}
        hasNext={editingIndex >= 0 && editingIndex < filteredVideos.length - 1}
        remindBeforePublic={remindPublic}
      />

      <BulkRenameDialog
        open={showBulkRename}
        videos={selectedVideos}
        effectiveTitleById={effectiveTitleById}
        gameNameById={effectiveGameById}
        batchMode={batchMode}
        onApply={handleBulkRenameApply}
        onClose={() => setShowBulkRename(false)}
      />

      <ConfirmDeleteDialog
        video={deletingVideo}
        isDemo={isDemo}
        onConfirm={handleDeleteVideo}
        onCancel={() => setDeletingVideo(null)}
      />

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
