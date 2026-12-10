import { describe, expect, it } from 'vitest';
import type { ParvaEntry } from './conventions';
import {
  coverageNotices,
  groupHolidays,
  visibleHolidays,
  type Coverage,
  type Holiday,
} from './holidays';
import { parseJainCsv } from './importCsv';
import {
  computedProvider,
  mergeParvas,
  STATUS_LABEL,
  supersededParvas,
  type StoredJainEntry,
} from './provider';

const computed = (
  date: string,
  parva: ParvaEntry['parva'],
  paksha: ParvaEntry['paksha'] = 'sud',
  status: ParvaEntry['status'] = 'provisional',
): ParvaEntry => ({
  date,
  paksha,
  parva,
  adjustment: 'none',
  review: status === 'needs_review' ? ['near_sunrise'] : [],
  status,
  conventionCode: 'provisional_basic',
  tithiStart: null,
  tithiEnd: null,
});
const stored = (
  entry_date: string,
  parva: StoredJainEntry['parva'],
  source: StoredJainEntry['source'] = 'imported',
  paksha: StoredJainEntry['paksha'] = 'sud',
): StoredJainEntry => ({
  id: `${entry_date}-${parva}`,
  entry_date,
  paksha,
  parva,
  source,
  notes: null,
  verified_at: '2026-12-03T00:00:00Z',
});

describe('superseded calculations (audit issue 5)', () => {
  it('lists the calculated twin a protected date replaced, on its own day, without highlighting it', () => {
    const merged = mergeParvas(
      [computed('2027-01-14', 'atham'), computed('2027-01-20', 'chovdas')],
      [stored('2027-01-15', 'atham', 'manual'), stored('2027-01-20', 'chovdas', 'imported')],
      ['sud', 'vad'],
    );
    // Highlighted parvas: only the protected dates.
    expect(merged.map((p) => [p.date, p.parva, p.status])).toEqual([
      ['2027-01-15', 'atham', 'verified'],
      ['2027-01-20', 'chovdas', 'verified'],
    ]);
    // The differing calculation is kept for its own day; an identical one is not repeated.
    expect(supersededParvas(merged)).toEqual([
      {
        date: '2027-01-14',
        paksha: 'sud',
        parva: 'atham',
        protectedDate: '2027-01-15',
        protectedSource: 'manual',
      },
    ]);
  });

  it('nothing is superseded without a protected date, or for a disabled paksha', () => {
    expect(supersededParvas(mergeParvas([computed('2027-01-14', 'atham')], [], ['sud']))).toEqual(
      [],
    );
    expect(
      supersededParvas(
        mergeParvas(
          [computed('2027-01-14', 'atham', 'vad')],
          [stored('2027-01-15', 'atham', 'manual', 'vad')],
          ['sud'],
        ),
      ),
    ).toEqual([]);
  });
});

describe('status labels (audit issue 4)', () => {
  it('a flagged calculated date is still labelled Provisional', () => {
    expect(STATUS_LABEL.needs_review).toBe('Provisional · Needs review');
    expect(STATUS_LABEL.provisional).toBe('Provisional');
    expect(STATUS_LABEL.verified).toBe('Verified');
  });
});

describe('mergeParvas', () => {
  it('calculated dates are provisional; a protected date replaces its calculated twin', () => {
    const merged = mergeParvas(
      [
        computed('2027-01-12', 'pacham'),
        computed('2027-01-15', 'atham'),
        computed('2027-01-21', 'chovdas', 'sud', 'needs_review'),
      ],
      [stored('2027-01-16', 'atham', 'imported')],
      ['sud', 'vad'],
    );
    expect(merged.map((m) => [m.date, m.parva, m.status, m.source, m.calculatedDate])).toEqual([
      ['2027-01-12', 'pacham', 'provisional', 'computed', null],
      ['2027-01-16', 'atham', 'verified', 'imported', '2027-01-15'],
      ['2027-01-21', 'chovdas', 'needs_review', 'computed', null],
    ]);
  });

  it('filters by the household pakshas', () => {
    const merged = mergeParvas(
      [computed('2027-01-12', 'pacham', 'sud'), computed('2027-01-27', 'pacham', 'vad')],
      [stored('2027-01-30', 'atham', 'manual', 'vad')],
      ['sud'],
    );
    expect(merged.map((m) => m.date)).toEqual(['2027-01-12']);
  });

  it('the provider places no dates for an unimplemented convention', () => {
    const provider = computedProvider(
      {
        latitude: 23.0225,
        longitude: 72.5714,
        timezone: 'Asia/Kolkata',
        sunrise: 'upper_limb_refraction',
      },
      'tapagachh_ek_tithi',
    );
    const { days, parvas } = provider.range('2027-01-01', '2027-01-31');
    expect(days).toHaveLength(31);
    expect(parvas).toEqual([]);
  });
});

const holiday = (over: Partial<Holiday>): Holiday => ({
  id: Math.random().toString(),
  date: '2027-01-26',
  name: 'Republic Day',
  type: 'national',
  region: 'IN',
  description: null,
  verified: true,
  source: null,
  ...over,
});

describe('holidays', () => {
  it('shows only the chosen regions and types; bank holidays can be hidden', () => {
    const list = [
      holiday({}),
      holiday({ type: 'state_public', region: 'IN-GJ' }),
      holiday({ type: 'bank', region: 'IN-GJ' }),
    ];
    expect(
      visibleHolidays(list, { regions: ['IN', 'IN-GJ'], types: ['national', 'state_public'] }),
    ).toHaveLength(2);
    expect(
      visibleHolidays(list, { regions: ['IN-GJ'], types: ['national', 'state_public', 'bank'] }),
    ).toHaveLength(2);
  });

  it('groups the same holiday from several lists into one entry', () => {
    const groups = groupHolidays([
      holiday({}),
      holiday({ type: 'state_public', region: 'IN-GJ' }),
      holiday({ name: 'Makar Sankranti', type: 'optional', date: '2027-01-26' }),
    ]);
    expect(groups.map((g) => [g.name, g.entries.length, g.strong])).toEqual([
      ['Republic Day', 2, true],
      ['Makar Sankranti', 1, false],
    ]);
  });

  it('an unverified report is never styled as a public holiday (audit issue 3)', () => {
    const groups = groupHolidays([
      holiday({
        date: '2026-05-28',
        name: 'Eid-Ul-Adha (Bakri-Eid) – reported new date',
        type: 'state_public',
        region: 'IN-GJ',
        verified: false,
      }),
      holiday({ date: '2026-05-27', name: 'Eid-Ul-Adha (Bakri-Eid)', type: 'state_public' }),
    ]);
    expect(groups.map((g) => [g.date, g.strong, g.verified])).toEqual([
      ['2026-05-27', true, true],
      ['2026-05-28', false, false],
    ]);
  });

  it('marks a group unverified if any of its entries is unverified', () => {
    const [g] = groupHolidays([
      holiday({}),
      holiday({ type: 'state_public', region: 'IN-GJ', verified: false }),
    ]);
    expect(g?.verified).toBe(false);
  });

  it('explains missing, unverified and partial lists for the visible years', () => {
    const coverage: Coverage[] = [
      { year: 2027, region: 'IN', type: 'national', verified: true, complete: true, notes: null },
      {
        year: 2027,
        region: 'IN',
        type: 'central_gazetted',
        verified: true,
        complete: true,
        notes: null,
      },
      { year: 2027, region: 'IN', type: 'optional', verified: true, complete: true, notes: null },
      {
        year: 2027,
        region: 'IN-GJ',
        type: 'state_public',
        verified: false,
        complete: true,
        notes: null,
      },
      {
        year: 2027,
        region: 'IN-GJ',
        type: 'optional',
        verified: true,
        complete: true,
        notes: null,
      },
      {
        year: 2027,
        region: 'IN-GJ',
        type: 'festival',
        verified: true,
        complete: false,
        notes: null,
      },
    ];
    const prefs = {
      regions: ['IN', 'IN-GJ'] as const,
      types: ['national', 'central_gazetted', 'state_public', 'optional', 'festival'] as const,
    };
    const notices = coverageNotices(
      [2027, 2028],
      { regions: [...prefs.regions], types: [...prefs.types] },
      coverage,
    );
    expect(notices[0]).toMatchObject({ year: 2027, missing: [] });
    expect(notices[0]!.unverified.map((c) => c.type)).toEqual(['state_public']);
    expect(notices[0]!.partial.map((c) => c.type)).toEqual(['festival']);
    expect(notices[1]!.year).toBe(2028);
    expect(notices[1]!.missing).toHaveLength(6); // 3 India + 3 Gujarat (bank not chosen)
  });

  it('central optional holidays without the Ahmedabad local picks are reported as partial (audit issue 1)', () => {
    const coverage: Coverage[] = (['national', 'central_gazetted', 'optional'] as const).map(
      (type) => ({
        year: 2026,
        region: 'IN',
        type,
        verified: true,
        complete: type !== 'optional',
        notes: type === 'optional' ? 'Ahmedabad picks not included' : null,
      }),
    );
    const [n] = coverageNotices(
      [2026],
      { regions: ['IN'], types: ['national', 'optional'] },
      coverage,
    );
    expect(n!.missing).toEqual([]);
    expect(n!.partial.map((c) => [c.region, c.type, c.notes])).toEqual([
      ['IN', 'optional', 'Ahmedabad picks not included'],
    ]);
    // Not shown when the household hides optional holidays.
    expect(coverageNotices([2026], { regions: ['IN'], types: ['national'] }, coverage)).toEqual([]);
  });
});

describe('printed calendar CSV', () => {
  it('parses parvas and observances with flexible spellings', () => {
    const { rows, errors } = parseJainCsv(
      [
        'Date,Paksha,Parva,Observance,Notes',
        '2027-01-15,Sud,Atham,,"Posh Sud 8, printed"',
        '21/01/2027,shukla,14,,',
        '2027-01-27,krishna,panchami,,',
        '2027-09-04,,,Samvatsari,',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      {
        kind: 'parva',
        date: '2027-01-15',
        paksha: 'sud',
        parva: 'atham',
        notes: 'Posh Sud 8, printed',
      },
      { kind: 'parva', date: '2027-01-21', paksha: 'sud', parva: 'chovdas', notes: null },
      { kind: 'parva', date: '2027-01-27', paksha: 'vad', parva: 'pacham', notes: null },
      { kind: 'observance', date: '2027-09-04', name: 'Samvatsari', notes: null },
    ]);
  });

  it('rejects other tithis, bad dates, missing paksha and duplicates — with line numbers', () => {
    const { rows, errors } = parseJainCsv(
      [
        'date,paksha,parva,observance,notes',
        '2027-01-15,sud,atham,,',
        '2027-01-16,sud,atham,,',
        '2027-01-20,sud,poonam,,',
        '2027-02-30,sud,pacham,,',
        '2027-01-27,,pacham,,',
        '2027-01-28,sud,atham,Paryushan,',
      ].join('\n'),
    );
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5, 6, 7]);
    expect(errors[1]!.message).toMatch(/not Pacham, Atham or Chovdas/);
  });

  it('needs a header', () => {
    expect(parseJainCsv('').errors[0]!.message).toMatch(/empty/);
    expect(parseJainCsv('2027-01-15,sud,atham').errors[0]!.message).toMatch(/header/);
  });
});
