import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Layers, PencilLine, Save, X } from 'lucide-react';
import type { VideoItem } from '../types';
import { formatShortDate } from '../lib/format';

interface BulkRenameDialogProps {
  open: boolean;
  videos: VideoItem[]; // already filtered to selected videos
  effectiveTitleById: Record<string, string>;
  gameNameById: Record<string, string>;
  batchMode: boolean;
  onApply: (renames: { video: VideoItem; newTitle: string }[]) => Promise<void>;
  onClose: () => void;
}

const TOKENS = [
  { token: '{index}', label: 'index', hint: '1, 2, 3…' },
  { token: '{game}', label: 'game', hint: 'Saved game name' },
  { token: '{date}', label: 'date', hint: 'YYYY-MM-DD' },
  { token: '{title}', label: 'title', hint: 'Current title' },
];

function formatDateIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function BulkRenameDialog({
  open,
  videos,
  effectiveTitleById,
  gameNameById,
  batchMode,
  onApply,
  onClose,
}: BulkRenameDialogProps) {
  const [pattern, setPattern] = useState('{game} #{index}');
  const [startAt, setStartAt] = useState(1);
  const [padDigits, setPadDigits] = useState(0); // 0 = none, 2 = 01, 3 = 001
  const [order, setOrder] = useState<'oldest' | 'newest'>('oldest');
  const [fallbackGame, setFallbackGame] = useState('');
  const [applying, setApplying] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    // Pre-fill fallback game from first selected video that has one
    const firstGame = videos.map((v) => gameNameById[v.id]).find(Boolean) || '';
    setFallbackGame(firstGame);
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !applying) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, applying, onClose]);

  const orderedVideos = useMemo(() => {
    return [...videos].sort((a, b) => {
      const ta = new Date(a.publishedAt).getTime();
      const tb = new Date(b.publishedAt).getTime();
      return order === 'oldest' ? ta - tb : tb - ta;
    });
  }, [videos, order]);

  const previewRows = useMemo(() => {
    return orderedVideos.map((video, i) => {
      const num = startAt + i;
      const numStr = padDigits > 0 ? String(num).padStart(padDigits, '0') : String(num);
      const game = (gameNameById[video.id] || fallbackGame).trim();
      const currentTitle = effectiveTitleById[video.id] ?? video.title;
      const dateStr = formatDateIso(video.publishedAt);

      const raw = pattern
        .replace(/\{index\}/gi, numStr)
        .replace(/\{game\}/gi, game)
        .replace(/\{date\}/gi, dateStr)
        .replace(/\{title\}/gi, currentTitle)
        .replace(/\s{2,}/g, ' ')
        .trim();

      const truncated = raw.length > 100;
      const finalTitle = truncated ? raw.slice(0, 100) : raw;

      return {
        video,
        numStr,
        currentTitle,
        newTitle: finalTitle,
        rawLength: raw.length,
        truncated,
      };
    });
  }, [orderedVideos, startAt, padDigits, pattern, gameNameById, fallbackGame, effectiveTitleById]);

  if (!open) return null;

  const insertToken = (tok: string) => {
    const el = inputRef.current;
    if (!el) {
      setPattern((p) => `${p}${tok}`);
      return;
    }
    const start = el.selectionStart ?? pattern.length;
    const end = el.selectionEnd ?? pattern.length;
    const next = pattern.slice(0, start) + tok + pattern.slice(end);
    setPattern(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + tok.length, start + tok.length);
    });
  };

  const usesGame = /\{game\}/i.test(pattern);
  const missingGameCount = usesGame
    ? orderedVideos.filter((v) => !(gameNameById[v.id] || fallbackGame).trim()).length
    : 0;
  const hasEmpty = previewRows.some((r) => !r.newTitle.trim());
  const truncatedCount = previewRows.filter((r) => r.truncated).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (applying || hasEmpty || previewRows.length === 0) return;
    setApplying(true);
    await onApply(
      previewRows.map((r) => ({
        video: r.video,
        newTitle: r.newTitle,
      }))
    );
    setApplying(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !applying) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl overflow-hidden animate-scale-in max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2">
            <PencilLine className="w-4 h-4 text-rose-400" />
            <span className="text-sm font-semibold text-white">
              Bulk Rename ({videos.length} video{videos.length === 1 ? '' : 's'})
            </span>
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Pattern input */}
          <div>
            <label htmlFor="bulk-pattern" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Title pattern
            </label>
            <input
              ref={inputRef}
              id="bulk-pattern"
              type="text"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="e.g. {game} #{index}"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500/50 transition font-mono"
            />
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[11px] text-zinc-500 mr-1">Insert:</span>
              {TOKENS.map((t) => (
                <button
                  key={t.token}
                  type="button"
                  onClick={() => insertToken(t.token)}
                  title={t.hint}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 hover:border-zinc-600 px-2 py-0.5 text-[11px] text-indigo-300 font-mono transition cursor-pointer"
                >
                  +{t.token}
                </button>
              ))}
            </div>
          </div>

          {/* Options row */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="start-at" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Start index at
              </label>
              <input
                id="start-at"
                type="number"
                value={startAt}
                onChange={(e) => setStartAt(parseInt(e.target.value, 10) || 1)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-rose-500 tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pad-digits" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Zero-padding
              </label>
              <select
                id="pad-digits"
                value={padDigits}
                onChange={(e) => setPadDigits(parseInt(e.target.value, 10))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 focus:outline-none"
              >
                <option value={0}>None (1, 2, 10)</option>
                <option value={2}>2 digits (01, 02, 10)</option>
                <option value={3}>3 digits (001, 002, 010)</option>
              </select>
            </div>

            <div>
              <span className="block text-[11px] font-medium text-zinc-400 mb-1">
                Numbering order (upload date)
              </span>
              <button
                type="button"
                onClick={() => setOrder((o) => (o === 'oldest' ? 'newest' : 'oldest'))}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs text-zinc-100 transition cursor-pointer"
              >
                {order === 'oldest' ? (
                  <>
                    <ArrowUpNarrowWide className="w-3.5 h-3.5 text-emerald-400" />
                    Oldest first (#1 = earliest)
                  </>
                ) : (
                  <>
                    <ArrowDownWideNarrow className="w-3.5 h-3.5 text-amber-400" />
                    Newest first (#1 = latest)
                  </>
                )}
              </button>
            </div>
          </div>

          {usesGame && (
            <div>
              <label htmlFor="fallback-game" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Fallback game name (used when a video doesn&apos;t have a saved game)
              </label>
              <input
                id="fallback-game"
                type="text"
                value={fallbackGame}
                onChange={(e) => setFallbackGame(e.target.value)}
                placeholder="e.g. Elden Ring"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              {missingGameCount > 0 && (
                <p className="text-[11px] text-amber-400 mt-1">
                  {missingGameCount} selected video{missingGameCount === 1 ? '' : 's'} have no game name set — fill in a fallback above or remove <code>{'{game}'}</code>.
                </p>
              )}
            </div>
          )}

          {/* Live Preview */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-zinc-300">Live preview</span>
              {truncatedCount > 0 && (
                <span className="text-[11px] text-amber-400">
                  {truncatedCount} title{truncatedCount === 1 ? '' : 's'} trimmed to 100 chars
                </span>
              )}
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 max-h-56 overflow-y-auto divide-y divide-zinc-800/80">
              {previewRows.map((row) => (
                <div key={row.video.id} className="px-3 py-2 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span className="truncate">
                      #{row.numStr} · {formatShortDate(row.video.publishedAt)} · {row.currentTitle}
                    </span>
                    <span className={`shrink-0 tabular-nums ${row.truncated ? 'text-amber-400' : ''}`}>
                      {row.newTitle.length}/100
                    </span>
                  </div>
                  <div className="text-zinc-100 font-medium truncate">
                    → {row.newTitle || <span className="text-rose-400 italic">empty title</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              disabled={applying}
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={applying || hasEmpty || previewRows.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-xl disabled:opacity-50 px-4 py-2 text-xs font-medium text-white transition cursor-pointer ${
                batchMode
                  ? 'bg-indigo-600 hover:bg-indigo-500'
                  : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {batchMode ? <Layers className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {applying
                ? 'Applying…'
                : batchMode
                  ? `Stage ${previewRows.length} Rename${previewRows.length === 1 ? '' : 's'}`
                  : `Rename ${previewRows.length} Video${previewRows.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
