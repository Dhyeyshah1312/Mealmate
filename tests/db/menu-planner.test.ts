import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, expectPgError, type TestDb } from './harness';

/** Milestone 4 — menu planner: lunch/dinner rules, Sunday, statuses, overwrite, duplicate, combos. */
let t: TestDb;
let admin: string;
let member: string;
let cook: string;
let outsider: string;
let house: string;
let otherHouse: string;

// December 2026: the 6th and 13th are Sundays.
const MON = '2026-12-07';
const TUE = '2026-12-08';
const SAT = '2026-12-12';
const SUN = '2026-12-13';

interface Item {
  dish_id?: string;
  custom_name?: string;
  role: 'primary' | 'accompaniment' | 'dinner_dish';
}

interface UpsertArgs {
  date: string;
  slot: 'lunch' | 'dinner';
  status?: string;
  items?: Item[];
  notes?: string | null;
  approval?: 'draft' | 'approved';
  expected?: string | null;
  confirm?: boolean;
  hid?: string;
}

function upsert(user: string, a: UpsertArgs) {
  return t.asUser(user, (tx) =>
    tx.query<{ id: string }>(
      `select public.upsert_meal_plan($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9) as id`,
      [
        a.hid ?? house,
        a.date,
        a.slot,
        a.status ?? 'planned',
        JSON.stringify(a.items ?? []),
        a.notes ?? null,
        a.approval ?? 'approved',
        a.expected ?? null,
        a.confirm ?? false,
      ],
    ),
  );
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

async function planRow(date: string, slot: string, hid = house) {
  const { rows } = await t.db.query<{
    id: string;
    status: string;
    approval: string;
    source: string;
    updated_at: string;
    items: { name: string; role: string }[] | null;
  }>(
    `select p.id, p.status, p.approval, p.source, p.updated_at::text,
            (select json_agg(json_build_object('name', coalesce(d.name, i.custom_name), 'role', i.role)
                             order by i.position)
             from public.meal_plan_items i left join public.dishes d on d.id = i.dish_id
             where i.meal_plan_id = p.id) as items
     from public.meal_plans p where p.household_id = $1 and p.plan_date = $2 and p.slot = $3`,
    [hid, date, slot],
  );
  return rows[0];
}

async function lunch(primary: string, ...accompaniments: string[]): Promise<Item[]> {
  return [
    { dish_id: await dish(primary), role: 'primary' },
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
  admin = await t.createUser('admin@example.test');
  member = await t.createUser('member@example.test');
  cook = await t.createUser('cook@example.test');
  outsider = await t.createUser('outsider@example.test');
  house = await createHousehold(admin, 'Shah');
  otherHouse = await createHousehold(outsider, 'Other');
  for (const [user, role] of [
    [member, 'member'],
    [cook, 'cook'],
  ] as const) {
    await t.db.query(
      'insert into public.household_members (household_id, user_id, role) values ($1, $2, $3)',
      [house, user, role],
    );
  }
});

afterAll(async () => {
  await t.close();
});

describe('lunch rules', () => {
  it('accepts exactly one main dish plus several accompaniments (Roti + Rice = both chosen)', async () => {
    await upsert(admin, { date: MON, slot: 'lunch', items: await lunch('Chana', 'Roti', 'Rice') });
    expect((await planRow(MON, 'lunch'))!.items).toEqual([
      { name: 'Chana', role: 'primary' },
      { name: 'Roti', role: 'accompaniment' },
      { name: 'Rice', role: 'accompaniment' },
    ]);
  });

  it('accepts a main dish with no accompaniments', async () => {
    await upsert(admin, { date: TUE, slot: 'lunch', items: await lunch('Jamrukh Sabzi') });
    expect((await planRow(TUE, 'lunch'))!.items).toHaveLength(1);
  });

  it('rejects a second main dish — even from another lunch category (no Sabzi + Kathol)', async () => {
    const items: Item[] = [
      { dish_id: await dish('Bhindi'), role: 'primary' },
      { dish_id: await dish('Chana'), role: 'primary' },
    ];
    await expectPgError(
      upsert(admin, { date: '2026-12-09', slot: 'lunch', items }),
      /meal_plan_items_one_primary|duplicate key/,
    );
  });

  it('rejects a lunch dish used as an accompaniment (no Sabzi + Kathol + Fruit combining)', async () => {
    const items: Item[] = [
      { dish_id: await dish('Bhindi'), role: 'primary' },
      { dish_id: await dish('Chana'), role: 'accompaniment' },
    ];
    await expectPgError(
      upsert(admin, { date: '2026-12-09', slot: 'lunch', items }),
      /accompaniment category/,
    );
  });

  it('never allows Dal as the lunch main dish, nor as an accompaniment', async () => {
    await expectPgError(
      upsert(admin, {
        date: '2026-12-09',
        slot: 'lunch',
        items: [{ dish_id: await dish('Dal Fry'), role: 'primary' }],
      }),
      /lunch main category/,
    );
    await expectPgError(
      upsert(admin, {
        date: '2026-12-09',
        slot: 'lunch',
        items: [
          ...(await lunch('Bhindi')),
          { dish_id: await dish('Dal Fry'), role: 'accompaniment' },
        ],
      }),
      /accompaniment category/,
    );
  });

  it('rejects an accompaniment as the main dish, custom lunch items and dinner roles at lunch', async () => {
    await expectPgError(
      upsert(admin, {
        date: '2026-12-09',
        slot: 'lunch',
        items: [{ dish_id: await dish('Roti', 'main-accompaniments'), role: 'primary' }],
      }),
      /lunch main category/,
    );
    await expectPgError(
      upsert(admin, {
        date: '2026-12-09',
        slot: 'lunch',
        items: [{ custom_name: 'Mystery Sabzi', role: 'primary' }],
      }),
      /dish catalogue/,
    );
    await expectPgError(
      upsert(admin, {
        date: '2026-12-09',
        slot: 'lunch',
        items: [{ dish_id: await dish('Pav Bhaji'), role: 'dinner_dish' }],
      }),
      /one main dish and optional accompaniments/,
    );
  });

  it('an accompaniment-only lunch cannot be saved as planned, but can be kept as a draft', async () => {
    const roti: Item[] = [
      { dish_id: await dish('Roti', 'main-accompaniments'), role: 'accompaniment' },
    ];
    await expectPgError(
      upsert(admin, { date: '2026-12-10', slot: 'lunch', items: roti }),
      /exactly one main dish/,
    );
    await upsert(admin, { date: '2026-12-10', slot: 'lunch', items: roti, approval: 'draft' });
    expect((await planRow('2026-12-10', 'lunch'))!.approval).toBe('draft');
  });
});

describe('dinner rules', () => {
  it('accepts several dishes, including custom dishes and Dal', async () => {
    await upsert(admin, {
      date: MON,
      slot: 'dinner',
      items: [
        { dish_id: await dish('Pav Bhaji'), role: 'dinner_dish' },
        { dish_id: await dish('Dal Fry'), role: 'dinner_dish' },
        { custom_name: '  Masala Khichdi ', role: 'dinner_dish' },
      ],
    });
    expect((await planRow(MON, 'dinner'))!.items).toEqual([
      { name: 'Pav Bhaji', role: 'dinner_dish' },
      { name: 'Dal Fry', role: 'dinner_dish' },
      { name: 'Masala Khichdi', role: 'dinner_dish' },
    ]);
  });

  it('rejects the same dish twice and an empty planned dinner', async () => {
    const pav = await dish('Pav Bhaji');
    await expectPgError(
      upsert(admin, {
        date: TUE,
        slot: 'dinner',
        items: [
          { dish_id: pav, role: 'dinner_dish' },
          { dish_id: pav, role: 'dinner_dish' },
        ],
      }),
      /duplicate key/,
    );
    await expectPgError(
      upsert(admin, { date: TUE, slot: 'dinner', items: [] }),
      /at least one dish/,
    );
  });

  it('rejects lunch-only categories at dinner (use a custom dish instead)', async () => {
    await expectPgError(
      upsert(admin, {
        date: TUE,
        slot: 'dinner',
        items: [{ dish_id: await dish('Roti', 'main-accompaniments'), role: 'dinner_dish' }],
      }),
      /dinner or other category/,
    );
  });
});

describe('statuses and the Sunday cook holiday', () => {
  it('records unplanned / eating out / skipped / fasting meals without dishes', async () => {
    for (const [date, status] of [
      ['2026-12-14', 'unplanned'],
      ['2026-12-15', 'outside_food'],
      ['2026-12-16', 'skipped'],
      ['2026-12-17', 'fasting'],
    ]) {
      await upsert(admin, { date: date!, slot: 'dinner', status, notes: 'note' });
      expect((await planRow(date!, 'dinner'))!.status).toBe(status);
    }
    await expectPgError(
      upsert(admin, {
        date: '2026-12-18',
        slot: 'dinner',
        status: 'unplanned',
        items: [{ custom_name: 'X', role: 'dinner_dish' }],
      }),
      /Only planned or special meals/,
    );
  });

  it('Sunday cannot hold a planned meal; a special meal or eating out is allowed', async () => {
    await expectPgError(
      upsert(admin, { date: SUN, slot: 'lunch', items: await lunch('Bhindi', 'Roti') }),
      /cook holiday/,
    );
    await upsert(admin, {
      date: SUN,
      slot: 'lunch',
      status: 'special',
      items: await lunch('Bhindi', 'Roti'),
    });
    await upsert(admin, { date: SUN, slot: 'dinner', status: 'outside_food' });
    expect((await planRow(SUN, 'lunch'))!.status).toBe('special');
  });

  it('a special lunch still follows the one-main-dish rule', async () => {
    await expectPgError(
      upsert(admin, {
        date: '2026-12-20',
        slot: 'lunch',
        status: 'special',
        items: [{ dish_id: await dish('Roti', 'main-accompaniments'), role: 'accompaniment' }],
      }),
      /exactly one main dish/,
    );
  });

  it('follows the household’s configured cook-holiday weekdays', async () => {
    const hid = await createHousehold(admin, 'Saturday Off');
    await t.db.query('update public.households set cook_holiday_weekdays = $2 where id = $1', [
      hid,
      [6],
    ]);
    const items = [{ dish_id: await dish('Kobi', undefined, hid), role: 'primary' as const }];
    await expectPgError(upsert(admin, { hid, date: SAT, slot: 'lunch', items }), /cook holiday/);
    await upsert(admin, { hid, date: SUN, slot: 'lunch', items });
    expect((await planRow(SUN, 'lunch', hid))!.status).toBe('planned');
  });
});

describe('overwrite protection', () => {
  const DAY = '2026-12-21';

  it('refuses to replace an approved meal without confirmation', async () => {
    await upsert(admin, { date: DAY, slot: 'lunch', items: await lunch('Mag', 'Roti') });
    await expectPgError(
      upsert(member, { date: DAY, slot: 'lunch', items: await lunch('Rajma') }),
      /already planned/,
    );
    expect((await planRow(DAY, 'lunch'))!.items![0]!.name).toBe('Mag');
    await upsert(member, { date: DAY, slot: 'lunch', items: await lunch('Rajma'), confirm: true });
    expect((await planRow(DAY, 'lunch'))!.items).toEqual([{ name: 'Rajma', role: 'primary' }]);
  });

  it('editing the loaded version is allowed; a stale version is refused', async () => {
    const loaded = (await planRow(DAY, 'lunch'))!.updated_at;
    await upsert(admin, {
      date: DAY,
      slot: 'lunch',
      items: await lunch('Rajma', 'Rice'),
      expected: loaded,
    });
    // Someone else's view is now out of date.
    await expectPgError(
      upsert(member, { date: DAY, slot: 'lunch', items: await lunch('Chole'), expected: loaded }),
      /changed by someone else/,
    );
    expect((await planRow(DAY, 'lunch'))!.items!.map((i) => i.name)).toEqual(['Rajma', 'Rice']);
  });

  it('a draft can be replaced without confirmation', async () => {
    const day = '2026-12-22';
    await upsert(admin, { date: day, slot: 'lunch', items: [], approval: 'draft' });
    await upsert(member, { date: day, slot: 'lunch', items: await lunch('Tindora') });
    expect((await planRow(day, 'lunch'))!.approval).toBe('approved');
  });
});

describe('duplicate day / week', () => {
  const dup = (
    user: string,
    from: string,
    to: string,
    days: number,
    overwrite = false,
    dry = false,
  ) =>
    t
      .asUser(user, (tx) =>
        tx.query<{
          r: { copied: unknown[]; conflicts: unknown[]; skipped_cook_holiday: unknown[] };
        }>('select public.duplicate_meal_plans($1, $2, $3, $4, $5, $6) as r', [
          house,
          from,
          to,
          days,
          overwrite,
          dry,
        ]),
      )
      .then((res) => res.rows[0]!.r);

  it('copies a day with its dishes, marking the source as duplicated', async () => {
    const r = await dup(admin, MON, '2026-12-28', 1);
    expect(r.copied).toHaveLength(2);
    const copy = (await planRow('2026-12-28', 'lunch'))!;
    expect(copy.source).toBe('duplicated');
    expect(copy.items!.map((i) => i.name)).toEqual(['Chana', 'Roti', 'Rice']);
  });

  it('reports approved conflicts (dry run writes nothing), keeps them unless overwrite is chosen', async () => {
    await upsert(admin, { date: '2026-12-29', slot: 'lunch', items: await lunch('Kobi') });
    const preview = await dup(admin, TUE, '2026-12-29', 1, false, true);
    expect(preview.conflicts).toEqual([{ date: '2026-12-29', slot: 'lunch' }]);
    expect((await planRow('2026-12-29', 'lunch'))!.items![0]!.name).toBe('Kobi');

    await dup(admin, TUE, '2026-12-29', 1, false);
    expect((await planRow('2026-12-29', 'lunch'))!.items![0]!.name).toBe('Kobi');
    await dup(admin, TUE, '2026-12-29', 1, true);
    expect((await planRow('2026-12-29', 'lunch'))!.items![0]!.name).toBe('Jamrukh Sabzi');
  });

  it('copies a week; never puts a planned meal on Sunday', async () => {
    // Monday's planned lunch and dinner copied onto a Sunday: both skipped (cook holiday).
    const r = await dup(admin, MON, '2027-01-03', 1);
    expect(r.skipped_cook_holiday).toEqual([
      { date: '2027-01-03', slot: 'lunch' },
      { date: '2027-01-03', slot: 'dinner' },
    ]);
    expect(await planRow('2027-01-03', 'lunch')).toBeUndefined();

    // A whole week (Mon 7 – Sun 13 Dec) onto Mon 4 Jan: the special Sunday lunch is copied.
    const week = await dup(admin, MON, '2027-01-04', 7);
    expect(week.skipped_cook_holiday).toEqual([]);
    expect((await planRow('2027-01-10', 'lunch'))!.status).toBe('special');
  });

  it('rejects overlapping ranges and needs planning rights', async () => {
    await expectPgError(dup(admin, MON, TUE, 7), /overlap/);
    await expectPgError(dup(cook, MON, '2027-02-01', 1), /permission/);
  });
});

describe('access and integrity', () => {
  it('members plan; cooks and outsiders cannot; clients cannot write tables directly', async () => {
    await upsert(member, { date: '2027-03-01', slot: 'lunch', items: await lunch('Kobi') });
    await expectPgError(
      upsert(cook, { date: '2027-03-02', slot: 'lunch', items: await lunch('Kobi') }),
      /permission/,
    );
    await expectPgError(
      upsert(outsider, { date: '2027-03-02', slot: 'lunch', items: await lunch('Kobi') }),
      /permission/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.meal_plans (household_id, plan_date, slot) values ($1, '2027-03-03', 'lunch')`,
          [house],
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) => tx.query('select * from public.meal_plans')),
      /permission denied/,
    );
  });

  it('cooks can read the plan; other households cannot', async () => {
    const seen = await t.asUser(cook, (tx) =>
      tx.query('select 1 from public.meal_plans where household_id = $1', [house]),
    );
    expect(seen.rows.length).toBeGreaterThan(0);
    const other = await t.asUser(outsider, (tx) =>
      tx.query(
        `select 1 from public.meal_plans where household_id = $1
         union all select 1 from public.meal_plan_items where household_id = $1`,
        [house],
      ),
    );
    expect(other.rows).toHaveLength(0);
  });

  it('cannot plan another household’s dish', async () => {
    const foreign = await dish('Kobi', undefined, otherHouse);
    await expectPgError(
      upsert(admin, {
        date: '2027-03-04',
        slot: 'lunch',
        items: [{ dish_id: foreign, role: 'primary' }],
      }),
      /foreign key/,
    );
  });

  it('a dish used in a plan cannot be deleted (archive instead)', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('delete from public.dishes where id = $1', [dishCache.get(`${house}//Chana`)]),
      ),
      /foreign key/,
    );
  });

  it('clearing a meal removes its dishes', async () => {
    const id = (await planRow('2027-03-01', 'lunch'))!.id;
    await t.asUser(member, (tx) => tx.query('delete from public.meal_plans where id = $1', [id]));
    const left = await t.db.query('select 1 from public.meal_plan_items where meal_plan_id = $1', [
      id,
    ]);
    expect(left.rows).toHaveLength(0);
  });

  it('planning never touches anything outside the plan tables (no stock deduction)', async () => {
    const { rows } = await t.db.query<{ table: string; fn: string; body: string }>(
      `select c.relname as table, p.proname as fn, p.prosrc as body
       from pg_trigger tg
       join pg_class c on c.oid = tg.tgrelid
       join pg_proc p on p.oid = tg.tgfoid
       where c.relname in ('meal_plans', 'meal_plan_items') and not tg.tgisinternal`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      if (r.fn === 'household_sync_bump') {
        // M6/M7 realtime change signal: shared by every area (one area is named 'stock'),
        // but the only table it ever writes is household_sync.
        expect(r.body).not.toMatch(/insert\s+into|delete\s+from/i);
        const written = [...r.body.matchAll(/update\s+public\.(\w+)/gi)].map((m) => m[1]);
        expect(new Set(written)).toEqual(new Set(['household_sync']));
        continue;
      }
      expect(r.body).not.toMatch(/insert\s+into|stock/i);
    }
  });
});

describe('saved combinations', () => {
  const save = (
    user: string,
    name: string,
    slot: string,
    items: Item[],
    id: string | null = null,
  ) =>
    t.asUser(user, (tx) =>
      tx.query<{ id: string }>('select public.save_combination($1, $2, $3, $4::jsonb, $5) as id', [
        house,
        name,
        slot,
        JSON.stringify(items),
        id,
      ]),
    );

  it('saves lunch combos with one main dish and accompaniments, and dinner combos with custom dishes', async () => {
    await save(admin, 'Kobi + Roti + Rice', 'lunch', await lunch('Kobi', 'Roti', 'Rice'));
    await save(member, 'Usual sides', 'lunch', [
      { dish_id: await dish('Roti', 'main-accompaniments'), role: 'accompaniment' },
    ]);
    await save(admin, 'Friday dinner', 'dinner', [
      { dish_id: await dish('Dal Fry + Jeera Rice'), role: 'dinner_dish' },
      { custom_name: 'Papad', role: 'dinner_dish' },
    ]);
    const { rows } = await t.db.query(
      'select name from public.saved_combinations where household_id = $1',
      [house],
    );
    expect(rows).toHaveLength(3);
  });

  it('applies the same rules as plans', async () => {
    await expectPgError(
      save(admin, 'Two mains', 'lunch', [
        { dish_id: await dish('Bhindi'), role: 'primary' },
        { dish_id: await dish('Mag'), role: 'primary' },
      ]),
      /duplicate key/,
    );
    await expectPgError(
      save(admin, 'Dal lunch', 'lunch', [{ dish_id: await dish('Dal Tadka'), role: 'primary' }]),
      /lunch main category/,
    );
    await expectPgError(save(admin, 'Empty', 'dinner', []), /at least one dish/);
    await expectPgError(
      save(admin, 'kobi + roti + rice', 'lunch', await lunch('Kobi')),
      /duplicate key/,
    );
    await expectPgError(
      save(cook, 'Cook combo', 'dinner', [{ custom_name: 'X', role: 'dinner_dish' }]),
      /permission/,
    );
  });

  it('deleting a dish removes every combination that contains it, and only those', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.dishes (household_id, category_id, name)
         select $1, id, 'Temporary Pulao' from public.categories where household_id = $1 and slug = 'dinner-options'
         returning id`,
        [house],
      ),
    );
    await save(admin, 'Temp combo', 'dinner', [
      { dish_id: rows[0]!.id, role: 'dinner_dish' },
      { custom_name: 'Raita', role: 'dinner_dish' },
    ]);
    await save(admin, 'Untouched combo', 'dinner', [{ custom_name: 'Raita', role: 'dinner_dish' }]);
    await t.asUser(admin, (tx) =>
      tx.query('delete from public.dishes where id = $1', [rows[0]!.id]),
    );
    const left = await t.db.query<{ name: string }>(
      `select name from public.saved_combinations
       where household_id = $1 and name in ('Temp combo', 'Untouched combo')`,
      [house],
    );
    expect(left.rows.map((r) => r.name)).toEqual(['Untouched combo']);
    const orphans = await t.db.query(
      'select 1 from public.saved_combination_items where dish_id = $1',
      [rows[0]!.id],
    );
    expect(orphans.rows).toHaveLength(0);
  });

  it('a dish used in a meal plan stays protected, and its combinations survive', async () => {
    const kobi = await dish('Kobi');
    await upsert(admin, {
      date: '2027-01-06',
      slot: 'lunch',
      items: [{ dish_id: kobi, role: 'primary' }],
    });
    await save(admin, 'Kobi lunch', 'lunch', [{ dish_id: kobi, role: 'primary' }]);
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('delete from public.dishes where id = $1', [kobi])),
      /foreign key/,
    );
    const still = await t.db.query(
      'select 1 from public.saved_combinations where household_id = $1 and name = $2',
      [house, 'Kobi lunch'],
    );
    expect(still.rows).toHaveLength(1);
  });
});

describe('household lifecycle', () => {
  it('deleting a household removes plans and combinations', async () => {
    const hid = await createHousehold(admin, 'Short-lived');
    await upsert(admin, {
      hid,
      date: MON,
      slot: 'lunch',
      items: [{ dish_id: await dish('Kobi', undefined, hid), role: 'primary' }],
    });
    await t.db.query('delete from public.households where id = $1', [hid]);
    const { rows } = await t.db.query(
      'select 1 from public.meal_plans where household_id = $1 union all select 1 from public.meal_plan_items where household_id = $1',
      [hid],
    );
    expect(rows).toHaveLength(0);
  });
});
