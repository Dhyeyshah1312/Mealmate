import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  coverageNotices,
  groupHolidays,
  visibleHolidays,
  type HolidayGroup,
  type HolidayPrefs,
  type HolidayRegion,
  type HolidayType,
} from '@/domain/calendar/holidays';
import {
  computedProvider,
  mergeParvas,
  supersededParvas,
  type DisplayParva,
  type JainDayInfo,
  type SupersededParva,
} from '@/domain/calendar/provider';
import { conventionByCode } from '@/domain/calendar/conventions';
import type { CalendarLocation, Paksha, SunriseConvention } from '@/domain/calendar/tithi';
import { isCookHoliday } from '@/domain/meals';
import { fetchPreferences } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import { addDays, localDateIn, type IsoDate } from '@/lib/dates';
import {
  calendarKeys,
  fetchCoverage,
  fetchHolidays,
  fetchJainEntries,
  fetchObservances,
  type Observance,
} from './api';

export function usePreferences() {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: householdKeys.preferences(household.id),
    queryFn: () => fetchPreferences(household.id),
  });
}

export interface CalendarSettings {
  location: CalendarLocation | null;
  locationName: string | null;
  conventionCode: string;
  conventionImplemented: boolean;
  pakshas: Paksha[];
  holidayPrefs: HolidayPrefs;
}

export function useCalendarSettings(): { settings: CalendarSettings | null; error: unknown } {
  const { household } = useCurrentHousehold();
  const prefs = usePreferences();
  const settings = useMemo<CalendarSettings | null>(() => {
    if (!prefs.data) return null;
    const location =
      household.latitude !== null && household.longitude !== null
        ? {
            latitude: household.latitude,
            longitude: household.longitude,
            timezone: household.timezone,
            sunrise: prefs.data.sunrise_convention as SunriseConvention,
          }
        : null;
    return {
      location,
      locationName: household.location_name,
      conventionCode: prefs.data.jain_convention_code,
      conventionImplemented:
        conventionByCode(prefs.data.jain_convention_code)?.implemented ?? false,
      pakshas: prefs.data.jain_pakshas as Paksha[],
      holidayPrefs: {
        regions: prefs.data.holiday_regions as HolidayRegion[],
        types: prefs.data.holiday_types as HolidayType[],
      },
    };
  }, [household, prefs.data]);
  return { settings, error: prefs.error };
}

export interface CalendarDay {
  date: IsoDate;
  isToday: boolean;
  cookHoliday: boolean;
  jain: JainDayInfo | null;
  parvas: DisplayParva[];
  /** Calculated dates replaced by a protected date elsewhere: shown for reference, not highlighted. */
  superseded: SupersededParva[];
  observances: Observance[];
  holidays: HolidayGroup[];
}

/**
 * Everything the calendar shows for [from, to]. Provisional Jain dates are calculated on the
 * device (never stored); protected dates, observances and holidays come from the database.
 */
export function useCalendarRange(from: IsoDate, to: IsoDate) {
  const { household } = useCurrentHousehold();
  const { settings, error: prefsError } = useCalendarSettings();
  // Fetch protected dates a little wider so one just outside the view still supersedes its twin.
  const wideFrom = addDays(from, -4);
  const wideTo = addDays(to, 4);
  const jain = useQuery({
    queryKey: calendarKeys.jain(household.id, wideFrom, wideTo),
    queryFn: () => fetchJainEntries(household.id, wideFrom, wideTo),
  });
  const observances = useQuery({
    queryKey: calendarKeys.observances(household.id, from, to),
    queryFn: () => fetchObservances(household.id, from, to),
  });
  const holidays = useQuery({
    queryKey: calendarKeys.holidays(from, to),
    queryFn: () => fetchHolidays(from, to),
    staleTime: 60 * 60_000,
  });
  const coverage = useQuery({
    queryKey: calendarKeys.coverage(),
    queryFn: fetchCoverage,
    staleTime: 60 * 60_000,
  });

  const loc = settings?.location;
  const computed = useMemo(() => {
    if (!loc || !settings) return null;
    try {
      return computedProvider(loc, settings.conventionCode).range(
        addDays(from, -4),
        addDays(to, 4),
      );
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- location fields are the real inputs
  }, [
    loc?.latitude,
    loc?.longitude,
    loc?.timezone,
    loc?.sunrise,
    settings?.conventionCode,
    from,
    to,
  ]);

  const today = localDateIn(household.timezone);
  const days = useMemo<CalendarDay[]>(() => {
    if (!settings) return [];
    const parvas = mergeParvas(computed?.parvas ?? [], jain.data ?? [], settings.pakshas);
    const superseded = supersededParvas(parvas);
    const visible = groupHolidays(visibleHolidays(holidays.data ?? [], settings.holidayPrefs));
    const out: CalendarDay[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      out.push({
        date: d,
        isToday: d === today,
        cookHoliday: isCookHoliday(d, household.cook_holiday_weekdays),
        jain: computed?.days.find((x) => x.date === d) ?? null,
        parvas: parvas.filter((p) => p.date === d),
        superseded: superseded.filter((p) => p.date === d),
        observances: (observances.data ?? []).filter((o) => o.observance_date === d),
        holidays: visible.filter((h) => h.date === d),
      });
    }
    return out;
  }, [settings, computed, jain.data, holidays.data, observances.data, from, to, today, household]);

  const years = useMemo(() => {
    const set = new Set<number>();
    for (let d = from; d <= to; d = addDays(d, 1)) set.add(Number(d.slice(0, 4)));
    return [...set];
  }, [from, to]);
  const notices = useMemo(
    () =>
      settings && coverage.data ? coverageNotices(years, settings.holidayPrefs, coverage.data) : [],
    [settings, coverage.data, years],
  );

  return {
    settings,
    days,
    notices,
    loading: !settings || jain.isPending || holidays.isPending || coverage.isPending,
    error:
      prefsError ?? jain.error ?? holidays.error ?? coverage.error ?? observances.error ?? null,
  };
}

export function useInvalidateCalendar() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: calendarKeys.all(household.id) });
}
