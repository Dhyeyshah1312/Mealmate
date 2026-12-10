/**
 * M8 endpoints for the E2E fake: confirmed cooking history (confirm_cooking), meal rules,
 * suggestions saved as drafts (save_suggested_plans) and explicit approval
 * (approve_meal_plans). Mirrors the rules the UI depends on; the real rules are tested in
 * tests/db/history.test.ts.
 */
import type { Route } from '@playwright/test';
import type { FakeRealtime } from './fake-sharing';
import type { FakeStock } from './fake-stock';
import type { FakePlan, FakePlanItem } from './fake-supabase';

interface Host {
  json: (route: Route, body: unknown, status?: number) => Promise<void>;
  currentHousehold: () => { id: string; cook_holiday_weekdays: number[] } | undefined;
  currentRole: () => 'admin' | 'member' | 'cook' | undefined;
  plans: () => FakePlan[];
  addPlan: (plan: Omit<FakePlan, 'id' | 'updated_at'>) => FakePlan;
  catalogue: () => {
    dishes: { id: string; name: string; category_id: string }[];
    categories: { id: string; name: string; role: string }[];
  };
  timestamp: () => string;
  today: () => string;
  selfUserId: string;
  realtime: FakeRealtime;
  stock: () => FakeStock;
}

export interface FakeHistoryItem {
  dish_id: string | null;
  custom_name: string | null;
  dish_name_snapshot: string;
  category_id_snapshot: string | null;
  category_name_snapshot: string | null;
  role: string;
  position: number;
}

export interface FakeHistoryEntry {
  id: string;
  cooked_date: string;
  slot: string;
  status: string;
  meal_plan_id: string | null;
  notes: string | null;
  recorded_by: string | null;
  recorded_at: string;
  updated_at: string;
  /** M9: set once when its ingredients are deducted; corrections keep it. */
  stock_deducted_at?: string | null;
  cooking_history_items: FakeHistoryItem[];
}

const eq = (url: URL, name: string) => url.searchParams.get(name)?.replace(/^eq\./, '');
const range = (url: URL, name: string) =>
  ['gte.', 'lte.'].map((op) =>
    url.searchParams
      .getAll(name)
      .find((v) => v.startsWith(op))
      ?.slice(op.length),
  );

export class FakeHistory {
  entries: FakeHistoryEntry[] = [];
  rules: Record<string, unknown>[] = [];
  /** Every M8 RPC body received, for assertions. */
  calls: { fn: string; body: Record<string, unknown> }[] = [];
  private seq = 0;

  constructor(private host: Host) {}

  private canWrite() {
    const r = this.host.currentRole();
    return r === 'admin' || r === 'member';
  }

  private bump(area: 'history' | 'plans' | 'settings') {
    const h = this.host.currentHousehold();
    if (h) this.host.realtime.bump(h.id, area);
  }

  private error(route: Route, code: string, message: string, status = 400) {
    return this.host.json(route, { code, message }, status);
  }

  private snapshot(item: FakePlanItem, position: number): FakeHistoryItem {
    const c = this.host.catalogue();
    const dish = item.dish_id ? c.dishes.find((d) => d.id === item.dish_id) : undefined;
    const category = dish ? c.categories.find((x) => x.id === dish.category_id) : undefined;
    return {
      dish_id: item.dish_id,
      custom_name: item.dish_id ? null : item.custom_name,
      dish_name_snapshot: dish?.name ?? item.custom_name ?? '?',
      category_id_snapshot: category?.id ?? null,
      category_name_snapshot: category?.name ?? null,
      role: item.role,
      position,
    };
  }

  /** Seed a confirmation directly (as if confirmed in an earlier session). */
  addEntry(
    e: Omit<
      FakeHistoryEntry,
      | 'id'
      | 'recorded_at'
      | 'updated_at'
      | 'recorded_by'
      | 'meal_plan_id'
      | 'notes'
      | 'cooking_history_items'
    > & {
      items?: FakePlanItem[];
    },
  ) {
    const { items = [], ...rest } = e;
    const entry: FakeHistoryEntry = {
      id: `hist-${++this.seq}`,
      meal_plan_id: null,
      notes: null,
      recorded_by: this.host.selfUserId,
      recorded_at: this.host.timestamp(),
      updated_at: this.host.timestamp(),
      cooking_history_items: items.map((i, n) => this.snapshot(i, n)),
      ...rest,
    };
    this.entries.push(entry);
    return entry;
  }

  handle(route: Route, path: string, method: string, url: URL): Promise<void> | null {
    const req = route.request();

    // ---------------------------------------------------------------- history
    if (path === '/rest/v1/cooking_history') {
      if (method === 'GET') {
        const [gte, lte] = range(url, 'cooked_date');
        const id = eq(url, 'id');
        return this.host.json(
          route,
          this.entries
            .filter((e) => (!gte || e.cooked_date >= gte) && (!lte || e.cooked_date <= lte))
            .filter((e) => !id || e.id === id)
            .map((e) => ({ stock_deducted_at: null, ...e })),
        );
      }
      if (method === 'DELETE') {
        const id = eq(url, 'id');
        if (this.host.currentRole() !== 'admin') return this.host.json(route, []);
        const before = this.entries.length;
        this.entries = this.entries.filter((e) => e.id !== id);
        if (before !== this.entries.length) this.bump('history');
        return this.host.json(route, before === this.entries.length ? [] : [{ id }]);
      }
    }

    if (path === '/rest/v1/rpc/confirm_cooking' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.calls.push({ fn: 'confirm_cooking', body: b });
      if (!this.canWrite()) return this.error(route, '42501', 'permission denied', 403);
      const date = b.p_date as string;
      const slot = b.p_slot as string;
      const outcome = b.p_outcome as string;
      const items = (b.p_items as FakePlanItem[] | undefined) ?? [];
      if (date > this.host.today()) {
        return this.error(route, '23514', 'Only meals up to today can be confirmed');
      }
      const existing = this.entries.find((e) => e.cooked_date === date && e.slot === slot);
      const expected = (b.p_expected_updated_at as string | undefined) ?? null;
      if (existing && !expected) {
        return this.error(route, 'MMHST', 'This meal has already been confirmed.', 409);
      }
      if ((existing && existing.updated_at !== expected) || (!existing && expected)) {
        return this.error(route, 'MMSTL', 'changed by someone else', 409);
      }
      const plan = this.host.plans().find((p) => p.plan_date === date && p.slot === slot);
      const planUpdated = (b.p_plan_updated_at as string | undefined) ?? null;
      if (planUpdated && plan?.updated_at !== planUpdated) {
        return this.error(route, 'MMSTL', 'The planned meal was changed', 409);
      }
      let cooked: FakePlanItem[] = [];
      if (outcome === 'cooked_as_planned' || outcome === 'partially_cooked') {
        if (!plan || !['planned', 'special'].includes(plan.status) || plan.items.length === 0) {
          return this.error(route, '23514', 'There is no planned meal with dishes to confirm.');
        }
        cooked =
          outcome === 'cooked_as_planned'
            ? plan.items
            : plan.items.filter((pi) =>
                items.some(
                  (i) =>
                    (i.dish_id && i.dish_id === pi.dish_id) ||
                    (i.custom_name &&
                      i.custom_name.toLowerCase() === pi.custom_name?.toLowerCase()),
                ),
              );
        if (outcome === 'partially_cooked' && cooked.length === 0) {
          return this.error(route, '23514', 'Choose at least one dish that was cooked');
        }
      } else if (outcome === 'menu_changed') {
        if (items.length === 0) return this.error(route, '23514', 'Choose at least one dish');
        if (slot === 'lunch' && items.filter((i) => i.role === 'primary').length !== 1) {
          return this.error(route, '23514', 'A cooked lunch needs exactly one main dish');
        }
        cooked = items;
      }
      const fields = {
        status: outcome,
        meal_plan_id: plan?.id ?? null,
        notes: (b.p_notes as string | undefined) ?? null,
        recorded_by: this.host.selfUserId,
        recorded_at: this.host.timestamp(),
        updated_at: this.host.timestamp(),
        cooking_history_items: cooked.map((i, n) => this.snapshot(i, n)),
      };
      let entry = existing;
      if (entry) Object.assign(entry, fields);
      else {
        entry = { id: `hist-${++this.seq}`, cooked_date: date, slot, ...fields };
        this.entries.push(entry);
      }
      this.bump('history');
      return this.host.json(route, { id: entry.id, updated_at: entry.updated_at });
    }

    // ---------------------------------------------------------------- M9 deduction
    if (path === '/rest/v1/rpc/deduct_cooking_ingredients' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.calls.push({ fn: 'deduct_cooking_ingredients', body: b });
      const h = this.host.currentHousehold();
      const entry = this.entries.find((e) => e.id === b.p_history);
      if (!h || !entry) return this.error(route, '42501', 'Cooking record not found', 403);
      const stock = this.host.stock();
      if (!this.canWrite() || !stock.canManageStock()) {
        return this.error(
          route,
          '42501',
          "You don't have permission to change this household's stock",
          403,
        );
      }
      if (entry.stock_deducted_at) {
        return this.error(route, 'MMDED', 'Ingredients for this meal were already deducted', 409);
      }
      const expected = (b.p_expected_updated_at as string | undefined) ?? null;
      if (expected && expected !== entry.updated_at) {
        return this.error(route, 'MMSTL', 'changed by someone else', 409);
      }
      if (entry.status === 'not_cooked') {
        return this.error(route, '23514', 'Nothing was cooked for this meal');
      }
      const lines = (b.p_lines as Record<string, unknown>[] | null) ?? [];
      if (lines.length === 0) {
        return this.error(route, '23514', 'Choose at least one ingredient to deduct, or skip');
      }
      const slot = entry.slot === 'lunch' ? 'Lunch' : 'Dinner';
      const r = stock.deductForCooking(
        h.id,
        entry.id,
        entry.cooking_history_items.flatMap((i) => (i.dish_id ? [i.dish_id] : [])),
        lines,
        `${slot}, ${entry.cooked_date}`,
      );
      if (Array.isArray(r)) return this.error(route, r[0], r[1]);
      entry.stock_deducted_at = this.host.timestamp();
      entry.updated_at = this.host.timestamp();
      this.bump('history');
      return this.host.json(route, {
        history_id: entry.id,
        stock_deducted_at: entry.stock_deducted_at,
        transactions: r,
      });
    }

    // ---------------------------------------------------------------- rules
    if (path === '/rest/v1/meal_rules') {
      if (method === 'GET') return this.host.json(route, this.rules);
      const admin = this.host.currentRole() === 'admin';
      if (method === 'POST') {
        if (!admin) {
          return this.error(route, '42501', 'new row violates row-level security policy', 403);
        }
        const body = req.postDataJSON() as Record<string, unknown>;
        const row = { id: `rule-${++this.seq}`, ...body };
        this.rules.push(row);
        this.bump('settings');
        return this.host.json(route, [{ id: row.id }], 201);
      }
      const id = eq(url, 'id');
      const rule = this.rules.find((r) => r.id === id);
      if (method === 'PATCH') {
        if (!admin || !rule) return this.host.json(route, []);
        Object.assign(rule, req.postDataJSON());
        this.bump('settings');
        return this.host.json(route, [{ id }]);
      }
      if (method === 'DELETE') {
        if (!admin || !rule) return this.host.json(route, []);
        this.rules = this.rules.filter((r) => r !== rule);
        this.bump('settings');
        return this.host.json(route, [{ id }]);
      }
    }

    // ---------------------------------------------------------------- suggestions
    if (path === '/rest/v1/rpc/save_suggested_plans' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.calls.push({ fn: 'save_suggested_plans', body: b });
      if (!this.canWrite()) return this.error(route, '42501', 'permission denied', 403);
      const holidays = this.host.currentHousehold()?.cook_holiday_weekdays ?? [];
      const saved: unknown[] = [];
      const skipped: unknown[] = [];
      for (const p of b.p_plans as {
        date: string;
        slot: string;
        status: string;
        items: FakePlanItem[];
        replace?: boolean;
        expected_updated_at?: string;
      }[]) {
        const weekday = new Date(`${p.date}T00:00:00Z`).getUTCDay();
        if (holidays.includes(weekday)) {
          skipped.push({ date: p.date, slot: p.slot, reason: 'cook_holiday' });
          continue;
        }
        if (p.date < this.host.today()) {
          skipped.push({ date: p.date, slot: p.slot, reason: 'past' });
          continue;
        }
        const existing = this.host.plans().find((x) => x.plan_date === p.date && x.slot === p.slot);
        if (existing) {
          if (!p.replace) {
            skipped.push({
              date: p.date,
              slot: p.slot,
              reason: existing.approval === 'approved' ? 'approved_exists' : 'draft_exists',
            });
            continue;
          }
          if (
            (existing.approval === 'approved' && !p.expected_updated_at) ||
            (p.expected_updated_at && existing.updated_at !== p.expected_updated_at)
          ) {
            skipped.push({ date: p.date, slot: p.slot, reason: 'changed' });
            continue;
          }
          Object.assign(existing, {
            status: p.status,
            approval: 'draft',
            source: b.p_source as string,
            items: p.items,
            notes: null,
            updated_at: this.host.timestamp(),
          });
          saved.push({ date: p.date, slot: p.slot, id: existing.id });
        } else {
          const plan = this.host.addPlan({
            plan_date: p.date,
            slot: p.slot,
            status: p.status,
            approval: 'draft',
            source: b.p_source as string,
            notes: null,
            items: p.items,
          });
          saved.push({ date: p.date, slot: p.slot, id: plan.id });
        }
      }
      if (saved.length) this.bump('plans');
      return this.host.json(route, { saved, skipped });
    }

    if (path === '/rest/v1/rpc/approve_meal_plans' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.calls.push({ fn: 'approve_meal_plans', body: b });
      if (!this.canWrite()) return this.error(route, '42501', 'permission denied', 403);
      const approved: string[] = [];
      const skipped: unknown[] = [];
      for (const p of b.p_plans as { id: string; expected_updated_at: string }[]) {
        const plan = this.host.plans().find((x) => x.id === p.id);
        if (!plan) skipped.push({ id: p.id, reason: 'not_found' });
        else if (plan.approval === 'approved')
          skipped.push({ id: p.id, reason: 'already_approved' });
        else if (plan.updated_at !== p.expected_updated_at)
          skipped.push({ id: p.id, reason: 'changed' });
        else if (
          plan.status === 'planned' &&
          ((plan.slot === 'lunch' && plan.items.filter((i) => i.role === 'primary').length !== 1) ||
            (plan.slot === 'dinner' && plan.items.length === 0))
        ) {
          skipped.push({ id: p.id, reason: 'incomplete' });
        } else {
          plan.approval = 'approved';
          plan.updated_at = this.host.timestamp();
          approved.push(plan.id);
        }
      }
      if (approved.length) this.bump('plans');
      return this.host.json(route, { approved, skipped });
    }

    return null;
  }
}
