import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Transaction } from '@electric-sql/pglite';
import { createTestDb, expectPgError, type TestDb } from './harness';

/**
 * Milestone 9 — cooking confirmation -> optional, user-approved stock deduction.
 */
let t: TestDb;
let admin: string;
let member: string;
let cook: string;
let outsider: string;
let otherAdmin: string;
let house: string;
let otherHouse: string;
let today: string;
let past: string[];
let future: string[];
const unit: Record<string, string> = {};
const item: Record<string, string> = {};
const dishes: Record<string, string> = {};

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const isSunday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0;

async function one<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await tx.query<{ r: T }>(sql, params);
  return rows[0]!.r;
}

async function createHousehold(userId: string, name: string): Promise<string> {
  const { rows } = await t.asUser(userId, (tx) =>
    tx.query<{ id: string }>('select public.create_household($1) as id', [name]),
  );
  return rows[0]!.id;
}

async function dishId(name: string, slug: string, hid = house): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    `select d.id from public.dishes d join public.categories c on c.id = d.category_id
     where d.household_id = $1 and d.name = $2 and c.slug = $3`,
    [hid, name, slug],
  );
  return rows[0]!.id;
}

async function itemId(name: string, hid = house): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    'select id from public.inventory_items where household_id = $1 and name = $2',
    [hid, name],
  );
  return rows[0]!.id;
}

type Role = 'primary' | 'accompaniment' | 'dinner_dish';
interface Item {
  dish_id?: string;
  custom_name?: string;
  role: Role;
}

const kobiLunch = (): Item[] => [
  { dish_id: dishes.kobi!, role: 'primary' },
  { dish_id: dishes.rice!, role: 'accompaniment' },
  { dish_id: dishes.roti!, role: 'accompaniment' },
];

function plan(
  user: string,
  date: string,
  slot: 'lunch' | 'dinner',
  items: Item[],
  approval: 'draft' | 'approved' = 'approved',
) {
  return t.asUser(user, (tx) =>
    one<string>(
      tx,
      `select public.upsert_meal_plan($1, $2, $3, 'planned', $4::jsonb, null, $5, null, true) as r`,
      [house, date, slot, JSON.stringify(items), approval],
    ),
  );
}

function confirm(
  user: string,
  date: string,
  slot: 'lunch' | 'dinner',
  outcome: 'cooked_as_planned' | 'partially_cooked' | 'menu_changed' | 'not_cooked',
  items: Item[] = [],
  expected: string | null = null,
) {
  return t.asUser(user, (tx) =>
    one<{ id: string; updated_at: string }>(
      tx,
      `select public.confirm_cooking($1, $2, $3, $4, $5::jsonb, null, $6, null) as r`,
      [house, date, slot, outcome, JSON.stringify(items), expected],
    ),
  );
}

interface Line {
  inventory_item_id: string;
  quantity?: number | null;
  unit_id?: string | null;
}

function deduct(
  user: string,
  historyId: string,
  lines: Line[] | unknown,
  expected?: string | null,
) {
  return t.asUser(user, (tx) =>
    one<{ history_id: string; stock_deducted_at: string; transactions: number }>(
      tx,
      'select public.deduct_cooking_ingredients($1, $2::jsonb, $3) as r',
      [historyId, JSON.stringify(lines), expected ?? null],
    ),
  );
}

function adjust(name: string, quantity: number, unitCode: string) {
  return t.asUser(admin, (tx) =>
    tx.query("select public.record_stock_transaction($1, 'adjust', $2, $3)", [
      item[name],
      quantity,
      unit[unitCode],
    ]),
  );
}

async function qty(name: string): Promise<string | null> {
  const { rows } = await t.db.query<{ q: string | null }>(
    'select quantity::text as q from public.inventory_items where id = $1',
    [item[name]],
  );
  return rows[0]!.q;
}

async function snapshot() {
  const { rows } = await t.db.query<{ s: string }>(
    `select coalesce(string_agg(id::text || '=' || coalesce(quantity::text, 'null'), ',' order by id), '') ||
            '|' || (select count(*) from public.stock_transactions where household_id = $1) as s
     from public.inventory_items where household_id = $1`,
    [house],
  );
  return rows[0]!.s;
}

async function txnCount(reason?: string): Promise<number> {
  const { rows } = await t.db.query<{ n: number }>(
    `select count(*)::int as n from public.stock_transactions
     where household_id = $1 and ($2::text is null or reason = $2)`,
    [house, reason ?? null],
  );
  return rows[0]!.n;
}

async function entry(id: string) {
  const { rows } = await t.db.query<{
    status: string;
    updated_at: string;
    stock_deducted_at: string | null;
    stock_deducted_by: string | null;
  }>(
    'select status, updated_at, stock_deducted_at, stock_deducted_by from public.cooking_history where id = $1',
    [id],
  );
  return rows[0]!;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

beforeAll(async () => {
  t = await createTestDb();
  admin = await t.createUser('admin@example.com', { display_name: 'Asha' });
  member = await t.createUser('member@example.com', { display_name: 'Mehul' });
  cook = await t.createUser('cook@example.com');
  outsider = await t.createUser('outsider@example.com');
  otherAdmin = await t.createUser('other@example.com');
  house = await createHousehold(admin, 'Shah family');
  otherHouse = await createHousehold(otherAdmin, 'Other family');
  await t.db.query(
    `insert into public.household_members (household_id, user_id, role)
     values ($1, $2, 'member'), ($1, $3, 'cook')`,
    [house, member, cook],
  );
  const { rows } = await t.db.query<{ d: string }>(
    `select to_char(public.mm_household_today($1), 'YYYY-MM-DD') as d`,
    [house],
  );
  today = rows[0]!.d;
  past = [];
  for (let i = 1; past.length < 12; i++) {
    const d = addDays(today, -i);
    if (!isSunday(d)) past.push(d);
  }
  future = [];
  for (let i = 1; future.length < 4; i++) {
    const d = addDays(today, i);
    if (!isSunday(d)) future.push(d);
  }

  const units = await t.db.query<{ code: string; id: string }>(
    'select code, id from public.units where household_id is null',
  );
  for (const u of units.rows) unit[u.code] = u.id;
  for (const n of ['Rice', 'Atta', 'Cooking Oil', 'Paneer', 'Ghee']) item[n] = await itemId(n);
  dishes.kobi = await dishId('Kobi', 'regular-sabzi');
  dishes.rice = await dishId('Rice', 'main-accompaniments');
  dishes.roti = await dishId('Roti', 'main-accompaniments');
  dishes.paratha = await dishId('Paneer Paratha', 'dinner-options');

  // Configured requirements: Rice 200 g, Roti -> Atta 150 g; Kobi -> oil with an
  // UNKNOWN quantity; Paneer Paratha -> Paneer 100 g and Ghee 20 g.
  const req = async (dish: string, it: string, quantity: number | null, u: string | null) =>
    t.asUser(admin, (tx) =>
      tx.query(
        `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id, quantity, unit_id)
         values ($1, $2, $3, $4, $5)`,
        [house, dish, it, quantity, u ? unit[u] : null],
      ),
    );
  await req(dishes.rice, item.Rice!, 200, 'g');
  await req(dishes.roti, item.Atta!, 150, 'g');
  await req(dishes.kobi, item['Cooking Oil']!, null, null);
  await req(dishes.paratha, item.Paneer!, 100, 'g');
  await req(dishes.paratha, item.Ghee!, 20, 'g');

  await adjust('Rice', 2, 'kg');
  await adjust('Atta', 1, 'kg');
  await adjust('Cooking Oil', 1, 'l');
  await adjust('Paneer', 0.5, 'kg');
});

afterAll(async () => {
  await t.close();
});

// ============================================================================
describe('schema', () => {
  it('adds the deduction preference, on by default for every household', async () => {
    const { rows } = await t.db.query<{ v: boolean }>(
      'select offer_stock_deduction_on_confirm as v from public.household_preferences where household_id in ($1, $2)',
      [house, otherHouse],
    );
    expect(rows.map((r) => r.v)).toEqual([true, true]);
  });

  it('only an admin can change the preference', async () => {
    await t.asUser(member, (tx) =>
      tx.query(
        'update public.household_preferences set offer_stock_deduction_on_confirm = false where household_id = $1',
        [house],
      ),
    );
    const before = await t.db.query<{ v: boolean }>(
      'select offer_stock_deduction_on_confirm as v from public.household_preferences where household_id = $1',
      [house],
    );
    expect(before.rows[0]!.v).toBe(true);
    await t.asUser(admin, (tx) =>
      tx.query(
        'update public.household_preferences set offer_stock_deduction_on_confirm = false where household_id = $1',
        [house],
      ),
    );
    const after = await t.db.query<{ v: boolean }>(
      'select offer_stock_deduction_on_confirm as v from public.household_preferences where household_id = $1',
      [house],
    );
    expect(after.rows[0]!.v).toBe(false);
    await t.db.query(
      'update public.household_preferences set offer_stock_deduction_on_confirm = true where household_id = $1',
      [house],
    );
  });

  it('a cooking ledger row must be a consume linked to a history record', async () => {
    const bad = [
      // cooking reason without a link
      `insert into public.stock_transactions (household_id, inventory_item_id, type, reason, quantity_delta,
         quantity_after, stock_unit_id) select household_id, id, 'consume', 'cooking', -1, 1, stock_unit_id
       from public.inventory_items where id = '${item.Rice}'`,
      // link without the cooking reason
      `insert into public.stock_transactions (household_id, inventory_item_id, type, reason, quantity_delta,
         quantity_after, stock_unit_id, cooking_history_id) select household_id, id, 'consume', 'manual', -1, 1,
         stock_unit_id, gen_random_uuid() from public.inventory_items where id = '${item.Rice}'`,
      // cooking reason on an add
      `insert into public.stock_transactions (household_id, inventory_item_id, type, reason, quantity_delta,
         quantity_after, stock_unit_id, cooking_history_id) select household_id, id, 'add', 'cooking', 1, 3,
         stock_unit_id, gen_random_uuid() from public.inventory_items where id = '${item.Rice}'`,
    ];
    for (const sql of bad) {
      await expectPgError(t.db.query(sql), /stock_transactions_cooking_link_check/);
    }
  });

  it('manual stock changes still go through the same path, unlinked', async () => {
    const r = await t.asUser(admin, (tx) =>
      one<{ transaction_id: string }>(
        tx,
        "select public.record_stock_transaction($1, 'add', 1, $2) as r",
        [item.Ghee, unit.kg],
      ),
    );
    const { rows } = await t.db.query<{ reason: string; h: string | null }>(
      'select reason, cooking_history_id as h from public.stock_transactions where id = $1',
      [r.transaction_id],
    );
    expect(rows[0]).toEqual({ reason: 'manual', h: null });
  });

  it('clients cannot call the internal write path', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          "select public.mm_apply_stock_change($1, 'consume', 1, $2, null, 'cooking', null, null, gen_random_uuid())",
          [item.Rice, unit.kg],
        ),
      ),
      /permission denied/,
    );
  });
});

// ============================================================================
describe('nothing deducts by itself', () => {
  it('planning, drafts, approval, confirming and "didn\'t cook" never change stock', async () => {
    const before = await snapshot();
    await plan(admin, past[0]!, 'lunch', kobiLunch());
    await plan(member, future[0]!, 'lunch', kobiLunch(), 'draft');
    await t.asUser(admin, (tx) =>
      tx.query('select public.approve_meal_plans($1, $2::jsonb)', [
        house,
        JSON.stringify([{ date: future[0], slot: 'lunch' }]),
      ]),
    );
    const cooked = await confirm(member, past[0]!, 'lunch', 'cooked_as_planned');
    await plan(admin, past[1]!, 'lunch', kobiLunch());
    const skipped = await confirm(admin, past[1]!, 'lunch', 'not_cooked');
    expect(await snapshot()).toBe(before);
    expect((await entry(cooked.id)).stock_deducted_at).toBeNull();
    expect((await entry(skipped.id)).stock_deducted_at).toBeNull();
  });

  it('skipping the offer (no call) leaves stock and the record untouched', async () => {
    const before = await snapshot();
    await plan(admin, past[2]!, 'lunch', kobiLunch());
    const r = await confirm(admin, past[2]!, 'lunch', 'cooked_as_planned');
    expect(await snapshot()).toBe(before);
    expect((await entry(r.id)).stock_deducted_at).toBeNull();
  });
});

// ============================================================================
describe('deduct_cooking_ingredients', () => {
  let partial: { id: string; updated_at: string };

  beforeAll(async () => {
    // Planned Kobi + Rice + Roti; only Kobi and Rice were actually cooked.
    await plan(admin, past[3]!, 'lunch', kobiLunch());
    partial = await confirm(member, past[3]!, 'lunch', 'partially_cooked', [
      { dish_id: dishes.kobi!, role: 'primary' },
      { dish_id: dishes.rice!, role: 'accompaniment' },
    ]);
  });

  it('refuses ingredients of a planned dish that was not cooked', async () => {
    const before = await snapshot();
    await expectPgError(
      deduct(member, partial.id, [
        { inventory_item_id: item.Atta, quantity: 150, unit_id: unit.g },
      ]),
      /not linked to a dish that was cooked/,
    );
    await expectPgError(
      deduct(member, partial.id, [
        { inventory_item_id: item.Paneer, quantity: 100, unit_id: unit.g },
      ]),
      /not linked to a dish that was cooked/,
    );
    expect(await snapshot()).toBe(before);
  });

  it('never guesses: a line without a quantity or unit is refused', async () => {
    const before = await snapshot();
    for (const line of [
      { inventory_item_id: item['Cooking Oil'] },
      { inventory_item_id: item['Cooking Oil'], quantity: 15 },
      { inventory_item_id: item['Cooking Oil'], unit_id: unit.ml },
      { inventory_item_id: item['Cooking Oil'], quantity: null, unit_id: unit.ml },
    ]) {
      await expectPgError(deduct(member, partial.id, [line]), /Enter a quantity and unit/);
    }
    expect(await snapshot()).toBe(before);
  });

  it('refuses an empty list, duplicates, zero and malformed lines', async () => {
    const before = await snapshot();
    await expectPgError(deduct(member, partial.id, []), /at least one ingredient/);
    await expectPgError(deduct(member, partial.id, null), /at least one ingredient/);
    await expectPgError(
      deduct(member, partial.id, [
        { inventory_item_id: item.Rice, quantity: 100, unit_id: unit.g },
        { inventory_item_id: item.Rice, quantity: 50, unit_id: unit.g },
      ]),
      /only once/,
    );
    await expectPgError(
      deduct(member, partial.id, [{ inventory_item_id: item.Rice, quantity: 0, unit_id: unit.g }]),
      /greater than zero/,
    );
    await expectPgError(
      deduct(member, partial.id, [{ inventory_item_id: 'nope', quantity: 1, unit_id: unit.g }]),
      /Invalid ingredient line/,
    );
    await expectPgError(deduct(member, partial.id, ['x']), /Invalid ingredient line/);
    expect(await snapshot()).toBe(before);
  });

  it('refuses a unit with no conversion (nothing is guessed)', async () => {
    await expectPgError(
      deduct(member, partial.id, [
        { inventory_item_id: item.Rice, quantity: 2, unit_id: unit.piece },
      ]),
      /Can't convert/,
    );
  });

  it('is all or nothing: one line that would go negative rolls everything back', async () => {
    const before = await snapshot();
    await expectPgError(
      deduct(member, partial.id, [
        { inventory_item_id: item.Rice, quantity: 200, unit_id: unit.g },
        { inventory_item_id: item['Cooking Oil'], quantity: 5, unit_id: unit.l },
      ]),
      /Only 1 L recorded/,
    );
    expect(await snapshot()).toBe(before);
    expect((await entry(partial.id)).stock_deducted_at).toBeNull();
  });

  it('refuses a stale confirmation', async () => {
    await expectPgError(
      deduct(
        member,
        partial.id,
        [{ inventory_item_id: item.Rice, quantity: 200, unit_id: unit.g }],
        '2000-01-01T00:00:00Z',
      ),
      /changed by someone else/,
    );
  });

  it('records exactly the approved, edited lines as consume/cooking linked to the record', async () => {
    const r = await deduct(
      member,
      partial.id,
      [
        // configured 200 g, edited to 250 g
        { inventory_item_id: item.Rice, quantity: 250, unit_id: unit.g },
        // unknown requirement: the person typed 15 ml explicitly
        { inventory_item_id: item['Cooking Oil'], quantity: 15, unit_id: unit.ml },
      ],
      partial.updated_at,
    );
    expect(r.history_id).toBe(partial.id);
    expect(r.transactions).toBe(2);
    expect(await qty('Rice')).toBe('1.750');
    expect(await qty('Cooking Oil')).toBe('0.985');
    expect(await qty('Atta')).toBe('1.000');

    const { rows } = await t.db.query<{
      item: string;
      type: string;
      reason: string;
      entered: string;
      unit: string;
      delta: string;
      h: string;
      note: string;
      by: string;
    }>(
      `select i.name as item, s.type, s.reason, s.quantity_entered::text as entered, u.code as unit,
              s.quantity_delta::text as delta, s.cooking_history_id as h, s.note, s.created_by as by
       from public.stock_transactions s
       join public.inventory_items i on i.id = s.inventory_item_id
       join public.units u on u.id = s.unit_entered_id
       where s.reason = 'cooking' order by i.name`,
    );
    expect(rows).toEqual([
      {
        item: 'Cooking Oil',
        type: 'consume',
        reason: 'cooking',
        entered: '15.000',
        unit: 'ml',
        delta: '-0.015',
        h: partial.id,
        note: `Lunch, ${past[3]}`,
        by: member,
      },
      {
        item: 'Rice',
        type: 'consume',
        reason: 'cooking',
        entered: '250.000',
        unit: 'g',
        delta: '-0.250',
        h: partial.id,
        note: `Lunch, ${past[3]}`,
        by: member,
      },
    ]);
    const e = await entry(partial.id);
    expect(iso(e.stock_deducted_at)).toBe(iso(new Date(r.stock_deducted_at)));
    expect(e.stock_deducted_by).toBe(member);
  });

  it('a repeated submission cannot deduct twice', async () => {
    const before = await snapshot();
    const fresh = await entry(partial.id);
    for (const expected of [partial.updated_at, iso(fresh.updated_at), null]) {
      await expectPgError(
        deduct(
          member,
          partial.id,
          [{ inventory_item_id: item.Rice, quantity: 1, unit_id: unit.g }],
          expected,
        ),
        /already deducted/,
      );
    }
    expect(await snapshot()).toBe(before);
    expect(await txnCount('cooking')).toBe(2);
  });

  it('correcting the confirmation keeps the mark and never re-deducts or reverses', async () => {
    const before = await snapshot();
    const current = await entry(partial.id);
    await confirm(admin, past[3]!, 'lunch', 'cooked_as_planned', [], iso(current.updated_at));
    expect(await snapshot()).toBe(before);
    const corrected = await entry(partial.id);
    expect(corrected.status).toBe('cooked_as_planned');
    expect(corrected.stock_deducted_at).not.toBeNull();
    // Roti is now in the record, but the deduction already happened.
    await expectPgError(
      deduct(admin, partial.id, [{ inventory_item_id: item.Atta, quantity: 150, unit_id: unit.g }]),
      /already deducted/,
    );
    // Correcting to "didn't cook" also leaves stock alone.
    await confirm(admin, past[3]!, 'lunch', 'not_cooked', [], iso(corrected.updated_at));
    expect(await snapshot()).toBe(before);
    expect((await entry(partial.id)).stock_deducted_at).not.toBeNull();
  });

  it('refuses a record marked "didn\'t cook"', async () => {
    await plan(admin, past[4]!, 'lunch', kobiLunch());
    const r = await confirm(admin, past[4]!, 'lunch', 'not_cooked');
    await expectPgError(
      deduct(admin, r.id, [{ inventory_item_id: item.Rice, quantity: 100, unit_id: unit.g }]),
      /Nothing was cooked/,
    );
  });

  it('menu changed: only the dishes actually cooked count', async () => {
    await plan(admin, past[5]!, 'lunch', kobiLunch());
    // Planned Kobi + Rice + Roti, but Bhindi + Roti were cooked instead.
    const r = await confirm(admin, past[5]!, 'lunch', 'menu_changed', [
      { dish_id: await dishId('Bhindi', 'regular-sabzi'), role: 'primary' },
      { dish_id: dishes.roti!, role: 'accompaniment' },
    ]);
    await expectPgError(
      deduct(admin, r.id, [{ inventory_item_id: item.Rice, quantity: 100, unit_id: unit.g }]),
      /not linked to a dish that was cooked/,
    );
    const res = await deduct(admin, r.id, [
      { inventory_item_id: item.Atta, quantity: 0.2, unit_id: unit.kg },
    ]);
    expect(res.transactions).toBe(1);
    expect(await qty('Atta')).toBe('0.800');
  });

  it('refuses an archived item and an item that was never counted', async () => {
    await plan(admin, past[6]!, 'dinner', [{ dish_id: dishes.paratha!, role: 'dinner_dish' }]);
    const r = await confirm(admin, past[6]!, 'dinner', 'cooked_as_planned');
    await t.asUser(admin, (tx) =>
      tx.query('update public.inventory_items set is_archived = true where id = $1', [item.Paneer]),
    );
    await expectPgError(
      deduct(admin, r.id, [{ inventory_item_id: item.Paneer, quantity: 100, unit_id: unit.g }]),
      /archived/,
    );
    await t.asUser(admin, (tx) =>
      tx.query('update public.inventory_items set is_archived = false where id = $1', [
        item.Paneer,
      ]),
    );
    const res = await deduct(admin, r.id, [
      { inventory_item_id: item.Paneer, quantity: 100, unit_id: unit.g },
      { inventory_item_id: item.Ghee, quantity: 20, unit_id: unit.g },
    ]);
    expect(res.transactions).toBe(2);
    expect(await qty('Paneer')).toBe('400.000'); // Paneer is stocked in g
  });

  it('refuses an uncounted item (consume never invents a starting amount)', async () => {
    const it2 = await itemId('Toor Dal');
    await t.asUser(admin, (tx) =>
      tx.query(
        `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id, quantity, unit_id)
         values ($1, $2, $3, 100, $4)`,
        [house, dishes.kobi, it2, unit.g],
      ),
    );
    await plan(admin, past[7]!, 'lunch', kobiLunch());
    const r = await confirm(admin, past[7]!, 'lunch', 'cooked_as_planned');
    await expectPgError(
      deduct(admin, r.id, [{ inventory_item_id: it2, quantity: 100, unit_id: unit.g }]),
      /has not been counted yet/,
    );
    expect((await entry(r.id)).stock_deducted_at).toBeNull();
  });
});

// ============================================================================
describe('permissions and isolation', () => {
  let rec: { id: string; updated_at: string };
  const line = () => [{ inventory_item_id: item.Rice, quantity: 10, unit_id: unit.g }];

  beforeAll(async () => {
    await plan(admin, past[8]!, 'lunch', kobiLunch());
    rec = await confirm(admin, past[8]!, 'lunch', 'cooked_as_planned');
  });

  it('the cook role cannot deduct', async () => {
    await expectPgError(deduct(cook, rec.id, line()), /permission to change/);
  });

  it('outsiders and other households cannot see or deduct the record', async () => {
    await expectPgError(deduct(outsider, rec.id, line()), /Cooking record not found/);
    await expectPgError(deduct(otherAdmin, rec.id, line()), /Cooking record not found/);
    await expectPgError(deduct(admin, '00000000-0000-0000-0000-000000000000', line()), /not found/);
  });

  it("another household's item cannot be deducted through this record", async () => {
    const foreign = await itemId('Rice', otherHouse);
    await expectPgError(
      deduct(admin, rec.id, [{ inventory_item_id: foreign, quantity: 10, unit_id: unit.g }]),
      /not linked to a dish that was cooked/,
    );
  });

  it('a member cannot deduct when members may not edit stock', async () => {
    await t.db.query(
      'update public.household_preferences set members_can_edit_stock = false where household_id = $1',
      [house],
    );
    await expectPgError(deduct(member, rec.id, line()), /permission to change/);
    await t.db.query(
      'update public.household_preferences set members_can_edit_stock = true where household_id = $1',
      [house],
    );
    const r = await deduct(member, rec.id, line());
    expect(r.transactions).toBe(1);
  });

  it('only authenticated users can execute the RPC', async () => {
    const { rows } = await t.db.query<{ anon: boolean; auth: boolean }>(
      `select has_function_privilege('anon', 'public.deduct_cooking_ingredients(uuid, jsonb, timestamptz)', 'execute') as anon,
              has_function_privilege('authenticated', 'public.deduct_cooking_ingredients(uuid, jsonb, timestamptz)', 'execute') as auth`,
    );
    expect(rows[0]).toEqual({ anon: false, auth: true });
  });

  it('a deduction bumps the stock and history realtime areas', async () => {
    await plan(admin, past[9]!, 'lunch', kobiLunch());
    const r = await confirm(admin, past[9]!, 'lunch', 'cooked_as_planned');
    const read = async () =>
      (
        await t.db.query<{ s: string; h: string }>(
          'select stock_rev::text as s, history_rev::text as h from public.household_sync where household_id = $1',
          [house],
        )
      ).rows[0]!;
    const before = await read();
    await deduct(admin, r.id, line());
    const after = await read();
    expect(after.s).not.toBe(before.s);
    expect(after.h).not.toBe(before.h);
  });

  it('removing a deducted confirmation keeps the ledger rows', async () => {
    const before = await txnCount('cooking');
    await t.asUser(admin, (tx) =>
      tx.query('delete from public.cooking_history where id = $1', [rec.id]),
    );
    expect(await txnCount('cooking')).toBe(before);
  });
});
