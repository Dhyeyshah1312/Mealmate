/**
 * A tiny in-memory stand-in for the Supabase Auth + REST endpoints the app calls,
 * so E2E tests run against a production build without a real project.
 * The build is made with VITE_SUPABASE_URL=E2E_SUPABASE_URL (see playwright.config.ts).
 */
import { test as base, type Page, type Route } from '@playwright/test';
import { FakeRealtime, FakeSharing } from './fake-sharing';
import { FakeHistory } from './fake-history';
import { FakeStock } from './fake-stock';

export const E2E_SUPABASE_URL = 'https://e2e-test.supabase.co';
export const E2E_PUBLISHABLE_KEY = 'sb_publishable_e2e_placeholder_key_0000';
const STORAGE_KEY = 'sb-e2e-test-auth-token';

export const USER = {
  id: '00000000-0000-4000-8000-0000000000e2',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'family@example.com',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  created_at: '2026-12-01T00:00:00Z',
};

export interface FakeHousehold {
  id: string;
  name: string;
  timezone: string;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  cook_holiday_weekdays: number[];
  week_starts_on: number;
}

export function household(over: Partial<FakeHousehold> = {}): FakeHousehold {
  return {
    id: '10000000-0000-4000-8000-0000000000e2',
    name: 'Shah Family',
    timezone: 'Asia/Kolkata',
    location_name: 'Ahmedabad, Gujarat',
    latitude: 23.0225,
    longitude: 72.5714,
    cook_holiday_weekdays: [0],
    week_starts_on: 1,
    ...over,
  };
}

function session() {
  // Far-future expiry: tests may move the browser clock ahead (page.clock), and an
  // "expired" session would trigger refresh-token calls the fake doesn't need.
  const year = 365 * 24 * 3600;
  return {
    access_token: 'e2e-access-token',
    token_type: 'bearer',
    expires_in: year,
    expires_at: Math.floor(Date.now() / 1000) + year,
    refresh_token: 'e2e-refresh-token',
    user: USER,
  };
}

export class FakeSupabase {
  memberships: { role: 'admin' | 'member' | 'cook'; household: FakeHousehold }[] = [];
  profile = { id: USER.id, display_name: 'family', last_household_id: null as string | null };
  /** Requests the fake did not understand — tests assert this stays empty. */
  unhandled: string[] = [];
  otpRequests: string[] = [];
  membersCanEdit = false;
  catalogue = seedCatalogue();
  created: unknown[] = [];
  plans: FakePlan[] = [];
  combinations: FakeCombination[] = [];
  /** Every planner RPC body received, for assertions. */
  plannerCalls: { fn: string; body: Record<string, unknown> }[] = [];
  prefs: Record<string, unknown> = {
    household_id: 'x',
    jain_pakshas: ['sud', 'vad'],
    jain_convention_code: 'provisional_basic',
    sunrise_convention: 'upper_limb_refraction',
    holiday_regions: ['IN', 'IN-GJ'],
    holiday_types: ['national', 'central_gazetted', 'state_public', 'optional', 'festival'],
    confirmation_lookback_days: 3,
    members_can_edit_stock: true,
    default_expiry_warning_days: 7,
    suggestion_lunch_repeat_days: 7,
    suggestion_dinner_repeat_days: 7,
    suggestion_limit_tag_id: 'tag-paneer',
    suggestion_limit_per_week: 2,
    suggestion_avoid_same_lunch_category: true,
    default_lunch_accompaniment_ids: [],
    offer_stock_deduction_on_confirm: true,
  };
  jainEntries: FakeJainEntry[] = [];
  observances: FakeObservance[] = [];
  holidays = seedHolidays();
  coverage = seedCoverage();
  importCalls: { dryRun: boolean; rows: unknown[] }[] = [];
  private tick = 0;
  /** Fake Realtime server shared by every page attached to this fake. */
  realtime = new FakeRealtime();
  /** M6: members, invites, Cook View links and sessions. */
  sharing: FakeSharing;
  /** Override "today" (Asia/Kolkata) for the Cook View menu. */
  todayOverride: string | null = null;
  /** Override the fake server's clock (e.g. the same instant as page.clock). */
  nowOverride: Date | null = null;
  /** M7: kitchen stock, shopping lists and dish ingredient links. */
  stock: FakeStock;
  /** M8: confirmed cooking history, meal rules, suggestions saved as drafts, approval. */
  history: FakeHistory;

  constructor(private page: Page) {
    this.sharing = new FakeSharing({
      json: (route, body, status) => this.json(route, body, status),
      currentHousehold: () => this.current()?.household,
      currentRole: () => this.current()?.role,
      selfUserId: USER.id,
      selfDisplayName: () => this.profile.display_name,
      plans: () => this.plans,
      dishName: (id) => this.catalogue.dishes.find((d) => d.id === id),
      joinHousehold: (h, role) => {
        this.memberships.push({ role, household: household({ id: h.id, name: h.name }) });
        this.profile.last_household_id = h.id;
      },
      setSelfRole: (role) => {
        const m = this.current();
        if (m) m.role = role;
      },
      leaveCurrent: () => {
        const id = this.current()?.household.id;
        this.memberships = this.memberships.filter((m) => m.household.id !== id);
        this.profile.last_household_id = this.memberships[0]?.household.id ?? null;
      },
      isMemberOf: (hid) => this.memberships.some((m) => m.household.id === hid),
      today: () =>
        this.todayOverride ??
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
      realtime: this.realtime,
      now: () => this.nowOverride?.getTime() ?? Date.now(),
    });
    this.stock = new FakeStock({
      json: (route, body, status) => this.json(route, body, status),
      currentHousehold: () => this.current()?.household,
      currentRole: () => this.current()?.role,
      prefs: () => ({ ...this.prefs, members_can_edit_inventory: this.membersCanEdit }),
      selfUserId: USER.id,
      realtime: this.realtime,
    });
    this.history = new FakeHistory({
      json: (route, body, status) => this.json(route, body, status),
      currentHousehold: () => this.current()?.household,
      currentRole: () => this.current()?.role,
      plans: () => this.plans,
      addPlan: (plan) => this.addPlan(plan),
      catalogue: () => this.catalogue,
      timestamp: () => this.nextTimestamp(),
      today: () => this.today(),
      selfUserId: USER.id,
      realtime: this.realtime,
      stock: () => this.stock,
    });
  }

  /** "Today" in Asia/Kolkata on the fake server's clock (see todayOverride / nowOverride). */
  today() {
    return (
      this.todayOverride ??
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
        this.nowOverride ?? new Date(),
      )
    );
  }

  async install(page: Page = this.page) {
    await page.route(`${E2E_SUPABASE_URL}/**`, (route) => this.handle(route));
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => this.realtime.handle(ws));
  }

  /** Serve a second page (another phone) from this same fake state, signed in as the same user. */
  async attach(page: Page, { signIn = true } = {}) {
    await this.install(page);
    if (signIn) await this.signIn(page);
  }

  private bumpCurrent(area: 'plans' | 'settings') {
    const id = this.current()?.household.id;
    if (id) this.realtime.bump(id, area);
  }

  withHousehold(h: FakeHousehold = household(), role: 'admin' | 'member' | 'cook' = 'admin') {
    this.memberships.push({ role, household: h });
    this.profile.last_household_id ??= h.id;
    return this;
  }

  /** Start the page already signed in (session restored from localStorage). */
  async signIn(page: Page = this.page) {
    const value = JSON.stringify(session());
    await page.addInitScript(
      ([key, v]) => {
        // Seed once per tab, so a later sign-out survives a reload.
        if (window.sessionStorage.getItem('e2e-seeded')) return;
        window.sessionStorage.setItem('e2e-seeded', '1');
        window.localStorage.setItem(key!, v!);
      },
      [STORAGE_KEY, value],
    );
  }

  json(route: Route, body: unknown, status = 200) {
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  }

  private canEdit() {
    const role = this.current()?.role;
    return role === 'admin' || (role === 'member' && this.membersCanEdit);
  }

  private current() {
    return (
      this.memberships.find((m) => m.household.id === this.profile.last_household_id) ??
      this.memberships[0]
    );
  }

  /** Dish catalogue endpoints (single shared catalogue is enough for E2E). */
  private handleCatalogue(route: Route, path: string, method: string, url: URL, single: boolean) {
    const c = this.catalogue;
    const req = route.request();
    const idParam = (name = 'id') => url.searchParams.get(name)?.replace(/^eq\./, '');
    const denied = () =>
      this.json(
        route,
        { code: '42501', message: 'new row violates row-level security policy' },
        403,
      );

    if (path === '/rest/v1/rpc/can_edit_inventory') return this.json(route, this.canEdit());
    if (path === '/rest/v1/rpc/reorder_categories') {
      if (!this.canEdit()) return denied();
      const ids = (req.postDataJSON() as { p_category_ids: string[] }).p_category_ids;
      if (ids.length !== c.categories.length) {
        return this.json(route, { code: '23514', message: 'must list every category' }, 400);
      }
      ids.forEach((id, i) => {
        const cat = c.categories.find((x) => x.id === id);
        if (cat) cat.sort_order = (i + 1) * 10;
      });
      return route.fulfill({ status: 204 });
    }

    if (path === '/rest/v1/categories') {
      if (method === 'GET') return this.json(route, c.categories);
      if (!this.canEdit()) return method === 'POST' ? denied() : this.json(route, []);
      if (method === 'POST') {
        const b = req.postDataJSON() as { name: string; role: string; sort_order: number };
        if (c.categories.some((x) => x.name.toLowerCase() === b.name.toLowerCase())) {
          return this.json(route, { code: '23505', message: 'duplicate key value' }, 409);
        }
        const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        c.categories.push({ id: `cat-${slug}`, slug, is_archived: false, ...b });
        return route.fulfill({ status: 201 });
      }
      const target = c.categories.find((x) => x.id === idParam());
      if (!target) return this.json(route, []);
      if (method === 'PATCH') {
        Object.assign(target, req.postDataJSON());
        return this.json(route, [{ id: target.id }]);
      }
      if (method === 'DELETE') {
        if (c.dishes.some((d) => d.category_id === target.id)) {
          return this.json(
            route,
            { code: '23503', message: 'violates foreign key constraint' },
            409,
          );
        }
        c.categories = c.categories.filter((x) => x !== target);
        return this.json(route, [{ id: target.id }]);
      }
    }

    if (path === '/rest/v1/dishes') {
      if (method === 'GET') {
        return this.json(
          route,
          c.dishes.map((d) => ({
            ...d,
            dish_tags: c.dishTags
              .filter((t) => t.dish_id === d.id)
              .map((t) => ({ tag_id: t.tag_id })),
          })),
        );
      }
      if (!this.canEdit()) return method === 'POST' ? denied() : this.json(route, []);
      if (method === 'POST') {
        const b = req.postDataJSON() as {
          category_id: string;
          name: string;
          description: string | null;
          prep_notes: string | null;
        };
        if (
          c.dishes.some(
            (d) => d.category_id === b.category_id && d.name.toLowerCase() === b.name.toLowerCase(),
          )
        ) {
          return this.json(route, { code: '23505', message: 'duplicate key value' }, 409);
        }
        const id = `dish-${c.dishes.length + 1}`;
        c.dishes.push({ id, is_archived: false, ...b });
        return this.json(route, single ? { id } : [{ id }], 201);
      }
      const target = c.dishes.find((d) => d.id === idParam());
      if (!target) return this.json(route, []);
      if (method === 'PATCH') {
        Object.assign(target, req.postDataJSON());
        return this.json(route, [{ id: target.id }]);
      }
      if (method === 'DELETE') {
        // Like the real DB: dishes used in a meal plan are protected…
        if (this.plans.some((p) => p.items.some((i) => i.dish_id === target.id))) {
          return this.json(
            route,
            { code: '23503', message: 'violates foreign key constraint' },
            409,
          );
        }
        // …and saved combinations containing the dish are deleted with it.
        this.combinations = this.combinations.filter(
          (x) => !x.items.some((i) => i.dish_id === target.id),
        );
        c.dishes = c.dishes.filter((d) => d !== target);
        c.dishTags = c.dishTags.filter((t) => t.dish_id !== target.id);
        c.favourites = c.favourites.filter((f) => f !== target.id);
        return this.json(route, [{ id: target.id }]);
      }
    }

    if (path === '/rest/v1/dish_tags') {
      if (!this.canEdit()) return denied();
      if (method === 'POST') {
        const rows = req.postDataJSON() as { dish_id: string; tag_id: string }[];
        c.dishTags.push(...rows.map((r) => ({ dish_id: r.dish_id, tag_id: r.tag_id })));
        return route.fulfill({ status: 201 });
      }
      if (method === 'DELETE') {
        const dish = idParam('dish_id');
        const tags = (url.searchParams.get('tag_id') ?? '').replace(/^in\.\(|\)$/g, '').split(',');
        c.dishTags = c.dishTags.filter((t) => !(t.dish_id === dish && tags.includes(t.tag_id)));
        return route.fulfill({ status: 204 });
      }
    }

    if (path === '/rest/v1/tags') {
      if (method === 'GET') return this.json(route, c.tags);
      if (!this.canEdit()) return method === 'POST' ? denied() : this.json(route, []);
      if (method === 'POST') {
        const b = req.postDataJSON() as { name: string; color: string };
        const tag = { id: `tag-${c.tags.length + 1}`, name: b.name, color: b.color };
        c.tags.push(tag);
        return this.json(route, single ? tag : [tag], 201);
      }
      const target = c.tags.find((x) => x.id === idParam());
      if (!target) return this.json(route, []);
      if (method === 'PATCH') {
        Object.assign(target, req.postDataJSON());
        return this.json(route, [{ id: target.id }]);
      }
      if (method === 'DELETE') {
        c.tags = c.tags.filter((x) => x !== target);
        c.dishTags = c.dishTags.filter((t) => t.tag_id !== target.id);
        return this.json(route, [{ id: target.id }]);
      }
    }

    if (path === '/rest/v1/favourites') {
      if (method === 'GET')
        return this.json(
          route,
          c.favourites.map((dish_id) => ({ dish_id })),
        );
      if (method === 'POST') {
        c.favourites.push((req.postDataJSON() as { dish_id: string }).dish_id);
        return route.fulfill({ status: 201 });
      }
      if (method === 'DELETE') {
        c.favourites = c.favourites.filter((id) => id !== idParam('dish_id'));
        return route.fulfill({ status: 204 });
      }
    }
    return undefined;
  }

  private canPlan() {
    const role = this.current()?.role;
    return role === 'admin' || role === 'member';
  }

  private nextTimestamp() {
    this.tick += 1;
    const t = this.tick;
    return `2026-12-03T10:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}.000000+00:00`;
  }

  private isHoliday(date: string) {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    return (this.current()?.household.cook_holiday_weekdays ?? []).includes(weekday);
  }

  /** Seed a plan directly (bypasses the RPC rules, like a prior session would have). */
  addPlan(plan: Omit<FakePlan, 'id' | 'updated_at' | 'source'> & Partial<FakePlan>) {
    const full: FakePlan = {
      id: `plan-${this.plans.length + 1}`,
      source: 'manual',
      updated_at: this.nextTimestamp(),
      ...plan,
    };
    this.plans.push(full);
    return full;
  }

  /** Menu planner endpoints. Mirrors the upsert/duplicate rules of the real RPCs. */
  private handlePlanner(route: Route, path: string, method: string, url: URL) {
    const req = route.request();
    const denied = () =>
      this.json(route, { code: '42501', message: 'permission denied for meal plans' }, 403);
    const rowView = (p: FakePlan) => ({
      id: p.id,
      plan_date: p.plan_date,
      slot: p.slot,
      status: p.status,
      approval: p.approval,
      source: p.source,
      notes: p.notes,
      updated_at: p.updated_at,
      meal_plan_items: p.items.map((i, position) => ({ ...i, position })),
    });

    if (path === '/rest/v1/meal_plans') {
      if (method === 'GET') {
        const [gte, lte] = ['gte.', 'lte.'].map((op) =>
          url.searchParams
            .getAll('plan_date')
            .find((v) => v.startsWith(op))
            ?.slice(op.length),
        );
        return this.json(
          route,
          this.plans
            .filter((p) => (!gte || p.plan_date >= gte) && (!lte || p.plan_date <= lte))
            .map(rowView),
        );
      }
      if (method === 'DELETE') {
        const id = url.searchParams.get('id')?.slice(3);
        if (!this.canPlan()) return this.json(route, []);
        const before = this.plans.length;
        this.plans = this.plans.filter((p) => p.id !== id);
        if (before !== this.plans.length) this.bumpCurrent('plans');
        return this.json(route, before === this.plans.length ? [] : [{ id }]);
      }
    }

    if (path === '/rest/v1/rpc/upsert_meal_plan' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.plannerCalls.push({ fn: 'upsert_meal_plan', body: b });
      if (!this.canPlan()) return denied();
      const date = b.p_date as string;
      const status = b.p_status as string;
      if (status === 'planned' && this.isHoliday(date)) {
        return this.json(route, { code: 'P0001', message: `${date} is a cook holiday` }, 400);
      }
      const existing = this.plans.find((p) => p.plan_date === date && p.slot === b.p_slot);
      const expected = (b.p_expected_updated_at as string | undefined) ?? null;
      if (existing && expected && existing.updated_at !== expected) {
        return this.json(route, { code: 'MMSTL', message: 'stale' }, 409);
      }
      if (existing && !expected && existing.approval === 'approved' && !b.p_confirm_overwrite) {
        return this.json(route, { code: 'MMOVR', message: 'overwrite' }, 409);
      }
      const items = (b.p_items as FakePlanItem[]) ?? [];
      const fields = {
        status,
        approval: (b.p_approval as string) ?? 'approved',
        notes: (b.p_notes as string | undefined) ?? null,
        items: STATUSES_WITH_DISHES.includes(status) ? items : [],
        updated_at: this.nextTimestamp(),
      };
      this.bumpCurrent('plans');
      if (existing) {
        Object.assign(existing, fields);
        return this.json(route, existing.id);
      }
      return this.json(
        route,
        this.addPlan({ plan_date: date, slot: b.p_slot as string, ...fields }).id,
      );
    }

    if (path === '/rest/v1/rpc/duplicate_meal_plans' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.plannerCalls.push({ fn: 'duplicate_meal_plans', body: b });
      if (!this.canPlan()) return denied();
      const shift = (d: string, n: number) => {
        const x = new Date(`${d}T00:00:00Z`);
        x.setUTCDate(x.getUTCDate() + n);
        return x.toISOString().slice(0, 10);
      };
      const from = b.p_from as string;
      const to = b.p_to as string;
      const days = b.p_days as number;
      const result = {
        copied: [] as { date: string; slot: string }[],
        conflicts: [] as { date: string; slot: string }[],
        skipped_cook_holiday: [] as { date: string; slot: string }[],
      };
      for (let i = 0; i < days; i++) {
        for (const source of this.plans.filter((p) => p.plan_date === shift(from, i))) {
          const date = shift(to, i);
          const key = { date, slot: source.slot };
          if (source.status === 'planned' && this.isHoliday(date)) {
            result.skipped_cook_holiday.push(key);
            continue;
          }
          const target = this.plans.find((p) => p.plan_date === date && p.slot === source.slot);
          if (target?.approval === 'approved' && !b.p_overwrite) {
            result.conflicts.push(key);
            continue;
          }
          result.copied.push(key);
          if (!b.p_dry_run) this.bumpCurrent('plans');
          if (b.p_dry_run) continue;
          const copy = {
            status: source.status,
            approval: source.approval,
            notes: source.notes,
            items: source.items.map((x) => ({ ...x })),
            source: 'duplicated',
            updated_at: this.nextTimestamp(),
          };
          if (target) Object.assign(target, copy);
          else this.addPlan({ plan_date: date, slot: source.slot, ...copy });
        }
      }
      return this.json(route, result);
    }

    if (path === '/rest/v1/saved_combinations') {
      if (method === 'GET') {
        return this.json(
          route,
          [...this.combinations]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => ({
              id: c.id,
              name: c.name,
              slot: c.slot,
              saved_combination_items: c.items.map((i, position) => ({ ...i, position })),
            })),
        );
      }
      if (method === 'DELETE') {
        const id = url.searchParams.get('id')?.slice(3);
        if (!this.canPlan()) return this.json(route, []);
        const before = this.combinations.length;
        this.combinations = this.combinations.filter((c) => c.id !== id);
        return this.json(route, before === this.combinations.length ? [] : [{ id }]);
      }
    }

    if (path === '/rest/v1/rpc/save_combination' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.plannerCalls.push({ fn: 'save_combination', body: b });
      if (!this.canPlan()) return denied();
      const name = (b.p_name as string).trim();
      if (
        this.combinations.some(
          (c) => c.slot === b.p_slot && c.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        return this.json(route, { code: '23505', message: 'duplicate key value' }, 409);
      }
      const combo = {
        id: `combo-${this.combinations.length + 1}`,
        name,
        slot: b.p_slot as string,
        items: b.p_items as FakePlanItem[],
      };
      this.combinations.push(combo);
      return this.json(route, combo.id);
    }

    return null;
  }

  /** Calendar: protected Jain dates, observances, holidays (shared tables), import RPC. */
  private handleCalendar(route: Route, path: string, method: string, url: URL, single: boolean) {
    const req = route.request();
    const isAdmin = this.current()?.role === 'admin';
    const denied = () =>
      this.json(
        route,
        { code: '42501', message: 'new row violates row-level security policy' },
        403,
      );
    const inRange = (value: string, key: string) =>
      url.searchParams.getAll(key).every((f) => {
        const op = f.slice(0, f.indexOf('.'));
        const v = f.slice(f.indexOf('.') + 1);
        return op === 'gte'
          ? value >= v
          : op === 'lte'
            ? value <= v
            : op === 'eq'
              ? value === v
              : true;
      });
    const idParam = () => url.searchParams.get('id')?.replace('eq.', '');
    const days = (a: string, b: string) =>
      Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
    const near = (
      list: FakeJainEntry[],
      e: { entry_date: string; paksha?: string; parva?: string },
      exceptId?: string,
    ) =>
      list.find(
        (x) =>
          x.id !== exceptId &&
          x.paksha === e.paksha &&
          x.parva === e.parva &&
          Math.abs(days(x.entry_date, e.entry_date)) <= 3,
      );
    // Same wording as the database trigger (20261209000200), which only admins ever see.
    const conflict = (e: { paksha?: string; parva?: string }, d: string) => {
      const cap = (x?: string) => (x ? x[0]!.toUpperCase() + x.slice(1) : '');
      const when = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return this.json(
        route,
        {
          code: 'MMJCF',
          message: `${cap(e.paksha)} ${cap(e.parva)} already has a protected date on ${when}. Move or remove that date first.`,
        },
        409,
      );
    };

    if (path === '/rest/v1/jain_calendar_entries') {
      if (method === 'GET') {
        return this.json(
          route,
          this.jainEntries
            .filter((e) => inRange(e.entry_date, 'entry_date'))
            .sort((a, b) => a.entry_date.localeCompare(b.entry_date)),
        );
      }
      if (!isAdmin) return method === 'POST' ? denied() : this.json(route, []);
      if (method === 'POST') {
        const b = req.postDataJSON() as FakeJainEntry;
        const other = near(this.jainEntries, b);
        if (other) return conflict(b, other.entry_date);
        this.jainEntries.push({
          id: `j${++this.tick}`,
          entry_date: b.entry_date,
          paksha: b.paksha,
          parva: b.parva,
          source: b.source,
          notes: b.notes ?? null,
          verified_at: '2026-12-03T00:00:00Z',
        });
        return route.fulfill({ status: 201 });
      }
      const target = this.jainEntries.find((e) => e.id === idParam());
      if (!target) return this.json(route, []);
      if (method === 'PATCH') {
        const b = req.postDataJSON() as { entry_date: string };
        const other = near(this.jainEntries, { ...target, entry_date: b.entry_date }, target.id);
        if (other) return conflict(target, other.entry_date);
        if (b.entry_date !== target.entry_date) target.source = 'manual';
        target.entry_date = b.entry_date;
        return this.json(route, [{ id: target.id }]);
      }
      if (method === 'DELETE') {
        this.jainEntries = this.jainEntries.filter((e) => e !== target);
        return this.json(route, [{ id: target.id }]);
      }
    }

    if (path === '/rest/v1/jain_observances') {
      if (method === 'GET') {
        return this.json(
          route,
          this.observances.filter((o) => inRange(o.observance_date, 'observance_date')),
        );
      }
      if (!isAdmin) return method === 'POST' ? denied() : this.json(route, []);
      if (method === 'POST') {
        const b = req.postDataJSON() as FakeObservance;
        this.observances.push({
          id: `o${++this.tick}`,
          observance_date: b.observance_date,
          name: b.name,
          source: b.source,
          notes: b.notes ?? null,
        });
        return route.fulfill({ status: 201 });
      }
      if (method === 'DELETE') {
        const before = this.observances.length;
        this.observances = this.observances.filter((o) => o.id !== idParam());
        return this.json(route, before === this.observances.length ? [] : [{ id: idParam() }]);
      }
    }

    if (path === '/rest/v1/rpc/import_jain_calendar' && method === 'POST') {
      if (!isAdmin) {
        return this.json(
          route,
          { code: '42501', message: 'Only a household admin can import' },
          403,
        );
      }
      const b = req.postDataJSON() as { p_rows: FakeImportRow[]; p_dry_run: boolean };
      this.importCalls.push({ dryRun: b.p_dry_run, rows: b.p_rows });
      const result = { inserted: 0, updated: 0, unchanged: 0, conflicts: [] as unknown[] };
      // A dry run works on copies, so nothing changes.
      const entries = b.p_dry_run ? structuredClone(this.jainEntries) : this.jainEntries;
      const observances = b.p_dry_run ? structuredClone(this.observances) : this.observances;
      for (const r of b.p_rows) {
        if (r.kind === 'observance') {
          const same = observances.find(
            (o) => o.observance_date === r.date && o.name.toLowerCase() === r.name!.toLowerCase(),
          );
          if (same) result.unchanged++;
          else {
            observances.push({
              id: `o${++this.tick}`,
              observance_date: r.date,
              name: r.name!,
              source: 'imported',
              notes: r.notes,
            });
            result.inserted++;
          }
          continue;
        }
        const same = entries.find(
          (e) => e.entry_date === r.date && e.paksha === r.paksha && e.parva === r.parva,
        );
        if (same) {
          if (same.source === 'computed') {
            same.source = 'imported';
            result.updated++;
          } else result.unchanged++;
          continue;
        }
        const other = near(entries, { entry_date: r.date, paksha: r.paksha, parva: r.parva });
        if (other) {
          result.conflicts.push({
            date: r.date,
            paksha: r.paksha,
            parva: r.parva,
            existing_date: other.entry_date,
            existing_source: other.source,
          });
          continue;
        }
        entries.push({
          id: `j${++this.tick}`,
          entry_date: r.date,
          paksha: r.paksha!,
          parva: r.parva!,
          source: 'imported',
          notes: r.notes,
          verified_at: '2026-12-03T00:00:00Z',
        });
        result.inserted++;
      }
      return this.json(route, result);
    }

    if (path === '/rest/v1/public_holidays' && method === 'GET') {
      return this.json(
        route,
        this.holidays.filter((h) => inRange(h.holiday_date, 'holiday_date')),
      );
    }
    if (path === '/rest/v1/holiday_coverage' && method === 'GET') {
      return this.json(route, single ? this.coverage[0] : this.coverage);
    }
    return null;
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const select = url.searchParams.get('select') ?? '';

    // ---- Auth ----
    if (path === '/auth/v1/otp' && method === 'POST') {
      this.otpRequests.push((req.postDataJSON() as { email: string }).email);
      return this.json(route, {});
    }
    if (path === '/auth/v1/verify' && method === 'POST') {
      const body = req.postDataJSON() as { token: string };
      if (body.token !== '123456') {
        return this.json(
          route,
          { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' },
          403,
        );
      }
      return this.json(route, session());
    }
    if (path === '/auth/v1/token' && method === 'POST') {
      return this.json(route, session());
    }
    if (path === '/auth/v1/signup' && method === 'POST') {
      return this.json(route, session());
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (path === '/auth/v1/user') return this.json(route, USER);

    // ---- REST ----
    const sharingResponse = this.sharing.handle(route, path, method, url, select);
    if (sharingResponse) return sharingResponse;
    const stockResponse = this.stock.handle(route, path, method, url);
    if (stockResponse) return stockResponse;
    const historyResponse = this.history.handle(route, path, method, url);
    if (historyResponse) return historyResponse;
    if (path === '/rest/v1/profiles' && method === 'GET') {
      return this.json(route, single ? this.profile : [this.profile]);
    }
    if (path === '/rest/v1/profiles' && method === 'PATCH') {
      Object.assign(this.profile, req.postDataJSON());
      return route.fulfill({ status: 204 });
    }
    if (path === '/rest/v1/household_members' && method === 'GET') {
      if (select.startsWith('role')) return this.json(route, this.memberships);
      const hid = url.searchParams.get('household_id')?.replace('eq.', '');
      const inHousehold = this.memberships.some((m) => m.household.id === hid);
      return this.json(
        route,
        inHousehold
          ? [
              {
                user_id: USER.id,
                role: 'admin',
                joined_at: '2026-12-01T00:00:00Z',
                profile: { display_name: this.profile.display_name },
              },
            ]
          : [],
      );
    }
    if (path === '/rest/v1/household_preferences' && method === 'GET') {
      const prefs = { ...this.prefs, members_can_edit_inventory: this.membersCanEdit };
      return this.json(route, single ? prefs : [prefs]);
    }
    if (path === '/rest/v1/household_preferences' && method === 'PATCH') {
      const body = req.postDataJSON() as Record<string, unknown>;
      if (this.memberships[0]?.role !== 'admin') return this.json(route, []);
      if ('members_can_edit_inventory' in body) {
        this.membersCanEdit = body.members_can_edit_inventory as boolean;
      }
      const rest = { ...body };
      delete rest.members_can_edit_inventory;
      Object.assign(this.prefs, rest);
      this.bumpCurrent('settings');
      return this.json(route, [{ household_id: url.searchParams.get('household_id')?.slice(3) }]);
    }
    const calendarResponse = this.handleCalendar(route, path, method, url, single);
    if (calendarResponse) return calendarResponse;
    const catalogueResponse = this.handleCatalogue(route, path, method, url, single);
    if (catalogueResponse) return catalogueResponse;
    const plannerResponse = this.handlePlanner(route, path, method, url);
    if (plannerResponse) return plannerResponse;
    if (path === '/rest/v1/households' && method === 'PATCH') {
      const id = url.searchParams.get('id')?.replace('eq.', '');
      const m = this.memberships.find((x) => x.household.id === id);
      if (!m || m.role !== 'admin') return this.json(route, []);
      Object.assign(m.household, req.postDataJSON());
      this.bumpCurrent('settings');
      return this.json(route, [{ id }]);
    }
    if (path === '/rest/v1/rpc/auto_join_household' && method === 'POST') {
      if (this.memberships.length > 0) {
        return this.json(route, this.memberships[0]!.household.id);
      }
      return this.json(route, null);
    }

    if (path === '/rest/v1/rpc/create_household' && method === 'POST') {
      const b = req.postDataJSON() as Record<string, unknown>;
      this.created.push(b);
      const h = household({
        id: `20000000-0000-4000-8000-${String(this.created.length).padStart(12, '0')}`,
        name: b.p_name as string,
        timezone: b.p_timezone as string,
        location_name: (b.p_location_name as string) ?? null,
        latitude: (b.p_latitude as number) ?? null,
        longitude: (b.p_longitude as number) ?? null,
      });
      this.memberships.push({ role: 'admin', household: h });
      this.profile.last_household_id = h.id;
      return this.json(route, h.id);
    }

    this.unhandled.push(`${method} ${path}?${url.searchParams.toString()}`);
    return this.json(route, { message: 'not mocked' }, 501);
  }
}

export const test = base.extend<{ supabase: FakeSupabase }>({
  supabase: async ({ page }, provide) => {
    const fake = new FakeSupabase(page);
    await fake.install();
    await provide(fake);
  },
});

export { expect } from '@playwright/test';

export interface FakePlanItem {
  dish_id: string | null;
  custom_name: string | null;
  role: string;
}
export interface FakePlan {
  id: string;
  plan_date: string;
  slot: string;
  status: string;
  approval: string;
  source: string;
  notes: string | null;
  updated_at: string;
  items: FakePlanItem[];
}
export interface FakeCombination {
  id: string;
  name: string;
  slot: string;
  items: FakePlanItem[];
}
const STATUSES_WITH_DISHES = ['planned', 'special'];

interface FakeCategory {
  id: string;
  name: string;
  slug: string;
  role: string;
  sort_order: number;
  is_archived: boolean;
}
interface FakeDish {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  prep_notes: string | null;
  is_archived: boolean;
}

/** A trimmed copy of the real seed (supabase/migrations/…_dish_catalogue.sql). */
export function seedCatalogue() {
  const categories: FakeCategory[] = [
    ['regular-sabzi', 'Regular Sabzi', 'lunch_primary', 10],
    ['kathol', 'Kathol', 'lunch_primary', 20],
    ['fruit-sabzi', 'Fruit Sabzi', 'lunch_primary', 30],
    ['main-accompaniments', 'Main Accompaniments', 'accompaniment', 40],
    ['dal', 'Dal', 'general', 50],
    ['dinner-options', 'Dinner Options', 'dinner', 60],
  ].map(([slug, name, role, sort_order]) => ({
    id: `cat-${slug}`,
    slug: slug as string,
    name: name as string,
    role: role as string,
    sort_order: sort_order as number,
    is_archived: false,
  }));
  const names: Record<string, string[]> = {
    'regular-sabzi': ['Kobi', 'Bhindi', 'Tindora'],
    kathol: ['Mag', 'Chana', 'Rajma'],
    'fruit-sabzi': ['Jamrukh Sabzi', 'Kacha Kela Sabzi', 'Pakka Kela Sabzi'],
    'main-accompaniments': ['Roti', 'Paratha', 'Bhakri', 'Rice'],
    dal: ['Dal Fry'],
    'dinner-options': ['Palak Paneer', 'Pav Bhaji', 'Bhakri'],
  };
  const dishes: FakeDish[] = Object.entries(names).flatMap(([slug, list]) =>
    list.map((name) => ({
      id: `dish-${slug}-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
      category_id: `cat-${slug}`,
      name,
      description: null,
      prep_notes: null,
      is_archived: false,
    })),
  );
  const tags = [{ id: 'tag-paneer', name: 'Paneer', color: 'amber' }];
  const dishTags = [{ dish_id: 'dish-dinner-options-palak-paneer', tag_id: 'tag-paneer' }];
  return { categories, dishes, tags, dishTags, favourites: [] as string[] };
}

export interface FakeJainEntry {
  id: string;
  entry_date: string;
  paksha: string;
  parva: string;
  source: 'computed' | 'imported' | 'manual';
  notes: string | null;
  verified_at: string;
}
export interface FakeObservance {
  id: string;
  observance_date: string;
  name: string;
  source: 'imported' | 'manual';
  notes: string | null;
}
interface FakeImportRow {
  kind: 'parva' | 'observance';
  date: string;
  paksha?: string;
  parva?: string;
  name?: string;
  notes: string | null;
}

const OFFICIAL = {
  title: 'Holiday list (test fixture)',
  publisher: 'Test publisher',
  url: 'https://example.gov.in/holidays.pdf',
  is_official: true,
};

/** A few holiday rows in the same shape as the live tables (test fixtures, not real data). */
export function seedHolidays() {
  const row = (
    id: string,
    holiday_date: string,
    name: string,
    type: string,
    region_code: string,
    is_verified = true,
  ) => ({
    id,
    holiday_date,
    name,
    type,
    region_code,
    description: null,
    is_verified,
    holiday_sources: is_verified
      ? OFFICIAL
      : { ...OFFICIAL, publisher: 'News site', is_official: false },
  });
  return [
    row('h1', '2026-12-25', 'Christmas Day', 'central_gazetted', 'IN'),
    row('h2', '2026-12-25', 'Christmas Day', 'state_public', 'IN-GJ'),
    row('h3', '2026-12-24', 'Test optional holiday', 'optional', 'IN-GJ', false),
    row('h4', '2026-12-26', 'Test bank holiday', 'bank', 'IN-GJ'),
  ];
}

/** 2026 and 2027 loaded (festivals partial); 2028 deliberately missing. */
export function seedCoverage() {
  const lists: [string, string][] = [
    ['IN', 'national'],
    ['IN', 'central_gazetted'],
    ['IN', 'optional'],
    ['IN-GJ', 'state_public'],
    ['IN-GJ', 'optional'],
    ['IN-GJ', 'bank'],
    ['IN-GJ', 'festival'],
  ];
  return [2026, 2027].flatMap((year) =>
    lists.map(([region_code, type]) => ({
      year,
      region_code,
      type,
      is_verified: true,
      // As on the live project: Gujarat festivals and central optional holidays are partial.
      is_complete: !(type === 'festival' || (region_code === 'IN' && type === 'optional')),
      notes:
        type === 'festival'
          ? 'Only festivals named in the official list'
          : region_code === 'IN' && type === 'optional'
            ? 'The 3 optional holidays chosen locally for Ahmedabad are not included.'
            : null,
    })),
  );
}
