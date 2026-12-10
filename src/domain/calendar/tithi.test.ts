import { describe, expect, it } from 'vitest';
import fixture from '../../../tests/fixtures/jain/drik-ahmedabad-crosscheck.json';
import {
  computeUdayaDays,
  joinTithi,
  splitTithi,
  sunriseOn,
  tithiAt,
  tithiLabel,
  tithiSpan,
  zonedMidnight,
  type CalendarLocation,
} from './tithi';

const AHMEDABAD: CalendarLocation = {
  latitude: 23.0225,
  longitude: 72.5714,
  timezone: 'Asia/Kolkata',
  sunrise: 'upper_limb_refraction',
};

/** "YYYY-MM-DD HH:MM" or "HH:MM" on `date`, IST → instant. */
function ist(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00+05:30`);
}
const minutes = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) / 60_000;

describe('tithi naming', () => {
  it('splits and labels both pakshas', () => {
    expect(splitTithi(8)).toEqual({ paksha: 'sud', number: 8 });
    expect(splitTithi(23)).toEqual({ paksha: 'vad', number: 8 });
    expect(joinTithi('vad', 14)).toBe(29);
    expect(tithiLabel(5)).toBe('Sud 5 · Pacham');
    expect(tithiLabel(29)).toBe('Vad 14 · Chovdas');
    expect(tithiLabel(15)).toBe('Sud 15 · Poonam');
    expect(tithiLabel(30)).toBe('Vad 15 · Amas');
  });
});

describe('timezone boundaries', () => {
  it('a civil day starts at local (IST) midnight, not UTC midnight', () => {
    expect(zonedMidnight('2026-12-09', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-08T18:30:00.000Z',
    );
    const sunrise = sunriseOn('2026-12-09', AHMEDABAD)!;
    // Sunrise on 9 Dec in Ahmedabad is on 9 Dec local time (≈ 07:09 IST).
    expect(sunrise.getTime()).toBeGreaterThan(
      zonedMidnight('2026-12-09', 'Asia/Kolkata').getTime(),
    );
    expect(sunrise.getTime()).toBeLessThan(zonedMidnight('2026-12-10', 'Asia/Kolkata').getTime());
  });

  it('the same date can carry a different tithi at a different location', () => {
    // Location matters because sunrise does; we only assert sunrise times differ by hours.
    const london: CalendarLocation = {
      latitude: 51.5072,
      longitude: -0.1276,
      timezone: 'Europe/London',
      sunrise: 'upper_limb_refraction',
    };
    const a = sunriseOn('2026-03-19', AHMEDABAD)!;
    const b = sunriseOn('2026-03-19', london)!;
    expect(minutes(a, b)).toBeGreaterThan(240);
    // On 19 Mar 2026 Amas ends 06:52 IST, just after Ahmedabad sunrise (06:45),
    // so Ahmedabad's udaya tithi is Amas while London (sunrise ~06:05 GMT = 11:35 IST) is in Sud 1.
    expect(tithiAt(a)).toBe(30);
    expect(tithiAt(b)).toBe(1);
  });

  it('disc-centre sunrise is a minute or two later than upper-limb sunrise', () => {
    const upper = sunriseOn('2026-06-21', AHMEDABAD)!;
    const centre = sunriseOn('2026-06-21', { ...AHMEDABAD, sunrise: 'disc_centre' })!;
    const diff = (centre.getTime() - upper.getTime()) / 60_000;
    expect(diff).toBeGreaterThan(0.5);
    expect(diff).toBeLessThan(3);
  });
});

describe('cross-check against an independent panchang (Drik Panchang, Ahmedabad)', () => {
  const days = fixture.days;
  for (const f of days) {
    it(`${f.date}: ${f.paksha} ${f.tithi} at sunrise ${f.sunrise}`, () => {
      const sunrise = sunriseOn(f.date, AHMEDABAD)!;
      expect(minutes(sunrise, ist(f.date, f.sunrise))).toBeLessThanOrEqual(2);
      const expected = f.tithi === 30 ? 30 : joinTithi(f.paksha as 'sud' | 'vad', f.tithi);
      const tithi = tithiAt(sunrise);
      expect(tithi).toBe(expected);
      const [endDate, endTime] = f.tithi_ends.split(' ') as [string, string];
      expect(minutes(tithiSpan(tithi, sunrise).end, ist(endDate, endTime))).toBeLessThanOrEqual(3);
    });
  }

  it('detects the vriddhi of Vad 10 on 13–14 Mar 2026 and the kshaya Sud 1 on 19 Mar 2026', () => {
    const days = computeUdayaDays('2026-03-12', '2026-03-20', AHMEDABAD);
    const byDate = new Map(days.map((d) => [d.date, d]));
    expect(byDate.get('2026-03-13')).toMatchObject({ tithi: 25, vriddhiSecond: false });
    expect(byDate.get('2026-03-14')).toMatchObject({ tithi: 25, vriddhiSecond: true });
    expect(byDate.get('2026-03-19')).toMatchObject({ tithi: 30, kshaya: [1] });
    expect(byDate.get('2026-03-20')).toMatchObject({ tithi: 2, kshaya: [] });
  });

  it('detects the kshaya Sud 1 on 30 Sep 2027', () => {
    const [day] = computeUdayaDays('2027-09-30', '2027-09-30', AHMEDABAD);
    expect(day).toMatchObject({ tithi: 30, kshaya: [1] });
  });
});

describe('year-long invariants', () => {
  const year = computeUdayaDays('2026-01-01', '2026-12-31', AHMEDABAD);

  it('every day has a sunrise and a tithi; consecutive days advance by 0, 1 or 2', () => {
    expect(year).toHaveLength(365);
    for (let i = 1; i < year.length; i++) {
      const step = (year[i]!.tithi - year[i - 1]!.tithi + 30) % 30;
      expect([0, 1, 2]).toContain(step);
      expect(year[i - 1]!.kshaya.length).toBe(step === 2 ? 1 : 0);
      expect(year[i]!.vriddhiSecond).toBe(step === 0);
      expect(year[i]!.sunrise).not.toBeNull();
    }
  });

  it('kshaya and vriddhi roughly balance over a year (≈ 12–13 lunar months)', () => {
    const kshaya = year.reduce((n, d) => n + d.kshaya.length, 0);
    const vriddhi = year.filter((d) => d.vriddhiSecond).length;
    // 365 civil days ≈ 371 tithis, so kshaya − vriddhi ≈ 6.
    expect(kshaya - vriddhi).toBeGreaterThanOrEqual(4);
    expect(kshaya - vriddhi).toBeLessThanOrEqual(8);
  });
});
