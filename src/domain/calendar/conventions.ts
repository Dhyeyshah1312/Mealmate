/**
 * Jain conventions: map convention-neutral udaya-tithi data to parva observance dates.
 * Adding or switching a convention never changes the engine or the database schema.
 *
 * Only `provisional_basic` is implemented. Ek-tithi / Be-tithi stay unimplemented until the family
 * confirms their exact case table (owner decision) — they are listed so they can be shown, never used.
 */
import { SearchMoonPhase } from 'astronomy-engine';
import { addDays, type IsoDate } from '@/lib/dates';
import {
  computeUdayaDays,
  splitTithi,
  type CalendarLocation,
  type Paksha,
  type UdayaDay,
} from './tithi';

/** Exactly these three, in both pakshas (owner decision). No other tithi is highlighted. */
export type Parva = 'pacham' | 'atham' | 'chovdas';
export const PARVAS: Parva[] = ['pacham', 'atham', 'chovdas'];
export const PARVA_NUMBER: Record<Parva, number> = { pacham: 5, atham: 8, chovdas: 14 };
export const PARVA_LABEL: Record<Parva, string> = {
  pacham: 'Pacham',
  atham: 'Atham',
  chovdas: 'Chovdas',
};

export type ParvaAdjustment = 'none' | 'kshaya_previous_day' | 'vriddhi_second_day';
export type ReviewReason = 'poonam_amas' | 'near_sunrise' | 'no_sunrise';

export const REVIEW_TEXT: Record<ReviewReason, string> = {
  poonam_amas:
    'Poonam or Amas is kshaya or vriddhi next to this Chovdas. Ek-tithi and Be-tithi conventions treat this differently, so check your printed calendar.',
  near_sunrise:
    'A tithi boundary falls within 15 minutes of sunrise, so a printed calendar may place this a day earlier or later.',
  no_sunrise: 'The Sun does not rise at this location on one of the days involved.',
};

export const ADJUSTMENT_TEXT: Record<ParvaAdjustment, string | null> = {
  none: null,
  kshaya_previous_day:
    'Kshaya this time (no sunrise of its own), so it is observed on the previous day.',
  vriddhi_second_day: 'Vriddhi this time (two sunrises), so it is observed on the second day.',
};

export interface ParvaEntry {
  date: IsoDate;
  paksha: Paksha;
  parva: Parva;
  adjustment: ParvaAdjustment;
  review: ReviewReason[];
  status: 'provisional' | 'needs_review';
  conventionCode: string;
  tithiStart: Date | null;
  tithiEnd: Date | null;
}

export interface JainConvention {
  code: string;
  name: string;
  description: string;
  implemented: boolean;
}

export const CONVENTIONS: JainConvention[] = [
  {
    code: 'provisional_basic',
    name: 'Provisional (basic rule)',
    description:
      'Sunrise tithi. A kshaya Pacham/Atham/Chovdas is observed on the previous day; a vriddhi one on the second day. Poonam/Amas edge cases are flagged for review.',
    implemented: true,
  },
  {
    code: 'tapagachh_be_tithi',
    name: 'Tapagachh Be-tithi',
    description: 'Not implemented — waiting for the family to confirm the exact rules.',
    implemented: false,
  },
  {
    code: 'tapagachh_ek_tithi',
    name: 'Tapagachh Ek-tithi',
    description: 'Not implemented — waiting for the family to confirm the exact rules.',
    implemented: false,
  },
];

export function conventionByCode(code: string): JainConvention | undefined {
  return CONVENTIONS.find((c) => c.code === code);
}

const NEAR_SUNRISE_MS = 15 * 60_000;

/** Start and end of the occurrence of `tithi` that is in force at or after `anchor − 1.5 days`. */
function occurrenceSpan(tithi: number, anchor: Date): { start: Date; end: Date } | null {
  const from = new Date(anchor.getTime() - 1.5 * 86_400_000);
  const start = SearchMoonPhase((tithi - 1) * 12, from, 3);
  if (!start) return null;
  const end = SearchMoonPhase((tithi * 12) % 360, start.date, 2);
  if (!end) return null;
  return { start: start.date, end: end.date };
}

/**
 * provisional_basic: parva observance dates for [from, to] with the base Umaswati rule.
 * Returns entries for both pakshas; display code filters by the household's pakshas.
 */
export function resolveProvisionalBasic(
  from: IsoDate,
  to: IsoDate,
  loc: CalendarLocation,
  days: UdayaDay[] = computeUdayaDays(addDays(from, -4), addDays(to, 4), loc),
): ParvaEntry[] {
  const entries: ParvaEntry[] = [];
  const targets = [5, 8, 14, 20, 23, 29];

  for (let i = 0; i < days.length; i++) {
    const day = days[i]!;
    for (const t of targets) {
      let obs = -1;
      let adjustment: ParvaAdjustment = 'none';
      if (day.tithi === t && !day.vriddhiSecond) {
        if (days[i + 1]?.tithi === t) {
          obs = i + 1;
          adjustment = 'vriddhi_second_day';
        } else {
          obs = i;
        }
      } else if (day.kshaya.includes(t)) {
        obs = i;
        adjustment = 'kshaya_previous_day';
      }
      if (obs < 0) continue;
      const observed = days[obs];
      if (!observed || observed.date < from || observed.date > to) continue;

      const review = new Set<ReviewReason>();
      const window = [days[obs - 1], observed, days[obs + 1]].filter(Boolean) as UdayaDay[];
      if (window.some((d) => d.sunrise === null)) review.add('no_sunrise');

      // Chovdas next to a kshaya/vriddhi Poonam (15) or Amas (30): conventions differ → review.
      if (t === 14 || t === 29) {
        const following = t + 1;
        for (let k = obs; k <= obs + 3 && k < days.length; k++) {
          const d = days[k]!;
          if (d.kshaya.includes(following) || (d.tithi === following && d.vriddhiSecond)) {
            review.add('poonam_amas');
          }
        }
      }

      const anchor = observed.sunrise ?? new Date(`${observed.date}T06:00:00Z`);
      const span = occurrenceSpan(t, anchor);
      if (span) {
        for (const d of window) {
          if (!d.sunrise) continue;
          const s = d.sunrise.getTime();
          if (
            Math.abs(s - span.start.getTime()) < NEAR_SUNRISE_MS ||
            Math.abs(s - span.end.getTime()) < NEAR_SUNRISE_MS
          ) {
            review.add('near_sunrise');
          }
        }
      }

      const { paksha, number } = splitTithi(t);
      entries.push({
        date: observed.date,
        paksha,
        parva: number === 5 ? 'pacham' : number === 8 ? 'atham' : 'chovdas',
        adjustment,
        review: [...review],
        status: review.size > 0 ? 'needs_review' : 'provisional',
        conventionCode: 'provisional_basic',
        tithiStart: span?.start ?? null,
        tithiEnd: span?.end ?? null,
      });
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.parva.localeCompare(b.parva));
}

/** Poonam/Amas kshaya or vriddhi on this day — shown as a review note, never guessed. */
export function poonamAmasNote(day: UdayaDay): string | null {
  for (const f of [15, 30]) {
    const name = f === 15 ? 'Poonam' : 'Amas';
    if (day.kshaya.includes(f)) return `${name} is kshaya today (it has no sunrise of its own).`;
    if (day.tithi === f && day.vriddhiSecond)
      return `${name} is in vriddhi (second sunrise today).`;
  }
  return null;
}
