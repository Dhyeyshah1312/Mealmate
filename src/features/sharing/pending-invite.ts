import { TOKEN_PATTERN } from './api';

/**
 * An invite token waiting for the user to sign in. Kept in localStorage (not sessionStorage) so
 * it survives a sign-in email link opening in a new tab; it expires after 24 hours and is removed
 * as soon as the invite is accepted, declined or found to be unusable.
 */
const KEY = 'mealmate.pendingInvite';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function savePendingInvite(token: string, now = Date.now()): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ token, at: now }));
  } catch {
    // Storage unavailable: the user can open the link again after signing in.
  }
}

export function loadPendingInvite(now = Date.now()): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const { token, at } = JSON.parse(raw) as { token?: unknown; at?: unknown };
    if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return clear();
    if (typeof at !== 'number' || now - at > MAX_AGE_MS || at > now + 60_000) return clear();
    return token;
  } catch {
    return clear();
  }
}

function clear(): null {
  clearPendingInvite();
  return null;
}

export function clearPendingInvite(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
