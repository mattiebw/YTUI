import type { PlaylistEntry, SortDirection } from '../types';

export interface ReorderMove {
  entry: PlaylistEntry;
  targetPosition: number;
}

/**
 * Computes the sorted list of playlist entries by video upload/publish date.
 */
export function sortEntriesByDate(
  entries: PlaylistEntry[],
  direction: SortDirection
): PlaylistEntry[] {
  return [...entries].sort((a, b) => {
    const ta = new Date(a.videoPublishedAt || a.addedToPlaylistAt || 0).getTime();
    const tb = new Date(b.videoPublishedAt || b.addedToPlaylistAt || 0).getTime();
    if (ta === tb) return a.title.localeCompare(b.title);
    return direction === 'newest' ? tb - ta : ta - tb;
  });
}

/**
 * Computes the minimal set of `playlistItems.update` moves needed to transform
 * `currentEntries` into `targetEntries` order.
 *
 * Uses Longest Increasing Subsequence (LIS) on target indices so items already
 * in correct relative order stay put — minimizing YouTube Data API quota cost
 * (50 units per `playlistItems.update` call).
 */
export function computeMinimalMoves(
  currentEntries: PlaylistEntry[],
  targetEntries: PlaylistEntry[]
): ReorderMove[] {
  if (currentEntries.length <= 1) return [];

  const targetIndexById = new Map<string, number>();
  targetEntries.forEach((e, idx) => {
    targetIndexById.set(e.playlistItemId, idx);
  });

  // Sequence of target indices corresponding to current order
  const seq = currentEntries.map((e) => targetIndexById.get(e.playlistItemId) ?? 0);

  // Patience sorting LIS to keep the largest stationary subsequence
  const tails: number[] = []; // indices in seq
  const prev = new Array<number>(seq.length).fill(-1);

  for (let i = 0; i < seq.length; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (seq[tails[mid]] < seq[i]) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }

  const keepIds = new Set<string>();
  let k = tails.length > 0 ? tails[tails.length - 1] : -1;
  while (k !== -1) {
    keepIds.add(currentEntries[k].playlistItemId);
    k = prev[k];
  }

  // Every entry NOT in the LIS gets moved to its exact index in targetEntries
  // Applying moves in ascending targetPosition order guarantees the final array
  // matches targetEntries exactly!
  const moves: ReorderMove[] = [];
  for (let i = 0; i < targetEntries.length; i++) {
    const entry = targetEntries[i];
    if (!keepIds.has(entry.playlistItemId)) {
      moves.push({ entry, targetPosition: i });
    }
  }
  return moves;
}

export function isAlreadySorted(
  currentEntries: PlaylistEntry[],
  targetEntries: PlaylistEntry[]
): boolean {
  if (currentEntries.length !== targetEntries.length) return false;
  for (let i = 0; i < currentEntries.length; i++) {
    if (currentEntries[i].playlistItemId !== targetEntries[i].playlistItemId) {
      return false;
    }
  }
  return true;
}
