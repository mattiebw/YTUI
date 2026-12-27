import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff,
  ExternalLink,
  Gamepad2,
  ListPlus,
  Loader2,
  PencilLine,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { PlaylistInfo, PrivacyStatus } from '../types';
import { filterGameSuggestions } from '../lib/games';

interface BulkActionBarProps {
  selectedCount: number;
  batchMode: boolean;
  playlists: PlaylistInfo[];
  gameHistory: string[];
  onClearSelection: () => void;
  onBulkPrivacy: (privacy: PrivacyStatus) => Promise<void>;
  onBulkGame: (gameName: string, addAsTag: boolean) => Promise<void>;
  onBulkAddToPlaylist: (playlistId: string) => Promise<void>;
  onBulkCreatePlaylistAndAdd: (title: string, privacy: PrivacyStatus) => Promise<void>;
  onBulkSuppressed: (suppressed: boolean) => void;
  onOpenBulkRename: () => void;
  onOpenSelectedInStudio: () => void;
  onLoadPlaylistsIfNeeded: () => void;
}

export function BulkActionBar({
  selectedCount,
  batchMode,
  playlists,
  gameHistory,
  onClearSelection,
  onBulkPrivacy,
  onBulkGame,
  onBulkAddToPlaylist,
  onBulkCreatePlaylistAndAdd,
  onBulkSuppressed,
  onOpenBulkRename,
  onOpenSelectedInStudio,
  onLoadPlaylistsIfNeeded,
}: BulkActionBarProps) {
  const [openMenu, setOpenMenu] = useState<'game' | 'playlist' | null>(null);
  const [busy, setBusy] = useState(false);

  // Game popover state
  const [gameInput, setGameInput] = useState('');
  const [addAsTag, setAddAsTag] = useState(true);
  const [activeSugIdx, setActiveSugIdx] = useState(0);

  // Playlist popover state
  const [plFilter, setPlFilter] = useState('');
  const [showNewPl, setShowNewPl] = useState(false);
  const [newPlTitle, setNewPlTitle] = useState('');
  const [newPlPrivacy, setNewPlPrivacy] = useState<PrivacyStatus>('unlisted');

  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    if (openMenu === 'playlist') {
      onLoadPlaylistsIfNeeded();
      setPlFilter('');
    }
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu, onLoadPlaylistsIfNeeded]);

  const suggestions = useMemo(
    () => filterGameSuggestions(gameInput, gameHistory),
    [gameInput, gameHistory]
  );

  const filteredPlaylists = useMemo(() => {
    const q = plFilter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((p) => p.title.toLowerCase().includes(q));
  }, [playlists, plFilter]);

  const handleApplyGame = async (name: string) => {
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true);
    await onBulkGame(clean, addAsTag);
    setBusy(false);
    setGameInput('');
    setOpenMenu(null);
  };

  const handleAddPl = async (playlistId: string) => {
    if (busy) return;
    setBusy(true);
    await onBulkAddToPlaylist(playlistId);
    setBusy(false);
    setOpenMenu(null);
  };

  const handleCreatePl = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPlTitle.trim();
    if (!clean || busy) return;
    setBusy(true);
    await onBulkCreatePlaylistAndAdd(clean, newPlPrivacy);
    setNewPlTitle('');
    setShowNewPl(false);
    setBusy(false);
    setOpenMenu(null);
  };

  return (
    <div
      ref={barRef}
      className="sticky top-[60px] z-20 rounded-xl border border-rose-500/35 bg-zinc-900/95 backdrop-blur-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xl animate-fade-in"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex items-center rounded-lg bg-rose-500/20 border border-rose-500/35 px-2.5 py-1 text-xs font-semibold text-rose-200 tabular-nums">
          {selectedCount} selected
        </span>
        {batchMode && (
          <span className="hidden xl:inline text-[11px] text-zinc-400">
            Edits stage into Batch Mode
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 mr-1" />}

        {/* Bulk Rename Pattern */}
        <button
          type="button"
          disabled={busy}
          onClick={onOpenBulkRename}
          title="Rename selected videos using a pattern with upload-date numbering"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-rose-600/25 hover:border-rose-500/50 px-2.5 py-1.5 text-xs font-medium text-zinc-100 hover:text-rose-200 transition cursor-pointer disabled:opacity-50"
        >
          <PencilLine className="w-3.5 h-3.5 text-rose-400" />
          Rename
        </button>

        {/* Bulk Privacy */}
        <select
          value=""
          disabled={busy}
          onChange={async (e) => {
            const val = e.target.value as PrivacyStatus | '';
            if (!val) return;
            setBusy(true);
            await onBulkPrivacy(val);
            setBusy(false);
          }}
          aria-label="Bulk privacy change"
          className="rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-100 focus:outline-none cursor-pointer disabled:opacity-50"
        >
          <option value="" disabled>
            Set Privacy…
          </option>
          <option value="public">Public</option>
          <option value="unlisted">Unlisted</option>
          <option value="private">Private</option>
        </select>

        {/* Bulk Game Name */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpenMenu((m) => (m === 'game' ? null : 'game'))}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-50 ${
              openMenu === 'game'
                ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                : 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
            Set Game
          </button>

          {openMenu === 'game' && (
            <div className="absolute right-0 mt-1.5 z-40 w-72 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl p-3 space-y-2.5 animate-scale-in">
              <div className="text-xs font-semibold text-zinc-200">
                Set game for {selectedCount} video{selectedCount === 1 ? '' : 's'}
              </div>
              <p className="text-[11px] text-zinc-500 leading-snug">
                Auto-sets category to <span className="text-indigo-300">Gaming (20)</span> via API and saves game name locally.
              </p>
              <input
                type="text"
                autoFocus
                value={gameInput}
                onChange={(e) => {
                  setGameInput(e.target.value);
                  setActiveSugIdx(0);
                }}
                onKeyDown={(e) => {
                  if (suggestions.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveSugIdx((i) => (i + 1) % suggestions.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveSugIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleApplyGame(suggestions[activeSugIdx] || gameInput);
                    }
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleApplyGame(gameInput);
                  }
                }}
                placeholder="Type a game name…"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              {suggestions.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/60 divide-y divide-zinc-800/70">
                  {suggestions.map((sug, idx) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => void handleApplyGame(sug)}
                      className={`w-full text-left px-2.5 py-1.5 text-xs transition cursor-pointer ${
                        idx === activeSugIdx
                          ? 'bg-indigo-600/30 text-white'
                          : 'text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addAsTag}
                    onChange={(e) => setAddAsTag(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-950 accent-indigo-500"
                  />
                  Add as tag
                </label>
                <button
                  type="button"
                  disabled={!gameInput.trim() || busy}
                  onClick={() => void handleApplyGame(gameInput)}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bulk Add to Playlist (with search box) */}
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpenMenu((m) => (m === 'playlist' ? null : 'playlist'))}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-50 ${
              openMenu === 'playlist'
                ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                : 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
            }`}
          >
            <ListPlus className="w-3.5 h-3.5" />
            Playlist
          </button>

          {openMenu === 'playlist' && (
            <div className="absolute right-0 mt-1.5 z-40 w-72 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl overflow-hidden animate-scale-in">
              <div className="px-3 py-2 border-b border-zinc-800 text-xs font-semibold text-zinc-200">
                Add {selectedCount} video{selectedCount === 1 ? '' : 's'} to playlist
              </div>

              {/* Search box */}
              <div className="px-2.5 pt-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    value={plFilter}
                    onChange={(e) => setPlFilter(e.target.value)}
                    placeholder="Search playlists…"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-8 pr-7 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
                  />
                  {plFilter && (
                    <button
                      type="button"
                      onClick={() => setPlFilter('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-52 overflow-y-auto py-1">
                {filteredPlaylists.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-zinc-500">
                    {playlists.length === 0 ? 'No playlists yet' : 'No matching playlists'}
                  </div>
                ) : (
                  filteredPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => void handleAddPl(pl.id)}
                      className="w-full text-left px-3 py-2 hover:bg-zinc-800 transition cursor-pointer"
                    >
                      <div className="text-xs text-zinc-100 truncate">{pl.title}</div>
                      <div className="text-[10px] text-zinc-500 capitalize">
                        {pl.privacyStatus} · {pl.itemCount} videos
                      </div>
                    </button>
                  ))
                )}
              </div>
              <div className="border-t border-zinc-800 p-2.5 bg-zinc-950/60">
                {!showNewPl ? (
                  <button
                    type="button"
                    onClick={() => setShowNewPl(true)}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 hover:border-zinc-500 py-1.5 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New playlist &amp; add all
                  </button>
                ) : (
                  <form onSubmit={handleCreatePl} className="space-y-2">
                    <input
                      type="text"
                      autoFocus
                      value={newPlTitle}
                      onChange={(e) => setNewPlTitle(e.target.value)}
                      placeholder="Playlist name"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        value={newPlPrivacy}
                        onChange={(e) => setNewPlPrivacy(e.target.value as PrivacyStatus)}
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 focus:outline-none"
                      >
                        <option value="unlisted">Unlisted</option>
                        <option value="private">Private</option>
                        <option value="public">Public</option>
                      </select>
                      <button
                        type="submit"
                        disabled={!newPlTitle.trim() || busy}
                        className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                      >
                        Create
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Open all selected in YouTube Studio */}
        <button
          type="button"
          disabled={busy}
          onClick={onOpenSelectedInStudio}
          title={`Open all ${selectedCount} selected videos in YouTube Studio (1 tab each)`}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Open in Studio</span>
        </button>

        {/* Bulk Feed Suppressed */}
        <button
          type="button"
          disabled={busy}
          onClick={() => onBulkSuppressed(true)}
          title="Mark selected videos as feed-suppressed (local tracker)"
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-emerald-600/20 hover:border-emerald-500/40 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-emerald-300 transition cursor-pointer"
        >
          <BellOff className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Mark Suppressed</span>
        </button>

        {/* Clear Selection */}
        <button
          type="button"
          onClick={onClearSelection}
          title="Clear selection"
          className="inline-flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 p-1.5 text-zinc-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
