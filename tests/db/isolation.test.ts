import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

/**
 * M10 acceptance — household isolation for EVERY household-scoped table, discovered from the
 * catalogue (so tables added later are covered automatically): household B's admin and member
 * see none of household A's rows, A's own admin does, and anon sees nothing at all.
 */
let t: TestDb;
let adminA: string;
let adminB: string;
let memberB: string;
let houseA: string;
let houseB: string;
let tables: string[] = [];

const today = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
function pastWeekday(): string {
  const d = new Date(today);
  d.setUTCDate(d.getUTCDate() - 2);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() - 1);
  return iso(d);
}

beforeAll(async () => {
  t = await createTestDb();
  adminA = await t.createUser('a-admin@example.com');
  adminB = await t.createUser('b-admin@example.com');
  memberB = await t.createUser('b-member@example.com');
  const create = async (user: string, name: string) =>
    (
      await t.asUser(user, (tx) =>
        tx.query<{ id: string }>('select public.create_household($1) as id', [name]),
      )
    ).rows[0]!.id;
  houseA = await create(adminA, 'Household A');
  houseB = await create(adminB, 'Household B');
  await t.db.query(
    `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'member')`,
    [houseB, memberB],
  );

  // Give household A data in as many tables as possible, through the normal RPCs.
  const date = pastWeekday();
  const dish = async (name: string) =>
    (
      await t.db.query<{ id: string }>(
        'select id from public.dishes where household_id = $1 and name = $2 limit 1',
        [houseA, name],
      )
    ).rows[0]!.id;
  const kobi = await dish('Kobi');
  const roti = await dish('Roti');
  const rice = (
    await t.db.query<{ id: string }>(
      `select id from public.inventory_items where household_id = $1 and name = 'Rice'`,
      [houseA],
    )
  ).rows[0]!.id;
  const kg = (
    await t.db.query<{ id: string }>(
      `select id from public.units where household_id is null and code = 'kg'`,
    )
  ).rows[0]!.id;
  await t.asUser(adminA, async (tx) => {
    await tx.query(
      `select public.upsert_meal_plan($1, $2, 'lunch', 'planned', $3::jsonb, null, 'approved', null, true)`,
      [
        houseA,
        date,
        JSON.stringify([
          { dish_id: kobi, role: 'primary' },
          { dish_id: roti, role: 'accompaniment' },
        ]),
      ],
    );
    await tx.query(
      `select public.confirm_cooking($1, $2, 'lunch', 'cooked_as_planned', '[]'::jsonb, null, null, null)`,
      [houseA, date],
    );
    await tx.query(`select public.save_combination($1, $2, 'lunch', $3::jsonb)`, [
      houseA,
      'Kobi lunch',
      JSON.stringify([{ dish_id: kobi, role: 'primary' }]),
    ]);
    await tx.query(`select public.record_stock_transaction($1, 'adjust', 2, $2)`, [rice, kg]);
    await tx.query(`select public.create_invite($1, 'member'::public.member_role, 7, 1)`, [houseA]);
    await tx.query('select public.create_cook_link($1, $2, $3, $4, $5)', [
      houseA,
      'Kitchen',
      null,
      0,
      true,
    ]);
    await tx.query(
      `insert into public.meal_rules (household_id, name, trigger, effect, target_type, target_dish_id)
       values ($1, 'No Kobi', 'always', 'exclude', 'dish', $2)`,
      [houseA, kobi],
    );
    await tx.query(
      `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id, quantity, unit_id)
       values ($1, $2, $3, 0.1, $4)`,
      [houseA, roti, rice, kg],
    );
  });

  const { rows } = await t.db.query<{ table_name: string }>(
    `select c.table_name from information_schema.columns c
     join information_schema.tables tb
       on tb.table_schema = c.table_schema and tb.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'household_id'
       and tb.table_type = 'BASE TABLE'
     order by c.table_name`,
  );
  tables = rows.map((r) => r.table_name);
});

afterAll(async () => {
  await t.close();
});

async function countAs(
  user: string | 'anon',
  table: string,
  hid: string,
): Promise<number | 'denied'> {
  const sql = `select count(*)::int as n from public.${table} where household_id = $1`;
  try {
    const run = (tx: { query: typeof t.db.query }) => tx.query<{ n: number }>(sql, [hid]);
    const { rows } = user === 'anon' ? await t.asAnon(run) : await t.asUser(user, run);
    return rows[0]!.n;
  } catch (e) {
    if (/permission denied/.test((e as Error).message)) return 'denied';
    throw e;
  }
}

describe('household isolation across every household-scoped table', () => {
  it('discovers the household tables (sanity check)', () => {
    expect(tables.length).toBeGreaterThanOrEqual(25);
    for (const name of [
      'meal_plans',
      'cooking_history',
      'inventory_items',
      'stock_transactions',
      'shopping_list_items',
      'household_invites',
      'cook_access_links',
      'meal_rules',
    ]) {
      expect(tables).toContain(name);
    }
  });

  it("household A's data exists, and A's admin can read it", async () => {
    const populated: string[] = [];
    for (const table of tables) {
      const { rows } = await t.db.query<{ n: number }>(
        `select count(*)::int as n from public.${table} where household_id = $1`,
        [houseA],
      );
      if (rows[0]!.n > 0) populated.push(table);
    }
    // Most tables hold A's rows, so the next test proves real isolation, not empty tables.
    expect(populated.length).toBeGreaterThanOrEqual(20);
    for (const table of ['meal_plans', 'cooking_history', 'stock_transactions', 'meal_rules']) {
      expect(await countAs(adminA, table, houseA), table).toBeGreaterThan(0);
    }
  });

  it("household B's admin and member see none of A's rows in any table", async () => {
    const leaks: string[] = [];
    for (const table of tables) {
      for (const user of [adminB, memberB]) {
        const n = await countAs(user, table, houseA);
        if (n !== 0 && n !== 'denied') leaks.push(`${table}: ${n}`);
      }
    }
    expect(leaks).toEqual([]);
  });

  it('anon reads nothing from any household table', async () => {
    const leaks: string[] = [];
    for (const table of tables) {
      const n = await countAs('anon', table, houseA);
      if (n !== 'denied' && n !== 0) leaks.push(`${table}: ${n}`);
    }
    expect(leaks).toEqual([]);
  });
});
