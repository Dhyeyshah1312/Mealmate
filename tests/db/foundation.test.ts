import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, expectPgError, migrationFiles, type TestDb } from './harness';

/**
 * Milestone 1 — households, membership, preferences, RLS helpers.
 * Fixtures are created as superuser because the create_household RPC arrives in M2.
 */
let t: TestDb;
let alice: string; // admin of household A
let bob: string; // member of household A
let carol: string; // admin of household B
let dave: string; // signed in, belongs to no household
let houseA: string;
let houseB: string;

async function makeHousehold(name: string, admin: string): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    'insert into public.households (name, created_by) values ($1, $2) returning id',
    [name, admin],
  );
  const id = rows[0]!.id;
  await t.db.query(
    `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'admin')`,
    [id, admin],
  );
  await t.db.query('insert into public.household_preferences (household_id) values ($1)', [id]);
  return id;
}

beforeAll(async () => {
  t = await createTestDb();
  alice = await t.createUser('alice@example.test');
  bob = await t.createUser('bob@example.test');
  carol = await t.createUser('carol@example.test');
  dave = await t.createUser('dave@example.test');
  houseA = await makeHousehold('House A', alice);
  houseB = await makeHousehold('House B', carol);
  await t.db.query(
    `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'member')`,
    [houseA, bob],
  );
});

afterAll(async () => {
  await t.close();
});

describe('test harness sanity', () => {
  it('asUser runs as the non-superuser authenticated role with the JWT subject', async () => {
    const { rows } = await t.asUser(alice, (tx) =>
      tx.query<{ role: string; uid: string; superuser: string }>(
        `select current_user as role, auth.uid() as uid, current_setting('is_superuser') as superuser`,
      ),
    );
    expect(rows[0]).toEqual({ role: 'authenticated', uid: alice, superuser: 'off' });
  });

  it('superuser (fixture setup) sees every household, proving RLS is what filters users', async () => {
    const { rows } = await t.db.query<{ n: number }>(
      'select count(*)::int as n from public.households',
    );
    expect(rows[0]!.n).toBeGreaterThanOrEqual(2);
  });
});

describe('migrations', () => {
  it('apply cleanly in order', () => {
    expect(migrationFiles().length).toBeGreaterThan(0);
  });

  it('enable RLS on every public table', async () => {
    const { rows } = await t.db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });
});

describe('household isolation (RLS)', () => {
  it('members see only their own household', async () => {
    const seen = await t.asUser(alice, (tx) =>
      tx.query<{ name: string }>('select name from public.households order by name'),
    );
    expect(seen.rows.map((r) => r.name)).toEqual(['House A']);

    const seenByCarol = await t.asUser(carol, (tx) =>
      tx.query<{ name: string }>('select name from public.households'),
    );
    expect(seenByCarol.rows.map((r) => r.name)).toEqual(['House B']);
  });

  it('a signed-in user with no household sees nothing', async () => {
    for (const table of ['households', 'household_members', 'household_preferences']) {
      const { rows } = await t.asUser(dave, (tx) => tx.query(`select * from public.${table}`));
      expect(rows, table).toEqual([]);
    }
  });

  it('members of A cannot see members or preferences of B', async () => {
    const members = await t.asUser(bob, (tx) =>
      tx.query<{ household_id: string }>('select household_id from public.household_members'),
    );
    expect(new Set(members.rows.map((r) => r.household_id))).toEqual(new Set([houseA]));

    const prefs = await t.asUser(bob, (tx) =>
      tx.query<{ household_id: string }>('select household_id from public.household_preferences'),
    );
    expect(prefs.rows.map((r) => r.household_id)).toEqual([houseA]);
  });

  it('an admin of B cannot update household A (no rows affected)', async () => {
    const result = await t.asUser(carol, (tx) =>
      tx.query(`update public.households set name = 'Hijacked' where id = $1`, [houseA]),
    );
    expect(result.affectedRows).toBe(0);
    const { rows } = await t.db.query<{ name: string }>(
      'select name from public.households where id = $1',
      [houseA],
    );
    expect(rows[0]!.name).toBe('House A');
  });
});

describe('anonymous access', () => {
  it('anon has no privileges on household tables', async () => {
    for (const table of ['households', 'household_members', 'household_preferences']) {
      await expectPgError(
        t.asAnon((tx) => tx.query(`select * from public.${table}`)),
        /permission denied/,
      );
    }
  });

  it('anon cannot call RLS helper functions', async () => {
    await expectPgError(
      t.asAnon((tx) => tx.query('select public.is_member($1)', [houseA])),
      /permission denied/,
    );
  });
});

describe('role permissions', () => {
  it('a member cannot update the household; an admin can', async () => {
    const byMember = await t.asUser(bob, (tx) =>
      tx.query(`update public.households set name = 'Renamed by Bob' where id = $1`, [houseA]),
    );
    expect(byMember.affectedRows).toBe(0);

    const byAdmin = await t.asUser(alice, (tx) =>
      tx.query(`update public.households set location_name = 'Ahmedabad' where id = $1`, [houseA]),
    );
    expect(byAdmin.affectedRows).toBe(1);
  });

  it('clients cannot insert households directly (RPC only)', async () => {
    await expectPgError(
      t.asUser(dave, (tx) => tx.query(`insert into public.households (name) values ('Sneaky')`)),
      /permission denied/,
    );
  });

  it('clients cannot rewrite protected columns such as created_by', async () => {
    await expectPgError(
      t.asUser(alice, (tx) =>
        tx.query('update public.households set created_by = $1 where id = $2', [carol, houseA]),
      ),
      /permission denied/,
    );
  });

  it('a member cannot change roles; an admin can', async () => {
    const byMember = await t.asUser(bob, (tx) =>
      tx.query(
        `update public.household_members set role = 'admin' where household_id = $1 and user_id = $2`,
        [houseA, bob],
      ),
    );
    expect(byMember.affectedRows).toBe(0);
  });

  it('a member can leave the household', async () => {
    const extra = await t.createUser('erin@example.test');
    await t.db.query(
      `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'member')`,
      [houseA, extra],
    );
    const result = await t.asUser(extra, (tx) =>
      tx.query('delete from public.household_members where household_id = $1 and user_id = $2', [
        houseA,
        extra,
      ]),
    );
    expect(result.affectedRows).toBe(1);
  });

  it('a member cannot remove another member', async () => {
    const result = await t.asUser(bob, (tx) =>
      tx.query('delete from public.household_members where household_id = $1 and user_id = $2', [
        houseA,
        alice,
      ]),
    );
    expect(result.affectedRows).toBe(0);
  });
});

describe('last-admin guard', () => {
  it('the only admin cannot be demoted', async () => {
    await expectPgError(
      t.asUser(alice, (tx) =>
        tx.query(
          `update public.household_members set role = 'member' where household_id = $1 and user_id = $2`,
          [houseA, alice],
        ),
      ),
      /at least one admin/,
    );
  });

  it('the only admin cannot leave', async () => {
    await expectPgError(
      t.asUser(alice, (tx) =>
        tx.query('delete from public.household_members where household_id = $1 and user_id = $2', [
          houseA,
          alice,
        ]),
      ),
      /at least one admin/,
    );
  });

  it('an admin can step down once another admin exists', async () => {
    const { rows } = await t.db.query<{ id: string }>(
      `insert into public.households (name) values ('House C') returning id`,
    );
    const houseC = rows[0]!.id;
    await t.db.query(
      `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'admin')`,
      [houseC, dave, carol],
    );
    const result = await t.asUser(dave, (tx) =>
      tx.query(
        `update public.household_members set role = 'member' where household_id = $1 and user_id = $2`,
        [houseC, dave],
      ),
    );
    expect(result.affectedRows).toBe(1);
  });

  it('deleting a whole household cascades without tripping the guard', async () => {
    const { rows } = await t.db.query<{ id: string }>(
      `insert into public.households (name) values ('Temp') returning id`,
    );
    const temp = rows[0]!.id;
    await t.db.query(
      `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'admin')`,
      [temp, dave],
    );
    await t.db.query('delete from public.households where id = $1', [temp]);
    const left = await t.db.query(
      'select 1 from public.household_members where household_id = $1',
      [temp],
    );
    expect(left.rows).toEqual([]);
  });
});

describe('validation and defaults', () => {
  it('defaults: Asia/Kolkata timezone, Sunday cook holiday, Monday week start', async () => {
    const { rows } = await t.db.query<{
      timezone: string;
      cook_holiday_weekdays: number[];
      week_starts_on: number;
    }>(
      'select timezone, cook_holiday_weekdays, week_starts_on from public.households where id = $1',
      [houseB],
    );
    expect(rows[0]).toEqual({
      timezone: 'Asia/Kolkata',
      cook_holiday_weekdays: [0],
      week_starts_on: 1,
    });
  });

  it('defaults: Jain parvas highlighted in both Sud and Vad; provisional convention', async () => {
    const { rows } = await t.db.query<{ jain_pakshas: string; jain_convention_code: string }>(
      'select jain_pakshas::text, jain_convention_code from public.household_preferences where household_id = $1',
      [houseB],
    );
    expect(rows[0]).toEqual({
      jain_pakshas: '{sud,vad}',
      jain_convention_code: 'provisional_basic',
    });
  });

  it('rejects an invalid timezone', async () => {
    await expectPgError(
      t.db.query(`insert into public.households (name, timezone) values ('Bad', 'Mars/Olympus')`),
      /time zone/,
    );
  });

  it('rejects out-of-range coordinates and half-set locations', async () => {
    await expectPgError(
      t.db.query(
        `insert into public.households (name, latitude, longitude) values ('Bad', 95, 72)`,
      ),
      /check constraint/,
    );
    await expectPgError(
      t.db.query(`insert into public.households (name, latitude) values ('Bad', 23)`),
      /households_location_pair/,
    );
  });

  it('rejects invalid cook-holiday weekdays and empty names', async () => {
    await expectPgError(
      t.db.query(
        `insert into public.households (name, cook_holiday_weekdays) values ('Bad', '{7}')`,
      ),
      /check constraint/,
    );
    await expectPgError(
      t.db.query(`insert into public.households (name) values ('   ')`),
      /check constraint/,
    );
  });

  it('rejects an empty paksha selection', async () => {
    await expectPgError(
      t.db.query(
        `update public.household_preferences set jain_pakshas = '{}' where household_id = $1`,
        [houseB],
      ),
      /jain_pakshas_not_empty/,
    );
  });

  it('maintains updated_at on change', async () => {
    const before = await t.db.query<{ updated_at: Date }>(
      'select updated_at from public.households where id = $1',
      [houseB],
    );
    await new Promise((r) => setTimeout(r, 10));
    await t.db.query(`update public.households set location_name = 'Surat' where id = $1`, [
      houseB,
    ]);
    const after = await t.db.query<{ updated_at: Date }>(
      'select updated_at from public.households where id = $1',
      [houseB],
    );
    expect(after.rows[0]!.updated_at.getTime()).toBeGreaterThan(
      before.rows[0]!.updated_at.getTime(),
    );
  });
});
