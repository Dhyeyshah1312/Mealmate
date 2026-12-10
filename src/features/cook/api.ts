import { requireSupabase } from '@/lib/supabase';

export type OpenSessionResult =
  | { status: 'ok'; session: string; expires_at: string }
  | { status: 'pin_required' }
  | { status: 'wrong_pin'; attempts_left: number }
  | { status: 'locked'; locked_until: string }
  | { status: 'invalid' };

export type CookMealStatus =
  | 'planned'
  | 'special'
  | 'unplanned'
  | 'cook_holiday'
  | 'outside_food'
  | 'skipped'
  | 'fasting'
  | 'not_final';

export interface CookMenuItem {
  name: string;
  role: 'primary' | 'accompaniment' | 'dinner_dish';
  prep_notes: string | null;
}

export interface CookMeal {
  slot: 'lunch' | 'dinner';
  status: CookMealStatus;
  notes: string | null;
  items: CookMenuItem[];
}

export interface CookDay {
  date: string;
  cook_holiday: boolean;
  meals: CookMeal[];
}

export interface CookMenu {
  status: 'ok';
  household_name: string;
  label: string;
  today: string;
  generated_at: string;
  show_prep_notes: boolean;
  days: CookDay[];
}

export type CookMenuResult = CookMenu | { status: 'invalid' };

function check<T>(result: { data: unknown; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

export async function openCookSession(
  token: string,
  pin: string | null,
): Promise<OpenSessionResult> {
  return check<OpenSessionResult>(
    await requireSupabase().rpc('cook_open_session', { p_token: token, p_pin: pin ?? undefined }),
  );
}

export async function fetchCookMenu(session: string): Promise<CookMenuResult> {
  return check<CookMenuResult>(
    await requireSupabase().rpc('cook_get_menu', { p_session: session }),
  );
}

export async function endCookSession(session: string): Promise<void> {
  check(await requireSupabase().rpc('cook_end_session', { p_session: session }));
}

// ---------------------------------------------------------------------------
// Device storage. Only the session token (never the link token or PIN) is kept.
// ---------------------------------------------------------------------------
const SESSION_KEY = 'mealmate.cookSession';

export function loadCookSession(): string | null {
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveCookSession(session: string): void {
  try {
    window.localStorage.setItem(SESSION_KEY, session);
  } catch {
    // Private mode: the session simply lasts for this page only.
  }
}

// M10: the last menu this phone loaded, so the Cook View still shows it without a connection.
// Menu fields only (what the cook may see anyway); tied to the session that loaded it.
const MENU_KEY = 'mealmate.cookMenu';

export function loadSavedMenu(session: string): { menu: CookMenu; savedAt: number } | null {
  try {
    const raw = window.localStorage.getItem(MENU_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { session: string; menu: CookMenu; savedAt: number };
    return saved.session === session ? { menu: saved.menu, savedAt: saved.savedAt } : null;
  } catch {
    return null;
  }
}

export function saveMenu(session: string, menu: CookMenu): void {
  try {
    window.localStorage.setItem(MENU_KEY, JSON.stringify({ session, menu, savedAt: Date.now() }));
  } catch {
    // Private mode / full storage: the menu just isn't kept for offline use.
  }
}

export function clearCookSession(): void {
  try {
    window.localStorage.removeItem(MENU_KEY);
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}
