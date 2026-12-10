import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, expectPgError, type TestDb } from './harness';

/** Milestone 5 — calendar: conventions, protected Jain dates, import, observances, holidays. */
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

interface Entry {
  date: string;
  paksha: 'sud' | 'vad';
  parva: 'pacham' | 'atham' | 'chovdas';
  source?: 'computed' | 'imported' | 'manual';
  notes?: string | null;
  hid?: string;
}

function addEntry(user: string, e: Entry) {
  const source = e.source ?? 'manual';
  return t.asUser(user, (tx) =>
    tx.query<{ id: string }>(
      `insert into public.jain_calendar_entries
         (household_id, entry_date, paksha, parva, source, convention_code, computation_version, computed_for, notes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [
        e.hid ?? house,
        e.date,
        e.paksha,
        e.parva,
        source,
        source === 'computed' ? 'provisional_basic' : null,
        source === 'computed' ? 'tithi-engine/1' : null,
        source === 'computed'
          ? JSON.stringify({ latitude: 23.0225, longitude: 72.5714, timezone: 'Asia/Kolkata' })
          : null,
        e.notes ?? null,
      ],
    ),
  );
}

function importRows(user: string, rows: unknown[], dryRun = false, hid = house) {
  return t
    .asUser(user, (tx) =>
      tx.query<{
        r: { inserted: number; updated: number; unchanged: number; conflicts: unknown[] };
      }>('select public.import_jain_calendar($1, $2::jsonb, $3) as r', [
        hid,
        JSON.stringify(rows),
        dryRun,
      ]),
    )
    .then((res) => res.rows[0]!.r);
}

async function entries(hid = house) {
  const { rows } = await t.db.query<{
    entry_date: string;
    paksha: string;
    parva: string;
    source: string;
    status: string;
    verified_by: string | null;
  }>(
    `select entry_date::text, paksha::text, parva::text, source::text, status::text, verified_by
     from public.jain_calendar_entries where household_id = $1 order by entry_date, paksha, parva`,
    [hid],
  );
  return rows;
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

describe('Jain conventions', () => {
  it('lists the three conventions; only provisional_basic is implemented', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ code: string; is_implemented: boolean }>(
        'select code, is_implemented from public.jain_conventions order by sort_order',
      ),
    );
    expect(rows).toEqual([
      { code: 'provisional_basic', is_implemented: true },
      { code: 'tapagachh_be_tithi', is_implemented: false },
      { code: 'tapagachh_ek_tithi', is_implemented: false },
    ]);
  });

  it('a household cannot switch to an unimplemented (unconfirmed) convention', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.household_preferences set jain_convention_code = 'tapagachh_ek_tithi' where household_id = $1`,
          [house],
        ),
      ),
      /not implemented/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.household_preferences set jain_convention_code = 'made_up' where household_id = $1`,
          [house],
        ),
      ),
      /not implemented|foreign key/,
    );
  });

  it('nobody can change the convention registry', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.jain_conventions set is_implemented = true where code = 'tapagachh_ek_tithi'`,
        ),
      ),
      /permission denied/,
    );
  });
});

describe('calendar preferences', () => {
  it('defaults: both pakshas, Gujarat + India, all holiday types except bank', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ jain_pakshas: string; holiday_regions: string[]; holiday_types: string }>(
        `select jain_pakshas::text, holiday_regions, holiday_types::text
         from public.household_preferences where household_id = $1`,
        [house],
      ),
    );
    expect(rows[0]).toEqual({
      jain_pakshas: '{sud,vad}',
      holiday_regions: ['IN', 'IN-GJ'],
      holiday_types: '{national,central_gazetted,state_public,optional,festival}',
    });
  });

  it('an admin can edit pakshas, sunrise convention, regions and types; shared by everyone', async () => {
    await t.asUser(admin, (tx) =>
      tx.query(
        `update public.household_preferences
         set jain_pakshas = '{sud}', sunrise_convention = 'disc_centre',
             holiday_regions = '{IN-GJ}', holiday_types = '{state_public,bank}'
         where household_id = $1`,
        [house],
      ),
    );
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ p: string; s: string; r: string[]; ty: string }>(
        `select jain_pakshas::text p, sunrise_convention s, holiday_regions r, holiday_types::text ty
         from public.household_preferences where household_id = $1`,
        [house],
      ),
    );
    expect(rows[0]).toEqual({
      p: '{sud}',
      s: 'disc_centre',
      r: ['IN-GJ'],
      ty: '{state_public,bank}',
    });
    // Restore defaults for later tests.
    await t.db.query(
      `update public.household_preferences
       set jain_pakshas = '{sud,vad}', sunrise_convention = 'upper_limb_refraction',
           holiday_regions = '{IN,IN-GJ}', holiday_types = '{national,central_gazetted,state_public,optional,festival}'
       where household_id = $1`,
      [house],
    );
  });

  it('rejects empty pakshas and unknown regions', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.household_preferences set jain_pakshas = '{}' where household_id = $1`,
          [house],
        ),
      ),
      /jain_pakshas_not_empty/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.household_preferences set holiday_regions = '{IN,US}' where household_id = $1`,
          [house],
        ),
      ),
      /holiday_regions_known/,
    );
  });

  it('members and cooks cannot change calendar preferences or cook-holiday weekdays', async () => {
    for (const user of [member, cook]) {
      const prefs = await t.asUser(user, (tx) =>
        tx.query(
          `update public.household_preferences set holiday_types = '{bank}' where household_id = $1 returning 1`,
          [house],
        ),
      );
      expect(prefs.rows).toHaveLength(0);
      const days = await t.asUser(user, (tx) =>
        tx.query(
          `update public.households set cook_holiday_weekdays = '{0,6}' where id = $1 returning 1`,
          [house],
        ),
      );
      expect(days.rows).toHaveLength(0);
    }
  });

  it('an admin can change cook-holiday weekdays and the week start', async () => {
    await t.asUser(admin, (tx) =>
      tx.query(
        `update public.households set cook_holiday_weekdays = '{0,3}', week_starts_on = 0 where id = $1`,
        [house],
      ),
    );
    const { rows } = await t.db.query<{ d: string; w: number }>(
      'select cook_holiday_weekdays::text d, week_starts_on w from public.households where id = $1',
      [house],
    );
    expect(rows[0]).toEqual({ d: '{0,3}', w: 0 });
    await t.db.query(
      `update public.households set cook_holiday_weekdays = '{0}', week_starts_on = 1 where id = $1`,
      [house],
    );
  });
});

describe('protected Jain dates', () => {
  it('an admin verifies a calculated date; it is stored as verified with who/when', async () => {
    await addEntry(admin, {
      date: '2027-01-15',
      paksha: 'sud',
      parva: 'atham',
      source: 'computed',
    });
    const [row] = await entries();
    expect(row).toMatchObject({
      entry_date: '2027-01-15',
      source: 'computed',
      status: 'verified',
      verified_by: admin,
    });
  });

  it('members and cooks cannot verify, import, edit or delete Jain dates', async () => {
    for (const user of [member, cook]) {
      await expectPgError(
        addEntry(user, { date: '2027-01-20', paksha: 'sud', parva: 'chovdas' }),
        /permission denied|row-level security/,
      );
      await expectPgError(importRows(user, []), /Only a household admin/);
      const del = await t.asUser(user, (tx) =>
        tx.query('delete from public.jain_calendar_entries where household_id = $1 returning 1', [
          house,
        ]),
      );
      expect(del.rows).toHaveLength(0);
    }
  });

  it('refuses a second protected date for the same parva within 3 days', async () => {
    await expectPgError(
      addEntry(admin, { date: '2027-01-16', paksha: 'sud', parva: 'atham' }),
      /Sud Atham already has a protected date on 15 Jan 2027/,
    );
    // Same date, other paksha or other parva is fine.
    await addEntry(admin, { date: '2027-01-16', paksha: 'sud', parva: 'chovdas', notes: 'x' });
  });

  it('non-admins never learn whether or when a protected date exists (no cross-household leak)', async () => {
    // 2027-01-15 Sud Atham is protected. A write one day later by anyone but our admin must be
    // refused as "permission denied", never with the duplicate-date message that names the date.
    for (const user of [outsider, member, cook]) {
      let error: { code?: string; message?: string } | undefined;
      try {
        await addEntry(user, { date: '2027-01-16', paksha: 'sud', parva: 'atham' });
      } catch (e) {
        error = e as typeof error;
      }
      expect(error?.code).toBe('42501');
      expect(error?.message).not.toMatch(/already|protected|2027|Jan/);
    }
    // Same answer whether or not a date exists nearby, so nothing can be inferred.
    await expectPgError(
      addEntry(outsider, { date: '2027-06-01', paksha: 'vad', parva: 'chovdas' }),
      /permission denied/,
    );
    // The outsider's own household is unaffected and still gets its own duplicate check.
    await addEntry(outsider, {
      date: '2027-01-15',
      paksha: 'sud',
      parva: 'atham',
      hid: otherHouse,
    });
    await expectPgError(
      addEntry(outsider, { date: '2027-01-17', paksha: 'sud', parva: 'atham', hid: otherHouse }),
      /Sud Atham already has a protected date on 15 Jan 2027/,
    );
    await t.db.query('delete from public.jain_calendar_entries where household_id = $1', [
      otherHouse,
    ]);
    // A member's or outsider's update/delete still touches nothing (RLS hides the rows).
    for (const user of [outsider, member, cook]) {
      const upd = await t.asUser(user, (tx) =>
        tx.query(
          `update public.jain_calendar_entries set entry_date = '2027-01-14'
           where household_id = $1 returning 1`,
          [house],
        ),
      );
      expect(upd.rows).toHaveLength(0);
    }
    expect((await entries()).find((e) => e.parva === 'atham')?.entry_date).toBe('2027-01-15');
  });

  it('an outsider cannot probe for observances either', async () => {
    await t.asUser(admin, (tx) =>
      tx.query(
        `insert into public.jain_observances (household_id, observance_date, name, source)
         values ($1, '2031-01-01', 'Probe target', 'manual')`,
        [house],
      ),
    );
    await expectPgError(
      t.asUser(outsider, (tx) =>
        tx.query(
          `insert into public.jain_observances (household_id, observance_date, name, source)
           values ($1, '2031-01-01', 'Probe target', 'manual')`,
          [house],
        ),
      ),
      /row-level security/,
    );
    await t.db.query(`delete from public.jain_observances where name = 'Probe target'`);
  });

  it('moving a date makes it a manual entry; a status other than verified is impossible', async () => {
    await t.asUser(admin, (tx) =>
      tx.query(
        `update public.jain_calendar_entries set entry_date = '2027-01-21' where household_id = $1 and parva = 'chovdas'`,
        [house],
      ),
    );
    const moved = (await entries()).find((e) => e.parva === 'chovdas');
    expect(moved).toMatchObject({ entry_date: '2027-01-21', source: 'manual' });
    await expectPgError(
      t.db.query(
        `update public.jain_calendar_entries set status = 'provisional' where household_id = $1`,
        [house],
      ),
      /check constraint/,
    );
  });

  it('a protected date cannot be turned back into a calculated one', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `update public.jain_calendar_entries set source = 'computed', convention_code = 'provisional_basic'
           where household_id = $1 and parva = 'chovdas'`,
          [house],
        ),
      ),
      /cannot be changed this way/,
    );
  });

  it('a calculated date cannot be stored as provisional or without its convention', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.jain_calendar_entries (household_id, entry_date, paksha, parva, source)
           values ($1, '2027-02-01', 'vad', 'atham', 'computed')`,
          [house],
        ),
      ),
      /jain_entries_computed_meta/,
    );
  });

  it('another household sees none of our dates and cannot write to us', async () => {
    const { rows } = await t.asUser(outsider, (tx) =>
      tx.query('select 1 from public.jain_calendar_entries where household_id = $1', [house]),
    );
    expect(rows).toHaveLength(0);
    await expectPgError(
      addEntry(outsider, { date: '2027-03-01', paksha: 'sud', parva: 'pacham' }),
      /permission denied|row-level security/,
    );
    await expectPgError(importRows(outsider, [], false, house), /Only a household admin/);
  });
});

describe('printed-calendar import', () => {
  const printed = [
    {
      kind: 'parva',
      date: '2027-01-15',
      paksha: 'sud',
      parva: 'atham',
      notes: 'Printed: Posh Sud 8',
    },
    { kind: 'parva', date: '2027-01-12', paksha: 'sud', parva: 'pacham' },
    { kind: 'parva', date: '2027-01-24', paksha: 'sud', parva: 'chovdas' },
    { kind: 'observance', date: '2027-09-01', name: 'Samvatsari' },
  ];

  it('dry run reports what would happen and writes nothing', async () => {
    const before = await entries();
    const r = await importRows(admin, printed, true);
    expect(r.inserted).toBe(2); // pacham + observance
    expect(r.updated).toBe(1); // verified calculated atham → imported
    expect(r.conflicts).toEqual([
      {
        date: '2027-01-24',
        paksha: 'sud',
        parva: 'chovdas',
        existing_date: '2027-01-21',
        existing_source: 'manual',
      },
    ]);
    expect(await entries()).toEqual(before);
  });

  it('imports, keeps the manual entry, and is safe to re-run', async () => {
    const first = await importRows(admin, printed);
    expect(first).toMatchObject({ inserted: 2, updated: 1, unchanged: 0 });
    const rows = await entries();
    expect(rows.map((e) => [e.entry_date, e.parva, e.source])).toEqual([
      ['2027-01-12', 'pacham', 'imported'],
      ['2027-01-15', 'atham', 'imported'],
      ['2027-01-21', 'chovdas', 'manual'],
    ]);
    const again = await importRows(admin, printed);
    expect(again).toMatchObject({ inserted: 0, updated: 0, unchanged: 3 });
    expect(again.conflicts).toHaveLength(1);
    expect(await entries()).toEqual(rows);
    const obs = await t.db.query(
      'select name from public.jain_observances where household_id = $1',
      [house],
    );
    expect(obs.rows).toEqual([{ name: 'Samvatsari' }]);
  });

  it('rejects malformed rows and nothing is written', async () => {
    const before = await entries();
    await expectPgError(
      importRows(admin, [
        { kind: 'parva', date: '2027-04-01', paksha: 'sud', parva: 'pacham' },
        { kind: 'parva', date: '2027-04-05', paksha: 'sud', parva: 'poonam' },
      ]),
      /Row 2/,
    );
    await expectPgError(
      importRows(admin, [{ kind: 'parva', date: 'not-a-date' }]),
      /Row 1: invalid date/,
    );
    await expectPgError(
      importRows(admin, [{ kind: 'observance', date: '2027-04-01' }]),
      /name is required/,
    );
    expect(await entries()).toEqual(before);
  });

  it('only pacham, atham and chovdas can ever be stored', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.jain_calendar_entries (household_id, entry_date, paksha, parva, source)
           values ($1, '2027-05-01', 'sud', 'poonam', 'manual')`,
          [house],
        ),
      ),
      /invalid input value for enum/,
    );
  });

  it('observances are household-private and admin-only', async () => {
    const seen = await t.asUser(outsider, (tx) =>
      tx.query('select 1 from public.jain_observances where household_id = $1', [house]),
    );
    expect(seen.rows).toHaveLength(0);
    await expectPgError(
      t.asUser(member, (tx) =>
        tx.query(
          `insert into public.jain_observances (household_id, observance_date, name, source)
           values ($1, '2027-08-25', 'Paryushan begins', 'manual')`,
          [house],
        ),
      ),
      /row-level security/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.jain_observances (household_id, observance_date, name, source)
           values ($1, '2027-08-25', 'Paryushan begins', 'computed')`,
          [house],
        ),
      ),
      /check constraint/,
    );
  });

  it('deleting a household removes its Jain dates and observances', async () => {
    const hid = await createHousehold(admin, 'Short-lived');
    await addEntry(admin, { date: '2027-06-01', paksha: 'vad', parva: 'atham', hid });
    await t.db.query('delete from public.households where id = $1', [hid]);
    const { rows } = await t.db.query(
      `select 1 from public.jain_calendar_entries where household_id = $1
       union all select 1 from public.jain_observances where household_id = $1`,
      [hid],
    );
    expect(rows).toHaveLength(0);
  });
});

describe('holidays', () => {
  it('central 2026 and 2027 lists are loaded from the official DoPT memorandums, verified', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{
        year: number;
        type: string;
        is_verified: boolean;
        is_complete: boolean;
        is_official: boolean;
        notes: string;
      }>(
        `select c.year, c.type::text, c.is_verified, c.is_complete, s.is_official, c.notes
         from public.holiday_coverage c join public.holiday_sources s on s.id = c.source_id
         where c.region_code = 'IN' order by c.year, c.type`,
      ),
    );
    expect(rows.map(({ notes: _notes, ...r }) => r)).toEqual(
      [2026, 2027].flatMap((year) =>
        ['national', 'central_gazetted', 'optional'].map((type) => ({
          year,
          type,
          is_verified: true,
          // Ahmedabad's 3 locally chosen optional holidays are not in the DoPT list.
          is_complete: type !== 'optional',
          is_official: true,
        })),
      ),
    );
    for (const r of rows.filter((x) => x.type === 'optional')) {
      expect(r.notes).toMatch(/chosen locally for Ahmedabad are not included/);
    }
  });

  it('has the three national holidays each year', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ d: string; name: string }>(
        `select holiday_date::text d, name from public.public_holidays
         where type = 'national' order by holiday_date`,
      ),
    );
    expect(rows.map((r) => r.d)).toEqual([
      '2026-01-26',
      '2026-08-15',
      '2026-10-02',
      '2027-01-26',
      '2027-08-15',
      '2027-10-02',
    ]);
  });

  it('every holiday cites a source; verified rows only come from official sources', async () => {
    const { rows } = await t.db.query(
      `select p.name from public.public_holidays p join public.holiday_sources s on s.id = p.source_id
       where p.is_verified and not s.is_official`,
    );
    expect(rows).toHaveLength(0);
  });

  it('holiday data is read-only for every signed-in user and hidden from anon', async () => {
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(`update public.public_holidays set name = 'x' where type = 'national'`),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asUser(admin, (tx) =>
        tx.query(
          `insert into public.holiday_coverage (year, region_code, type, source_id, is_verified, is_complete)
           select 2030, 'IN', 'national', id, true, true from public.holiday_sources limit 1`,
        ),
      ),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) => tx.query('select 1 from public.public_holidays')),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) => tx.query('select 1 from public.jain_calendar_entries')),
      /permission denied/,
    );
    await expectPgError(
      t.asAnon((tx) =>
        tx.query(`select public.import_jain_calendar($1, '[]'::jsonb, true)`, [house]),
      ),
      /permission denied/,
    );
  });

  it('Gujarat 2026 and 2027 lists come from the official GAD gazette; festivals are partial', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ year: number; type: string; is_verified: boolean; is_complete: boolean }>(
        `select year, type::text, is_verified, is_complete from public.holiday_coverage
         where region_code = 'IN-GJ' order by year, type`,
      ),
    );
    expect(rows).toEqual(
      [2026, 2027].flatMap((year) => [
        { year, type: 'bank', is_verified: true, is_complete: true },
        { year, type: 'festival', is_verified: true, is_complete: false },
        { year, type: 'optional', is_verified: true, is_complete: true },
        { year, type: 'state_public', is_verified: true, is_complete: true },
      ]),
    );
  });

  it('the reported Bakri Eid 2026 change is stored as unverified, from a non-official source', async () => {
    const { rows } = await t.asUser(member, (tx) =>
      tx.query<{ d: string; is_verified: boolean; is_official: boolean }>(
        `select p.holiday_date::text d, p.is_verified, s.is_official
         from public.public_holidays p join public.holiday_sources s on s.id = p.source_id
         where p.region_code = 'IN-GJ' and p.type = 'state_public' and p.name ilike '%bakri%'
           and extract(year from p.holiday_date) = 2026 order by 1`,
      ),
    );
    expect(rows).toEqual([
      { d: '2026-05-27', is_verified: true, is_official: true },
      { d: '2026-05-28', is_verified: false, is_official: false },
    ]);
  });

  it('no holiday data exists for 2028 yet (the app shows a not-loaded notice)', async () => {
    const { rows } = await t.db.query('select 1 from public.holiday_coverage where year = 2028');
    expect(rows).toHaveLength(0);
  });

  it('the data migrations are safe to re-run (no duplicates)', async () => {
    const before = await t.db.query<{ n: number }>(
      'select count(*)::int n from public.public_holidays',
    );
    const { readFileSync } = await import('node:fs');
    for (const file of [
      '20261203000600_holidays_central_2026_2027.sql',
      '20261209000100_holidays_central_optional_partial.sql',
    ]) {
      await t.db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
    }
    const after = await t.db.query<{ n: number }>(
      'select count(*)::int n from public.public_holidays',
    );
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n);
    const { rows } = await t.db.query<{ n: number }>(
      `select count(*)::int n from public.holiday_coverage
       where region_code = 'IN' and type = 'optional' and not is_complete`,
    );
    expect(rows[0]!.n).toBe(2);
  });
});

describe('other household', () => {
  it('starts with no protected Jain dates', async () => {
    expect(await entries(otherHouse)).toEqual([]);
  });
});
