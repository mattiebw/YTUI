import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BellOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  EyeOff,
  Gamepad2,
  Globe,
  Layers,
  Lock,
  Save,
  X,
} from 'lucide-react';
import type { PendingVideoPatch, PrivacyStatus, VideoItem } from '../types';
import { formatDateTime, formatDuration, getStudioEditUrl } from '../lib/format';
import { filterGameSuggestions } from '../lib/games';

interface QuickEditDialogProps {
  video: VideoItem | null;
  pendingPatch?: PendingVideoPatch;
  currentIndex: number;
  totalCount: number;
  isSuppressed: boolean;
  gameName: string;
  gameHistory: string[];
  batchMode: boolean;
  advanceDirection: 'down' | 'up';
  onToggleAdvanceDirection: () => void;
  onToggleSuppressed: (videoId: string) => void;
  onSave: (
    video: VideoItem,
    patch: {
      title: string;
      description: string;
      privacyStatus: PrivacyStatus;
      categoryId: string;
      tags?: string[];
      gameName?: string;
    }
  ) => Promise<boolean>;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  remindBeforePublic: boolean;
}

const PRIVACY_OPTIONS: { value: PrivacyStatus; label: string; icon: typeof Globe; activeClass: string }[] = [
  {
    value: 'private',
    label: 'Private',
    icon: Lock,
    activeClass: 'border-zinc-400 bg-zinc-700/60 text-white',
  },
  {
    value: 'unlisted',
    label: 'Unlisted',
    icon: EyeOff,
    activeClass: 'border-amber-500 bg-amber-500/20 text-amber-200',
  },
  {
    value: 'public',
    label: 'Public',
    icon: Globe,
    activeClass: 'border-emerald-500 bg-emerald-500/20 text-emerald-200',
  },
];

export function QuickEditDialog({
  video,
  pendingPatch,
  currentIndex,
  totalCount,
  isSuppressed,
  gameName: initialGameName,
  gameHistory,
  batchMode,
  advanceDirection,
  onToggleAdvanceDirection,
  onToggleSuppressed,
  onSave,
  onClose,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  remindBeforePublic,
}: QuickEditDialogProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<PrivacyStatus>('unlisted');
  const [categoryId, setCategoryId] = useState('22');
  const [gameName, setGameName] = useState('');
  const [addGameAsTag, setAddGameAsTag] = useState(true);
  const [showGameMenu, setShowGameMenu] = useState(false);
  const [copiedGame, setCopiedGame] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);

  const [showDescription, setShowDescription] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const gameBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!video) return;
    setTitle(pendingPatch?.title ?? video.title);
    setDescription(pendingPatch?.description ?? video.description);
    setPrivacy(pendingPatch?.privacyStatus ?? video.privacyStatus);
    setCategoryId(pendingPatch?.categoryId ?? video.categoryId ?? '22');
    setGameName(pendingPatch?.gameName ?? initialGameName ?? '');
    setShowGameMenu(false);
    setShowDescription(false);
    setActiveSuggestionIdx(0);
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 30);
    return () => clearTimeout(timer);
  }, [video?.id]);

  useEffect(() => {
    if (!video) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showGameMenu) {
          e.preventDefault();
          setShowGameMenu(false);
        } else {
          e.preventDefault();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [video, showGameMenu, onClose]);

  useEffect(() => {
    if (!showGameMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (gameBoxRef.current && !gameBoxRef.current.contains(e.target as Node)) {
        setShowGameMenu(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [showGameMenu]);

  const suggestions = useMemo(
    () => filterGameSuggestions(gameName, gameHistory),
    [gameName, gameHistory]
  );

  if (!video) return null;

  const baseTitle = pendingPatch?.title ?? video.title;
  const baseDesc = pendingPatch?.description ?? video.description;
  const basePriv = pendingPatch?.privacyStatus ?? video.privacyStatus;
  const baseCat = pendingPatch?.categoryId ?? video.categoryId ?? '22';
  const baseGame = pendingPatch?.gameName ?? initialGameName ?? '';

  const isDirty =
    title.trim() !== baseTitle ||
    description !== baseDesc ||
    privacy !== basePriv ||
    categoryId !== baseCat ||
    gameName.trim() !== baseGame;

  const switchingToPublicUnchecked =
    remindBeforePublic &&
    privacy === 'public' &&
    video.privacyStatus !== 'public' &&
    !isSuppressed;

  const handleSelectGame = (selected: string) => {
    setGameName(selected);
    setCategoryId('20'); // Automatically switch category to Gaming
    setShowGameMenu(false);
    setActiveSuggestionIdx(0);
  };

  const handleGameInputChange = (val: string) => {
    setGameName(val);
    setActiveSuggestionIdx(0);
    setShowGameMenu(true);
    if (val.trim()) {
      setCategoryId('20'); // Auto-set category to Gaming as soon as a game is entered
    }
  };

  const handleCopyGame = async () => {
    const clean = gameName.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedGame(true);
      setTimeout(() => setCopiedGame(false), 1500);
    } catch {
      // ignore
    }
  };

  const canAdvance = advanceDirection === 'up' ? hasPrev : hasNext;
  const doAdvance = () => {
    if (advanceDirection === 'up') onPrev();
    else onNext();
  };

  const handleSave = async (advanceAfter: boolean) => {
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    if (!isDirty && advanceAfter && canAdvance) {
      doAdvance();
      return;
    }

    const cleanGame = gameName.trim();
    let nextTags = pendingPatch?.tags ?? video.tags;
    if (cleanGame && addGameAsTag) {
      const existing = nextTags ? [...nextTags] : [];
      if (!existing.some((t) => t.toLowerCase() === cleanGame.toLowerCase())) {
        nextTags = [...existing, cleanGame];
      }
    }

    setSaving(true);
    const ok = await onSave(video, {
      title: cleanTitle,
      description,
      privacyStatus: privacy,
      categoryId: cleanGame ? '20' : categoryId,
      tags: nextTags,
      gameName: cleanGame,
    });
    setSaving(false);
    if (ok) {
      if (advanceAfter && canAdvance) {
        doAdvance();
      } else {
        onClose();
      }
    }
  };

  const isGaming = categoryId === '20';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl overflow-hidden animate-scale-in max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-semibold text-white">Quick Edit</span>
            <span className="text-xs text-zinc-500">
              {currentIndex + 1} / {totalCount}
            </span>
            {batchMode && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                <Layers className="w-2.5 h-2.5" />
                Batch Mode
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              disabled={!hasPrev || saving}
              title="Previous video"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext || saving}
              title="Next video"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 ml-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave(false);
          }}
          className="p-5 space-y-4 overflow-y-auto"
        >
          {/* Video preview strip */}
          <div className="flex gap-3.5 items-center">
            <div className="relative w-28 aspect-video rounded-lg overflow-hidden bg-zinc-800 shrink-0 border border-zinc-800">
              {video.thumbnailUrl && (
                <img
                  src={video.thumbnailUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              )}
              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[10px] font-medium text-white tabular-nums">
                {formatDuration(video.duration)}
              </span>
            </div>
            <div className="min-w-0 text-xs text-zinc-400 space-y-1">
              <div className="text-zinc-200 font-medium truncate">{video.id}</div>
              <div>Uploaded {formatDateTime(video.publishedAt)}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {video.isLiveStream && (
                  <span className="inline-block rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 px-1.5 py-0.5 text-[10px] font-medium">
                    {video.liveBroadcastContent === 'upcoming' ? 'Upcoming Stream' : 'Live Stream Archive'}
                  </span>
                )}
                {isGaming && (
                  <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 px-1.5 py-0.5 text-[10px] font-medium">
                    <Gamepad2 className="w-2.5 h-2.5" />
                    Category: Gaming (20)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Title input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="quick-title" className="text-xs font-medium text-zinc-300">
                Video title
              </label>
              <span
                className={`text-[11px] tabular-nums ${
                  title.length > 95 ? 'text-amber-400' : 'text-zinc-500'
                }`}
              >
                {title.length} / 100
              </span>
            </div>
            <input
              ref={inputRef}
              id="quick-title"
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSave(true);
                }
              }}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500/50 transition"
              placeholder="Enter new video title"
            />
          </div>

          {/* Game Name autocomplete + auto Gaming category */}
          <div ref={gameBoxRef} className="relative">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="game-name" className="text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5">
                <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
                Game name
              </label>
              <span className="text-[11px] text-zinc-500">
                Auto-sets category to <span className="text-indigo-300">Gaming</span>
              </span>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  id="game-name"
                  type="text"
                  value={gameName}
                  onFocus={() => setShowGameMenu(true)}
                  onChange={(e) => handleGameInputChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (showGameMenu && suggestions.length > 0) {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveSuggestionIdx((i) => (i + 1) % suggestions.length);
                        return;
                      }
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveSuggestionIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                        return;
                      }
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSelectGame(suggestions[activeSuggestionIdx] || gameName);
                        return;
                      }
                    }
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSave(true);
                    }
                  }}
                  placeholder="Start typing a game (e.g. Elden Ring, Minecraft)…"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40 transition"
                />
                {showGameMenu && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 z-30 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl overflow-hidden max-h-48 overflow-y-auto">
                    {suggestions.map((sug, idx) => (
                      <button
                        key={sug}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectGame(sug);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition cursor-pointer ${
                          idx === activeSuggestionIdx
                            ? 'bg-indigo-600/30 text-white'
                            : 'text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        <span>{sug}</span>
                        {gameHistory.some((h) => h.toLowerCase() === sug.toLowerCase()) && (
                          <span className="text-[10px] text-zinc-500">recent</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {gameName.trim() && (
                <button
                  type="button"
                  onClick={() => void handleCopyGame()}
                  title="Copy game name to paste in YouTube Studio"
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-2 text-xs text-zinc-200 transition cursor-pointer shrink-0"
                >
                  {copiedGame ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
              <span>
                API sets <span className="text-zinc-300">Category → Gaming</span>. Studio&apos;s Game Title entity isn&apos;t in the public API — copy to paste in Studio.
              </span>
              {gameName.trim() && (
                <label className="inline-flex items-center gap-1.5 text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addGameAsTag}
                    onChange={(e) => setAddGameAsTag(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-950 accent-indigo-500"
                  />
                  Also add as tag
                </label>
              )}
            </div>
          </div>

          {/* Privacy selector */}
          <div>
            <div className="text-xs font-medium text-zinc-300 mb-1.5">Privacy</div>
            <div className="grid grid-cols-3 gap-2">
              {PRIVACY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = privacy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPrivacy(opt.value)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium transition cursor-pointer ${
                      active
                        ? opt.activeClass
                        : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subscription feed suppression helper */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 space-y-2">
            <div className="flex items-start gap-2.5">
              <BellOff
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  isSuppressed ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <div>
                <div className="text-xs font-medium text-zinc-200">
                  Publish to subscriptions feed
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                  YouTube&apos;s API cannot uncheck this on existing videos. Open Studio to disable it, then mark it done here.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <a
                href={getStudioEditUrl(video.id)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-100 transition"
              >
                Open in YouTube Studio
                <ExternalLink className="w-3 h-3" />
              </a>

              <button
                type="button"
                onClick={() => onToggleSuppressed(video.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  isSuppressed
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {isSuppressed ? 'Marked suppressed' : 'Mark as suppressed'}
              </button>
            </div>
          </div>

          {switchingToPublicUnchecked && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                You haven&apos;t marked this video as suppressed in YouTube Studio yet. Making it Public may notify subscribers.
              </span>
            </div>
          )}

          {/* Optional description */}
          <div>
            <button
              type="button"
              onClick={() => setShowDescription((v) => !v)}
              className="text-xs text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
            >
              {showDescription ? 'Hide description' : '+ Edit description'}
            </button>
            {showDescription && (
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500/50 transition resize-y"
                placeholder="Video description..."
              />
            )}
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800">
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-zinc-500">
              <kbd className="rounded bg-zinc-800 border border-zinc-700 px-1.5 py-0.5 text-zinc-300">Enter</kbd>
              <span>{batchMode ? 'Stage' : 'Save'}</span>
              <kbd className="rounded bg-zinc-800 border border-zinc-700 px-1.5 py-0.5 text-zinc-300 ml-1">Ctrl+Enter</kbd>
              <span>{advanceDirection === 'up' ? '& Above' : '& Below'}</span>
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <div className="inline-flex items-center rounded-xl border border-zinc-700 bg-zinc-800 overflow-hidden">
                <button
                  type="button"
                  onClick={onToggleAdvanceDirection}
                  title={
                    advanceDirection === 'up'
                      ? 'Currently advances to the video above — click to switch to below'
                      : 'Currently advances to the video below — click to switch to above'
                  }
                  className="px-2 py-2 text-zinc-300 hover:text-white hover:bg-zinc-700 border-r border-zinc-700 transition cursor-pointer"
                >
                  {advanceDirection === 'up' ? (
                    <ArrowUp className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={!title.trim() || saving || !canAdvance}
                  onClick={() => void handleSave(true)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  {batchMode ? 'Stage & Next' : 'Save & Next'}
                </button>
              </div>
              <button
                type="submit"
                disabled={!title.trim() || saving}
                className={`inline-flex items-center gap-1.5 rounded-xl disabled:opacity-50 px-4 py-2 text-xs font-medium text-white transition cursor-pointer ${
                  batchMode
                    ? 'bg-indigo-600 hover:bg-indigo-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {batchMode ? <Layers className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                {saving ? 'Saving…' : batchMode ? 'Stage Change' : 'Save Now'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
