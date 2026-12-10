import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  formatLongDate,
  formatRange,
  formatShortDate,
  isIsoDate,
  isValidTimeZone,
  localDateIn,
  startOfWeek,
  weekDates,
  weekdayOf,
} from './dates';

describe('localDateIn', () => {
  it('uses the household timezone, not UTC, around IST midnight', () => {
    // 2026-12-05T18:29:59Z = 23:59:59 IST on 5 Dec; one second later it is 6 Dec in India.
    expect(localDateIn('Asia/Kolkata', new Date('2026-12-05T18:29:59Z'))).toBe('2026-12-05');
    expect(localDateIn('Asia/Kolkata', new Date('2026-12-05T18:30:00Z'))).toBe('2026-12-06');
    expect(localDateIn('UTC', new Date('2026-12-05T18:30:00Z'))).toBe('2026-12-05');
  });

  it('works for other configured timezones', () => {
    expect(localDateIn('America/New_York', new Date('2026-12-06T03:00:00Z'))).toBe('2026-12-05');
  });
});

describe('weekdayOf', () => {
  it('identifies Sundays (cook holiday) independent of the runtime timezone', () => {
    expect(weekdayOf('2026-12-06')).toBe(0); // Sunday
    expect(weekdayOf('2026-12-07')).toBe(1); // Monday
    expect(weekdayOf('2027-01-03')).toBe(0); // Sunday
  });
});

describe('isIsoDate', () => {
  it('accepts real dates and rejects impossible ones', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('6/12/2026')).toBe(false);
  });
});

describe('formatLongDate / isValidTimeZone', () => {
  it('formats without shifting the day', () => {
    expect(formatLongDate('2026-12-06')).toMatch(/Sunday.*6.*December.*2026/);
  });
  it('validates IANA timezones', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('week helpers', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-07', '2026-12-14')).toBe(7);
  });

  it('finds the week start for Monday- and Sunday-start weeks', () => {
    // 13 Dec 2026 is a Sunday.
    expect(startOfWeek('2026-12-13', 1)).toBe('2026-12-07');
    expect(startOfWeek('2026-12-07', 1)).toBe('2026-12-07');
    expect(startOfWeek('2026-12-09', 0)).toBe('2026-12-06');
    expect(weekDates('2026-12-07')).toHaveLength(7);
    expect(weekDates('2026-12-07')[6]).toBe('2026-12-13');
  });

  it('formats short dates and ranges', () => {
    expect(formatShortDate('2026-12-07')).toMatch(/Mon.*7.*Dec/);
    expect(formatRange('2026-12-07', '2026-12-13')).toMatch(/^7 – 13 Dec 2026$/);
    expect(formatRange('2026-12-28', '2027-01-03')).toMatch(/28 Dec 2026 – 3 Jan 2027/);
  });
});
