import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Transaction } from '@electric-sql/pglite';
import { createTestDb, expectPgError, type TestDb } from './harness';

/** Milestone 7 — kitchen stock, ledger, conversions, shopping lists, purchases, ingredients. */
let t: TestDb;
let admin: string;
let member: string;
let outsider: string;
let otherAdmin: string;
let house: string;
let otherHouse: string;
const unit: Record<string, string> = {};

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

async function itemId(name: string, hid = house): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    'select id from public.inventory_items where household_id = $1 and name = $2',
    [hid, name],
  );
  return rows[0]!.id;
}

async function item(id: string) {
  const { rows } = await t.db.query<{
    quantity: string | null;
    min_threshold: string | null;
    reorder_quantity: string | null;
    stock_unit_id: string;
    expiry_date: string | null;
  }>(
    `select quantity::text, min_threshold::text, reorder_quantity::text, stock_unit_id,
            to_char(expiry_date, 'YYYY-MM-DD') as expiry_date
     from public.inventory_items where id = $1`,
    [id],
  );
  return rows[0]!;
}

function op(
  user: string,
  id: string,
  type: 'add' | 'consume' | 'adjust',
  qty: number | string,
  u: string,
  extra: { note?: string; expiry?: string } = {},
) {
  return t.asUser(user, (tx) =>
    one<{ quantity_before: number | null; quantity_after: number }>(
      tx,
      'select public.record_stock_transaction($1, $2, $3, $4, $5, $6) as r',
      [id, type, qty, unit[u], extra.note ?? null, extra.expiry ?? null],
    ),
  );
}

async function ledger(id: string) {
  const { rows } = await t.db.query<{
    type: string;
    reason: string;
    before: string | null;
    after: string;
    delta: string;
    entered: string | null;
    created_by: string | null;
  }>(
    `select type, reason, quantity_before::text as before, quantity_after::text as after,
            quantity_delta::text as delta, quantity_entered::text as entered, created_by
     from public.stock_transactions where inventory_item_id = $1 order by created_at`,
    [id],
  );
  return rows;
}

async function defaultList(hid = house): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    'select id from public.shopping_lists where household_id = $1 and is_default',
    [hid],
  );
  return rows[0]!.id;
}

function addLines(user: string, list: string, items: unknown[], source = 'manual') {
  return t.asUser(user, (tx) =>
    one<{ added: { id: string; name: string }[]; skipped: { name: string; reason: string }[] }>(
      tx,
      'select public.add_shopping_items($1, $2::jsonb, $3) as r',
      [list, JSON.stringify(items), source],
    ),
  );
}

function purchase(
  user: string,
  line: string,
  qty: number | null,
  u: string | null,
  extra: { link?: string; newItem?: unknown; updateStock?: boolean } = {},
) {
  return t.asUser(user, (tx) =>
    one<{
      transaction_id: string | null;
      quantity_after: number | null;
      inventory_item_id: string | null;
    }>(tx, 'select public.confirm_purchase($1, $2, $3, $4, $5::jsonb, null, $6) as r', [
      line,
      qty,
      u ? unit[u] : null,
      extra.link ?? null,
      extra.newItem ? JSON.stringify(extra.newItem) : null,
      extra.updateStock ?? true,
    ]),
  );
}

beforeAll(async () => {
  t = await createTestDb();
  admin = await t.createUser('admin@example.com', { display_name: 'Asha' });
  member = await t.createUser('member@example.com', { display_name: 'Mehul' });
  outsider = await t.createUser('outsider@example.com');
  otherAdmin = await t.createUser('other@example.com');
  house = await createHousehold(admin, 'Shah family');
  otherHouse = await createHousehold(otherAdmin, 'Other family');
  await t.db.query(
    `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'member')`,
    [house, member],
  );
  const { rows } = await t.db.query<{ code: string; id: string }>(
    'select code, id from public.units where household_id is null',
  );
  for (const r of rows) unit[r.code] = r.id;
});

afterAll(async () => {
  await t.close();
});

describe('starter data', () => {
  it('seeds six categories and the starter items, all Not counted with no thresholds', async () => {
    const cats = await t.db.query<{ name: string }>(
      'select name from public.inventory_categories where household_id = $1 order by sort_order',
      [house],
    );
    expect(cats.rows.map((r) => r.name)).toEqual([
      'Vegetables & Fruits',
      'Grains, Flour & Pulses',
      'Masalas & Spices',
      'Oils & Cooking Essentials',
      'Dairy & Refrigerated',
      'Other Kitchen Essentials',
    ]);
    const { rows } = await t.db.query<{ n: number; counted: number; thresholds: number }>(
      `select count(*)::int as n, count(quantity)::int as counted,
              count(min_threshold)::int + count(reorder_quantity)::int as thresholds
       from public.inventory_items where household_id = $1`,
      [house],
    );
    expect(rows[0]!.n).toBeGreaterThanOrEqual(55);
    expect(rows[0]!.counted).toBe(0);
    expect(rows[0]!.thresholds).toBe(0);
  });

  it('Butter appears exactly once, under Dairy & Refrigerated', async () => {
    const { rows } = await t.db.query<{ category: string }>(
      `select c.name as category from public.inventory_items i
       join public.inventory_categories c on c.id = i.category_id
       where i.household_id = $1 and lower(i.name) like '%butter%'`,
      [house],
    );
    expect(rows).toEqual([{ category: 'Dairy & Refrigerated' }]);
  });

  it('includes the items the brief lists in each category', async () => {
    const { rows } = await t.db.query<{ name: string }>(
      'select name from public.inventory_items where household_id = $1',
      [house],
    );
    const names = new Set(rows.map((r) => r.name));
    for (const n of [
      'Potato',
      'Jamrukh',
      'Lemon',
      'Rice',
      'Atta',
      'Chana Dal',
      'Toor Dal',
      'Turmeric',
      'Dhaniya-Jeera Powder',
      'Hing',
      'Ajwain',
      'Cooking Oil',
      'Ghee',
      'Sauces',
      'Milk',
      'Paneer',
      'Salt',
      'Jaggery',
      'Papad',
      'Pickle',
      'Dry Fruits',
    ]) {
      expect(names.has(n), n).toBe(true);
    }
  });

  it('seeds a default shopping list and only the fruit-sabzi ingredient links, with no quantities', async () => {
    expect(await defaultList()).toBeTruthy();
    const { rows } = await t.db.query<{ dish: string; item: string; quantity: string | null }>(
      `select d.name as dish, i.name as item, r.quantity::text as quantity
       from public.dish_ingredient_requirements r
       join public.dishes d on d.id = r.dish_id
       join public.inventory_items i on i.id = r.inventory_item_id
       where r.household_id = $1 order by d.name`,
      [house],
    );
    expect(rows).toEqual([
      { dish: 'Jamrukh Sabzi', item: 'Jamrukh', quantity: null },
      { dish: 'Kacha Kela Sabzi', item: 'Kacha Kela', quantity: null },
      { dish: 'Pakka Kela Sabzi', item: 'Pakka Kela', quantity: null },
    ]);
  });

  it('only kg↔g and L↔ml have automatic factors', async () => {
    const { rows } = await t.db.query<{ code: string; f: string | null }>(
      'select code, to_base_factor::text as f from public.units where household_id is null order by sort_order',
    );
    expect(rows).toEqual([
      { code: 'kg', f: '1000.000' },
      { code: 'g', f: '1.000' },
      { code: 'l', f: '1000.000' },
      { code: 'ml', f: '1.000' },
      { code: 'piece', f: null },
      { code: 'packet', f: null },
      { code: 'container', f: null },
    ]);
  });
});

describe('add / consume / adjust', () => {
  it('adds, consumes across units, and adjusts — with a ledger row for every change', async () => {
    const potato = await itemId('Potato');
    await op(admin, potato, 'adjust', 2, 'kg');
    await op(member, potato, 'add', 1, 'kg', { note: 'From the market' });
    expect((await item(potato)).quantity).toBe('3.000');
    await op(member, potato, 'consume', 500, 'g');
    expect((await item(potato)).quantity).toBe('2.500');
    await op(admin, potato, 'adjust', 1.75, 'kg');
    expect((await item(potato)).quantity).toBe('1.750');
    expect(
      (await ledger(potato)).map((l) => [l.type, l.before, l.after, l.delta, l.entered]),
    ).toEqual([
      ['adjust', null, '2.000', '2.000', '2.000'],
      ['add', '2.000', '3.000', '1.000', '1.000'],
      ['consume', '3.000', '2.500', '-0.500', '500.000'],
      ['adjust', '2.500', '1.750', '-0.750', '1.750'],
    ]);
    const l = await ledger(potato);
    expect(l[1]!.created_by).toBe(member);
  });

  it('never lets stock go negative; consuming exactly everything is allowed', async () => {
    const onion = await itemId('Onion');
    await op(admin, onion, 'adjust', 1, 'kg');
    await expectPgError(
      op(admin, onion, 'consume', 1.5, 'kg'),
      /Only 1 kg recorded\. Adjust the stock/,
    );
    await expectPgError(op(admin, onion, 'consume', 1001, 'g'), /Only 1 kg recorded/);
    expect((await item(onion)).quantity).toBe('1.000');
    await op(admin, onion, 'consume', 1000, 'g');
    expect((await item(onion)).quantity).toBe('0.000');
    expect(await ledger(onion)).toHaveLength(2);
  });

  it('refuses to consume a Not-counted item; Adjust is the way to start counting', async () => {
    const tomato = await itemId('Tomato');
    await expectPgError(
      op(admin, tomato, 'consume', 1, 'kg'),
      /has not been counted yet\. Use Adjust/,
    );
    expect((await item(tomato)).quantity).toBeNull();
    expect(await ledger(tomato)).toHaveLength(0);
  });

  it('adding to a Not-counted item records it with no "before" value', async () => {
    const capsicum = await itemId('Capsicum');
    const res = await op(admin, capsicum, 'add', 250, 'g');
    expect(res.quantity_before).toBeNull();
    expect((await item(capsicum)).quantity).toBe('0.250');
  });

  it('rejects zero, negative, huge and non-convertible quantities', async () => {
    const rice = await itemId('Rice');
    await expectPgError(op(admin, rice, 'add', 0, 'kg'), /greater than zero/);
    await expectPgError(op(admin, rice, 'add', -1, 'kg'), /greater than zero/);
    await expectPgError(op(admin, rice, 'adjust', -1, 'kg'), /greater than zero/);
    await expectPgError(op(admin, rice, 'add', 2_000_000, 'kg'), /greater than zero/);
    await expectPgError(op(admin, rice, 'add', 1, 'l'), /Can't convert L to kg/);
    await expectPgError(op(admin, rice, 'add', 1, 'packet'), /Can't convert Packets to kg/);
    await expectPgError(op(admin, rice, 'add', 1, 'piece'), /Can't convert Pieces to kg/);
    expect(await ledger(rice)).toHaveLength(0);
  });

  it('conversion errors carry the MMUNT code; negative-stock errors MMNEG', async () => {
    const rice = await itemId('Rice');
    for (const [p, code] of [
      [op(admin, rice, 'add', 1, 'ml'), 'MMUNT'],
      [op(admin, rice, 'consume', 1, 'kg'), 'MMNEG'],
    ] as const) {
      try {
        await p;
        expect.unreachable();
      } catch (e) {
        expect((e as { code?: string }).code).toBe(code);
      }
    }
  });

  it('L↔ml convert; tiny amounts round to 3 decimals in the stock unit', async () => {
    const oil = await itemId('Cooking Oil');
    await op(admin, oil, 'adjust', 1, 'l');
    await op(admin, oil, 'consume', 250, 'ml');
    expect((await item(oil)).quantity).toBe('0.750');
    await expectPgError(op(admin, oil, 'consume', 0.1, 'ml'), /too small to record in L/);
  });

  it('packets convert only after the household defines the packet size', async () => {
    const besan = await itemId('Besan');
    await op(admin, besan, 'adjust', 1, 'kg');
    await expectPgError(op(admin, besan, 'add', 2, 'packet'), /Can't convert Packets to kg/);
    await t.asUser(admin, (tx) =>
      tx.query(
        `insert into public.item_unit_conversions (household_id, inventory_item_id, unit_id, factor_to_stock_unit)
         values ($1, $2, $3, 0.5)`,
        [house, besan, unit.packet],
      ),
    );
    await op(admin, besan, 'add', 2, 'packet');
    expect((await item(besan)).quantity).toBe('2.000');
    // An automatic pair can't be redefined (no "1 g = 2 kg").
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.item_unit_conversions (household_id, inventory_item_id, unit_id, factor_to_stock_unit)
           values ($1, $2, $3, 0.002)`,
          [house, besan, unit.g],
        ),
      ),
      /already convert automatically/,
    );
  });

  it('adding stock can set the expiry date; other operations cannot', async () => {
    const milk = await itemId('Milk');
    await op(admin, milk, 'add', 1, 'l', { expiry: '2026-12-12' });
    expect((await item(milk)).expiry_date).toBe('2026-12-12');
    await expectPgError(
      op(admin, milk, 'consume', 0.5, 'l', { expiry: '2026-12-20' }),
      /only be set when adding/,
    );
  });

  it('archived items cannot change', async () => {
    const coffee = await itemId('Coffee');
    await t.asUser(admin, (tx) =>
      tx.query('update public.inventory_items set is_archived = true where id = $1', [coffee]),
    );
    await expectPgError(op(admin, coffee, 'adjust', 100, 'g'), /archived/);
    await t.asUser(admin, (tx) =>
      tx.query('update public.inventory_items set is_archived = false where id = $1', [coffee]),
    );
  });

  it('interleaved updates from two phones are applied to the latest quantity (no lost update)', async () => {
    // Both phones loaded "3 kg" before either acted. Operations are relative and
    // applied to the locked current row, so the result is 3 − 1 − 1 = 1, not 2.
    const dudhi = await itemId('Dudhi');
    await op(admin, dudhi, 'adjust', 3, 'kg');
    const seenByBoth = (await item(dudhi)).quantity;
    expect(seenByBoth).toBe('3.000');
    await op(admin, dudhi, 'consume', 1, 'kg');
    await op(member, dudhi, 'consume', 1, 'kg');
    expect((await item(dudhi)).quantity).toBe('1.000');
    // A third consume of 2 kg (based on the stale 3 kg) is refused instead of going negative.
    await expectPgError(op(member, dudhi, 'consume', 2, 'kg'), /Only 1 kg recorded/);
  });

  it('the write path locks the item row (FOR UPDATE) before reading the quantity', async () => {
    // M9: the 9-argument version (with the cooking-history link) holds the body;
    // the original 8-argument signature delegates to it.
    const { rows } = await t.db.query<{ n: number; body: string }>(
      `select pronargs as n, prosrc as body from pg_proc where proname = 'mm_apply_stock_change' order by pronargs`,
    );
    expect(rows.map((r) => r.n)).toEqual([8, 9]);
    expect(rows[1]!.body).toMatch(/from public\.inventory_items where id = p_item for update/);
    expect(rows[0]!.body).toMatch(/select public\.mm_apply_stock_change\(/);
  });

  it('ledger invariant: every counted item equals its latest transaction, and deltas add up', async () => {
    const cumin = await itemId('Cumin Seeds');
    const steps: [Parameters<typeof op>[2], number, string][] = [
      ['adjust', 200, 'g'],
      ['add', 0.1, 'kg'],
      ['consume', 50, 'g'],
      ['add', 25, 'g'],
      ['consume', 0.075, 'kg'],
      ['adjust', 180, 'g'],
      ['consume', 180, 'g'],
      ['add', 1, 'kg'],
    ];
    for (const [type, q, u] of steps) await op(admin, cumin, type, q, u);
    const { rows } = await t.db.query<{ bad: number }>(
      `select count(*)::int as bad from public.inventory_items i
       where i.quantity is not null and i.quantity is distinct from (
         select s.quantity_after from public.stock_transactions s
         where s.inventory_item_id = i.id order by s.created_at desc limit 1)`,
    );
    expect(rows[0]!.bad).toBe(0);
    const sums = await t.db.query<{ bad: number }>(
      `select count(*)::int as bad from (
         select i.id, i.quantity, sum(s.quantity_delta) as total
         from public.inventory_items i join public.stock_transactions s on s.inventory_item_id = i.id
         group by i.id, i.quantity) x
       where x.quantity <> x.total`,
    );
    expect(sums.rows[0]!.bad).toBe(0);
  });
});

describe('ledger is append-only and the quantity has one write path', () => {
  it('clients cannot write quantity or stock unit directly', async () => {
    const salt = await itemId('Salt');
    for (const sql of [
      `update public.inventory_items set quantity = 5 where id = $1`,
      `update public.inventory_items set stock_unit_id = '${unit.g}' where id = $1`,
    ]) {
      await expectPgError(
        t.asUser(admin, (tx) => tx.query(sql, [salt])),
        /permission denied/,
      );
    }
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.inventory_items (household_id, category_id, name, stock_unit_id, quantity)
           select household_id, category_id, 'Sneaky', stock_unit_id, 9 from public.inventory_items where id = $1`,
          [salt],
        ),
      ),
      /permission denied/,
    );
  });

  it('nobody can insert, update or delete ledger rows — not even a security-definer bug', async () => {
    const potato = await itemId('Potato');
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.stock_transactions (household_id, inventory_item_id, type, quantity_delta, quantity_after, stock_unit_id)
           values ($1, $2, 'add', 1, 1, $3)`,
          [house, potato, unit.kg],
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('delete from public.stock_transactions')),
      /permission denied/,
    );
    // Even as the table owner, the trigger refuses changes.
    await expectPgError(
      t.db.query('update public.stock_transactions set note = $1', ['x']),
      /cannot be changed/,
    );
    await expectPgError(
      t.db.query('delete from public.stock_transactions where inventory_item_id = $1', [potato]),
      /cannot be changed/,
    );
  });

  it('items with history cannot be deleted (archive instead); only admins delete', async () => {
    const potato = await itemId('Potato');
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('delete from public.inventory_items where id = $1', [potato]),
      ),
      /foreign key|violates/,
    );
    const ajwain = await itemId('Ajwain');
    const rows = await t.asUser(member, (tx) =>
      tx.query('delete from public.inventory_items where id = $1 returning id', [ajwain]),
    );
    expect(rows.rows).toHaveLength(0);
  });
});

describe('units and editing', () => {
  it('kg→g converts quantity, thresholds and conversions; history notes the change', async () => {
    const atta = await itemId('Atta');
    await t.asUser(admin, (tx) =>
      tx.query(
        'update public.inventory_items set min_threshold = 1, reorder_quantity = 5 where id = $1',
        [atta],
      ),
    );
    await op(admin, atta, 'adjust', 2.5, 'kg');
    await t.asUser(admin, (tx) =>
      tx.query('select public.change_stock_unit($1, $2)', [atta, unit.g]),
    );
    expect(await item(atta)).toMatchObject({
      quantity: '2500.000',
      min_threshold: '1000.000',
      reorder_quantity: '5000.000',
      stock_unit_id: unit.g,
    });
    const last = (await ledger(atta)).at(-1)!;
    expect(last).toMatchObject({
      reason: 'unit_change',
      before: '2500.000',
      after: '2500.000',
      delta: '0.000',
    });
  });

  it('a non-convertible unit change needs a recount and clears thresholds', async () => {
    const papad = await itemId('Papad');
    await op(admin, papad, 'adjust', 3, 'packet');
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('select public.change_stock_unit($1, $2)', [papad, unit.g])),
      /don't convert automatically\. Enter the current amount in g/,
    );
    await t.asUser(admin, (tx) =>
      tx.query('select public.change_stock_unit($1, $2, 600)', [papad, unit.g]),
    );
    expect(await item(papad)).toMatchObject({ quantity: '600.000', min_threshold: null });
  });

  it('custom units are per household and never auto-convert', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.units (household_id, name) values ($1, 'Bunch') returning id`,
        [house],
      ),
    );
    const bunch = rows[0]!.id;
    const spinach = await itemId('Spinach');
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('select public.record_stock_transaction($1, $2, 1, $3)', [spinach, 'add', bunch]),
      ),
      /Can't convert Bunch to kg/,
    );
    // Another household cannot use or even see it.
    const other = await itemId('Spinach', otherHouse);
    await expectPgError(
      t.asUser(otherAdmin, (tx) =>
        tx.query('select public.record_stock_transaction($1, $2, 1, $3)', [other, 'adjust', bunch]),
      ),
      /not available in this household/,
    );
    const seen = await t.asUser(otherAdmin, (tx) =>
      tx.query('select id from public.units where id = $1', [bunch]),
    );
    expect(seen.rows).toHaveLength(0);
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(`insert into public.units (household_id, name) values (null, 'Fake system')`),
      ),
      /row-level security|violates/,
    );
  });

  it('members can add custom items and edit details; thresholds are validated', async () => {
    const { rows } = await t.db.query<{ id: string }>(
      `select id from public.inventory_categories where household_id = $1 and name = 'Other Kitchen Essentials'`,
      [house],
    );
    await t.asUser(member, (tx) =>
      tx.query(
        `insert into public.inventory_items (household_id, category_id, name, stock_unit_id, min_threshold, reorder_quantity)
         values ($1, $2, 'Saffron', $3, 1, 2)`,
        [house, rows[0]!.id, unit.g],
      ),
    );
    await expectPgError(
      t.asUser(member, (tx) =>
        tx.query(`update public.inventory_items set min_threshold = -1 where name = 'Saffron'`),
      ),
      /check constraint/,
    );
    await expectPgError(
      t.asUser(member, (tx) =>
        tx.query(
          `insert into public.inventory_items (household_id, category_id, name, stock_unit_id) values ($1, $2, 'saffron', $3)`,
          [house, rows[0]!.id, unit.g],
        ),
      ),
      /duplicate key|inventory_items_name/,
    );
  });
});

describe('permissions and household isolation', () => {
  it('another household and outsiders can neither read nor change our stock', async () => {
    const potato = await itemId('Potato');
    for (const user of [otherAdmin, outsider]) {
      const seen = await t.asUser(user, (tx) =>
        tx.query(
          `select (select count(*)::int from public.inventory_items where household_id = $1) as items,
                  (select count(*)::int from public.stock_transactions where household_id = $1) as txns,
                  (select count(*)::int from public.shopping_list_items where household_id = $1) as lines,
                  (select count(*)::int from public.dish_ingredient_requirements where household_id = $1) as reqs`,
          [house],
        ),
      );
      expect(seen.rows[0]).toEqual({ items: 0, txns: 0, lines: 0, reqs: 0 });
      await expectPgError(
        op(user, potato, 'add', 1, 'kg'),
        /permission to change this household's stock/,
      );
      await expectPgError(
        t.asUser(user, (tx) =>
          tx.query('select public.change_stock_unit($1, $2)', [potato, unit.g]),
        ),
        /permission/,
      );
    }
  });

  it('members follow the "members can manage stock" preference; admins always can', async () => {
    const lemon = await itemId('Lemon');
    await t.asUser(admin, (tx) =>
      tx.query(
        'update public.household_preferences set members_can_edit_stock = false where household_id = $1',
        [house],
      ),
    );
    try {
      await expectPgError(op(member, lemon, 'adjust', 4, 'piece'), /permission/);
      const upd = await t.asUser(member, (tx) =>
        tx.query('update public.inventory_items set notes = $2 where id = $1 returning id', [
          lemon,
          'x',
        ]),
      );
      expect(upd.rows).toHaveLength(0);
      await op(admin, lemon, 'adjust', 4, 'piece');
    } finally {
      await t.asUser(admin, (tx) =>
        tx.query(
          'update public.household_preferences set members_can_edit_stock = true where household_id = $1',
          [house],
        ),
      );
    }
    await op(member, lemon, 'consume', 1, 'piece');
    expect((await item(lemon)).quantity).toBe('3.000');
  });

  it('only admins can change the stock preferences', async () => {
    const res = await t.asUser(member, (tx) =>
      tx.query(
        'update public.household_preferences set default_expiry_warning_days = 2 where household_id = $1 returning household_id',
        [house],
      ),
    );
    expect(res.rows).toHaveLength(0);
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          'update public.household_preferences set default_expiry_warning_days = 99 where household_id = $1',
          [house],
        ),
      ),
      /check constraint/,
    );
  });

  it('anon has no access to any stock or shopping table or RPC', async () => {
    for (const table of [
      'units',
      'inventory_categories',
      'storage_locations',
      'inventory_items',
      'item_unit_conversions',
      'stock_transactions',
      'shopping_lists',
      'shopping_list_items',
      'dish_ingredient_requirements',
    ]) {
      await expectPgError(
        t.asAnon((tx) => tx.query(`select * from public.${table}`)),
        /permission denied/,
      );
    }
    await expectPgError(
      t.asAnon((tx) =>
        tx.query('select public.record_stock_transaction($1, $2, 1, $3)', [
          '00000000-0000-0000-0000-000000000000',
          'add',
          unit.kg,
        ]),
      ),
      /permission denied/,
    );
  });
});

describe('shopping lists', () => {
  it('adds manual lines and skips duplicates of pending lines (by item and by name)', async () => {
    const list = await defaultList();
    const sugar = await itemId('Sugar');
    const first = await addLines(member, list, [
      { inventory_item_id: sugar, quantity: 1, unit_id: unit.kg },
      { custom_name: 'Birthday candles' },
    ]);
    expect(first.added.map((a) => a.name)).toEqual(['Sugar', 'Birthday candles']);
    const second = await addLines(admin, list, [
      { inventory_item_id: sugar, quantity: 2, unit_id: unit.kg },
      { custom_name: 'birthday CANDLES' },
      { custom_name: 'Foil' },
    ]);
    expect(second.added.map((a) => a.name)).toEqual(['Foil']);
    expect(second.skipped).toEqual([
      { name: 'Sugar', reason: 'already_on_list' },
      { name: 'birthday CANDLES', reason: 'already_on_list' },
    ]);
    // The database itself also refuses a duplicate pending line.
    await expectPgError(
      t.db.query(
        `insert into public.shopping_list_items (household_id, list_id, inventory_item_id) values ($1, $2, $3)`,
        [house, list, sugar],
      ),
      /shopping_list_items_pending_item/,
    );
  });

  it('low-stock suggestions accept only counted low/out items — never Not counted or in-stock ones', async () => {
    const list = await defaultList();
    const ghee = await itemId('Ghee');
    const jaggery = await itemId('Jaggery');
    const tea = await itemId('Tea');
    await t.asUser(admin, (tx) =>
      tx.query(
        `update public.inventory_items set min_threshold = 0.5, reorder_quantity = 1
         where id in ($1, $2, $3)`,
        [ghee, jaggery, tea],
      ),
    );
    await op(admin, ghee, 'adjust', 0.25, 'kg'); // low
    await op(admin, jaggery, 'adjust', 0, 'kg'); // out
    // Tea is Not counted.
    const res = await addLines(
      admin,
      list,
      [
        { inventory_item_id: ghee, quantity: 1, unit_id: unit.kg },
        { inventory_item_id: jaggery, quantity: 1, unit_id: unit.kg },
      ],
      'low_stock',
    );
    expect(res.added.map((a) => a.name)).toEqual(['Ghee', 'Jaggery']);
    await expectPgError(
      addLines(admin, list, [{ inventory_item_id: tea }], 'low_stock'),
      /Tea is not low or out of stock \(Not-counted items are never suggested\)/,
    );
    const potato = await itemId('Potato'); // 1.75 kg, no threshold → in stock
    await expectPgError(
      addLines(admin, list, [{ inventory_item_id: potato }], 'low_stock'),
      /not low or out/,
    );
  });

  it('adding to a list never changes stock', async () => {
    const before = await t.db.query('select count(*)::int as n from public.stock_transactions');
    await addLines(admin, await defaultList(), [{ inventory_item_id: await itemId('Curd') }]);
    const after = await t.db.query('select count(*)::int as n from public.stock_transactions');
    expect(after.rows).toEqual(before.rows);
  });

  it('members edit and remove pending lines; purchased lines are history and stay', async () => {
    const list = await defaultList();
    const { added } = await addLines(member, list, [{ custom_name: 'Matchbox' }]);
    const id = added[0]!.id;
    await t.asUser(member, (tx) =>
      tx.query('update public.shopping_list_items set quantity = 2, unit_id = $2 where id = $1', [
        id,
        unit.packet,
      ]),
    );
    await expectPgError(
      t.asUser(member, (tx) =>
        tx.query(
          'update public.shopping_list_items set quantity = 2, unit_id = null where id = $1',
          [id],
        ),
      ),
      /check constraint/,
    );
    await purchase(member, id, 2, 'packet', { updateStock: false });
    const del = await t.asUser(member, (tx) =>
      tx.query('delete from public.shopping_list_items where id = $1 returning id', [id]),
    );
    expect(del.rows).toHaveLength(0);
    const upd = await t.asUser(admin, (tx) =>
      tx.query('update public.shopping_list_items set notes = $2 where id = $1 returning id', [
        id,
        'x',
      ]),
    );
    expect(upd.rows).toHaveLength(0);
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('update public.shopping_list_items set status = $2 where id = $1', [
          id,
          'pending',
        ]),
      ),
      /permission denied/,
    );
  });

  it('other lists can be created and archived; the default list cannot be archived', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.shopping_lists (household_id, name) values ($1, 'Diwali') returning id`,
        [house],
      ),
    );
    await t.asUser(member, (tx) =>
      tx.query('update public.shopping_lists set archived_at = now() where id = $1', [rows[0]!.id]),
    );
    await expectPgError(addLines(member, rows[0]!.id, [{ custom_name: 'Diya' }]), /archived/);
    const defaultId = await defaultList();
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('update public.shopping_lists set archived_at = now() where id = $1', [defaultId]),
      ),
      /check constraint/,
    );
  });
});

describe('purchase confirmation', () => {
  it('marks the line purchased AND adds stock in the same transaction, recorded as a purchase', async () => {
    const list = await defaultList();
    const ghee = await itemId('Ghee');
    const before = (await item(ghee)).quantity;
    const { rows } = await t.db.query<{ id: string }>(
      `select id from public.shopping_list_items where list_id = $1 and inventory_item_id = $2 and status = 'pending'`,
      [list, ghee],
    );
    const res = await purchase(member, rows[0]!.id, 500, 'g');
    expect(before).toBe('0.250');
    expect((await item(ghee)).quantity).toBe('0.750');
    const line = await t.db.query<Record<string, unknown>>(
      `select status, purchased_by, purchased_quantity::text as q, stock_transaction_id from public.shopping_list_items where id = $1`,
      [rows[0]!.id],
    );
    expect(line.rows[0]).toMatchObject({ status: 'purchased', purchased_by: member, q: '500.000' });
    expect(line.rows[0]!.stock_transaction_id).toBe(res.transaction_id);
    const last = (await ledger(ghee)).at(-1)!;
    expect(last).toMatchObject({
      type: 'add',
      reason: 'purchase',
      before: '0.250',
      after: '0.750',
    });
  });

  it('a failed stock update leaves the line pending (atomic)', async () => {
    const list = await defaultList();
    const sugar = await itemId('Sugar');
    const { rows } = await t.db.query<{ id: string }>(
      `select id from public.shopping_list_items where list_id = $1 and inventory_item_id = $2 and status = 'pending'`,
      [list, sugar],
    );
    await expectPgError(purchase(member, rows[0]!.id, 2, 'packet'), /Can't convert Packets to kg/);
    await expectPgError(purchase(member, rows[0]!.id, null, null), /greater than zero/);
    const line = await t.db.query('select status from public.shopping_list_items where id = $1', [
      rows[0]!.id,
    ]);
    expect(line.rows[0]).toEqual({ status: 'pending' });
    expect(await ledger(sugar)).toHaveLength(0);
    await purchase(member, rows[0]!.id, 1, 'kg');
    // Buying twice is refused.
    await expectPgError(purchase(member, rows[0]!.id, 1, 'kg'), /already been marked as bought/);
    expect((await item(sugar)).quantity).toBe('1.000');
  });

  it('a custom line can be linked to an existing stock item, or create a new one, when bought', async () => {
    const list = await defaultList();
    const { added } = await addLines(admin, list, [
      { custom_name: 'Haldi' },
      { custom_name: 'Kokum' },
    ]);
    const turmeric = await itemId('Turmeric');
    const linked = await purchase(admin, added[0]!.id, 100, 'g', { link: turmeric });
    expect(linked.inventory_item_id).toBe(turmeric);
    expect((await item(turmeric)).quantity).toBe('100.000');

    const cat = await t.db.query<{ id: string }>(
      `select id from public.inventory_categories where household_id = $1 and name = 'Masalas & Spices'`,
      [house],
    );
    const created = await purchase(admin, added[1]!.id, 200, 'g', {
      newItem: { name: 'Kokum', category_id: cat.rows[0]!.id, unit_id: unit.g },
    });
    expect((await item(created.inventory_item_id!)).quantity).toBe('200.000');
    const line = await t.db.query(
      'select inventory_item_id, custom_name from public.shopping_list_items where id = $1',
      [added[1]!.id],
    );
    expect(line.rows[0]).toEqual({
      inventory_item_id: created.inventory_item_id,
      custom_name: null,
    });
  });

  it('a stock item on the list can only be bought with a stock update', async () => {
    const { added } = await addLines(admin, await defaultList(), [
      { inventory_item_id: await itemId('Cheese') },
    ]);
    await expectPgError(
      purchase(admin, added[0]!.id, null, null, { updateStock: false }),
      /always updates its stock/,
    );
  });

  it('other households cannot buy, add to or see our lists', async () => {
    const list = await defaultList();
    const { added } = await addLines(admin, list, [{ custom_name: 'Ice' }]);
    await expectPgError(
      purchase(otherAdmin, added[0]!.id, null, null, { updateStock: false }),
      /permission/,
    );
    await expectPgError(addLines(otherAdmin, list, [{ custom_name: 'Spam' }]), /permission/);
    // Linking to another household's item is refused.
    const foreign = await itemId('Potato', otherHouse);
    await expectPgError(
      purchase(admin, added[0]!.id, 1, 'kg', { link: foreign }),
      /Stock item not found/,
    );
    await expectPgError(
      addLines(admin, list, [{ inventory_item_id: foreign }]),
      /Stock item not found/,
    );
  });
});

describe('dish ingredients and planning', () => {
  it('editors map ingredients with or without a quantity (quantity needs a unit)', async () => {
    const dish = await t.db.query<{ id: string }>(
      `select id from public.dishes where household_id = $1 and name = 'Dal Fry'`,
      [house],
    );
    const toor = await itemId('Toor Dal');
    const hing = await itemId('Hing');
    const salt = await itemId('Salt');
    await t.asUser(admin, (tx) =>
      tx.query(
        `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id, quantity, unit_id)
         values ($1, $2, $3, 200, $4)`,
        [house, dish.rows[0]!.id, toor, unit.g],
      ),
    );
    await t.asUser(admin, (tx) =>
      tx.query(
        `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id)
         values ($1, $2, $3)`,
        [house, dish.rows[0]!.id, hing],
      ),
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id, quantity)
           values ($1, $2, $3, 2)`,
          [house, dish.rows[0]!.id, salt],
        ),
      ),
      /check constraint/,
    );
    // Members follow the catalogue permission (off by default).
    await expectPgError(
      t.asUser(member, (tx) =>
        tx.query(
          `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id) values ($1, $2, $3)`,
          [house, dish.rows[0]!.id, salt],
        ),
      ),
      /row-level security/,
    );
    // Cross-household links are impossible.
    const foreign = await itemId('Salt', otherHouse);
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id) values ($1, $2, $3)`,
          [house, dish.rows[0]!.id, foreign],
        ),
      ),
      /foreign key|violates/,
    );
  });

  it('saving and approving meals with mapped ingredients never creates a stock transaction', async () => {
    const before = await t.db.query<{ n: number; q: string }>(
      `select count(*)::int as n, (select string_agg(coalesce(quantity::text, '-'), ',' order by id)
         from public.inventory_items where household_id = $1) as q from public.stock_transactions`,
      [house],
    );
    const dish = await t.db.query<{ id: string }>(
      `select id from public.dishes where household_id = $1 and name = 'Dal Fry'`,
      [house],
    );
    await t.asUser(member, (tx) =>
      tx.query(
        `select public.upsert_meal_plan($1, '2026-12-10', 'dinner', 'planned', $2::jsonb, null, 'approved')`,
        [house, JSON.stringify([{ dish_id: dish.rows[0]!.id, role: 'dinner_dish' }])],
      ),
    );
    await t.asUser(member, (tx) =>
      tx.query(
        `select public.duplicate_meal_plans($1, '2026-12-10', '2026-12-11', 1, true, false)`,
        [house],
      ),
    );
    const after = await t.db.query(
      `select count(*)::int as n, (select string_agg(coalesce(quantity::text, '-'), ',' order by id)
         from public.inventory_items where household_id = $1) as q from public.stock_transactions`,
      [house],
    );
    expect(after.rows).toEqual(before.rows);
  });
});

describe('realtime areas', () => {
  async function revs() {
    const { rows } = await t.db.query<{ stock: string; shopping: string; catalogue: string }>(
      `select stock_rev::text as stock, shopping_rev::text as shopping, catalogue_rev::text as catalogue
       from public.household_sync where household_id = $1`,
      [house],
    );
    return rows[0]!;
  }

  it('stock changes bump stock; list changes bump shopping; ingredient links bump catalogue', async () => {
    const r0 = await revs();
    await op(admin, await itemId('Paneer'), 'adjust', 200, 'g');
    const r1 = await revs();
    expect(r1.stock).not.toBe(r0.stock);
    expect(r1.shopping).toBe(r0.shopping);
    await addLines(admin, await defaultList(), [{ custom_name: 'Napkins' }]);
    const r2 = await revs();
    expect(r2.shopping).not.toBe(r1.shopping);
    expect(r2.stock).toBe(r1.stock);
    await t.asUser(admin, (tx) =>
      tx.query(
        `update public.dish_ingredient_requirements set notes = 'ripe ones' where household_id = $1`,
        [house],
      ),
    );
    expect((await revs()).catalogue).not.toBe(r2.catalogue);
  });

  it('a new household gets everything seeded; deleting a household cascades through stock history', async () => {
    const u = await t.createUser('temp@example.com');
    const hid = await createHousehold(u, 'Temp');
    const potato = await itemId('Potato', hid);
    await op(u, potato, 'adjust', 1, 'kg');
    const { added } = await addLines(u, await defaultList(hid), [{ inventory_item_id: potato }]);
    await purchase(u, added[0]!.id, 1, 'kg');
    await t.db.query('delete from public.households where id = $1', [hid]);
    const left = await t.db.query<{ n: number }>(
      `select (select count(*) from public.inventory_items where household_id = $1)
            + (select count(*) from public.stock_transactions where household_id = $1)
            + (select count(*) from public.shopping_list_items where household_id = $1) as n`,
      [hid],
    );
    expect(Number(left.rows[0]!.n)).toBe(0);
  });
});
