import type { IsoDate } from '@/lib/dates';

export type HolidayType =
  'national' | 'central_gazetted' | 'state_public' | 'optional' | 'festival' | 'bank';
export type HolidayRegion = 'IN' | 'IN-GJ';

export const HOLIDAY_TYPES: HolidayType[] = [
  'national',
  'central_gazetted',
  'state_public',
  'optional',
  'festival',
  'bank',
];

export const HOLIDAY_TYPE_INFO: Record<
  HolidayType,
  { label: string; short: string; hint: string; strong: boolean }
> = {
  national: {
    label: 'National holidays',
    short: 'National',
    hint: 'Republic Day, Independence Day, Gandhi Jayanti',
    strong: true,
  },
  central_gazetted: {
    label: 'Central gazetted holidays',
    short: 'Central',
    hint: 'Compulsory holidays in central government offices (DoPT)',
    strong: true,
  },
  state_public: {
    label: 'Gujarat public holidays',
    short: 'Gujarat',
    hint: 'Declared by the Gujarat GAD notification',
    strong: true,
  },
  optional: {
    label: 'Optional / restricted holidays',
    short: 'Optional',
    hint: 'Employees may choose a few of these',
    strong: false,
  },
  festival: {
    label: 'Festivals',
    short: 'Festival',
    hint: 'Only festivals named in official lists are loaded for now',
    strong: false,
  },
  bank: {
    label: 'Bank holidays',
    short: 'Bank',
    hint: 'Gujarat bank holidays (off by default)',
    strong: false,
  },
};

export const REGION_LABEL: Record<HolidayRegion, string> = {
  IN: 'India (central government)',
  'IN-GJ': 'Gujarat',
};

/** Which lists exist for each region. */
export const REGION_TYPES: Record<HolidayRegion, HolidayType[]> = {
  IN: ['national', 'central_gazetted', 'optional'],
  'IN-GJ': ['state_public', 'optional', 'festival', 'bank'],
};

export interface Holiday {
  id: string;
  date: IsoDate;
  name: string;
  type: HolidayType;
  region: HolidayRegion;
  description: string | null;
  verified: boolean;
  source: { title: string; publisher: string; url: string | null; official: boolean } | null;
}

export interface Coverage {
  year: number;
  region: HolidayRegion;
  type: HolidayType;
  verified: boolean;
  complete: boolean;
  notes: string | null;
}

export interface HolidayPrefs {
  regions: HolidayRegion[];
  types: HolidayType[];
}

export function visibleHolidays(list: Holiday[], prefs: HolidayPrefs): Holiday[] {
  return list.filter((h) => prefs.regions.includes(h.region) && prefs.types.includes(h.type));
}

/** Same-named holidays on one day (e.g. Republic Day: national + Gujarat + bank) shown once. */
export interface HolidayGroup {
  name: string;
  date: IsoDate;
  entries: Holiday[];
  /** Shown as a public holiday: only when a *verified* entry is of a public-holiday type. */
  strong: boolean;
  verified: boolean;
}

const key = (name: string) =>
  name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function groupHolidays(list: Holiday[]): HolidayGroup[] {
  const groups = new Map<string, HolidayGroup>();
  for (const h of list) {
    const k = `${h.date}|${key(h.name)}`;
    const g = groups.get(k);
    if (g) {
      g.entries.push(h);
      g.strong ||= HOLIDAY_TYPE_INFO[h.type].strong && h.verified;
      g.verified &&= h.verified;
    } else {
      groups.set(k, {
        name: h.name,
        date: h.date,
        entries: [h],
        // An unverified report is never styled like an official public holiday.
        strong: HOLIDAY_TYPE_INFO[h.type].strong && h.verified,
        verified: h.verified,
      });
    }
  }
  return [...groups.values()].sort(
    (a, b) => Number(b.strong) - Number(a.strong) || a.name.localeCompare(b.name),
  );
}

export interface CoverageNotice {
  year: number;
  missing: { region: HolidayRegion; type: HolidayType }[];
  unverified: Coverage[];
  partial: Coverage[];
}

/** What the household asked to see but isn't loaded, unverified or incomplete for each year. */
export function coverageNotices(
  years: number[],
  prefs: HolidayPrefs,
  coverage: Coverage[],
): CoverageNotice[] {
  const notices: CoverageNotice[] = [];
  for (const year of years) {
    const notice: CoverageNotice = { year, missing: [], unverified: [], partial: [] };
    for (const region of prefs.regions) {
      for (const type of REGION_TYPES[region]) {
        if (!prefs.types.includes(type)) continue;
        const c = coverage.find((x) => x.year === year && x.region === region && x.type === type);
        if (!c) notice.missing.push({ region, type });
        else {
          if (!c.verified) notice.unverified.push(c);
          if (!c.complete) notice.partial.push(c);
        }
      }
    }
    if (notice.missing.length || notice.unverified.length || notice.partial.length) {
      notices.push(notice);
    }
  }
  return notices;
}
