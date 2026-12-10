import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { cookUrl, inviteState, inviteUrl, tokenFromHash, type Invite } from './api';
import { formatInTimeZone, minutesUntil, pinError } from './format';
import { clearPendingInvite, loadPendingInvite, savePendingInvite } from './pending-invite';
import { changedAreas, invalidateAreas, type SyncRow } from './useHouseholdRealtime';

const TOKEN = 'abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1234';

describe('links and tokens', () => {
  it('puts tokens in the URL fragment, never the path or query', () => {
    expect(TOKEN).toHaveLength(43);
    expect(inviteUrl(TOKEN, 'https://app.example')).toBe(`https://app.example/invite#${TOKEN}`);
    expect(cookUrl(TOKEN, 'https://app.example')).toBe(`https://app.example/cook#${TOKEN}`);
  });

  it('accepts only well-formed tokens from the hash', () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(TOKEN)).toBe(TOKEN);
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash('#short')).toBeNull();
    expect(tokenFromHash(`#${TOKEN}x`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN.slice(0, 42)}=`)).toBeNull();
    expect(tokenFromHash('#access_token=abc&type=magiclink')).toBeNull();
  });
});

describe('inviteState', () => {
  const base: Invite = {
    id: 'i',
    role: 'member',
    created_at: '2026-12-09T00:00:00Z',
    expires_at: '2026-12-16T00:00:00Z',
    max_uses: 1,
    use_count: 0,
    last_used_at: null,
    revoked_at: null,
  };
  const now = new Date('2026-12-10T00:00:00Z');
  it('classifies open, used, expired and revoked invites', () => {
    expect(inviteState(base, now)).toBe('open');
    expect(inviteState({ ...base, use_count: 1 }, now)).toBe('used');
    expect(inviteState({ ...base, expires_at: '2026-12-09T12:00:00Z' }, now)).toBe('expired');
    expect(inviteState({ ...base, revoked_at: '2026-12-09T12:00:00Z' }, now)).toBe('revoked');
    expect(inviteState({ ...base, max_uses: 3, use_count: 2 }, now)).toBe('open');
  });
});

describe('pending invite storage', () => {
  afterEach(() => clearPendingInvite());

  it('keeps a valid token for 24 hours, then forgets it', () => {
    savePendingInvite(TOKEN, 1_000_000);
    expect(loadPendingInvite(1_000_000 + 60_000)).toBe(TOKEN);
    expect(loadPendingInvite(1_000_000 + 25 * 3_600_000)).toBeNull();
    // Expired entries are removed, not just ignored.
    expect(window.localStorage.getItem('mealmate.pendingInvite')).toBeNull();
  });

  it('ignores and removes malformed entries', () => {
    window.localStorage.setItem('mealmate.pendingInvite', '{"token":"x","at":1}');
    expect(loadPendingInvite()).toBeNull();
    window.localStorage.setItem('mealmate.pendingInvite', 'not json');
    expect(loadPendingInvite()).toBeNull();
    expect(window.localStorage.getItem('mealmate.pendingInvite')).toBeNull();
  });
});

describe('format helpers', () => {
  it('validates PINs: empty means none, otherwise 4–8 digits', () => {
    expect(pinError('')).toBeNull();
    expect(pinError('1234')).toBeNull();
    expect(pinError('12345678')).toBeNull();
    expect(pinError('123')).toBe('Use 4 to 8 digits');
    expect(pinError('123456789')).toBe('Use 4 to 8 digits');
    expect(pinError('12a4')).toBe('Use 4 to 8 digits');
  });

  it('counts whole minutes until a time, never negative', () => {
    const now = Date.parse('2026-12-09T10:00:00Z');
    expect(minutesUntil('2026-12-09T10:15:00Z', now)).toBe(15);
    expect(minutesUntil('2026-12-09T10:00:30Z', now)).toBe(1);
    expect(minutesUntil('2026-12-09T09:00:00Z', now)).toBe(0);
  });

  it('formats in the household timezone', () => {
    expect(formatInTimeZone('2026-12-16T04:30:00Z', 'Asia/Kolkata', false)).toBe('16 Dec 2026');
    expect(formatInTimeZone('2026-12-15T20:00:00Z', 'Asia/Kolkata', false)).toBe('16 Dec 2026');
  });
});

describe('realtime change signal', () => {
  const row = (over: Partial<SyncRow> = {}): SyncRow => ({
    household_id: 'h',
    plans_rev: 1,
    catalogue_rev: 1,
    members_rev: 1,
    settings_rev: 1,
    sharing_rev: 1,
    stock_rev: 1,
    shopping_rev: 1,
    history_rev: 1,
    ...over,
  });

  it('reports exactly the areas whose revision changed', () => {
    expect(changedAreas(row(), row({ plans_rev: 2 }))).toEqual(['plans']);
    expect(changedAreas(row(), row({ members_rev: '9', sharing_rev: 5 }))).toEqual([
      'members',
      'sharing',
    ]);
    expect(changedAreas(row(), row())).toEqual([]);
    // Bigints may arrive as strings; equal values are not a change.
    expect(changedAreas(row({ plans_rev: '7' }), row({ plans_rev: 7 }))).toEqual([]);
  });

  it('treats the first event as "everything may have changed"', () => {
    expect(changedAreas(null, row())).toEqual([
      'plans',
      'catalogue',
      'members',
      'settings',
      'sharing',
      'stock',
      'shopping',
      'history',
    ]);
  });

  it('cooking history (M8) is its own area; meal rules refresh with settings', async () => {
    expect(changedAreas(row(), row({ history_rev: 4 }))).toEqual(['history']);
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    await invalidateAreas(qc, 'h1', 'u1', ['history']);
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toEqual([['cooking-history', 'h1']]);
    spy.mockClear();
    await invalidateAreas(qc, 'h1', 'u1', ['settings']);
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual(['meal-rules', 'h1']);
  });

  it('stock and shopping (M7) are separate areas', () => {
    expect(changedAreas(row(), row({ stock_rev: 2 }))).toEqual(['stock']);
    expect(changedAreas(row(), row({ shopping_rev: '3' }))).toEqual(['shopping']);
  });

  it('invalidates only the queries behind each area, for this household only', async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    await invalidateAreas(qc, 'h1', 'u1', ['plans']);
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toEqual([
      ['meal-plans', 'h1'],
      ['saved-combinations', 'h1'],
    ]);
    spy.mockClear();
    await invalidateAreas(qc, 'h1', 'u1', ['members', 'sharing']);
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toEqual([
      ['household-members', 'h1'],
      ['household-session', 'u1'],
      ['household-invites', 'h1'],
      ['cook-links', 'h1'],
    ]);
    spy.mockClear();
    await invalidateAreas(qc, 'h1', 'u1', ['stock', 'shopping']);
    // ['stock', h] also covers each item's history key (prefix match).
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toEqual([
      ['stock', 'h1'],
      ['shopping', 'h1'],
    ]);
    spy.mockClear();
    await invalidateAreas(qc, 'h1', 'u1', ['settings']);
    // The stock permission follows the "members can change stock" preference.
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual(['stock-can-manage', 'h1']);
  });
});
