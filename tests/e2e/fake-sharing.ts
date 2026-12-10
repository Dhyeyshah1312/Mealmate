/**
 * M6 parts of the E2E fake: invites, member roles, Cook View links/sessions, and a minimal
 * Supabase Realtime (Phoenix v2 JSON) WebSocket that pushes `household_sync` UPDATE events.
 * Mirrors the rules of the real RPCs closely enough for UI tests; the database rules
 * themselves are tested against Postgres in tests/db/sharing.test.ts.
 */
import type { Route, WebSocketRoute } from '@playwright/test';

export interface FakeMember {
  user_id: string;
  role: 'admin' | 'member';
  display_name: string;
}

export interface FakeInvite {
  id: string;
  household_id: string;
  household_name: string;
  token: string;
  role: 'admin' | 'member';
  created_at: string;
  expires_at: string;
  max_uses: number;
  use_count: number;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface FakeCookLink {
  id: string;
  token: string;
  pin: string | null;
  label: string;
  upcoming_days: number;
  show_prep_notes: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  failed_pin_attempts: number;
  locked_until: string | null;
  last_used_at: string | null;
  created_at: string;
  sessions: string[];
}

let counter = 0;
/** 43-char base64url token, like the real ones. */
export function fakeToken(seed = ''): string {
  counter += 1;
  const base = `${seed}${counter}`.replace(/[^A-Za-z0-9_-]/g, '');
  return (base + 'x'.repeat(43)).slice(0, 43);
}

const nowIso = () => new Date().toISOString();

interface SocketSub {
  ws: WebSocketRoute;
  topic: string;
  householdId: string;
  bindingId: number;
}

export type SyncArea =
  'plans' | 'catalogue' | 'members' | 'settings' | 'sharing' | 'stock' | 'shopping' | 'history';
const AREAS = [
  'plans',
  'catalogue',
  'members',
  'settings',
  'sharing',
  'stock',
  'shopping',
  'history',
] as const;

/** Fake Realtime server: every page's socket that joined a household-sync channel. */
export class FakeRealtime {
  private subs: SocketSub[] = [];
  private rev: Record<string, Record<SyncArea, number>> = {};
  private nextBinding = 1;
  /** Messages pushed, for assertions. */
  pushed: { householdId: string; area: SyncArea }[] = [];
  /** When true, new sockets are refused (simulates being offline). */
  offline = false;

  handle(ws: WebSocketRoute) {
    if (this.offline) {
      void ws.close({ code: 1006, reason: 'offline' });
      return;
    }
    ws.onMessage((raw) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(raw)) as [
        string | null,
        string | null,
        string,
        string,
        Record<string, unknown>,
      ];
      const reply = (response: unknown) =>
        ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
      if (event === 'phx_join') {
        const config = payload.config as { postgres_changes?: Record<string, string>[] };
        const changes = (config.postgres_changes ?? []).map((f) => {
          const id = this.nextBinding++;
          const householdId = (f.filter ?? '').replace('household_id=eq.', '');
          this.subs.push({ ws, topic, householdId, bindingId: id });
          return { ...f, id };
        });
        reply({ postgres_changes: changes });
        return;
      }
      if (event === 'phx_leave') {
        this.subs = this.subs.filter((s) => !(s.ws === ws && s.topic === topic));
      }
      reply({});
    });
    ws.onClose(() => {
      this.subs = this.subs.filter((s) => s.ws !== ws);
    });
  }

  subscribers(householdId: string) {
    return this.subs.filter((s) => s.householdId === householdId).length;
  }

  /** What the deferred DB trigger does at commit: bump an area and notify subscribers. */
  bump(householdId: string, area: SyncArea) {
    const row = (this.rev[householdId] ??= {
      plans: 0,
      catalogue: 0,
      members: 0,
      settings: 0,
      sharing: 0,
      stock: 0,
      shopping: 0,
      history: 0,
    });
    row[area] += 1;
    this.pushed.push({ householdId, area });
    const record = {
      household_id: householdId,
      plans_rev: row.plans,
      catalogue_rev: row.catalogue,
      members_rev: row.members,
      settings_rev: row.settings,
      sharing_rev: row.sharing,
      stock_rev: row.stock,
      shopping_rev: row.shopping,
      history_rev: row.history,
      updated_at: nowIso(),
    };
    const columns = [
      { name: 'household_id', type: 'uuid' },
      ...AREAS.map((a) => ({
        name: `${a}_rev`,
        type: 'int8',
      })),
      { name: 'updated_at', type: 'timestamptz' },
    ];
    for (const s of this.subs.filter((x) => x.householdId === householdId)) {
      s.ws.send(
        JSON.stringify([
          null,
          null,
          s.topic,
          'postgres_changes',
          {
            ids: [s.bindingId],
            data: {
              type: 'UPDATE',
              schema: 'public',
              table: 'household_sync',
              commit_timestamp: nowIso(),
              columns,
              record,
              old_record: { household_id: householdId },
              errors: null,
            },
          },
        ]),
      );
    }
  }

  /** Drop every socket (as if the network went away). The app should reconnect. */
  async dropAll() {
    const sockets = [...new Set(this.subs.map((s) => s.ws))];
    this.subs = [];
    await Promise.all(sockets.map((ws) => ws.close({ code: 1006, reason: 'dropped' })));
  }
}

/** What the household's plan rows look like to the cook-menu builder. */
interface PlanLike {
  plan_date: string;
  slot: string;
  status: string;
  approval: string;
  notes: string | null;
  items: { dish_id: string | null; custom_name: string | null; role: string }[];
}

export interface SharingHost {
  /** Server "now" in ms; tests that freeze the browser clock pass the same instant. */
  now?(): number;
  json(route: Route, body: unknown, status?: number): Promise<void>;
  currentHousehold(): { id: string; name: string; cook_holiday_weekdays: number[] } | undefined;
  currentRole(): string | undefined;
  selfUserId: string;
  selfDisplayName(): string;
  plans(): PlanLike[];
  dishName(id: string): { name: string; prep_notes: string | null } | undefined;
  joinHousehold(h: { id: string; name: string }, role: 'admin' | 'member'): void;
  setSelfRole(role: 'admin' | 'member'): void;
  leaveCurrent(): void;
  isMemberOf(householdId: string): boolean;
  today(): string;
  realtime: FakeRealtime;
}

export class FakeSharing {
  members: FakeMember[] = [];
  invites: FakeInvite[] = [];
  cookLinks: FakeCookLink[] = [];
  calls: { fn: string; body: Record<string, unknown> }[] = [];

  constructor(private host: SharingHost) {}

  addCookLink(over: Partial<FakeCookLink> = {}): FakeCookLink {
    const link: FakeCookLink = {
      id: `cook-${this.cookLinks.length + 1}`,
      token: fakeToken('cook'),
      pin: null,
      label: 'Kitchen phone',
      upcoming_days: 1,
      show_prep_notes: true,
      expires_at: null,
      revoked_at: null,
      failed_pin_attempts: 0,
      locked_until: null,
      last_used_at: null,
      created_at: nowIso(),
      sessions: [],
      ...over,
    };
    this.cookLinks.push(link);
    return link;
  }

  addInvite(over: Partial<FakeInvite> & { household_id: string; household_name: string }) {
    const invite: FakeInvite = {
      id: `inv-${this.invites.length + 1}`,
      token: fakeToken('inv'),
      role: 'member',
      created_at: nowIso(),
      expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      max_uses: 1,
      use_count: 0,
      last_used_at: null,
      revoked_at: null,
      ...over,
    };
    this.invites.push(invite);
    return invite;
  }

  private isAdmin() {
    return this.host.currentRole() === 'admin';
  }

  private bump(area: SyncArea) {
    const h = this.host.currentHousehold();
    if (h) this.host.realtime.bump(h.id, area);
  }

  private memberRows() {
    const self = {
      user_id: this.host.selfUserId,
      role: this.host.currentRole(),
      joined_at: '2026-12-01T00:00:00Z',
      profile: { display_name: this.host.selfDisplayName() },
    };
    return [
      self,
      ...this.members.map((m, i) => ({
        user_id: m.user_id,
        role: m.role,
        joined_at: `2026-12-0${Math.min(9, i + 2)}T00:00:00Z`,
        profile: { display_name: m.display_name },
      })),
    ];
  }

  private adminCount() {
    return this.memberRows().filter((m) => m.role === 'admin').length;
  }

  /** Returns a promise when it handled the request, otherwise null. */
  handle(route: Route, path: string, method: string, url: URL, select: string) {
    const req = route.request();
    const body = () => (req.postDataJSON() ?? {}) as Record<string, unknown>;
    const json = (b: unknown, status?: number) => this.host.json(route, b, status);
    const forbidden = (message: string) => json({ code: '42501', message }, 403);
    const eq = (name: string) => url.searchParams.get(name)?.replace(/^eq\./, '');

    // ---- members ----
    if (path === '/rest/v1/household_members' && method === 'GET' && !select.startsWith('role')) {
      const hid = eq('household_id');
      return json(hid && this.host.isMemberOf(hid) ? this.memberRows() : []);
    }
    if (path === '/rest/v1/household_members' && method === 'PATCH') {
      if (!this.isAdmin()) return json([]);
      const uid = eq('user_id');
      const role = body().role as 'admin' | 'member';
      if (uid === this.host.selfUserId) {
        if (role !== 'admin' && this.adminCount() <= 1) {
          return json({ code: '23514', message: 'A household must keep at least one admin' }, 400);
        }
        this.host.setSelfRole(role);
      } else {
        const m = this.members.find((x) => x.user_id === uid);
        if (!m) return json([]);
        if (m.role === 'admin' && role !== 'admin' && this.adminCount() <= 1) {
          return json({ code: '23514', message: 'A household must keep at least one admin' }, 400);
        }
        m.role = role;
      }
      this.bump('members');
      return json([{ user_id: uid }]);
    }
    if (path === '/rest/v1/household_members' && method === 'DELETE') {
      const uid = eq('user_id');
      if (uid === this.host.selfUserId) {
        if (this.host.currentRole() === 'admin' && this.adminCount() <= 1) {
          return json({ code: '23514', message: 'A household must keep at least one admin' }, 400);
        }
        this.bump('members');
        this.host.leaveCurrent();
        return json([{ user_id: uid }]);
      }
      if (!this.isAdmin()) return json([]);
      const before = this.members.length;
      this.members = this.members.filter((m) => m.user_id !== uid);
      if (before === this.members.length) return json([]);
      this.bump('members');
      return json([{ user_id: uid }]);
    }

    // ---- invites ----
    if (path === '/rest/v1/household_invites' && method === 'GET') {
      const hid = eq('household_id');
      if (!this.isAdmin()) return json([]);
      return json(
        this.invites
          .filter((i) => i.household_id === hid)
          .reverse()
          .map(
            ({
              id,
              role,
              created_at,
              expires_at,
              max_uses,
              use_count,
              last_used_at,
              revoked_at,
            }) => ({
              id,
              role,
              created_at,
              expires_at,
              max_uses,
              use_count,
              last_used_at,
              revoked_at,
            }),
          ),
      );
    }
    if (path === '/rest/v1/rpc/create_invite' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'create_invite', body: b });
      const h = this.host.currentHousehold();
      if (!this.isAdmin() || !h) return forbidden('Only a household admin can invite people');
      const inv = this.addInvite({
        household_id: h.id,
        household_name: h.name,
        role: b.p_role as 'admin' | 'member',
        max_uses: (b.p_max_uses as number) ?? 1,
        expires_at: new Date(
          (this.host.now?.() ?? Date.now()) + ((b.p_expires_in_days as number) ?? 7) * 86_400_000,
        ).toISOString(),
      });
      this.bump('sharing');
      return json({
        id: inv.id,
        token: inv.token,
        role: inv.role,
        expires_at: inv.expires_at,
        max_uses: inv.max_uses,
      });
    }
    if (path === '/rest/v1/rpc/revoke_invite' && method === 'POST') {
      const inv = this.invites.find((i) => i.id === body().p_invite);
      if (!this.isAdmin() || !inv) return forbidden('Only a household admin can revoke invites');
      inv.revoked_at ??= nowIso();
      this.bump('sharing');
      return json(null);
    }
    if (
      (path === '/rest/v1/rpc/invite_preview' || path === '/rest/v1/rpc/accept_invite') &&
      method === 'POST'
    ) {
      const fn = path.endsWith('preview') ? 'invite_preview' : 'accept_invite';
      const b = body();
      this.calls.push({ fn, body: b });
      const inv = this.invites.find((i) => i.token === b.p_token);
      const invalid = (message: string) => json({ code: 'MMINV', message }, 400);
      if (!inv || inv.revoked_at) {
        return invalid('This invite link is not valid. Ask a household admin for a new one.');
      }
      if (new Date(inv.expires_at) <= new Date()) {
        return invalid('This invite link has expired. Ask a household admin for a new one.');
      }
      const already = this.host.isMemberOf(inv.household_id);
      if (!already && inv.use_count >= inv.max_uses) {
        return invalid(
          'This invite link has already been used. Ask a household admin for a new one.',
        );
      }
      if (fn === 'invite_preview') {
        return json({
          household_id: inv.household_id,
          household_name: inv.household_name,
          role: inv.role,
          already_member: already,
          expires_at: inv.expires_at,
        });
      }
      if (!already) {
        inv.use_count += 1;
        inv.last_used_at = nowIso();
        this.host.joinHousehold({ id: inv.household_id, name: inv.household_name }, inv.role);
        this.host.realtime.bump(inv.household_id, 'members');
      }
      return json({ household_id: inv.household_id, already_member: already });
    }

    // ---- cook links (admin) ----
    if (path === '/rest/v1/cook_access_links' && method === 'GET') {
      if (!this.isAdmin()) return json([]);
      return json(
        [...this.cookLinks].reverse().map((l) => ({
          id: l.id,
          label: l.label,
          has_pin: l.pin !== null,
          upcoming_days: l.upcoming_days,
          show_prep_notes: l.show_prep_notes,
          expires_at: l.expires_at,
          revoked_at: l.revoked_at,
          locked_until: l.locked_until,
          last_used_at: l.last_used_at,
          created_at: l.created_at,
        })),
      );
    }
    if (path === '/rest/v1/cook_access_links' && method === 'DELETE') {
      const id = eq('id');
      if (!this.isAdmin()) return json([]);
      this.cookLinks = this.cookLinks.filter((l) => l.id !== id);
      this.bump('sharing');
      return json([{ id }]);
    }
    const linkAdmin = (id: unknown) => {
      const link = this.cookLinks.find((l) => l.id === id);
      return this.isAdmin() && link ? link : null;
    };
    if (path === '/rest/v1/rpc/create_cook_link' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'create_cook_link', body: b });
      if (!this.isAdmin()) return forbidden('Only a household admin can manage Cook View links');
      const pin = (b.p_pin as string | undefined) ?? null;
      if (pin !== null && !/^[0-9]{4,8}$/.test(pin)) {
        return json({ code: '23514', message: 'The PIN must be 4 to 8 digits' }, 400);
      }
      const link = this.addCookLink({
        label: b.p_label as string,
        pin,
        upcoming_days: (b.p_upcoming_days as number) ?? 0,
        show_prep_notes: (b.p_show_prep_notes as boolean) ?? true,
      });
      this.bump('sharing');
      return json({ id: link.id, token: link.token });
    }
    if (path === '/rest/v1/rpc/update_cook_link' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'update_cook_link', body: b });
      const link = linkAdmin(b.p_link);
      if (!link) return forbidden('Only a household admin can manage Cook View links');
      link.label = b.p_label as string;
      link.upcoming_days = b.p_upcoming_days as number;
      link.show_prep_notes = b.p_show_prep_notes as boolean;
      this.bump('sharing');
      return json(null);
    }
    if (path === '/rest/v1/rpc/set_cook_link_pin' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'set_cook_link_pin', body: b });
      const link = linkAdmin(b.p_link);
      if (!link) return forbidden('Only a household admin can manage Cook View links');
      link.pin = (b.p_pin as string | null) ?? null;
      link.failed_pin_attempts = 0;
      link.locked_until = null;
      link.sessions = [];
      this.bump('sharing');
      return json(null);
    }
    if (path === '/rest/v1/rpc/revoke_cook_link' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'revoke_cook_link', body: b });
      const link = linkAdmin(b.p_link);
      if (!link) return forbidden('Only a household admin can manage Cook View links');
      link.revoked_at ??= nowIso();
      link.sessions = [];
      this.bump('sharing');
      return json(null);
    }

    // ---- Cook View (anon) ----
    if (path === '/rest/v1/rpc/cook_open_session' && method === 'POST') {
      const b = body();
      this.calls.push({
        fn: 'cook_open_session',
        body: { p_token: '…', p_pin: b.p_pin ? '…' : null },
      });
      const link = this.cookLinks.find((l) => l.token === b.p_token);
      const usable =
        link && !link.revoked_at && !(link.expires_at && new Date(link.expires_at) <= new Date());
      if (!usable) return json({ status: 'invalid' });
      if (link.locked_until && new Date(link.locked_until) > new Date()) {
        return json({ status: 'locked', locked_until: link.locked_until });
      }
      const pin = (b.p_pin as string | undefined) ?? null;
      if (link.pin !== null) {
        if (!pin) return json({ status: 'pin_required' });
        if (pin !== link.pin) {
          link.failed_pin_attempts += 1;
          if (link.failed_pin_attempts >= 5) {
            link.failed_pin_attempts = 0;
            link.locked_until = new Date(Date.now() + 15 * 60_000).toISOString();
            return json({ status: 'locked', locked_until: link.locked_until });
          }
          return json({ status: 'wrong_pin', attempts_left: 5 - link.failed_pin_attempts });
        }
      }
      link.failed_pin_attempts = 0;
      link.locked_until = null;
      link.last_used_at = nowIso();
      const session = fakeToken('sess');
      link.sessions.push(session);
      return json({
        status: 'ok',
        session,
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      });
    }
    if (path === '/rest/v1/rpc/cook_get_menu' && method === 'POST') {
      const session = body().p_session as string;
      const link = this.cookLinks.find((l) => l.sessions.includes(session));
      if (!link || link.revoked_at) return json({ status: 'invalid' });
      return json(this.menu(link));
    }
    if (path === '/rest/v1/rpc/cook_end_session' && method === 'POST') {
      const session = body().p_session as string;
      for (const l of this.cookLinks) l.sessions = l.sessions.filter((s) => s !== session);
      return json(null);
    }
    return null;
  }

  private menu(link: FakeCookLink) {
    const h = this.host.currentHousehold()!;
    const today = this.host.today();
    const days = Array.from({ length: link.upcoming_days + 1 }, (_, n) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      const date = d.toISOString().slice(0, 10);
      const holiday = h.cook_holiday_weekdays.includes(d.getUTCDay());
      return {
        date,
        cook_holiday: holiday,
        meals: (['lunch', 'dinner'] as const).map((slot) => {
          const p = this.host.plans().find((x) => x.plan_date === date && x.slot === slot);
          if (!p) {
            return { slot, status: holiday ? 'cook_holiday' : 'unplanned', notes: null, items: [] };
          }
          if (p.approval !== 'approved')
            return { slot, status: 'not_final', notes: null, items: [] };
          return {
            slot,
            status: p.status,
            notes: p.notes,
            items: p.items.map((i) => {
              const dish = i.dish_id ? this.host.dishName(i.dish_id) : undefined;
              return {
                name: dish?.name ?? i.custom_name ?? '',
                role: i.role,
                prep_notes: link.show_prep_notes ? (dish?.prep_notes ?? null) : null,
              };
            }),
          };
        }),
      };
    });
    return {
      status: 'ok',
      household_name: h.name,
      label: link.label,
      today,
      generated_at: nowIso(),
      show_prep_notes: link.show_prep_notes,
      days,
    };
  }
}
