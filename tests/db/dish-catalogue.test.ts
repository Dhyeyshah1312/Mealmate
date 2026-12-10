import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Transaction } from '@electric-sql/pglite';
import { createTestDb, expectPgError, type TestDb } from './harness';

/** Milestone 3 — dish catalogue: seeds, permissions, isolation, archive, safe delete. */
let t: TestDb;
let admin: string;
let member: string;
let cook: string;
let outsider: string;
let house: string;
let otherHouse: string;

async function createHousehold(userId: string, name: string): Promise<string> {
  const { rows } = await t.asUser(userId, (tx) =>
    tx.query<{ id: string }>('select public.create_household($1) as id', [name]),
  );
  return rows[0]!.id;
}

async function addMember(householdId: string, userId: string, role: 'member' | 'cook') {
  await t.db.query(
    'insert into public.household_members (household_id, user_id, role) values ($1, $2, $3)',
    [householdId, userId, role],
  );
}

async function setMembersCanEdit(householdId: string, value: boolean) {
  await t.db.query(
    'update public.household_preferences set members_can_edit_inventory = $2 where household_id = $1',
    [householdId, value],
  );
}

async function categoryId(householdId: string, slug: string): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    'select id from public.categories where household_id = $1 and slug = $2',
    [householdId, slug],
  );
  return rows[0]!.id;
}

async function dishId(householdId: string, name: string, slug?: string): Promise<string> {
  const { rows } = await t.db.query<{ id: string }>(
    `select d.id from public.dishes d join public.categories c on c.id = d.category_id
     where d.household_id = $1 and d.name = $2 and ($3::text is null or c.slug = $3)`,
    [householdId, name, slug ?? null],
  );
  return rows[0]!.id;
}

const insertDish = (tx: Transaction, hid: string, cid: string, name: string) =>
  tx.query<{ id: string }>(
    'insert into public.dishes (household_id, category_id, name) values ($1, $2, $3) returning id',
    [hid, cid, name],
  );

beforeAll(async () => {
  t = await createTestDb();
  admin = await t.createUser('admin@example.test');
  member = await t.createUser('member@example.test');
  cook = await t.createUser('cook@example.test');
  outsider = await t.createUser('outsider@example.test');
  house = await createHousehold(admin, 'Shah');
  otherHouse = await createHousehold(outsider, 'Other');
  await addMember(house, member, 'member');
  await addMember(house, cook, 'cook');
});

afterAll(async () => {
  await t.close();
});

describe('seeded catalogue', () => {
  it('creates the six starter categories with the right roles', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ name: string; role: string }>(
        'select name, role from public.categories where household_id = $1 order by sort_order',
        [house],
      ),
    );
    expect(rows).toEqual([
      { name: 'Regular Sabzi', role: 'lunch_primary' },
      { name: 'Kathol', role: 'lunch_primary' },
      { name: 'Fruit Sabzi', role: 'lunch_primary' },
      { name: 'Main Accompaniments', role: 'accompaniment' },
      { name: 'Dal', role: 'general' },
      { name: 'Dinner Options', role: 'dinner' },
    ]);
  });

  it('seeds the dishes from the brief, with Chana in Kathol', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ slug: string; names: string[] }>(
        `select c.slug, array_agg(d.name order by d.name) as names
         from public.dishes d join public.categories c on c.id = d.category_id
         where d.household_id = $1 group by c.slug`,
        [house],
      ),
    );
    const by = Object.fromEntries(rows.map((r) => [r.slug, r.names]));
    expect(by['kathol']).toEqual(['Chana', 'Chana Dal', 'Chole', 'Mag', 'Rajma', 'Vatana']);
    expect(by['regular-sabzi']).toHaveLength(9);
    expect(by['main-accompaniments']).toEqual(['Bhakri', 'Paratha', 'Rice', 'Roti']);
    expect(by['dal']).toEqual(['Dal Fry', 'Dal Makhani', 'Dal Tadka']);
    expect(by['dinner-options']).toHaveLength(19);
    expect(by['dinner-options']).toEqual(
      expect.arrayContaining(['Dal Fry + Jeera Rice', 'Puri + Sukibhaji', 'Bhakri']),
    );
  });

  it('Fruit Sabzi holds dishes, not the fruits themselves', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ name: string }>(
        `select d.name from public.dishes d join public.categories c on c.id = d.category_id
         where d.household_id = $1 and c.slug = 'fruit-sabzi' order by d.name`,
        [house],
      ),
    );
    expect(rows.map((r) => r.name)).toEqual([
      'Jamrukh Sabzi',
      'Kacha Kela Sabzi',
      'Pakka Kela Sabzi',
    ]);
    const fruits = await t.db.query(
      `select 1 from public.dishes where household_id = $1
       and lower(name) in ('jamrukh', 'kela', 'kacha kela', 'pakka kela')`,
      [house],
    );
    expect(fruits.rows).toHaveLength(0);
  });

  it('Dal is never a lunch main category', async () => {
    const { rows } = await t.db.query<{ role: string }>(
      `select c.role from public.dishes d join public.categories c on c.id = d.category_id
       where d.household_id = $1 and d.name like 'Dal%'`,
      [house],
    );
    expect(rows.every((r) => r.role !== 'lunch_primary')).toBe(true);
  });

  it('only the Paneer tag is seeded (no assumed dietary tags), on the three paneer dinners', async () => {
    const { rows } = await t.db.query<{ tag: string; dish: string }>(
      `select t.name as tag, d.name as dish from public.dish_tags dt
       join public.tags t on t.id = dt.tag_id join public.dishes d on d.id = dt.dish_id
       where dt.household_id = $1 order by d.name`,
      [house],
    );
    expect(rows).toEqual([
      { tag: 'Paneer', dish: 'Palak Paneer' },
      { tag: 'Paneer', dish: 'Paneer Paratha' },
      { tag: 'Paneer', dish: 'Paneer Punjabi Sabzi' },
    ]);
    const tags = await t.db.query('select name from public.tags where household_id = $1', [house]);
    expect(tags.rows).toEqual([{ name: 'Paneer' }]);
  });

  it('seeding is idempotent and cannot be called by clients', async () => {
    const before = await t.db.query<{ n: number }>(
      'select count(*)::int as n from public.dishes where household_id = $1',
      [house],
    );
    await t.db.query('select public.seed_dish_catalogue($1)', [house]);
    const after = await t.db.query<{ n: number }>(
      'select count(*)::int as n from public.dishes where household_id = $1',
      [house],
    );
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n);
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('select public.seed_dish_catalogue($1)', [house])),
      /permission denied/,
    );
  });
});

describe('isolation and access', () => {
  it('households cannot see each other’s catalogue, tags or favourites', async () => {
    const counts = await t.asUser(outsider, async (tx) => {
      const q = async (table: string) =>
        (
          await tx.query<{ n: number }>(
            `select count(*)::int as n from public.${table} where household_id = $1`,
            [house],
          )
        ).rows[0]!.n;
      return {
        categories: await q('categories'),
        dishes: await q('dishes'),
        tags: await q('tags'),
        dish_tags: await q('dish_tags'),
        favourites: await q('favourites'),
      };
    });
    expect(counts).toEqual({ categories: 0, dishes: 0, tags: 0, dish_tags: 0, favourites: 0 });
  });

  it('an outsider cannot add a dish to another household', async () => {
    const cid = await categoryId(house, 'kathol');
    await expectPgError(
      t.asUser(outsider, (tx) => insertDish(tx, house, cid, 'Intruder')),
      /row-level security/,
    );
  });

  it('a dish cannot use another household’s category, nor a tag from another household', async () => {
    const foreignCategory = await categoryId(otherHouse, 'kathol');
    await expectPgError(
      t.asUser(admin, (tx) => insertDish(tx, house, foreignCategory, 'Cross')),
      /foreign key/,
    );
    const { rows } = await t.db.query<{ id: string }>(
      'select id from public.tags where household_id = $1',
      [otherHouse],
    );
    const dish = await dishId(house, 'Chana');
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          'insert into public.dish_tags (household_id, dish_id, tag_id) values ($1, $2, $3)',
          [house, dish, rows[0]!.id],
        ),
      ),
      /foreign key/,
    );
  });

  it('anon has no access', async () => {
    for (const table of ['categories', 'dishes', 'tags', 'dish_tags', 'favourites']) {
      await expectPgError(
        t.asAnon((tx) => tx.query(`select * from public.${table}`)),
        /permission denied/,
      );
    }
    await expectPgError(
      t.asAnon((tx) => tx.query('select public.can_edit_inventory($1)', [house])),
      /permission denied/,
    );
  });

  it('members can read the catalogue', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query('select id from public.dishes where household_id = $1', [house]),
    );
    expect(rows.length).toBeGreaterThan(40);
  });
});

describe('editing permissions', () => {
  it('members cannot edit by default; admins can', async () => {
    const cid = await categoryId(house, 'regular-sabzi');
    await expectPgError(
      t.asUser(member, (tx) => insertDish(tx, house, cid, 'Turiya')),
      /row-level security/,
    );
    const updated = await t.asUser(member, (tx) =>
      tx.query(`update public.dishes set name = 'Hacked' where household_id = $1`, [house]),
    );
    expect(updated.affectedRows).toBe(0);
    const { rows } = await t.asUser(admin, (tx) => insertDish(tx, house, cid, 'Turiya'));
    expect(rows).toHaveLength(1);
  });

  it('members can edit when the household allows it; cooks never can', async () => {
    await setMembersCanEdit(house, true);
    try {
      const cid = await categoryId(house, 'regular-sabzi');
      const { rows } = await t.asUser(member, (tx) => insertDish(tx, house, cid, 'Galka'));
      expect(rows).toHaveLength(1);
      await expectPgError(
        t.asUser(cook, (tx) => insertDish(tx, house, cid, 'Parval')),
        /row-level security/,
      );
    } finally {
      await setMembersCanEdit(house, false);
    }
  });

  it('created_by is the caller and cannot be spoofed', async () => {
    const cid = await categoryId(house, 'regular-sabzi');
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ created_by: string }>(
        `insert into public.dishes (household_id, category_id, name) values ($1, $2, 'Karela')
         returning created_by`,
        [house, cid],
      ),
    );
    expect(rows[0]!.created_by).toBe(admin);
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.dishes (household_id, category_id, name, created_by)
           values ($1, $2, 'Spoof', $3)`,
          [house, cid, member],
        ),
      ),
      /permission denied/,
    );
  });

  it('a category’s type (role) cannot be changed after creation', async () => {
    const cid = await categoryId(house, 'dal');
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(`update public.categories set role = 'lunch_primary' where id = $1`, [cid]),
      ),
      /permission denied/,
    );
  });
});

describe('dishes and categories', () => {
  it('dish names are unique per category, ignoring case; the same name may exist in another category', async () => {
    const cid = await categoryId(house, 'kathol');
    await expectPgError(
      t.asUser(admin, (tx) => insertDish(tx, house, cid, 'chana')),
      /duplicate key/,
    );
    // Bhakri is seeded both as an accompaniment and as a dinner option.
    const { rows } = await t.db.query(
      `select 1 from public.dishes where household_id = $1 and name = 'Bhakri'`,
      [house],
    );
    expect(rows).toHaveLength(2);
  });

  it('rejects blank names and trims whitespace', async () => {
    const cid = await categoryId(house, 'kathol');
    await expectPgError(
      t.asUser(admin, (tx) => insertDish(tx, house, cid, '   ')),
      /check/,
    );
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ name: string; description: string | null }>(
        `insert into public.dishes (household_id, category_id, name, description)
         values ($1, $2, '  Masoor  ', '   ') returning name, description`,
        [house, cid],
      ),
    );
    expect(rows[0]).toEqual({ name: 'Masoor', description: null });
  });

  it('creates categories with a generated, unique slug', async () => {
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ slug: string; role: string }>(
        `insert into public.categories (household_id, name, role)
         values ($1, 'Special Sabzi!', 'lunch_primary') returning slug, role`,
        [house],
      ),
    );
    expect(rows[0]).toEqual({ slug: 'special-sabzi', role: 'lunch_primary' });
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.categories (household_id, name, role) values ($1, 'KATHOL', 'dinner')`,
          [house],
        ),
      ),
      /duplicate key/,
    );
  });

  it('archive sets archived_at; restore clears it', async () => {
    const id = await dishId(house, 'Pasta');
    const archived = await t.asUser(admin, (tx) =>
      tx.query<{ archived_at: string | null }>(
        'update public.dishes set is_archived = true where id = $1 returning archived_at',
        [id],
      ),
    );
    expect(archived.rows[0]!.archived_at).not.toBeNull();
    const restored = await t.asUser(admin, (tx) =>
      tx.query<{ archived_at: string | null }>(
        'update public.dishes set is_archived = false where id = $1 returning archived_at',
        [id],
      ),
    );
    expect(restored.rows[0]!.archived_at).toBeNull();
  });

  it('a dish can move to another category of the same type only', async () => {
    const id = await dishId(house, 'Chole');
    const sabzi = await categoryId(house, 'regular-sabzi');
    const dinner = await categoryId(house, 'dinner-options');
    await t.asUser(admin, (tx) =>
      tx.query('update public.dishes set category_id = $2 where id = $1', [id, sabzi]),
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query('update public.dishes set category_id = $2 where id = $1', [id, dinner]),
      ),
      /same type/,
    );
    const kathol = await categoryId(house, 'kathol');
    await t.asUser(admin, (tx) =>
      tx.query('update public.dishes set category_id = $2 where id = $1', [id, kathol]),
    );
  });

  it('dishes cannot be added to an archived category', async () => {
    // is_archived is not insertable by clients: create, then archive.
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.categories (household_id, name, role, is_archived)
           values ($1, 'Sneaky', 'dinner', true)`,
          [house],
        ),
      ),
      /permission denied/,
    );
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.categories (household_id, name, role) values ($1, 'Old Category', 'dinner') returning id`,
        [house],
      ),
    );
    const cid = rows[0]!.id;
    await t.asUser(admin, (tx) =>
      tx.query('update public.categories set is_archived = true where id = $1', [cid]),
    );
    await expectPgError(
      t.asUser(admin, (tx) => insertDish(tx, house, cid, 'Late Dish')),
      /archived category/,
    );
  });

  it('safe delete: a category with dishes cannot be deleted; an empty one can', async () => {
    const kathol = await categoryId(house, 'kathol');
    await expectPgError(
      t.asUser(admin, (tx) => tx.query('delete from public.categories where id = $1', [kathol])),
      /foreign key/,
    );
    const { rows } = await t.asUser(admin, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.categories (household_id, name, role) values ($1, 'Empty', 'general') returning id`,
        [house],
      ),
    );
    const deleted = await t.asUser(admin, (tx) =>
      tx.query('delete from public.categories where id = $1', [rows[0]!.id]),
    );
    expect(deleted.affectedRows).toBe(1);
  });

  it('deleting an unreferenced dish removes its tags and favourites with it', async () => {
    const cid = await categoryId(house, 'dinner-options');
    const { rows } = await t.asUser(admin, (tx) => insertDish(tx, house, cid, 'Temp Dish'));
    const id = rows[0]!.id;
    const { rows: tag } = await t.db.query<{ id: string }>(
      'select id from public.tags where household_id = $1',
      [house],
    );
    await t.asUser(admin, async (tx) => {
      await tx.query(
        'insert into public.dish_tags (household_id, dish_id, tag_id) values ($1, $2, $3)',
        [house, id, tag[0]!.id],
      );
      await tx.query('insert into public.favourites (household_id, dish_id) values ($1, $2)', [
        house,
        id,
      ]);
    });
    await t.asUser(admin, (tx) => tx.query('delete from public.dishes where id = $1', [id]));
    const left = await t.db.query(
      `select 1 from public.dish_tags where dish_id = $1
       union all select 1 from public.favourites where dish_id = $1`,
      [id],
    );
    expect(left.rows).toHaveLength(0);
  });
});

describe('favourites', () => {
  it('are per member and private', async () => {
    const chana = await dishId(house, 'Chana');
    await t.asUser(member, (tx) =>
      tx.query('insert into public.favourites (household_id, dish_id) values ($1, $2)', [
        house,
        chana,
      ]),
    );
    const mine = await t.asUser(member, (tx) =>
      tx.query('select dish_id from public.favourites where household_id = $1', [house]),
    );
    expect(mine.rows).toEqual([{ dish_id: chana }]);
    const admins = await t.asUser(admin, (tx) =>
      tx.query('select dish_id from public.favourites where dish_id = $1', [chana]),
    );
    expect(admins.rows).toEqual([]);
  });

  it('cannot be created for someone else or for another household’s dish', async () => {
    const chana = await dishId(house, 'Chana');
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          'insert into public.favourites (user_id, household_id, dish_id) values ($1, $2, $3)',
          [member, house, chana],
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asUser(outsider, (tx) =>
        tx.query('insert into public.favourites (household_id, dish_id) values ($1, $2)', [
          house,
          chana,
        ]),
      ),
      /row-level security/,
    );
  });

  it('members can favourite even when they cannot edit the catalogue', async () => {
    const rajma = await dishId(house, 'Rajma');
    const { affectedRows } = await t.asUser(member, (tx) =>
      tx.query('insert into public.favourites (household_id, dish_id) values ($1, $2)', [
        house,
        rajma,
      ]),
    );
    expect(affectedRows).toBe(1);
  });
});

describe('household lifecycle', () => {
  it('a new household gets its own independent catalogue', async () => {
    const fresh = await createHousehold(admin, 'Second Home');
    const { rows } = await t.db.query<{ n: number }>(
      'select count(*)::int as n from public.dishes where household_id = $1',
      [fresh],
    );
    expect(rows[0]!.n).toBe(44);
  });

  it('deleting a household cascades through the whole catalogue', async () => {
    const doomed = await createHousehold(outsider, 'Doomed');
    await t.db.query('delete from public.households where id = $1', [doomed]);
    const { rows } = await t.db.query(
      `select 1 from public.categories where household_id = $1
       union all select 1 from public.dishes where household_id = $1
       union all select 1 from public.tags where household_id = $1`,
      [doomed],
    );
    expect(rows).toHaveLength(0);
  });
});

describe('category reordering', () => {
  async function order(hid: string, asUser = admin): Promise<string[]> {
    const { rows } = await t.asUser(asUser, (tx) =>
      tx.query<{ slug: string }>(
        'select slug from public.categories where household_id = $1 order by sort_order, name',
        [hid],
      ),
    );
    return rows.map((r) => r.slug);
  }
  async function ids(hid: string, slugs: string[]): Promise<string[]> {
    return Promise.all(slugs.map((s) => categoryId(hid, s)));
  }
  const reorder = (user: string, hid: string, list: string[]) =>
    t.asUser(user, (tx) => tx.query('select public.reorder_categories($1, $2)', [hid, list]));

  it('stores the new order, visible to every member of the household', async () => {
    const hid = await createHousehold(admin, 'Reorder Home');
    await addMember(hid, member, 'member');
    const wanted = [
      'kathol',
      'regular-sabzi',
      'fruit-sabzi',
      'main-accompaniments',
      'dinner-options',
      'dal',
    ];
    await reorder(admin, hid, await ids(hid, wanted));
    expect(await order(hid)).toEqual(wanted);
    expect(await order(hid, member)).toEqual(wanted);
  });

  it('requires edit rights (members only when allowed)', async () => {
    const hid = await createHousehold(admin, 'Reorder Perms');
    await addMember(hid, member, 'member');
    const list = (await ids(hid, await order(hid))).reverse();
    await expectPgError(reorder(member, hid, list), /permission/);
    await expectPgError(reorder(outsider, hid, list), /permission/);
    await expectPgError(
      t.asAnon((tx) => tx.query('select public.reorder_categories($1, $2)', [hid, list])),
      /permission denied/,
    );
    await setMembersCanEdit(hid, true);
    await reorder(member, hid, list);
    expect((await order(hid))[0]).toBe('dinner-options');
  });

  it('rejects incomplete, duplicated or foreign lists and changes nothing', async () => {
    const hid = await createHousehold(admin, 'Reorder Checks');
    const before = await order(hid);
    const all = await ids(hid, before);
    await expectPgError(reorder(admin, hid, all.slice(1)), /every category/);
    await expectPgError(reorder(admin, hid, [all[0]!, ...all.slice(0, -1)]), /duplicates/);
    const foreign = await categoryId(otherHouse, 'kathol');
    await expectPgError(reorder(admin, hid, [foreign, ...all.slice(1)]), /every category/);
    expect(await order(hid)).toEqual(before);
  });
});
