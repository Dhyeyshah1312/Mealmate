import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Transaction } from '@electric-sql/pglite';
import { createTestDb, expectPgError, type TestDb } from './harness';

/** Milestone 6 — invites, member roles, Cook View links/sessions, realtime change signal. */
let t: TestDb;
let admin: string;
let member: string;
let joiner: string;
let outsider: string;
let otherAdmin: string;
let house: string;
let otherHouse: string;

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

async function createHousehold(userId: string, name: string): Promise<string> {
  const { rows } = await t.asUser(userId, (tx) =>
    tx.query<{ id: string }>('select public.create_household($1) as id', [name]),
  );
  return rows[0]!.id;
}

async function one<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await tx.query<{ r: T }>(sql, params);
  return rows[0]!.r;
}

function createInvite(
  user: string,
  hid: string,
  role = 'member',
  days = 7,
  uses = 1,
): Promise<{ id: string; token: string; role: string; expires_at: string }> {
  return t.asUser(user, (tx) =>
    one(tx, 'select public.create_invite($1, $2::public.member_role, $3, $4) as r', [
      hid,
      role,
      days,
      uses,
    ]),
  );
}

function acceptInvite(user: string, token: string) {
  return t.asUser(user, (tx) =>
    one<{ household_id: string; already_member: boolean }>(
      tx,
      'select public.accept_invite($1) as r',
      [token],
    ),
  );
}

function createCookLink(
  user: string,
  hid: string,
  opts: { label?: string; pin?: string | null; days?: number; notes?: boolean } = {},
) {
  return t.asUser(user, (tx) =>
    one<{ id: string; token: string }>(
      tx,
      'select public.create_cook_link($1, $2, $3, $4, $5) as r',
      [hid, opts.label ?? 'Kitchen phone', opts.pin ?? null, opts.days ?? 0, opts.notes ?? true],
    ),
  );
}

type OpenResult = {
  status: 'ok' | 'invalid' | 'pin_required' | 'wrong_pin' | 'locked';
  session?: string;
  attempts_left?: number;
  locked_until?: string;
};

function openSession(token: string, pin: string | null = null): Promise<OpenResult> {
  return t.asAnon((tx) =>
    one<OpenResult>(tx, 'select public.cook_open_session($1, $2) as r', [token, pin]),
  );
}

interface MenuItem {
  name: string;
  role: string;
  prep_notes: string | null;
}
interface Menu {
  status: string;
  household_name?: string;
  label?: string;
  today?: string;
  days?: {
    date: string;
    cook_holiday: boolean;
    meals: { slot: string; status: string; notes: string | null; items: MenuItem[] }[];
  }[];
}

function getMenu(session: string): Promise<Menu> {
  return t.asAnon((tx) => one<Menu>(tx, 'select public.cook_get_menu($1) as r', [session]));
}

async function todayIst(): Promise<string> {
  const { rows } = await t.db.query<{ d: string }>(
    `select to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as d`,
  );
  return rows[0]!.d;
}

beforeAll(async () => {
  t = await createTestDb();
  admin = await t.createUser('admin@example.com', { display_name: 'Asha' });
  member = await t.createUser('member@example.com', { display_name: 'Mehul' });
  joiner = await t.createUser('joiner@example.com', { display_name: 'Jaya' });
  outsider = await t.createUser('outsider@example.com', { display_name: 'Omar' });
  otherAdmin = await t.createUser('other@example.com', { display_name: 'Olga' });
  house = await createHousehold(admin, 'Shah family');
  otherHouse = await createHousehold(otherAdmin, 'Other family');
  // Tests must not depend on the weekday they run on.
  await t.db.query(`update public.households set cook_holiday_weekdays = '{}'`);
  const inv = await createInvite(admin, house);
  await acceptInvite(member, inv.token);
});

afterAll(async () => {
  await t.close();
});

describe('invites', () => {
  it('an admin creates an invite; the raw token is returned once and only its SHA-256 hash is stored', async () => {
    const inv = await createInvite(admin, house);
    expect(inv.token).toMatch(TOKEN_RE);
    const { rows } = await t.db.query<{ token_hash: string; matches: boolean }>(
      `select token_hash,
              token_hash = encode(extensions.digest(convert_to($2, 'UTF8'), 'sha256'), 'hex') as matches
       from public.household_invites where id = $1`,
      [inv.id, inv.token],
    );
    expect(rows[0]!.matches).toBe(true);
    expect(rows[0]!.token_hash).not.toContain(inv.token);
    const leaked = await t.db.query(
      `select 1 from public.household_invites where token_hash = $1 or token_hash like $2`,
      [inv.token, `%${inv.token}%`],
    );
    expect(leaked.rows).toHaveLength(0);
  });

  it('every token is different', async () => {
    const a = await createInvite(admin, house);
    const b = await createInvite(admin, house);
    expect(a.token).not.toBe(b.token);
  });

  it('members, outsiders and other households cannot create invites', async () => {
    await expectPgError(createInvite(member, house), /Only a household admin can invite/);
    await expectPgError(createInvite(outsider, house), /Only a household admin can invite/);
    await expectPgError(createInvite(otherAdmin, house), /Only a household admin can invite/);
  });

  it('only Admin and Member roles can be invited, with sane expiry and use limits', async () => {
    await expectPgError(createInvite(admin, house, 'cook'), /admin or a member only/);
    await expectPgError(createInvite(admin, house, 'member', 0), /1 to 30 days/);
    await expectPgError(createInvite(admin, house, 'member', 31), /1 to 30 days/);
    await expectPgError(createInvite(admin, house, 'member', 7, 0), /1 to 10 times/);
    await expectPgError(createInvite(admin, house, 'member', 7, 11), /1 to 10 times/);
  });

  it('accepting joins the right household with the invited role and selects it', async () => {
    const inv = await createInvite(admin, house, 'admin');
    const user = await t.createUser('newadmin@example.com');
    const res = await acceptInvite(user, inv.token);
    expect(res).toEqual({ household_id: house, already_member: false });
    const { rows } = await t.db.query<{ role: string; last: string }>(
      `select m.role, p.last_household_id as last from public.household_members m
       join public.profiles p on p.id = m.user_id where m.household_id = $1 and m.user_id = $2`,
      [house, user],
    );
    expect(rows[0]).toEqual({ role: 'admin', last: house });
  });

  it('a single-use invite cannot be used twice', async () => {
    const inv = await createInvite(admin, house);
    await acceptInvite(joiner, inv.token);
    const second = await t.createUser('second@example.com');
    await expectPgError(acceptInvite(second, inv.token), /already been used/);
  });

  it('an existing member accepting is a safe no-op: no use consumed, role unchanged', async () => {
    const inv = await createInvite(admin, house, 'admin');
    const res = await acceptInvite(member, inv.token);
    expect(res).toEqual({ household_id: house, already_member: true });
    const { rows } = await t.db.query<{ use_count: number; role: string }>(
      `select i.use_count, m.role from public.household_invites i, public.household_members m
       where i.id = $1 and m.household_id = $2 and m.user_id = $3`,
      [inv.id, house, member],
    );
    expect(rows[0]).toEqual({ use_count: 0, role: 'member' });
  });

  it('multi-use invites count uses', async () => {
    const inv = await createInvite(admin, house, 'member', 7, 2);
    await acceptInvite(await t.createUser('m1@example.com'), inv.token);
    await acceptInvite(await t.createUser('m2@example.com'), inv.token);
    await expectPgError(
      acceptInvite(await t.createUser('m3@example.com'), inv.token),
      /already been used/,
    );
  });

  it('expired, revoked, malformed and unknown invites are refused', async () => {
    const expired = await createInvite(admin, house);
    await t.db.query(
      `update public.household_invites set created_at = now() - interval '9 days',
       expires_at = now() - interval '1 day' where id = $1`,
      [expired.id],
    );
    await expectPgError(acceptInvite(outsider, expired.token), /has expired/);

    const revoked = await createInvite(admin, house);
    await t.asUser(admin, (tx) => tx.query('select public.revoke_invite($1)', [revoked.id]));
    await expectPgError(acceptInvite(outsider, revoked.token), /not valid/);

    await expectPgError(acceptInvite(outsider, 'not-a-token'), /not valid/);
    await expectPgError(acceptInvite(outsider, 'A'.repeat(43)), /not valid/);
    await expectPgError(acceptInvite(outsider, ''), /not valid/);
    // The outsider never joined.
    const { rows } = await t.db.query(
      'select 1 from public.household_members where household_id = $1 and user_id = $2',
      [house, outsider],
    );
    expect(rows).toHaveLength(0);
  });

  it('invite errors carry the MMINV code', async () => {
    try {
      await acceptInvite(outsider, 'A'.repeat(43));
      expect.unreachable();
    } catch (e) {
      expect((e as { code?: string }).code).toBe('MMINV');
    }
  });

  it('preview shows the household name and role without joining', async () => {
    const inv = await createInvite(admin, house);
    const preview = await t.asUser(outsider, (tx) =>
      one<Record<string, unknown>>(tx, 'select public.invite_preview($1) as r', [inv.token]),
    );
    expect(preview).toMatchObject({
      household_id: house,
      household_name: 'Shah family',
      role: 'member',
      already_member: false,
    });
    const { rows } = await t.db.query(
      'select use_count from public.household_invites where id = $1',
      [inv.id],
    );
    expect(rows[0]).toEqual({ use_count: 0 });
  });

  it('anonymous users cannot preview or accept invites', async () => {
    const inv = await createInvite(admin, house);
    await expectPgError(
      t.asAnon((tx) => tx.query('select public.accept_invite($1)', [inv.token])),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) => tx.query('select public.invite_preview($1)', [inv.token])),
      /permission denied/,
    );
  });

  it('only admins can revoke, and only their own household’s invites', async () => {
    const inv = await createInvite(admin, house);
    await expectPgError(
      t.asUser(member, (tx) => tx.query('select public.revoke_invite($1)', [inv.id])),
      /Only a household admin can revoke/,
    );
    await expectPgError(
      t.asUser(otherAdmin, (tx) => tx.query('select public.revoke_invite($1)', [inv.id])),
      /Only a household admin can revoke/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('select public.revoke_invite($1)', ['00000000-0000-0000-0000-000000000000']),
      ),
      /Only a household admin can revoke/,
    );
  });

  it('admins list invites without the token hash; members and other households see nothing', async () => {
    const list = await t.asUser(admin, (tx) =>
      tx.query('select id, role, use_count from public.household_invites where household_id = $1', [
        house,
      ]),
    );
    expect(list.rows.length).toBeGreaterThan(0);
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('select token_hash from public.household_invites')),
      /permission denied/,
    );
    const asMember = await t.asUser(member, (tx) =>
      tx.query('select id from public.household_invites'),
    );
    expect(asMember.rows).toHaveLength(0);
    const asOther = await t.asUser(otherAdmin, (tx) =>
      tx.query('select id from public.household_invites where household_id = $1', [house]),
    );
    expect(asOther.rows).toHaveLength(0);
  });

  it('clients cannot insert or update invites directly', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.household_invites (household_id, token_hash, expires_at)
           values ($1, repeat('a', 64), now() + interval '1 day')`,
          [house],
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('update public.household_invites set use_count = 0 where household_id = $1', [
          house,
        ]),
      ),
      /permission denied/,
    );
  });
});

describe('member roles', () => {
  it('an admin can promote and demote members; members cannot change roles', async () => {
    const u = await t.createUser('roles@example.com');
    await acceptInvite(u, (await createInvite(admin, house)).token);
    const denied = await t.asUser(member, (tx) =>
      tx.query(
        `update public.household_members set role = 'admin'
         where household_id = $1 and user_id = $2 returning user_id`,
        [house, u],
      ),
    );
    expect(denied.rows).toHaveLength(0);
    const ok = await t.asUser(admin, (tx) =>
      tx.query(
        `update public.household_members set role = 'admin'
         where household_id = $1 and user_id = $2 returning user_id`,
        [house, u],
      ),
    );
    expect(ok.rows).toHaveLength(1);
  });

  it('the last admin cannot leave or be demoted', async () => {
    const solo = await t.createUser('solo@example.com');
    const hid = await createHousehold(solo, 'Solo');
    await expectPgError(
      t.asUser(solo, (tx) =>
        tx.query(`delete from public.household_members where household_id = $1`, [hid]),
      ),
      /at least one admin/,
    );
  });
});

describe('cook links: management', () => {
  it('only admins create links; the token is returned once and stored hashed; the PIN is bcrypt', async () => {
    const link = await createCookLink(admin, house, { pin: '4321' });
    expect(link.token).toMatch(TOKEN_RE);
    const { rows } = await t.db.query<{ token_hash: string; pin_hash: string; ok: boolean }>(
      `select token_hash, pin_hash,
              token_hash = encode(extensions.digest(convert_to($2, 'UTF8'), 'sha256'), 'hex') as ok
       from public.cook_access_links where id = $1`,
      [link.id, link.token],
    );
    expect(rows[0]!.ok).toBe(true);
    expect(rows[0]!.pin_hash).toMatch(/^\$2a\$08\$/);
    expect(rows[0]!.pin_hash).not.toContain('4321');

    await expectPgError(createCookLink(member, house), /Only a household admin/);
    await expectPgError(createCookLink(outsider, house), /Only a household admin/);
    await expectPgError(createCookLink(otherAdmin, house), /Only a household admin/);
  });

  it('validates the PIN format and window', async () => {
    await expectPgError(createCookLink(admin, house, { pin: '123' }), /4 to 8 digits/);
    await expectPgError(createCookLink(admin, house, { pin: '12345678901' }), /4 to 8 digits/);
    await expectPgError(createCookLink(admin, house, { pin: 'abcd' }), /4 to 8 digits/);
    await expectPgError(createCookLink(admin, house, { days: 8 }), /check constraint/);
  });

  it('admins see links without token or PIN hashes; members and other households see nothing', async () => {
    const list = await t.asUser(admin, (tx) =>
      tx.query<{ has_pin: boolean }>(
        'select id, label, has_pin from public.cook_access_links where household_id = $1',
        [house],
      ),
    );
    expect(list.rows.length).toBeGreaterThan(0);
    for (const col of ['token_hash', 'pin_hash']) {
      await expectPgError(
        t.asUser(admin, (tx) => tx.query(`select ${col} from public.cook_access_links`)),
        /permission denied/,
      );
    }
    expect(
      (await t.asUser(member, (tx) => tx.query('select id from public.cook_access_links'))).rows,
    ).toHaveLength(0);
    expect(
      (await t.asUser(otherAdmin, (tx) => tx.query('select id from public.cook_access_links')))
        .rows,
    ).toHaveLength(0);
  });

  it('nobody but the security-definer functions can touch sessions', async () => {
    for (const run of [
      (fn: (tx: Transaction) => Promise<unknown>) => t.asUser(admin, fn),
      (fn: (tx: Transaction) => Promise<unknown>) => t.asAnon(fn),
    ]) {
      await expectPgError(
        run((tx) => tx.query('select * from public.cook_link_sessions')),
        /permission denied/,
      );
    }
  });

  it('members and other households cannot manage someone else’s link', async () => {
    const link = await createCookLink(admin, house);
    for (const user of [member, otherAdmin, outsider]) {
      await expectPgError(
        t.asUser(user, (tx) => tx.query('select public.revoke_cook_link($1)', [link.id])),
        /Only a household admin/,
      );
      await expectPgError(
        t.asUser(user, (tx) =>
          tx.query('select public.set_cook_link_pin($1, $2)', [link.id, '1111']),
        ),
        /Only a household admin/,
      );
      await expectPgError(
        t.asUser(user, (tx) =>
          tx.query('select public.update_cook_link($1, $2, $3, $4)', [link.id, 'x', 1, true]),
        ),
        /Only a household admin/,
      );
    }
    expect((await openSession(link.token)).status).toBe('ok');
  });

  it('clients cannot insert or update links directly', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(`update public.cook_access_links set revoked_at = null, failed_pin_attempts = 0`),
      ),
      /permission denied/,
    );
  });
});

describe('cook links: access', () => {
  it('a link without a PIN opens a session; the session token is stored hashed', async () => {
    const link = await createCookLink(admin, house);
    const res = await openSession(link.token);
    expect(res.status).toBe('ok');
    expect(res.session).toMatch(TOKEN_RE);
    const { rows } = await t.db.query<{ n: number }>(
      `select count(*)::int as n from public.cook_link_sessions
       where link_id = $1 and session_hash = encode(extensions.digest(convert_to($2, 'UTF8'), 'sha256'), 'hex')`,
      [link.id, res.session],
    );
    expect(rows[0]!.n).toBe(1);
    expect(
      (
        await t.db.query('select 1 from public.cook_link_sessions where session_hash = $1', [
          res.session,
        ])
      ).rows,
    ).toHaveLength(0);
  });

  it('invalid, malformed and unknown tokens all look the same', async () => {
    for (const token of ['', 'abc', 'A'.repeat(43), 'A'.repeat(44), "x' or 1=1 --"]) {
      expect((await openSession(token)).status).toBe('invalid');
    }
    expect((await getMenu('A'.repeat(43))).status).toBe('invalid');
    expect((await getMenu('nope')).status).toBe('invalid');
  });

  it('a PIN is required; a correct PIN opens; a wrong PIN counts down', async () => {
    const link = await createCookLink(admin, house, { pin: '2468' });
    expect((await openSession(link.token)).status).toBe('pin_required');
    const wrong = await openSession(link.token, '1111');
    expect(wrong).toEqual({ status: 'wrong_pin', attempts_left: 4 });
    const ok = await openSession(link.token, '2468');
    expect(ok.status).toBe('ok');
    // Success resets the counter.
    const { rows } = await t.db.query(
      'select failed_pin_attempts from public.cook_access_links where id = $1',
      [link.id],
    );
    expect(rows[0]).toEqual({ failed_pin_attempts: 0 });
  });

  it('five wrong PINs lock the link for 15 minutes — even the right PIN is refused while locked', async () => {
    const link = await createCookLink(admin, house, { pin: '2468' });
    const results: OpenResult[] = [];
    for (let i = 0; i < 5; i++) results.push(await openSession(link.token, '0000'));
    expect(results.slice(0, 4).map((r) => r.attempts_left)).toEqual([4, 3, 2, 1]);
    expect(results[4]!.status).toBe('locked');
    expect((await openSession(link.token, '2468')).status).toBe('locked');

    const { rows } = await t.db.query<{ minutes: number }>(
      `select round(extract(epoch from locked_until - now()) / 60)::int as minutes
       from public.cook_access_links where id = $1`,
      [link.id],
    );
    expect(rows[0]!.minutes).toBe(15);

    // After the lock expires the right PIN works again.
    await t.db.query(
      `update public.cook_access_links set locked_until = now() - interval '1 second' where id = $1`,
      [link.id],
    );
    expect((await openSession(link.token, '2468')).status).toBe('ok');
  });

  it('an admin resetting the PIN clears the lock and signs every device out', async () => {
    const link = await createCookLink(admin, house, { pin: '2468' });
    const s = (await openSession(link.token, '2468')).session!;
    for (let i = 0; i < 5; i++) await openSession(link.token, '0000');
    await t.asUser(admin, (tx) =>
      tx.query('select public.set_cook_link_pin($1, $2)', [link.id, '9999']),
    );
    expect((await getMenu(s)).status).toBe('invalid');
    expect((await openSession(link.token, '2468')).status).toBe('wrong_pin');
    expect((await openSession(link.token, '9999')).status).toBe('ok');
    // Clearing the PIN.
    await t.asUser(admin, (tx) => tx.query('select public.set_cook_link_pin($1, null)', [link.id]));
    expect((await openSession(link.token)).status).toBe('ok');
  });

  it('revoking a link invalidates existing sessions immediately and refuses new ones', async () => {
    const link = await createCookLink(admin, house);
    const s = (await openSession(link.token)).session!;
    expect((await getMenu(s)).status).toBe('ok');
    await t.asUser(admin, (tx) => tx.query('select public.revoke_cook_link($1)', [link.id]));
    expect((await getMenu(s)).status).toBe('invalid');
    expect((await openSession(link.token)).status).toBe('invalid');
    const { rows } = await t.db.query(
      'select 1 from public.cook_link_sessions where link_id = $1',
      [link.id],
    );
    expect(rows).toHaveLength(0);
  });

  it('expired sessions and expired links are refused', async () => {
    const link = await createCookLink(admin, house);
    const s = (await openSession(link.token)).session!;
    await t.db.query(
      `update public.cook_link_sessions set expires_at = now() - interval '1 second' where link_id = $1`,
      [link.id],
    );
    expect((await getMenu(s)).status).toBe('invalid');

    const s2 = (await openSession(link.token)).session!;
    expect((await getMenu(s2)).status).toBe('ok');
    await t.db.query(
      `update public.cook_access_links set expires_at = now() - interval '1 second' where id = $1`,
      [link.id],
    );
    expect((await getMenu(s2)).status).toBe('invalid');
    expect((await openSession(link.token)).status).toBe('invalid');
  });

  it('sessions last 30 days, never beyond the link’s own expiry', async () => {
    const link = await createCookLink(admin, house);
    await openSession(link.token);
    const { rows } = await t.db.query<{ days: number }>(
      `select round(extract(epoch from expires_at - now()) / 86400)::int as days
       from public.cook_link_sessions where link_id = $1`,
      [link.id],
    );
    expect(rows[0]!.days).toBe(30);

    await t.asUser(admin, (tx) =>
      tx.query(`select public.update_cook_link($1, 'Short', 0, true, now() + interval '2 days')`, [
        link.id,
      ]),
    );
    const after = await t.db.query<{ days: number }>(
      `select max(round(extract(epoch from expires_at - now()) / 86400))::int as days
       from public.cook_link_sessions where link_id = $1`,
      [link.id],
    );
    expect(after.rows[0]!.days).toBe(2);
  });

  it('the cook can sign a device out', async () => {
    const link = await createCookLink(admin, house);
    const s = (await openSession(link.token)).session!;
    await t.asAnon((tx) => tx.query('select public.cook_end_session($1)', [s]));
    expect((await getMenu(s)).status).toBe('invalid');
  });
});

describe('cook view: menu content and read-only access', () => {
  let session: string;
  let today: string;

  beforeAll(async () => {
    today = await todayIst();
    // Earlier tests used up the 10-active-links allowance.
    await t.db.query(
      'update public.cook_access_links set revoked_at = now() where household_id = $1',
      [house],
    );
    const dal = (
      await t.db.query<{ id: string }>(
        `select id from public.dishes where household_id = $1 and name = 'Dal Fry'`,
        [house],
      )
    ).rows[0];
    const dinnerDish = dal?.id;
    await t.db.query(`update public.dishes set prep_notes = 'Less salt, no garlic' where id = $1`, [
      dinnerDish,
    ]);
    await t.asUser(admin, (tx) =>
      tx.query(
        `select public.upsert_meal_plan($1, $2::date, 'dinner', 'planned', $3::jsonb, 'Serve by 8', 'approved')`,
        [
          house,
          today,
          JSON.stringify([
            { dish_id: dinnerDish, role: 'dinner_dish' },
            { custom_name: 'Khichdi', role: 'dinner_dish' },
          ]),
        ],
      ),
    );
    await t.asUser(admin, (tx) =>
      tx.query(
        `select public.upsert_meal_plan($1, ($2::date + 1), 'dinner', 'planned', $3::jsonb, null, 'draft')`,
        [house, today, JSON.stringify([{ custom_name: 'Secret draft', role: 'dinner_dish' }])],
      ),
    );
    // Another household's plan for the same day must never appear.
    await t.asUser(otherAdmin, (tx) =>
      tx.query(
        `select public.upsert_meal_plan($1, $2::date, 'dinner', 'planned', $3::jsonb, 'Other notes', 'approved')`,
        [otherHouse, today, JSON.stringify([{ custom_name: 'Other dish', role: 'dinner_dish' }])],
      ),
    );
    const link = await createCookLink(admin, house, { days: 2 });
    session = (await openSession(link.token)).session!;
  });

  it('returns today plus the configured upcoming days, approved meals only', async () => {
    const menu = await getMenu(session);
    expect(menu.status).toBe('ok');
    expect(menu.household_name).toBe('Shah family');
    expect(menu.today).toBe(today);
    expect(menu.days).toHaveLength(3);
    const day0 = menu.days![0]!;
    expect(day0.date).toBe(today);
    expect(day0.meals.map((m) => m.slot)).toEqual(['lunch', 'dinner']);
    expect(day0.meals[0]!.status).toBe('unplanned');
    const dinner = day0.meals[1]!;
    expect(dinner.status).toBe('planned');
    expect(dinner.notes).toBe('Serve by 8');
    expect(dinner.items).toEqual([
      { name: 'Dal Fry', role: 'dinner_dish', prep_notes: 'Less salt, no garlic' },
      { name: 'Khichdi', role: 'dinner_dish', prep_notes: null },
    ]);
    // Draft: shown as not final, with no dishes.
    expect(menu.days![1]!.meals[1]).toEqual({
      slot: 'dinner',
      status: 'not_final',
      notes: null,
      items: [],
    });
    const json = JSON.stringify(menu);
    expect(json).not.toContain('Secret draft');
    expect(json).not.toContain('Other dish');
    expect(json).not.toContain('Other notes');
    // No ids, emails or member data.
    expect(json).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(json).not.toContain('@example.com');
  });

  it('hides prep notes when the link is set not to show them', async () => {
    const link = await createCookLink(admin, house, { notes: false });
    const s = (await openSession(link.token)).session!;
    const menu = await getMenu(s);
    const items = menu.days![0]!.meals[1]!.items;
    expect(items.every((i) => i.prep_notes === null)).toBe(true);
  });

  it('shows Cook Holiday on the household’s cook-holiday weekdays', async () => {
    await t.db.query(
      `update public.households set cook_holiday_weekdays = '{0,1,2,3,4,5,6}' where id = $1`,
      [house],
    );
    try {
      const menu = await getMenu(session);
      expect(menu.days![0]!.cook_holiday).toBe(true);
      expect(menu.days![0]!.meals[0]!.status).toBe('cook_holiday');
    } finally {
      await t.db.query(`update public.households set cook_holiday_weekdays = '{}' where id = $1`, [
        house,
      ]);
    }
  });

  it('anon has no table privileges and only the three cook functions', async () => {
    for (const table of [
      'household_invites',
      'cook_access_links',
      'cook_link_sessions',
      'household_sync',
      'meal_plans',
      'dishes',
    ]) {
      await expectPgError(
        t.asAnon((tx) => tx.query(`select * from public.${table}`)),
        /permission denied/,
      );
    }
    const { rows } = await t.db.query<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
         and p.prorettype <> 'trigger'::regtype
       order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual([
      'cook_end_session',
      'cook_get_menu',
      'cook_open_session',
    ]);
  });

  it('anon cannot call any write RPC, even holding a valid session', async () => {
    await expectPgError(
      t.asAnon((tx) =>
        tx.query(`select public.upsert_meal_plan($1, current_date, 'lunch', 'unplanned')`, [house]),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) => tx.query('select public.create_cook_link($1, $2)', [house, 'x'])),
      /permission denied/,
    );
  });
});

describe('realtime change signal', () => {
  async function sync(hid: string) {
    const { rows } = await t.db.query<Record<string, string>>(
      `select plans_rev::text as plans, catalogue_rev::text as catalogue, members_rev::text as members,
              settings_rev::text as settings, sharing_rev::text as sharing
       from public.household_sync where household_id = $1`,
      [hid],
    );
    return rows[0]!;
  }

  it('every household has a sync row, published to supabase_realtime (and nothing sensitive is)', async () => {
    const { rows } = await t.db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`,
    );
    expect(rows.map((r) => r.tablename)).toEqual(['household_sync']);
    const missing = await t.db.query(
      `select h.id from public.households h left join public.household_sync s on s.household_id = h.id
       where s.household_id is null`,
    );
    expect(missing.rows).toHaveLength(0);
  });

  it('planning bumps plans_rev once and leaves other areas and other households alone', async () => {
    const before = await sync(house);
    const otherBefore = await sync(otherHouse);
    const today = await todayIst();
    await t.asUser(member, (tx) =>
      tx.query(
        `select public.upsert_meal_plan($1, ($2::date + 5), 'dinner', 'planned', $3::jsonb, null, 'approved')`,
        [house, today, JSON.stringify([{ custom_name: 'Pulao', role: 'dinner_dish' }])],
      ),
    );
    const after = await sync(house);
    expect(after.plans).not.toBe(before.plans);
    expect(after.catalogue).toBe(before.catalogue);
    expect(after.members).toBe(before.members);
    expect(await sync(otherHouse)).toEqual(otherBefore);
  });

  it('member, settings and sharing changes bump their own areas', async () => {
    const b1 = await sync(house);
    await acceptInvite(
      await t.createUser('sync@example.com'),
      (await createInvite(admin, house)).token,
    );
    const b2 = await sync(house);
    expect(b2.members).not.toBe(b1.members);
    expect(b2.sharing).not.toBe(b1.sharing);
    await t.asUser(admin, (tx) =>
      tx.query(`update public.households set name = 'Shah family' where id = $1`, [house]),
    );
    expect((await sync(house)).settings).not.toBe(b2.settings);
  });

  it('members read only their own households’ sync rows; clients cannot write them', async () => {
    const mine = await t.asUser(member, (tx) =>
      tx.query('select household_id from public.household_sync'),
    );
    expect(mine.rows).toEqual([{ household_id: house }]);
    const none = await t.asUser(outsider, (tx) =>
      tx.query('select household_id from public.household_sync'),
    );
    expect(none.rows).toHaveLength(0);
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('update public.household_sync set plans_rev = 1')),
      /permission denied/,
    );
  });

  it('deleting a household still works (sync triggers skip it)', async () => {
    const u = await t.createUser('deleter@example.com');
    const hid = await createHousehold(u, 'Temp');
    await createCookLink(u, hid);
    await t.db.query('delete from public.households where id = $1', [hid]);
    expect(
      (await t.db.query('select 1 from public.household_sync where household_id = $1', [hid])).rows,
    ).toHaveLength(0);
  });
});
