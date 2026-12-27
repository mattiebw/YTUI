import { useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpNarrowWide,
  CheckCircle2,
  ListVideo,
  Loader2,
  Plus,
  RefreshCw,
  StopCircle,
} from 'lucide-react';
import type { PlaylistEntry, PlaylistInfo, PrivacyStatus, SortDirection } from '../types';
import { PrivacyBadge } from './PrivacyBadge';
import { formatDuration, formatShortDate } from '../lib/format';
import { computeMinimalMoves, isAlreadySorted, sortEntriesByDate } from '../lib/sortMoves';

interface PlaylistsViewProps {
  playlists: PlaylistInfo[];
  loadingPlaylists: boolean;
  entriesByPlaylist: Record<string, PlaylistEntry[]>;
  onRefreshPlaylists: () => void;
  onCreatePlaylist: (title: string, description: string, privacy: PrivacyStatus) => Promise<void>;
  onLoadPlaylistEntries: (playlistId: string) => Promise<void>;
  onApplySortMoves: (
    playlistId: string,
    targetEntries: PlaylistEntry[],
    onProgress: (done: number, total: number) => void,
    shouldCancel: () => boolean
  ) => Promise<{ moved: number; cancelled: boolean }>;
}

export function PlaylistsView({
  playlists,
  loadingPlaylists,
  entriesByPlaylist,
  onRefreshPlaylists,
  onCreatePlaylist,
  onLoadPlaylistEntries,
  onApplySortMoves,
}: PlaylistsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrivacy, setNewPrivacy] = useState<PrivacyStatus>('unlisted');
  const [creating, setCreating] = useState(false);

  const [previewDir, setPreviewDir] = useState<SortDirection | null>(null);
  const [sorting, setSorting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const cancelRef = useRef(false);

  const selected = playlists.find((p) => p.id === selectedId) || null;
  const currentEntries = selected ? entriesByPlaylist[selected.id] || [] : [];

  const handleOpenPlaylist = async (id: string) => {
    setSelectedId(id);
    setPreviewDir(null);
    setLoadingEntries(true);
    await onLoadPlaylistEntries(id);
    setLoadingEntries(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean || creating) return;
    setCreating(true);
    await onCreatePlaylist(clean, newDesc.trim(), newPrivacy);
    setNewTitle('');
    setNewDesc('');
    setShowCreate(false);
    setCreating(false);
  };

  const targetEntries =
    previewDir && currentEntries.length > 0
      ? sortEntriesByDate(currentEntries, previewDir)
      : null;

  const alreadySorted =
    targetEntries !== null ? isAlreadySorted(currentEntries, targetEntries) : false;

  const moves =
    targetEntries !== null ? computeMinimalMoves(currentEntries, targetEntries) : [];

  const handleApplySort = async () => {
    if (!selected || !targetEntries || sorting) return;
    cancelRef.current = false;
    setSorting(true);
    setProgress({ done: 0, total: moves.length });
    await onApplySortMoves(
      selected.id,
      targetEntries,
      (done, total) => setProgress({ done, total }),
      () => cancelRef.current
    );
    setSorting(false);
    setPreviewDir(null);
  };

  // Detail view for a single playlist
  if (selected) {
    const displayed = targetEntries || currentEntries;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setPreviewDir(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Playlists
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-white truncate">{selected.title}</h2>
                <PrivacyBadge status={selected.privacyStatus} />
              </div>
              <p className="text-xs text-zinc-500">
                {currentEntries.length} videos loaded
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={sorting || loadingEntries || currentEntries.length < 2}
              onClick={() => setPreviewDir('newest')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 ${
                previewDir === 'newest'
                  ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                  : 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
              }`}
            >
              <ArrowDownWideNarrow className="w-3.5 h-3.5" />
              Sort Newest First
            </button>
            <button
              type="button"
              disabled={sorting || loadingEntries || currentEntries.length < 2}
              onClick={() => setPreviewDir('oldest')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 ${
                previewDir === 'oldest'
                  ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                  : 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
              }`}
            >
              <ArrowUpNarrowWide className="w-3.5 h-3.5" />
              Sort Oldest First
            </button>
          </div>
        </div>

        {/* Sort preview bar */}
        {previewDir && !loadingEntries && (
          <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
            {alreadySorted ? (
              <div className="flex items-center gap-2 text-sm text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                This playlist is already sorted ({previewDir === 'newest' ? 'newest' : 'oldest'} upload date first).
              </div>
            ) : (
              <div className="text-xs text-zinc-300 space-y-0.5">
                <div className="font-medium text-white">
                  Preview: {previewDir === 'newest' ? 'Newest First' : 'Oldest First'} by upload date
                </div>
                <div className="text-zinc-400">
                  Optimized to move only <span className="text-white font-semibold">{moves.length}</span> of{' '}
                  {currentEntries.length} videos (est. <span className="text-amber-300 font-medium">{moves.length * 50} quota units</span>).
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              {sorting ? (
                <div className="flex items-center gap-3">
                  <div className="text-xs text-zinc-300 tabular-nums">
                    Moving {progress.done} / {progress.total}
                  </div>
                  <div className="w-28 h-2 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-rose-500 transition-all duration-150"
                      style={{
                        width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      cancelRef.current = true;
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 cursor-pointer"
                  >
                    <StopCircle className="w-3.5 h-3.5 text-rose-400" />
                    Stop
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPreviewDir(null)}
                    className="rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  {!alreadySorted && (
                    <button
                      type="button"
                      onClick={() => void handleApplySort()}
                      className="rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-1.5 text-xs font-medium text-white transition cursor-pointer"
                    >
                      Apply Sort Order
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Playlist entries list */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
          {loadingEntries ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading playlist videos &amp; upload dates…
            </div>
          ) : displayed.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500">
              This playlist has no videos yet.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {displayed.map((entry, idx) => {
                const movedSet = new Set(moves.map((m) => m.entry.playlistItemId));
                const willMove = previewDir && !alreadySorted && movedSet.has(entry.playlistItemId);
                return (
                  <div
                    key={entry.playlistItemId}
                    className={`flex items-center gap-3 px-4 py-2.5 text-sm transition ${
                      willMove ? 'bg-rose-500/5' : 'hover:bg-zinc-900/80'
                    }`}
                  >
                    <span className="w-7 text-right text-xs text-zinc-500 tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <div className="relative w-20 aspect-video rounded-md overflow-hidden bg-zinc-800 shrink-0">
                      {entry.thumbnailUrl && (
                        <img
                          src={entry.thumbnailUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      )}
                      {entry.duration && (
                        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-[9px] font-medium text-white tabular-nums">
                          {formatDuration(entry.duration)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-zinc-100 truncate">{entry.title}</div>
                      <div className="text-xs text-zinc-500 mt-0.5">
                        Uploaded {formatShortDate(entry.videoPublishedAt)}
                      </div>
                    </div>
                    {willMove && (
                      <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-medium text-rose-300 shrink-0">
                        Will move
                      </span>
                    )}
                    {entry.privacyStatus && (
                      <div className="hidden sm:block shrink-0">
                        <PrivacyBadge status={entry.privacyStatus} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Playlist grid view
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Your Playlists</h2>
          <p className="text-xs text-zinc-400">
            Open any playlist to sort its videos by actual upload date.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefreshPlaylists}
            disabled={loadingPlaylists}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPlaylists ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 text-xs font-medium text-white transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Playlist
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-zinc-700 bg-zinc-900 p-4 space-y-3 animate-fade-in"
        >
          <div className="text-sm font-medium text-white">Create a new playlist</div>
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Playlist title"
              maxLength={150}
              className="sm:col-span-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-rose-500"
            />
            <select
              value={newPrivacy}
              onChange={(e) => setNewPrivacy(e.target.value as PrivacyStatus)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 focus:outline-none"
            >
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </div>
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Optional description"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newTitle.trim() || creating}
              className="rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              {creating ? 'Creating…' : 'Create Playlist'}
            </button>
          </div>
        </form>
      )}

      {loadingPlaylists && playlists.length === 0 ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading playlists…
        </div>
      ) : playlists.length === 0 ? (
        <div className="py-16 text-center rounded-xl border border-dashed border-zinc-800 text-sm text-zinc-500">
          No playlists yet. Click &ldquo;New Playlist&rdquo; to create one.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => void handleOpenPlaylist(pl.id)}
              className="group text-left rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-zinc-700 overflow-hidden transition cursor-pointer flex flex-col"
            >
              <div className="relative aspect-video bg-zinc-800 overflow-hidden">
                {pl.thumbnailUrl ? (
                  <img
                    src={pl.thumbnailUrl}
                    alt=""
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-600">
                    <ListVideo className="w-10 h-10" />
                  </div>
                )}
                <div className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums">
                  {pl.itemCount} videos
                </div>
              </div>
              <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-100 line-clamp-1 group-hover:text-white">
                    {pl.title}
                  </h3>
                  <PrivacyBadge status={pl.privacyStatus} />
                </div>
                {pl.description && (
                  <p className="text-xs text-zinc-500 line-clamp-2">{pl.description}</p>
                )}
                <div className="mt-auto pt-2 text-[11px] font-medium text-rose-400 group-hover:text-rose-300">
                  Open &amp; sort by date →
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
