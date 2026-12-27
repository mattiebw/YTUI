import { useEffect, useRef, useState } from 'react';
import { Check, ListPlus, Loader2, Plus, Search, X } from 'lucide-react';
import type { PlaylistInfo, PrivacyStatus } from '../types';

interface PlaylistPopoverProps {
  videoId: string;
  playlists: PlaylistInfo[];
  /** Set of playlist IDs that currently contain this video */
  memberPlaylistIds: Set<string>;
  onTogglePlaylist: (playlistId: string, videoId: string, add: boolean) => Promise<void>;
  onCreatePlaylistAndAdd: (
    title: string,
    privacyStatus: PrivacyStatus,
    videoId: string
  ) => Promise<void>;
  onLoadPlaylistsIfNeeded: () => void;
}

export function PlaylistPopover({
  videoId,
  playlists,
  memberPlaylistIds,
  onTogglePlaylist,
  onCreatePlaylistAndAdd,
  onLoadPlaylistsIfNeeded,
}: PlaylistPopoverProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPrivacy, setNewPrivacy] = useState<PrivacyStatus>('unlisted');
  const [creating, setCreating] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    onLoadPlaylistsIfNeeded();
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onLoadPlaylistsIfNeeded]);

  const filtered = playlists.filter((p) =>
    p.title.toLowerCase().includes(filter.trim().toLowerCase())
  );

  const handleToggle = async (playlistId: string) => {
    setBusyId(playlistId);
    const isMember = memberPlaylistIds.has(playlistId);
    await onTogglePlaylist(playlistId, videoId, !isMember);
    setBusyId(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean || creating) return;
    setCreating(true);
    await onCreatePlaylistAndAdd(clean, newPrivacy, videoId);
    setNewTitle('');
    setShowNew(false);
    setCreating(false);
  };

  const count = memberPlaylistIds.size;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Add to playlist"
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
          count > 0
            ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
            : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-700 hover:text-white'
        }`}
      >
        <ListPlus className="w-3.5 h-3.5" />
        <span className="hidden md:inline">{count > 0 ? `${count}` : 'Playlist'}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 z-40 w-72 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl overflow-hidden animate-scale-in">
          <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800">
            <span className="text-xs font-semibold text-zinc-200">Save to playlist</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {playlists.length > 5 && (
            <div className="px-2.5 pt-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter playlists…"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-8 pr-2 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
                />
              </div>
            </div>
          )}

          <div className="max-h-56 overflow-y-auto py-1.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-zinc-500">
                No playlists found
              </div>
            ) : (
              filtered.map((pl) => {
                const checked = memberPlaylistIds.has(pl.id);
                const busy = busyId === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggle(pl.id)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-zinc-800/80 transition cursor-pointer disabled:opacity-60"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                        checked
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'border-zinc-600 bg-zinc-950'
                      }`}
                    >
                      {busy ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : checked ? (
                        <Check className="w-3 h-3" />
                      ) : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-zinc-100 truncate">{pl.title}</div>
                      <div className="text-[10px] text-zinc-500 capitalize">
                        {pl.privacyStatus} · {pl.itemCount} videos
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-zinc-800 p-2.5 bg-zinc-950/60">
            {!showNew ? (
              <button
                type="button"
                onClick={() => setShowNew(true)}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 hover:border-zinc-500 py-1.5 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create new playlist
              </button>
            ) : (
              <form onSubmit={handleCreate} className="space-y-2">
                <input
                  type="text"
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Playlist name"
                  maxLength={150}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                />
                <div className="flex items-center gap-1.5">
                  <select
                    value={newPrivacy}
                    onChange={(e) => setNewPrivacy(e.target.value as PrivacyStatus)}
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowNew(false)}
                    className="rounded-lg px-2 py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newTitle.trim() || creating}
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                  >
                    {creating ? '…' : 'Create'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
