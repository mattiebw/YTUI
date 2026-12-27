import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import type { VideoItem } from '../types';
import { formatDuration, formatShortDate } from '../lib/format';

interface ConfirmDeleteDialogProps {
  video: VideoItem | null;
  isDemo: boolean;
  onConfirm: (video: VideoItem) => Promise<boolean>;
  onCancel: () => void;
}

export function ConfirmDeleteDialog({
  video,
  isDemo,
  onConfirm,
  onCancel,
}: ConfirmDeleteDialogProps) {
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!video) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [video, deleting, onCancel]);

  if (!video) return null;

  const handleConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    const ok = await onConfirm(video);
    setDeleting(false);
    if (ok) onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-zinc-900 shadow-2xl overflow-hidden animate-scale-in">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800">
          <div className="flex items-center gap-2 text-rose-400">
            <AlertTriangle className="w-4 h-4" />
            <span className="text-sm font-semibold text-white">Delete video?</span>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex gap-3 items-center rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
            <div className="relative w-24 aspect-video rounded-md overflow-hidden bg-zinc-800 shrink-0">
              {video.thumbnailUrl && (
                <img
                  src={video.thumbnailUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              )}
              <span className="absolute bottom-0.5 right-0.5 rounded bg-black/85 px-1 text-[9px] font-medium text-white tabular-nums">
                {formatDuration(video.duration)}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-zinc-100 line-clamp-2">{video.title}</div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Uploaded {formatShortDate(video.publishedAt)}
              </div>
            </div>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            {isDemo ? (
              <>
                This will remove the video from the current <span className="text-zinc-200">demo list</span> (no real YouTube videos are affected).
              </>
            ) : (
              <>
                This will <span className="text-rose-300 font-semibold">permanently delete</span> this video from your YouTube channel, including its views, comments, and watch history. This action cannot be undone.
              </>
            )}
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              disabled={deleting}
              onClick={onCancel}
              className="rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 px-4 py-2 text-xs font-medium text-white transition cursor-pointer"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
