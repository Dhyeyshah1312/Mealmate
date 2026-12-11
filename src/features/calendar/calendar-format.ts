import { parvaName, STATUS_LABEL } from '@/domain/calendar/provider';
import { PAKSHA_LABEL, splitTithi } from '@/domain/calendar/tithi';
import { formatLongDate, type IsoDate } from '@/lib/dates';
import type { CalendarDay } from './hooks';
import { mealsLabel, type DayMeals } from './useRangeMeals';

/** Hatched "day off" texture for the Sunday cook holiday (plum), always paired with a label. */
export const COOK_HOLIDAY_BG =
  'bg-plum-50/70 bg-[repeating-linear-gradient(135deg,transparent_0_7px,rgb(122_92_138/0.08)_7px_9px)]';

export function weekdayShort(date: IsoDate) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

export function shortTithi(tithi: number) {
  const { paksha, number } = splitTithi(tithi);
  return tithi === 30 ? 'Amas' : tithi === 15 ? 'Poonam' : `${PAKSHA_LABEL[paksha]} ${number}`;
}

/** Spoken summary of a day cell, so screen readers get what the colours and photos show. */
export function cellLabel(day: CalendarDay, meals?: DayMeals) {
  const parts = [formatLongDate(day.date)];
  if (day.isToday) parts.push('today');
  if (day.jain) parts.push(`tithi ${shortTithi(day.jain.tithi)}`);
  for (const p of day.parvas) parts.push(`${parvaName(p)}, ${STATUS_LABEL[p.status]}`);
  for (const c of day.superseded) {
    parts.push(
      `calculated ${parvaName(c)} superseded by the protected date on ${formatLongDate(c.protectedDate)}`,
    );
  }
  for (const o of day.observances) parts.push(o.name);
  for (const h of day.holidays) parts.push(`${h.name}${h.verified ? '' : ', unverified'}`);
  if (day.cookHoliday) parts.push('Cook Holiday');
  parts.push(...mealsLabel(meals));
  return parts.join('; ');
}
