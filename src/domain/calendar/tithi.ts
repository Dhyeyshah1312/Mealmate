/**
 * Tithi engine (pure TypeScript, no React/Supabase).
 *
 * - Sunrise for each civil day at the household's location (astronomy-engine, MIT).
 * - Udaya tithi: the tithi in force at local sunrise governs the whole civil day.
 * - Tithi index from the Sun–Moon elongation E = (λmoon − λsun) mod 360°:
 *   tithi = floor(E / 12°) + 1 (1–30). 1–15 = Sud (Shukla), 16–30 = Vad (Krishna), 30 = Amas.
 *   Ayanamsha cancels out in the elongation, so tropical longitudes are fine.
 * - Kshaya: a tithi that starts after one sunrise and ends before the next (no sunrise of its own).
 *   Vriddhi: a tithi in force at two consecutive sunrises.
 *
 * Every computed result is PROVISIONAL until verified against the household's printed calendar.
 */
import {
  Body,
  MoonPhase,
  Observer,
  SearchAltitude,
  SearchMoonPhase,
  SearchRiseSet,
} from 'astronomy-engine';
import { TZDate } from '@date-fns/tz';
import { addDays, type IsoDate } from '@/lib/dates';

export { COMPUTATION_VERSION } from './version';

export type Paksha = 'sud' | 'vad';
export type SunriseConvention = 'upper_limb_refraction' | 'disc_centre';

export interface CalendarLocation {
  latitude: number;
  longitude: number;
  timezone: string;
  sunrise: SunriseConvention;
}

/** Gujarati tithi names (1–15 within a paksha; Vad 15 is Amas). */
export const TITHI_NAMES: Record<number, string> = {
  1: 'Ekam',
  2: 'Bij',
  3: 'Trij',
  4: 'Choth',
  5: 'Pacham',
  6: 'Chhath',
  7: 'Satam',
  8: 'Atham',
  9: 'Nom',
  10: 'Dasham',
  11: 'Agiyaras',
  12: 'Baras',
  13: 'Teras',
  14: 'Chovdas',
  15: 'Poonam',
};

export const PAKSHA_LABEL: Record<Paksha, string> = { sud: 'Sud', vad: 'Vad' };

/** 1–30 → paksha + number within paksha (Vad 15 = Amas). */
export function splitTithi(tithi: number): { paksha: Paksha; number: number } {
  return tithi <= 15 ? { paksha: 'sud', number: tithi } : { paksha: 'vad', number: tithi - 15 };
}

export function joinTithi(paksha: Paksha, number: number): number {
  return paksha === 'sud' ? number : number + 15;
}

export function tithiName(tithi: number): string {
  if (tithi === 30) return 'Amas';
  return TITHI_NAMES[splitTithi(tithi).number] ?? String(tithi);
}

/** e.g. "Vad 8 · Atham", "Vad 15 · Amas". */
export function tithiLabel(tithi: number): string {
  const { paksha, number } = splitTithi(tithi);
  return `${PAKSHA_LABEL[paksha]} ${number} · ${tithiName(tithi)}`;
}

/** Tithi (1–30) in force at an instant. */
export function tithiAt(instant: Date): number {
  const e = ((MoonPhase(instant) % 360) + 360) % 360;
  return Math.min(30, Math.floor(e / 12) + 1);
}

const next = (t: number) => (t % 30) + 1;
const prev = (t: number) => ((t + 28) % 30) + 1;

/** The instant local midnight starts `date` in `timeZone`. */
export function zonedMidnight(date: IsoDate, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(new TZDate(y, m - 1, d, timeZone).getTime());
}

/** Local sunrise on `date`, or null when the Sun doesn't rise that day (polar regions). */
export function sunriseOn(date: IsoDate, loc: CalendarLocation): Date | null {
  const observer = new Observer(loc.latitude, loc.longitude, 0);
  const start = zonedMidnight(date, loc.timezone);
  const end = zonedMidnight(addDays(date, 1), loc.timezone);
  const found =
    loc.sunrise === 'disc_centre'
      ? // Centre of the disc on the apparent horizon (standard refraction 34′).
        SearchAltitude(Body.Sun, observer, +1, start, 1, -0.5667)
      : // Upper limb with refraction (astronomy-engine's rise definition, ≈ −0.833°).
        SearchRiseSet(Body.Sun, observer, +1, start, 1);
  if (!found || found.date.getTime() >= end.getTime()) return null;
  return found.date;
}

/** Start and end instants of the tithi in force at `instant`. */
export function tithiSpan(tithi: number, instant: Date): { start: Date; end: Date } {
  const start = SearchMoonPhase((tithi - 1) * 12, instant, -1.5);
  const end = SearchMoonPhase((tithi * 12) % 360, instant, 1.5);
  if (!start || !end) throw new Error('Tithi boundary not found');
  return { start: start.date, end: end.date };
}

export interface UdayaDay {
  date: IsoDate;
  /** Local sunrise; null if the Sun doesn't rise (tithi then taken at local 06:00). */
  sunrise: Date | null;
  /** Udaya tithi, 1–30. */
  tithi: number;
  /** Tithis that begin and end between this sunrise and the next (kshaya). */
  kshaya: number[];
  /** True when this day's udaya tithi was also the previous day's (second day of a vriddhi). */
  vriddhiSecond: boolean;
}

function decisionInstant(date: IsoDate, loc: CalendarLocation): { sunrise: Date | null; at: Date } {
  const sunrise = sunriseOn(date, loc);
  if (sunrise) return { sunrise, at: sunrise };
  return {
    sunrise: null,
    at: new Date(zonedMidnight(date, loc.timezone).getTime() + 6 * 3600_000),
  };
}

/**
 * Udaya tithi for every day in [from, to] (inclusive). One day either side is computed internally
 * so kshaya/vriddhi at the range edges are classified correctly.
 */
export function computeUdayaDays(from: IsoDate, to: IsoDate, loc: CalendarLocation): UdayaDay[] {
  const raw: { date: IsoDate; sunrise: Date | null; tithi: number }[] = [];
  for (let d = addDays(from, -1); d <= addDays(to, 1); d = addDays(d, 1)) {
    const { sunrise, at } = decisionInstant(d, loc);
    raw.push({ date: d, sunrise, tithi: tithiAt(at) });
  }
  const days: UdayaDay[] = [];
  for (let i = 1; i < raw.length - 1; i++) {
    const today = raw[i]!;
    const tomorrow = raw[i + 1]!;
    const yesterday = raw[i - 1]!;
    // Tithis strictly between today's and tomorrow's udaya tithi never see a sunrise.
    const step = (tomorrow.tithi - today.tithi + 30) % 30;
    const kshaya = Array.from(
      { length: Math.max(0, step - 1) },
      (_, k) => ((today.tithi + k) % 30) + 1,
    );
    days.push({
      date: today.date,
      sunrise: today.sunrise,
      tithi: today.tithi,
      kshaya,
      vriddhiSecond: yesterday.tithi === today.tithi,
    });
  }
  return days;
}

export { next as nextTithi, prev as previousTithi };
