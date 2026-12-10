import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, expectPgError, type TestDb } from './harness';

/** Milestone 2 — profiles, create_household, household switching. */
let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});

afterAll(async () => {
  await t.close();
});

async function createHousehold(
  userId: string,
  args: { name: string; tz?: string; place?: string; lat?: number; lon?: number },
): Promise<string> {
  const { rows } = await t.asUser(userId, (tx) =>
    tx.query<{ id: string }>('select public.create_household($1, $2, $3, $4, $5) as id', [
      args.name,
      args.tz ?? 'Asia/Kolkata',
      args.place ?? null,
      args.lat ?? null,
      args.lon ?? null,
    ]),
  );
  return rows[0]!.id;
}

describe('profiles', () => {
  it('are created automatically on sign-up, named from metadata or email', async () => {
    const withMeta = await t.createUser('priya@example.test', { display_name: 'Priya Shah' });
    const withoutMeta = await t.createUser('rahul.mehta@example.test');
    const { rows } = await t.db.query<{ id: string; display_name: string }>(
      'select id, display_name from public.profiles where id = any($1)',
      [[withMeta, withoutMeta]],
    );
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.display_name]));
    expect(byId[withMeta]).toBe('Priya Shah');
    expect(byId[withoutMeta]).toBe('rahul.mehta');
  });

  it('do not store email addresses', async () => {
    const { rows } = await t.db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'profiles'`,
    );
    expect(rows.map((r) => r.column_name)).not.toContain('email');
  });

  it('are visible to yourself and household co-members only', async () => {
    const a = await t.createUser('a@example.test');
    const b = await t.createUser('b@example.test');
    const stranger = await t.createUser('stranger@example.test');
    const house = await createHousehold(a, { name: 'Shared' });
    await t.db.query(
      `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'member')`,
      [house, b],
    );

    const seenByA = await t.asUser(a, (tx) =>
      tx.query<{ id: string }>('select id from public.profiles'),
    );
    expect(new Set(seenByA.rows.map((r) => r.id))).toEqual(new Set([a, b]));

    const seenByStranger = await t.asUser(stranger, (tx) =>
      tx.query<{ id: string }>('select id from public.profiles'),
    );
    expect(seenByStranger.rows.map((r) => r.id)).toEqual([stranger]);
  });

  it('can only be updated by their owner', async () => {
    const a = await t.createUser('owner@example.test');
    const b = await t.createUser('other@example.test');
    const own = await t.asUser(a, (tx) =>
      tx.query(`update public.profiles set display_name = 'Me' where id = $1`, [a]),
    );
    expect(own.affectedRows).toBe(1);
    const others = await t.asUser(a, (tx) =>
      tx.query(`update public.profiles set display_name = 'Hacked' where id = $1`, [b]),
    );
    expect(others.affectedRows).toBe(0);
  });

  it('cannot point last_household_id at a household you do not belong to', async () => {
    const a = await t.createUser('switcher@example.test');
    const b = await t.createUser('foreign-admin@example.test');
    const foreign = await createHousehold(b, { name: 'Foreign' });
    await expectPgError(
      t.asUser(a, (tx) =>
        tx.query('update public.profiles set last_household_id = $1 where id = $2', [foreign, a]),
      ),
      /row-level security/,
    );
  });
});

describe('create_household', () => {
  it('creates the household, admin membership and preferences, and selects it', async () => {
    const u = await t.createUser('founder@example.test');
    const id = await createHousehold(u, {
      name: '  Shah Family  ',
      place: 'Ahmedabad, Gujarat',
      lat: 23.0225,
      lon: 72.5714,
    });

    const house = await t.asUser(u, (tx) =>
      tx.query<{ name: string; timezone: string; latitude: string; created_by: string }>(
        'select name, timezone, latitude, created_by from public.households where id = $1',
        [id],
      ),
    );
    expect(house.rows[0]).toMatchObject({
      name: 'Shah Family',
      timezone: 'Asia/Kolkata',
      latitude: '23.02250',
      created_by: u,
    });

    const member = await t.asUser(u, (tx) =>
      tx.query<{ role: string }>(
        'select role from public.household_members where household_id = $1 and user_id = $2',
        [id, u],
      ),
    );
    expect(member.rows[0]!.role).toBe('admin');

    const prefs = await t.asUser(u, (tx) =>
      tx.query<{ jain_pakshas: string }>(
        'select jain_pakshas::text from public.household_preferences where household_id = $1',
        [id],
      ),
    );
    expect(prefs.rows[0]!.jain_pakshas).toBe('{sud,vad}');

    const profile = await t.asUser(u, (tx) =>
      tx.query<{ last_household_id: string }>(
        'select last_household_id from public.profiles where id = $1',
        [u],
      ),
    );
    expect(profile.rows[0]!.last_household_id).toBe(id);
  });

  it('is atomic: an invalid timezone leaves nothing behind', async () => {
    const u = await t.createUser('atomic@example.test');
    await expectPgError(createHousehold(u, { name: 'Broken', tz: 'Not/AZone' }), /time zone/);
    const { rows } = await t.db.query(
      `select 1 from public.households where name = 'Broken'
       union all select 1 from public.household_members where user_id = $1`,
      [u],
    );
    expect(rows).toEqual([]);
  });

  it('validates the name and coordinates', async () => {
    const u = await t.createUser('validate@example.test');
    await expectPgError(createHousehold(u, { name: '' }), /check constraint/);
    await expectPgError(createHousehold(u, { name: 'X', lat: 100, lon: 72 }), /check constraint/);
    await expectPgError(createHousehold(u, { name: 'X', lat: 23 }), /households_location_pair/);
  });

  it('is not callable by anonymous users', async () => {
    await expectPgError(
      t.asAnon((tx) => tx.query(`select public.create_household('Anon house')`)),
      /permission denied/,
    );
  });

  it('a user can create several households and only sees their own', async () => {
    const u = await t.createUser('multi@example.test');
    const other = await t.createUser('multi-other@example.test');
    const h1 = await createHousehold(u, { name: 'Home' });
    const h2 = await createHousehold(u, { name: 'Parents' });
    await createHousehold(other, { name: 'Not mine' });
    const { rows } = await t.asUser(u, (tx) =>
      tx.query<{ id: string }>('select id from public.households order by name'),
    );
    expect(rows.map((r) => r.id)).toEqual([h1, h2]);
  });

  it('admins can edit location and timezone afterwards (owner decision)', async () => {
    const u = await t.createUser('editor@example.test');
    const id = await createHousehold(u, { name: 'Editable' });
    const result = await t.asUser(u, (tx) =>
      tx.query(
        `update public.households
         set location_name = 'Mumbai', latitude = 19.076, longitude = 72.8777, timezone = 'Asia/Kolkata'
         where id = $1`,
        [id],
      ),
    );
    expect(result.affectedRows).toBe(1);
  });

  it('caps the number of households per user', async () => {
    const u = await t.createUser('hoarder@example.test');
    for (let i = 0; i < 20; i++) await createHousehold(u, { name: `H${i}` });
    await expectPgError(createHousehold(u, { name: 'One too many' }), /maximum number/);
  });
});
