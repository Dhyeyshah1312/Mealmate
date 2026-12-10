import type { Parva } from '@/domain/calendar/conventions';
import type { Coverage, Holiday, HolidayRegion, HolidayType } from '@/domain/calendar/holidays';
import type { ImportRow } from '@/domain/calendar/importCsv';
import type { StoredJainEntry } from '@/domain/calendar/provider';
import type { CalendarLocation, Paksha } from '@/domain/calendar/tithi';
import { COMPUTATION_VERSION } from '@/domain/calendar/version';
import type { IsoDate } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';
import type { Database, Json } from '@/types/database.types';

export const calendarKeys = {
  all: (householdId: string) => ['calendar', householdId] as const,
  jain: (householdId: string, from: IsoDate, to: IsoDate) =>
    ['calendar', householdId, 'jain', from, to] as const,
  observances: (householdId: string, from: IsoDate, to: IsoDate) =>
    ['calendar', householdId, 'observances', from, to] as const,
  holidays: (from: IsoDate, to: IsoDate) => ['holidays', from, to] as const,
  coverage: () => ['holiday-coverage'] as const,
};

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

const denied = () => Object.assign(new Error('permission denied'), { code: '42501' });

export async function fetchJainEntries(
  householdId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<StoredJainEntry[]> {
  return check(
    await requireSupabase()
      .from('jain_calendar_entries')
      .select('id, entry_date, paksha, parva, source, notes, verified_at')
      .eq('household_id', householdId)
      .gte('entry_date', from)
      .lte('entry_date', to)
      .order('entry_date'),
  );
}

export interface Observance {
  id: string;
  observance_date: IsoDate;
  name: string;
  source: 'computed' | 'imported' | 'manual';
  notes: string | null;
}

export async function fetchObservances(
  householdId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<Observance[]> {
  return check(
    await requireSupabase()
      .from('jain_observances')
      .select('id, observance_date, name, source, notes')
      .eq('household_id', householdId)
      .gte('observance_date', from)
      .lte('observance_date', to)
      .order('observance_date'),
  );
}

export async function fetchHolidays(from: IsoDate, to: IsoDate): Promise<Holiday[]> {
  const rows = check(
    await requireSupabase()
      .from('public_holidays')
      .select(
        'id, holiday_date, name, type, region_code, description, is_verified, holiday_sources(title, publisher, url, is_official)',
      )
      .gte('holiday_date', from)
      .lte('holiday_date', to)
      .order('holiday_date'),
  );
  return rows.map((r) => ({
    id: r.id,
    date: r.holiday_date,
    name: r.name,
    type: r.type,
    region: r.region_code as HolidayRegion,
    description: r.description,
    verified: r.is_verified,
    source: r.holiday_sources
      ? {
          title: r.holiday_sources.title,
          publisher: r.holiday_sources.publisher,
          url: r.holiday_sources.url,
          official: r.holiday_sources.is_official,
        }
      : null,
  }));
}

export async function fetchCoverage(): Promise<Coverage[]> {
  const rows = check(
    await requireSupabase()
      .from('holiday_coverage')
      .select('year, region_code, type, is_verified, is_complete, notes'),
  );
  return rows.map((r) => ({
    year: r.year,
    region: r.region_code as HolidayRegion,
    type: r.type,
    verified: r.is_verified,
    complete: r.is_complete,
    notes: r.notes,
  }));
}

// ---------------------------------------------------------------- admin: Jain dates

/** Mark a calculated date as verified against the printed calendar. */
export async function verifyCalculatedDate(
  householdId: string,
  entry: { date: IsoDate; paksha: Paksha; parva: Parva },
  conventionCode: string,
  loc: CalendarLocation,
): Promise<void> {
  check(
    await requireSupabase()
      .from('jain_calendar_entries')
      .insert({
        household_id: householdId,
        entry_date: entry.date,
        paksha: entry.paksha,
        parva: entry.parva,
        source: 'computed',
        convention_code: conventionCode,
        computation_version: COMPUTATION_VERSION,
        computed_for: { ...loc } as unknown as Json,
      }),
  );
}

export async function addManualDate(
  householdId: string,
  entry: { date: IsoDate; paksha: Paksha; parva: Parva; notes: string | null },
): Promise<void> {
  check(
    await requireSupabase().from('jain_calendar_entries').insert({
      household_id: householdId,
      entry_date: entry.date,
      paksha: entry.paksha,
      parva: entry.parva,
      source: 'manual',
      notes: entry.notes,
    }),
  );
}

/** Moving a protected date makes it a manual entry (database trigger). */
export async function moveProtectedDate(id: string, date: IsoDate): Promise<void> {
  const rows = check(
    await requireSupabase()
      .from('jain_calendar_entries')
      .update({ entry_date: date })
      .eq('id', id)
      .select('id'),
  );
  if (rows.length === 0) throw denied();
}

export async function removeProtectedDate(id: string): Promise<void> {
  const rows = check(
    await requireSupabase().from('jain_calendar_entries').delete().eq('id', id).select('id'),
  );
  if (rows.length === 0) throw denied();
}

export async function addObservance(
  householdId: string,
  input: { date: IsoDate; name: string; notes: string | null },
): Promise<void> {
  check(
    await requireSupabase().from('jain_observances').insert({
      household_id: householdId,
      observance_date: input.date,
      name: input.name,
      notes: input.notes,
      source: 'manual',
    }),
  );
}

export async function removeObservance(id: string): Promise<void> {
  const rows = check(
    await requireSupabase().from('jain_observances').delete().eq('id', id).select('id'),
  );
  if (rows.length === 0) throw denied();
}

export interface ImportResult {
  inserted: number;
  updated: number;
  unchanged: number;
  conflicts: {
    date: IsoDate;
    paksha: Paksha;
    parva: Parva;
    existing_date: IsoDate;
    existing_source: string;
  }[];
}

export async function importJainCalendar(
  householdId: string,
  rows: ImportRow[],
  dryRun: boolean,
): Promise<ImportResult> {
  return check(
    await requireSupabase().rpc('import_jain_calendar', {
      p_household: householdId,
      p_rows: rows as unknown as Json,
      p_dry_run: dryRun,
    }),
  ) as unknown as ImportResult;
}

// ---------------------------------------------------------------- admin: settings

export type CalendarPrefsPatch = Partial<{
  jain_pakshas: Paksha[];
  jain_convention_code: string;
  sunrise_convention: 'upper_limb_refraction' | 'disc_centre';
  holiday_regions: HolidayRegion[];
  holiday_types: HolidayType[];
}>;

export async function updateCalendarPreferences(
  householdId: string,
  patch: CalendarPrefsPatch,
): Promise<void> {
  const rows = check(
    await requireSupabase()
      .from('household_preferences')
      .update(patch)
      .eq('household_id', householdId)
      .select('household_id'),
  );
  if (rows.length === 0) throw denied();
}

export async function updateCookingDays(
  householdId: string,
  patch: Pick<
    Database['public']['Tables']['households']['Update'],
    'cook_holiday_weekdays' | 'week_starts_on'
  >,
): Promise<void> {
  const rows = check(
    await requireSupabase().from('households').update(patch).eq('id', householdId).select('id'),
  );
  if (rows.length === 0) throw denied();
}
