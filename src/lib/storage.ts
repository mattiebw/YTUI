import type { StoredSession } from '../types';

const KEYS = {
  clientId: 'yt_stream_mgr_client_id',
  suppressedIds: 'yt_stream_mgr_feed_suppressed',
  remindBeforePublic: 'yt_stream_mgr_remind_public',
  dismissedApiNotice: 'yt_stream_mgr_dismissed_api_notice',
  session: 'yt_stream_mgr_oauth_session',
  batchMode: 'yt_stream_mgr_batch_mode',
  gameNames: 'yt_stream_mgr_game_names',
  gameHistory: 'yt_stream_mgr_game_history',
  advanceDirection: 'yt_stream_mgr_advance_dir',
};

export function getStoredClientId(): string {
  try {
    return localStorage.getItem(KEYS.clientId) || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '';
  } catch {
    return '';
  }
}

export function setStoredClientId(id: string): void {
  try {
    if (id.trim()) {
      localStorage.setItem(KEYS.clientId, id.trim());
    } else {
      localStorage.removeItem(KEYS.clientId);
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(KEYS.session);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.channel || !parsed?.expiresAt) return null;
    if (Date.now() > parsed.expiresAt - 30_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  try {
    localStorage.setItem(KEYS.session, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(KEYS.session);
  } catch {
    // ignore
  }
}

export function getBatchMode(): boolean {
  try {
    const raw = localStorage.getItem(KEYS.batchMode);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setBatchMode(val: boolean): void {
  try {
    localStorage.setItem(KEYS.batchMode, String(val));
  } catch {
    // ignore
  }
}

export function getSuppressedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(KEYS.suppressedIds);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function saveSuppressedSet(set: Set<string>): void {
  try {
    localStorage.setItem(KEYS.suppressedIds, JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

export function getRemindBeforePublic(): boolean {
  try {
    const raw = localStorage.getItem(KEYS.remindBeforePublic);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setRemindBeforePublic(val: boolean): void {
  try {
    localStorage.setItem(KEYS.remindBeforePublic, String(val));
  } catch {
    // ignore
  }
}

export function getDismissedApiNotice(): boolean {
  try {
    return localStorage.getItem(KEYS.dismissedApiNotice) === 'true';
  } catch {
    return false;
  }
}

export function setDismissedApiNotice(val: boolean): void {
  try {
    localStorage.setItem(KEYS.dismissedApiNotice, String(val));
  } catch {
    // ignore
  }
}

export function getStoredGameNames(): Record<string, string> {
  try {
    const raw = localStorage.getItem(KEYS.gameNames);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStoredGameNames(map: Record<string, string>): void {
  try {
    localStorage.setItem(KEYS.gameNames, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getStoredGameHistory(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.gameHistory);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function addGameToHistory(name: string): string[] {
  const clean = name.trim();
  const existing = getStoredGameHistory();
  if (!clean) return existing;
  const next = [
    clean,
    ...existing.filter((g) => g.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 60);
  try {
    localStorage.setItem(KEYS.gameHistory, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getAdvanceDirection(): 'down' | 'up' {
  try {
    const raw = localStorage.getItem(KEYS.advanceDirection);
    return raw === 'up' ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

export function setAdvanceDirection(dir: 'down' | 'up'): void {
  try {
    localStorage.setItem(KEYS.advanceDirection, dir);
  } catch {
    // ignore
  }
}
