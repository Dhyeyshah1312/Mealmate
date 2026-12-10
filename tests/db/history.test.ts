import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Transaction } from '@electric-sql/pglite';
import { createTestDb, expectPgError, type TestDb } from './harness';

/**
 * Milestone 8 — confirmed cooking history, meal rules, suggestion preferences,
 * suggestions saved as drafts, explicit approval.
 */
let t: TestDb;
let admin: string;
let member: string;
let cook: string;
let outsider: string;
let otherAdmin: string;
let house: string;
let otherHouse: string;

// Dates relative to "today" in the household timezone (computed in beforeAll).
let today: string;
let past: string[]; // non-Sunday past dates, most recent first
let future: string[]; // non-Sunday future dates, soonest first
let futureSunday: string;

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const isSunday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0;

interface Item {
  dish_id?: string;
  custom_name?: string;
  role: 'primary' | 'accompaniment' | 'dinner_dish';
}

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

const dishCache = new Map<string, string>();
async function dish(name: string, slug?: string, hid = house): Promise<string> {
  const key = `${hid}/${slug ?? ''}/${name}`;
  const cached = dishCache.get(key);
  if (cached) return cached;
  const { rows } = await t.db.query<{ id: string }>(
    `select d.id from public.dishes d join public.categories c on c.id = d.category_id
     where d.household_id = $1 and d.name = $2 and ($3::text is null or c.slug = $3)`,
    [hid, name, slug ?? null],
  );
  dishCache.set(key, rows[0]!.id);
  return rows[0]!.id;
}

function plan(
  user: string,
  date: string,
  slot: 'lunch' | 'dinner',
  items: Item[],
  opts: { status?: string; approval?: 'draft' | 'approved'; hid?: string; confirm?: boolean } = {},
) {
  return t.asUser(user, (tx) =>
    one<string>(
      tx,
      `select public.upsert_meal_plan($1, $2, $3, $4, $5::jsonb, null, $6, null, $7) as r`,
      [
        opts.hid ?? house,
        date,
        slot,
        opts.status ?? 'planned',
        JSON.stringify(items),
        opts.approval ?? 'approved',
        opts.confirm ?? true,
      ],
    ),
  );
}

interface ConfirmArgs {
  date: string;
  slot: 'lunch' | 'dinner';
  outcome: 'cooked_as_planned' | 'partially_cooked' | 'menu_changed' | 'not_cooked';
  items?: Item[];
  notes?: string | null;
  expected?: string | null;
  planUpdatedAt?: string | null;
  hid?: string;
}

function confirm(user: string, a: ConfirmArgs) {
  return t.asUser(user, (tx) =>
    one<{ id: string; updated_at: string }>(
      tx,
      `select public.confirm_cooking($1, $2, $3, $4, $5::jsonb, $6, $7, $8) as r`,
      [
        a.hid ?? house,
        a.date,
        a.slot,
        a.outcome,
        JSON.stringify(a.items ?? []),
        a.notes ?? null,
        a.expected ?? null,
        a.planUpdatedAt ?? null,
      ],
    ),
  );
}

async function history(date: string, slot: string, hid = house) {
  const { rows } = await t.db.query<{
    id: string;
    status: string;
    meal_plan_id: string | null;
    recorded_by: string | null;
    updated_at: string;
    items: { name: string; role: string; category: string | null }[] | null;
  }>(
    `select h.id, h.status, h.meal_plan_id, h.recorded_by, h.updated_at,
            (select json_agg(json_build_object('name', i.dish_name_snapshot, 'role', i.role,
                                               'category', i.category_name_snapshot)
                             order by i.position)
             from public.cooking_history_items i where i.history_id = h.id) as items
     from public.cooking_history h
     where h.household_id = $1 and h.cooked_date = $2 and h.slot = $3`,
    [hid, date, slot],
  );
  return rows[0];
}

async function planRow(date: string, slot: string, hid = house) {
  const { rows } = await t.db.query<{
    id: string;
    status: string;
    approval: string;
    source: string;
    updated_at: string;
    items: { name: string; role: string }[] | null;
  }>(
    `select p.id, p.status, p.approval, p.source, p.updated_at,
            (select json_agg(json_build_object('name', coalesce(d.name, i.custom_name), 'role', i.role)
                             order by i.position)
             from public.meal_plan_items i left join public.dishes d on d.id = i.dish_id
             where i.meal_plan_id = p.id) as items
     from public.meal_plans p where p.household_id = $1 and p.plan_date = $2 and p.slot = $3`,
    [hid, date, slot],
  );
  return rows[0];
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

async function lunch(primary: string, slug: string, accompaniments: string[] = []) {
  return [
    { dish_id: await dish(primary, slug), role: 'primary' as const },
    ...(await Promise.all(
      accompaniments.map(async (a) => ({
        dish_id: await dish(a, 'main-accompaniments'),
        role: 'accompaniment' as const,
      })),
    )),
  ];
}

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
  for (let i = 1; past.length < 8; i++) {
    const d = addDays(today, -i);
    if (!isSunday(d)) past.push(d);
  }
  future = [];
  for (let i = 1; future.length < 10; i++) {
    const d = addDays(today, i);
    if (!isSunday(d)) future.push(d);
  }
  futureSunday = addDays(today, 1);
  while (!isSunday(futureSunday)) futureSunday = addDays(futureSunday, 1);
});

afterAll(async () => {
  await t.close();
});

// ============================================================================
describe('confirm_cooking: the four outcomes', () => {
  it('cooked as planned copies the plan items, with name and category snapshots', async () => {
    const d = past[0]!;
    const planId = await plan(
      admin,
      d,
      'lunch',
      await lunch('Kobi', 'regular-sabzi', ['Roti', 'Rice']),
    );
    const r = await confirm(member, { date: d, slot: 'lunch', outcome: 'cooked_as_planned' });
    expect(r.id).toBeTruthy();
    const h = await history(d, 'lunch');
    expect(h!.status).toBe('cooked_as_planned');
    expect(h!.meal_plan_id).toBe(planId);
    expect(h!.recorded_by).toBe(member);
    expect(h!.items).toEqual([
      { name: 'Kobi', role: 'primary', category: 'Regular Sabzi' },
      { name: 'Roti', role: 'accompaniment', category: 'Main Accompaniments' },
      { name: 'Rice', role: 'accompaniment', category: 'Main Accompaniments' },
    ]);
  });

  it('partially cooked records only the ticked plan items', async () => {
    const d = past[0]!;
    await plan(admin, d, 'dinner', [
      { dish_id: await dish('Pav Bhaji'), role: 'dinner_dish' },
      { dish_id: await dish('Pulao'), role: 'dinner_dish' },
      { custom_name: 'Masala Chaas', role: 'dinner_dish' },
    ]);
    await confirm(admin, {
      date: d,
      slot: 'dinner',
      outcome: 'partially_cooked',
      items: [
        { dish_id: await dish('Pulao'), role: 'dinner_dish' },
        { custom_name: 'masala chaas', role: 'dinner_dish' },
      ],
    });
    const h = await history(d, 'dinner');
    expect(h!.status).toBe('partially_cooked');
    expect(h!.items!.map((i) => i.name)).toEqual(['Pulao', 'masala chaas']);
  });

  it('partially cooked refuses a dish that was not planned, and an empty tick list', async () => {
    const d = past[1]!;
    await plan(admin, d, 'lunch', await lunch('Mag', 'kathol', ['Roti']));
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'lunch',
        outcome: 'partially_cooked',
        items: [{ dish_id: await dish('Rice', 'main-accompaniments'), role: 'accompaniment' }],
      }),
      /only include dishes from the plan/,
    );
    await expectPgError(
      confirm(admin, { date: d, slot: 'lunch', outcome: 'partially_cooked', items: [] }),
      /at least one dish/,
    );
    // Only the accompaniment (no main) is a valid partial lunch; the role comes from the plan.
    await confirm(admin, {
      date: d,
      slot: 'lunch',
      outcome: 'partially_cooked',
      items: [{ dish_id: await dish('Roti', 'main-accompaniments'), role: 'primary' }],
    });
    expect((await history(d, 'lunch'))!.items).toEqual([
      { name: 'Roti', role: 'accompaniment', category: 'Main Accompaniments' },
    ]);
  });

  it('menu changed records what was actually cooked, with the same lunch rules', async () => {
    const d = past[2]!;
    await plan(admin, d, 'lunch', await lunch('Bhindi', 'regular-sabzi', ['Roti']));
    // Accompaniment only: refused (needs exactly one main).
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'lunch',
        outcome: 'menu_changed',
        items: [{ dish_id: await dish('Roti', 'main-accompaniments'), role: 'accompaniment' }],
      }),
      /exactly one main dish/,
    );
    // Dal is not a lunch main.
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'lunch',
        outcome: 'menu_changed',
        items: [{ dish_id: await dish('Dal Fry', 'dal'), role: 'primary' }],
      }),
      /lunch main category/,
    );
    // Two mains (Sabzi + Kathol) are never combined.
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'lunch',
        outcome: 'menu_changed',
        items: [
          { dish_id: await dish('Kobi', 'regular-sabzi'), role: 'primary' },
          { dish_id: await dish('Chana', 'kathol'), role: 'primary' },
        ],
      }),
      /one main dish|duplicate key/,
    );
    // Custom lunch main refused (must come from the catalogue).
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'lunch',
        outcome: 'menu_changed',
        items: [{ custom_name: 'Khichdi', role: 'primary' }],
      }),
      /lunch main category/,
    );
    await confirm(admin, {
      date: d,
      slot: 'lunch',
      outcome: 'menu_changed',
      items: await lunch('Chana', 'kathol', ['Rice']),
      notes: 'No bhindi at the market',
    });
    const h = await history(d, 'lunch');
    expect(h!.status).toBe('menu_changed');
    expect(h!.items!.map((i) => i.name)).toEqual(['Chana', 'Rice']);
  });

  it("didn't cook records no items, and refuses a list of dishes", async () => {
    const d = past[2]!;
    await plan(admin, d, 'dinner', [{ dish_id: await dish('Poha'), role: 'dinner_dish' }]);
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'dinner',
        outcome: 'not_cooked',
        items: [{ dish_id: await dish('Poha'), role: 'dinner_dish' }],
      }),
      /does not take a list/,
    );
    await confirm(admin, { date: d, slot: 'dinner', outcome: 'not_cooked' });
    const h = await history(d, 'dinner');
    expect(h!.status).toBe('not_cooked');
    expect(h!.items).toBeNull();
  });

  it('as-planned and partial need a planned meal; menu changed works without a plan', async () => {
    const d = past[3]!;
    await expectPgError(
      confirm(admin, { date: d, slot: 'lunch', outcome: 'cooked_as_planned' }),
      /no planned meal/,
    );
    await plan(admin, d, 'dinner', [], { status: 'outside_food' });
    await expectPgError(
      confirm(admin, { date: d, slot: 'dinner', outcome: 'cooked_as_planned' }),
      /no planned meal/,
    );
    await confirm(admin, {
      date: d,
      slot: 'lunch',
      outcome: 'menu_changed',
      items: await lunch('Palak', 'regular-sabzi'),
    });
    expect((await history(d, 'lunch'))!.meal_plan_id).toBeNull();
  });

  it('a draft plan in the past can be confirmed (it may still be what was cooked)', async () => {
    const d = past[4]!;
    await plan(admin, d, 'dinner', [{ dish_id: await dish('Thepla'), role: 'dinner_dish' }], {
      approval: 'draft',
    });
    await confirm(admin, { date: d, slot: 'dinner', outcome: 'cooked_as_planned' });
    expect((await history(d, 'dinner'))!.items!.map((i) => i.name)).toEqual(['Thepla']);
  });
});

describe('confirm_cooking: dates, corrections and concurrency', () => {
  it('refuses future dates; today is allowed', async () => {
    await expectPgError(
      confirm(admin, {
        date: future[0]!,
        slot: 'dinner',
        outcome: 'menu_changed',
        items: [{ custom_name: 'Khichdi', role: 'dinner_dish' }],
      }),
      /up to today/,
    );
    await confirm(admin, {
      date: today,
      slot: 'dinner',
      outcome: 'menu_changed',
      items: [{ custom_name: 'Khichdi', role: 'dinner_dish' }],
    });
    expect((await history(today, 'dinner'))!.status).toBe('menu_changed');
  });

  it('confirming twice is refused; a correction needs the loaded version; stale is refused', async () => {
    const d = past[5]!;
    await plan(admin, d, 'dinner', [{ dish_id: await dish('Pasta'), role: 'dinner_dish' }]);
    const first = await confirm(admin, { date: d, slot: 'dinner', outcome: 'cooked_as_planned' });
    await expectPgError(
      confirm(member, { date: d, slot: 'dinner', outcome: 'not_cooked' }),
      /already been confirmed/,
    );
    const second = await confirm(member, {
      date: d,
      slot: 'dinner',
      outcome: 'not_cooked',
      expected: first.updated_at,
    });
    expect((await history(d, 'dinner'))!.status).toBe('not_cooked');
    // Correcting from the old version again: someone else changed it.
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'dinner',
        outcome: 'cooked_as_planned',
        expected: first.updated_at,
      }),
      /changed by someone else/,
    );
    // Correction with the current version restores the items.
    await confirm(admin, {
      date: d,
      slot: 'dinner',
      outcome: 'cooked_as_planned',
      expected: second.updated_at,
    });
    const h = await history(d, 'dinner');
    expect(h!.status).toBe('cooked_as_planned');
    expect(h!.items!.map((i) => i.name)).toEqual(['Pasta']);
    // Exactly one row per date + meal.
    const { rows } = await t.db.query<{ n: number }>(
      `select count(*)::int as n from public.cooking_history
       where household_id = $1 and cooked_date = $2 and slot = 'dinner'`,
      [house, d],
    );
    expect(rows[0]!.n).toBe(1);
  });

  it('refuses when the plan changed after the user loaded it', async () => {
    const d = past[6]!;
    await plan(admin, d, 'dinner', [{ dish_id: await dish('Noodles'), role: 'dinner_dish' }]);
    const loaded = (await planRow(d, 'dinner'))!.updated_at;
    await plan(member, d, 'dinner', [{ dish_id: await dish('Manchurian'), role: 'dinner_dish' }]);
    await expectPgError(
      confirm(admin, {
        date: d,
        slot: 'dinner',
        outcome: 'cooked_as_planned',
        planUpdatedAt: iso(loaded),
      }),
      /planned meal was changed/,
    );
    expect(await history(d, 'dinner')).toBeUndefined();
  });

  it('refuses an unknown outcome or a dish from another household', async () => {
    await expectPgError(
      confirm(admin, {
        date: past[7]!,
        slot: 'dinner',
        outcome: 'menu_changed',
        items: [{ dish_id: await dish('Poha', undefined, otherHouse), role: 'dinner_dish' }],
      }),
      /Unknown dish/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(`select public.confirm_cooking($1, $2, 'dinner', 'outside_food')`, [
          house,
          past[7],
        ]),
      ),
      /invalid input value for enum/,
    );
  });
});

describe('history permissions and isolation', () => {
  it('cooks and outsiders cannot confirm; members can', async () => {
    for (const user of [cook, outsider]) {
      await expectPgError(
        confirm(user, { date: past[7]!, slot: 'lunch', outcome: 'not_cooked' }),
        /permission/,
      );
    }
    await expectPgError(
      confirm(admin, { date: past[7]!, slot: 'lunch', outcome: 'not_cooked', hid: otherHouse }),
      /permission/,
    );
  });

  it('no direct writes: insert and update are not granted', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.cooking_history (household_id, cooked_date, slot, status)
           values ($1, $2, 'lunch', 'not_cooked')`,
          [house, past[7]],
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.cooking_history set status = 'not_cooked' where household_id = $1`,
          [house],
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(`update public.cooking_history_items set dish_name_snapshot = 'x'`),
      ),
      /permission denied/,
    );
  });

  it('other households see nothing; members and cooks read', async () => {
    const count = (user: string) =>
      t.asUser(user, (tx) =>
        one<number>(tx, 'select count(*)::int as r from public.cooking_history_items'),
      );
    expect(await count(otherAdmin)).toBe(0);
    expect(await count(outsider)).toBe(0);
    expect(await count(member)).toBeGreaterThan(0);
    expect(await count(cook)).toBeGreaterThan(0);
  });

  it('only admins delete a confirmation (items go with it)', async () => {
    const d = past[7]!;
    await confirm(admin, { date: d, slot: 'lunch', outcome: 'not_cooked' });
    const del = (user: string) =>
      t.asUser(user, (tx) =>
        tx.query(
          `delete from public.cooking_history where household_id = $1 and cooked_date = $2
           returning id`,
          [house, d],
        ),
      );
    expect((await del(member)).rows).toHaveLength(0);
    expect(await history(d, 'lunch')).toBeDefined();
    expect((await del(admin)).rows).toHaveLength(1);
    expect(await history(d, 'lunch')).toBeUndefined();
  });

  it('anon has no access', async () => {
    await expectPgError(
      t.asAnon((tx) => tx.query('select * from public.cooking_history')),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) =>
        tx.query(`select public.confirm_cooking($1, $2, 'lunch', 'not_cooked')`, [house, today]),
      ),
      /permission denied/,
    );
  });
});

describe('history is separate from plans and stock', () => {
  it('unconfirmed past plans never create history', async () => {
    const { rows } = await t.db.query<{ n: number }>(
      `select count(*)::int as n from public.meal_plans p
       where p.household_id = $1 and p.plan_date < $2
         and not exists (select 1 from public.cooking_history h
                         where h.household_id = p.household_id and h.cooked_date = p.plan_date
                           and h.slot = p.slot)`,
      [house, today],
    );
    expect(rows[0]!.n).toBeGreaterThan(0); // e.g. the outside_food dinner and the planned-then-changed one
    const { rows: hist } = await t.db.query<{ n: number }>(
      `select count(*)::int as n from public.cooking_history where household_id = $1`,
      [house],
    );
    const { rows: confirmed } = await t.db.query<{ n: number }>(
      `select count(*)::int as n from public.cooking_history
       where household_id = $1 and recorded_by is not null`,
      [house],
    );
    expect(hist[0]!.n).toBe(confirmed[0]!.n);
  });

  it('confirming cooking never touches kitchen stock', async () => {
    const { rows } = await t.db.query<{ n: number }>(
      'select count(*)::int as n from public.stock_transactions where household_id = $1',
      [house],
    );
    expect(rows[0]!.n).toBe(0);
  });

  it('a dish in history cannot be deleted; renaming it keeps the snapshot', async () => {
    const kobi = await dish('Kobi', 'regular-sabzi');
    // Remove the plan that uses it so only history protects it.
    await t.db.query(`delete from public.meal_plans where household_id = $1 and plan_date = $2`, [
      house,
      past[0],
    ]);
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('delete from public.dishes where id = $1', [kobi])),
      /foreign key/,
    );
    await t.asUser(admin, (tx) =>
      tx.query(`update public.dishes set name = 'Kobi Sambharo' where id = $1`, [kobi]),
    );
    const h = await history(past[0]!, 'lunch');
    expect(h!.items![0]!.name).toBe('Kobi');
    expect(h!.meal_plan_id).toBeNull(); // plan gone, history kept
    await t.asUser(admin, (tx) =>
      tx.query(`update public.dishes set name = 'Kobi' where id = $1`, [kobi]),
    );
  });

  it('confirmation bumps the history realtime area', async () => {
    const rev = async () =>
      (
        await t.db.query<{ r: string }>(
          'select history_rev::text as r from public.household_sync where household_id = $1',
          [house],
        )
      ).rows[0]!.r;
    const before = await rev();
    await confirm(admin, {
      date: today,
      slot: 'lunch',
      outcome: 'menu_changed',
      items: await lunch('Tindora', 'regular-sabzi'),
    });
    expect(await rev()).not.toBe(before);
  });
});

// ============================================================================
describe('meal rules', () => {
  async function paneerTag(hid = house): Promise<string> {
    const { rows } = await t.db.query<{ id: string }>(
      `select id from public.tags where household_id = $1 and name = 'Paneer'`,
      [hid],
    );
    return rows[0]!.id;
  }

  function insertRule(user: string, fields: Record<string, unknown>) {
    const cols = Object.keys(fields);
    return t.asUser(user, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.meal_rules (${cols.join(', ')})
         values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
        Object.values(fields),
      ),
    );
  }

  it('none are preloaded', async () => {
    const { rows } = await t.db.query<{ n: number }>(
      'select count(*)::int as n from public.meal_rules',
    );
    expect(rows[0]!.n).toBe(0);
  });

  it('admins create rules; members and cooks only read', async () => {
    const rule = {
      household_id: house,
      name: 'No paneer on Chovdas',
      trigger: 'jain_parva',
      parva: 'chovdas',
      effect: 'exclude',
      target_type: 'tag',
      target_tag_id: await paneerTag(),
    };
    await expectPgError(insertRule(member, rule), /row-level security/);
    await expectPgError(insertRule(cook, rule), /row-level security/);
    const { rows } = await insertRule(admin, rule);
    expect(rows[0]!.id).toBeTruthy();
    const read = await t.asUser(cook, (tx) =>
      one<number>(tx, 'select count(*)::int as r from public.meal_rules'),
    );
    expect(read).toBe(1);
    const otherRead = await t.asUser(otherAdmin, (tx) =>
      one<number>(tx, 'select count(*)::int as r from public.meal_rules'),
    );
    expect(otherRead).toBe(0);
    // Member can't update or delete.
    const upd = await t.asUser(member, (tx) =>
      tx.query(`update public.meal_rules set is_active = false returning id`),
    );
    expect(upd.rows).toHaveLength(0);
  });

  it('trigger and effect fields must match', async () => {
    const base = { household_id: house, name: 'R' };
    // Parva rule without a parva.
    await expectPgError(
      insertRule(admin, {
        ...base,
        trigger: 'jain_parva',
        effect: 'set_status',
        status_value: 'fasting',
      }),
      /check constraint/,
    );
    // Weekday on an "always" rule.
    await expectPgError(
      insertRule(admin, {
        ...base,
        trigger: 'always',
        weekday: 2,
        effect: 'set_status',
        status_value: 'fasting',
      }),
      /check constraint/,
    );
    // set_status can't also target dishes; status must be a no-dish status.
    await expectPgError(
      insertRule(admin, {
        ...base,
        trigger: 'weekday',
        weekday: 1,
        effect: 'set_status',
        status_value: 'planned',
      }),
      /check constraint/,
    );
    await expectPgError(
      insertRule(admin, {
        ...base,
        trigger: 'weekday',
        weekday: 1,
        effect: 'exclude',
        target_type: 'dish',
        target_tag_id: await paneerTag(),
      }),
      /check constraint/,
    );
    // Target from another household.
    await expectPgError(
      insertRule(admin, {
        ...base,
        trigger: 'always',
        effect: 'prefer',
        target_type: 'tag',
        target_tag_id: await paneerTag(otherHouse),
      }),
      /foreign key/,
    );
    const ok = await insertRule(admin, {
      ...base,
      name: 'Fast on Atham (Sud) dinner',
      trigger: 'jain_parva',
      parva: 'atham',
      paksha: 'sud',
      slot: 'dinner',
      effect: 'set_status',
      status_value: 'fasting',
    });
    expect(ok.rows).toHaveLength(1);
  });

  it('deleting the targeted tag deletes its rule', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.tags (household_id, name) values ($1, 'Fried') returning id`,
        [house],
      ),
    );
    const tag = rows[0]!.id;
    await insertRule(admin, {
      household_id: house,
      name: 'Prefer fried on Saturday',
      trigger: 'weekday',
      weekday: 6,
      effect: 'prefer',
      target_type: 'tag',
      target_tag_id: tag,
      weight: 3,
    });
    await t.asUser(admin, (tx) => tx.query('delete from public.tags where id = $1', [tag]));
    const { rows: left } = await t.db.query<{ n: number }>(
      `select count(*)::int as n from public.meal_rules where name = 'Prefer fried on Saturday'`,
    );
    expect(left[0]!.n).toBe(0);
  });
});

// ============================================================================
describe('suggestion preferences', () => {
  it('defaults: 7-day repeat windows, Paneer limited to 2 a week, no default accompaniments', async () => {
    const { rows } = await t.db.query<{
      lunch: number;
      dinner: number;
      tag: string | null;
      per_week: number;
      avoid: boolean;
      acc: string[];
    }>(
      `select p.suggestion_lunch_repeat_days as lunch, p.suggestion_dinner_repeat_days as dinner,
              t.name as tag, p.suggestion_limit_per_week as per_week,
              p.suggestion_avoid_same_lunch_category as avoid,
              p.default_lunch_accompaniment_ids as acc
       from public.household_preferences p
       left join public.tags t on t.id = p.suggestion_limit_tag_id
       where p.household_id = $1`,
      [house],
    );
    expect(rows[0]).toEqual({
      lunch: 7,
      dinner: 7,
      tag: 'Paneer',
      per_week: 2,
      avoid: true,
      acc: [],
    });
  });

  it('admins change them; members cannot; values are range-checked', async () => {
    const set = (user: string, sql: string, params: unknown[] = []) =>
      t.asUser(user, (tx) =>
        tx.query(
          `update public.household_preferences set ${sql} where household_id = $1 returning 1`,
          [house, ...params],
        ),
      );
    expect((await set(member, 'suggestion_lunch_repeat_days = 3')).rows).toHaveLength(0);
    await expectPgError(set(admin, 'suggestion_lunch_repeat_days = 99'), /check constraint/);
    const roti = await dish('Roti', 'main-accompaniments');
    expect(
      (
        await set(
          admin,
          'suggestion_dinner_repeat_days = 10, default_lunch_accompaniment_ids = $2',
          [[roti]],
        )
      ).rows,
    ).toHaveLength(1);
    await set(admin, 'suggestion_dinner_repeat_days = 7, default_lunch_accompaniment_ids = $2', [
      [],
    ]);
  });

  it('the limit tag must belong to the household; deleting it clears the setting', async () => {
    const { rows: other } = await t.db.query<{ id: string }>(
      `select id from public.tags where household_id = $1`,
      [otherHouse],
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          'update public.household_preferences set suggestion_limit_tag_id = $2 where household_id = $1',
          [house, other[0]!.id],
        ),
      ),
      /foreign key/,
    );
    // In the other household, delete Paneer: its setting is cleared, the row survives.
    await t.asUser(otherAdmin, (tx) =>
      tx.query('delete from public.tags where id = $1', [other[0]!.id]),
    );
    const { rows } = await t.db.query<{ tag: string | null }>(
      'select suggestion_limit_tag_id as tag from public.household_preferences where household_id = $1',
      [otherHouse],
    );
    expect(rows).toEqual([{ tag: null }]);
  });
});

// ============================================================================
describe('save_suggested_plans: drafts only, never Sunday, never silent overwrite', () => {
  function save(user: string, plans: unknown[], source = 'fill_week', hid = house) {
    return t.asUser(user, (tx) =>
      one<{
        saved: { date: string; slot: string; id: string }[];
        skipped: { date: string; slot: string; reason: string }[];
      }>(tx, 'select public.save_suggested_plans($1, $2, $3::jsonb) as r', [
        hid,
        source,
        JSON.stringify(plans),
      ]),
    );
  }

  it('saves suggestions as drafts with their source', async () => {
    const items = await lunch('Capsicum', 'regular-sabzi');
    const r = await save(member, [
      { date: future[0], slot: 'lunch', status: 'planned', items },
      {
        date: future[0],
        slot: 'dinner',
        status: 'planned',
        items: [{ dish_id: await dish('Pulao'), role: 'dinner_dish' }],
      },
    ]);
    expect(r.saved).toHaveLength(2);
    expect(r.skipped).toEqual([]);
    const p = await planRow(future[0]!, 'lunch');
    expect(p).toMatchObject({ approval: 'draft', source: 'fill_week', status: 'planned' });
    expect(p!.items).toEqual([{ name: 'Capsicum', role: 'primary' }]);
  });

  it('never saves on a cook-holiday Sunday or a past date', async () => {
    const r = await save(admin, [
      {
        date: futureSunday,
        slot: 'lunch',
        status: 'planned',
        items: await lunch('Palak', 'regular-sabzi'),
      },
      { date: futureSunday, slot: 'dinner', status: 'fasting', items: [] },
      { date: past[0], slot: 'dinner', status: 'fasting', items: [] },
    ]);
    expect(r.saved).toEqual([]);
    expect(r.skipped.map((s) => s.reason)).toEqual(['cook_holiday', 'cook_holiday', 'past']);
    expect(await planRow(futureSunday, 'lunch')).toBeUndefined();
    expect(await planRow(futureSunday, 'dinner')).toBeUndefined();
  });

  it('skips existing meals unless asked; approved ones also need the loaded version', async () => {
    const d = future[1]!;
    await plan(admin, d, 'lunch', await lunch('Mag', 'kathol', ['Roti']));
    await plan(admin, d, 'dinner', [{ dish_id: await dish('Poha'), role: 'dinner_dish' }], {
      approval: 'draft',
    });
    const proposal = {
      lunch: { date: d, slot: 'lunch', status: 'planned', items: await lunch('Rajma', 'kathol') },
      dinner: {
        date: d,
        slot: 'dinner',
        status: 'planned',
        items: [{ dish_id: await dish('Samosa'), role: 'dinner_dish' }],
      },
    };
    let r = await save(admin, [proposal.lunch, proposal.dinner], 'quick_suggestion');
    expect(r.saved).toEqual([]);
    expect(r.skipped.map((s) => s.reason)).toEqual(['approved_exists', 'draft_exists']);
    expect((await planRow(d, 'lunch'))!.items![0]!.name).toBe('Mag');

    // replace=true without the version: the approved lunch is still protected.
    r = await save(admin, [
      { ...proposal.lunch, replace: true },
      { ...proposal.dinner, replace: true },
    ]);
    expect(r.skipped).toEqual([{ date: d, slot: 'lunch', reason: 'changed' }]);
    expect((await planRow(d, 'dinner'))!.items![0]!.name).toBe('Samosa');

    // Stale version: refused. Current version: replaced, and it becomes a draft.
    r = await save(admin, [
      { ...proposal.lunch, replace: true, expected_updated_at: '2000-01-01T00:00:00Z' },
    ]);
    expect(r.skipped).toEqual([{ date: d, slot: 'lunch', reason: 'changed' }]);
    const loaded = iso((await planRow(d, 'lunch'))!.updated_at);
    r = await save(admin, [{ ...proposal.lunch, replace: true, expected_updated_at: loaded }]);
    expect(r.saved).toHaveLength(1);
    expect(await planRow(d, 'lunch')).toMatchObject({ approval: 'draft', source: 'fill_week' });
  });

  it('refuses a manual source, a cook-holiday status, cooks and outsiders', async () => {
    await expectPgError(save(admin, [], 'manual'), /Unknown suggestion source/);
    await expectPgError(
      save(admin, [{ date: future[2], slot: 'dinner', status: 'cook_holiday', items: [] }]),
      /cook holiday/,
    );
    await expectPgError(save(cook, []), /permission/);
    await expectPgError(save(outsider, []), /permission/);
    await expectPgError(save(admin, [], 'fill_week', otherHouse), /permission/);
  });

  it('lunch rules still apply to suggested items (whole call refused)', async () => {
    await expectPgError(
      save(admin, [
        {
          date: future[3],
          slot: 'lunch',
          status: 'planned',
          items: [{ dish_id: await dish('Dal Fry', 'dal'), role: 'primary' }],
        },
      ]),
      /lunch main category/,
    );
    expect(await planRow(future[3]!, 'lunch')).toBeUndefined();
  });

  it('creates no history and no stock transactions', async () => {
    const { rows } = await t.db.query<{ h: number; s: number }>(
      `select (select count(*)::int from public.cooking_history
               where household_id = $1 and cooked_date > $2) as h,
              (select count(*)::int from public.stock_transactions where household_id = $1) as s`,
      [house, today],
    );
    expect(rows[0]).toEqual({ h: 0, s: 0 });
  });
});

describe('approve_meal_plans', () => {
  function approve(user: string, plans: { id: string; expected_updated_at: string | null }[]) {
    return t.asUser(user, (tx) =>
      one<{ approved: string[]; skipped: { id: string; reason: string }[] }>(
        tx,
        'select public.approve_meal_plans($1, $2::jsonb) as r',
        [house, JSON.stringify(plans)],
      ),
    );
  }

  it('approves drafts at the version the user saw; skips stale, approved and incomplete', async () => {
    const draft = (await planRow(future[0]!, 'lunch'))!;
    const draftDinner = (await planRow(future[0]!, 'dinner'))!;
    // Incomplete lunch draft (accompaniment only).
    const d = future[4]!;
    await plan(
      admin,
      d,
      'lunch',
      [{ dish_id: await dish('Roti', 'main-accompaniments'), role: 'accompaniment' }],
      { approval: 'draft' },
    );
    const incomplete = (await planRow(d, 'lunch'))!;
    const approved = (await planRow(future[1]!, 'lunch'))!; // now a draft from the replace test
    await approve(admin, [{ id: approved.id, expected_updated_at: iso(approved.updated_at) }]);

    const r = await approve(member, [
      { id: draft.id, expected_updated_at: iso(draft.updated_at) },
      { id: draftDinner.id, expected_updated_at: '2000-01-01T00:00:00Z' },
      { id: incomplete.id, expected_updated_at: iso(incomplete.updated_at) },
      { id: approved.id, expected_updated_at: iso(approved.updated_at) },
      { id: '00000000-0000-0000-0000-000000000000', expected_updated_at: null },
    ]);
    expect(r.approved).toEqual([draft.id]);
    expect(r.skipped.map((s) => s.reason)).toEqual([
      'changed',
      'incomplete',
      'already_approved',
      'not_found',
    ]);
    expect((await planRow(future[0]!, 'lunch'))!.approval).toBe('approved');
    expect((await planRow(future[0]!, 'dinner'))!.approval).toBe('draft');
    expect((await planRow(d, 'lunch'))!.approval).toBe('draft');
  });

  it('cooks, outsiders and other households cannot approve', async () => {
    const draftDinner = (await planRow(future[0]!, 'dinner'))!;
    const args = [{ id: draftDinner.id, expected_updated_at: iso(draftDinner.updated_at) }];
    await expectPgError(approve(cook, args), /permission/);
    await expectPgError(approve(outsider, args), /permission/);
    const r = await t.asUser(otherAdmin, (tx) =>
      one<{ approved: string[] }>(tx, 'select public.approve_meal_plans($1, $2::jsonb) as r', [
        otherHouse,
        JSON.stringify(args),
      ]),
    );
    expect(r.approved).toEqual([]);
    expect((await planRow(future[0]!, 'dinner'))!.approval).toBe('draft');
  });
});
