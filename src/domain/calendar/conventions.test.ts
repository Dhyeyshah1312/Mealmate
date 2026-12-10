import { describe, expect, it } from 'vitest';
import { addDays } from '@/lib/dates';
import {
  CONVENTIONS,
  poonamAmasNote,
  resolveProvisionalBasic,
  type ParvaEntry,
} from './conventions';
import type { CalendarLocation, UdayaDay } from './tithi';

const AHMEDABAD: CalendarLocation = {
  latitude: 23.0225,
  longitude: 72.5714,
  timezone: 'Asia/Kolkata',
  sunrise: 'upper_limb_refraction',
};

/** Build synthetic udaya days from a tithi-per-day sequence starting on `start`. */
function synth(start: string, seq: number[]): UdayaDay[] {
  return seq.map((tithi, i) => {
    const next = seq[i + 1];
    const step = next === undefined ? 1 : (next - tithi + 30) % 30;
    const date = addDays(start, i);
    return {
      date,
      sunrise: new Date(`${date}T01:00:00Z`),
      tithi,
      kshaya: Array.from({ length: Math.max(0, step - 1) }, (_, k) => ((tithi + k) % 30) + 1),
      vriddhiSecond: i > 0 && seq[i - 1] === tithi,
    };
  });
}

const pick = (entries: ParvaEntry[], parva: string, paksha = 'sud') =>
  entries.filter((e) => e.parva === parva && e.paksha === paksha);

describe('provisional_basic convention', () => {
  it('is the only implemented convention; Ek-tithi / Be-tithi are listed but not implemented', () => {
    expect(CONVENTIONS.filter((c) => c.implemented).map((c) => c.code)).toEqual([
      'provisional_basic',
    ]);
    expect(CONVENTIONS.map((c) => c.code)).toEqual([
      'provisional_basic',
      'tapagachh_be_tithi',
      'tapagachh_ek_tithi',
    ]);
  });

  it('highlights only Pacham, Atham and Chovdas, in both Sud and Vad', () => {
    // 1 … 30 with no kshaya/vriddhi.
    const seq = Array.from({ length: 30 }, (_, i) => i + 1);
    const days = synth('2026-01-01', seq);
    const entries = resolveProvisionalBasic('2026-01-01', '2026-01-30', AHMEDABAD, days);
    expect(entries.map((e) => [e.date, e.paksha, e.parva, e.adjustment])).toEqual([
      ['2026-01-05', 'sud', 'pacham', 'none'],
      ['2026-01-08', 'sud', 'atham', 'none'],
      ['2026-01-14', 'sud', 'chovdas', 'none'],
      ['2026-01-20', 'vad', 'pacham', 'none'],
      ['2026-01-23', 'vad', 'atham', 'none'],
      ['2026-01-29', 'vad', 'chovdas', 'none'],
    ]);
  });

  it('kshaya parva tithi → observed on the previous day', () => {
    // Day 4 has udaya 4, day 5 has udaya 6: Pacham (5) is kshaya on day 4.
    const days = synth('2026-01-01', [1, 2, 3, 4, 6, 7, 8, 9]);
    const [pacham] = pick(
      resolveProvisionalBasic('2026-01-01', '2026-01-08', AHMEDABAD, days),
      'pacham',
    );
    expect(pacham).toMatchObject({ date: '2026-01-04', adjustment: 'kshaya_previous_day' });
  });

  it('vriddhi parva tithi → observed on the second day', () => {
    const days = synth('2026-01-01', [5, 6, 7, 8, 8, 9, 10]);
    const atham = pick(
      resolveProvisionalBasic('2026-01-01', '2026-01-07', AHMEDABAD, days),
      'atham',
    );
    expect(atham).toHaveLength(1);
    expect(atham[0]).toMatchObject({ date: '2026-01-05', adjustment: 'vriddhi_second_day' });
  });

  it('kshaya / vriddhi of a neighbouring non-parva tithi does not move the parva', () => {
    // Satam (7) is kshaya; Atham stays on its own sunrise.
    const days = synth('2026-01-01', [5, 6, 8, 9, 10]);
    const atham = pick(
      resolveProvisionalBasic('2026-01-01', '2026-01-05', AHMEDABAD, days),
      'atham',
    );
    expect(atham[0]).toMatchObject({ date: '2026-01-03', adjustment: 'none' });
  });

  it('flags Chovdas for review when Poonam is kshaya — never guesses', () => {
    // Day 2 udaya 14 (Chovdas); Poonam (15) kshaya on day 2; day 3 = Sud→Vad 1 (16).
    const days = synth('2026-01-01', [13, 14, 16, 17]);
    const [chovdas] = pick(
      resolveProvisionalBasic('2026-01-01', '2026-01-04', AHMEDABAD, days),
      'chovdas',
    );
    expect(chovdas?.date).toBe('2026-01-02');
    expect(chovdas?.review).toContain('poonam_amas');
    expect(chovdas?.status).toBe('needs_review');
    expect(poonamAmasNote(days[1]!)).toMatch(/Poonam is kshaya/);
  });

  it('flags Vad Chovdas for review when Amas is in vriddhi', () => {
    const days = synth('2026-01-01', [28, 29, 30, 30, 1, 2]);
    const [chovdas] = pick(
      resolveProvisionalBasic('2026-01-01', '2026-01-06', AHMEDABAD, days),
      'chovdas',
      'vad',
    );
    expect(chovdas?.date).toBe('2026-01-02');
    expect(chovdas?.review).toContain('poonam_amas');
    expect(poonamAmasNote(days[3]!)).toMatch(/Amas is in vriddhi/);
  });

  it('an ordinary Chovdas is not flagged for Poonam/Amas', () => {
    const days = synth('2026-01-01', [13, 14, 15, 16]);
    const [chovdas] = pick(
      resolveProvisionalBasic('2026-01-01', '2026-01-04', AHMEDABAD, days),
      'chovdas',
    );
    expect(chovdas?.review).not.toContain('poonam_amas');
  });
});

describe('a real year (Ahmedabad, 2026)', () => {
  const entries = resolveProvisionalBasic('2026-01-01', '2026-12-31', AHMEDABAD);

  it('gives each parva in each paksha once per lunar month (~12–13 times a year)', () => {
    for (const paksha of ['sud', 'vad']) {
      for (const parva of ['pacham', 'atham', 'chovdas']) {
        const list = pick(entries, parva, paksha);
        expect(list.length).toBeGreaterThanOrEqual(12);
        expect(list.length).toBeLessThanOrEqual(13);
        for (let i = 1; i < list.length; i++) {
          const gap = (Date.parse(list[i]!.date) - Date.parse(list[i - 1]!.date)) / 86_400_000;
          expect(gap).toBeGreaterThanOrEqual(28);
          expect(gap).toBeLessThanOrEqual(31);
        }
      }
    }
  });

  it('every computed entry is provisional or needs review — never verified', () => {
    expect(new Set(entries.map((e) => e.status))).toEqual(new Set(['provisional', 'needs_review']));
  });

  it('matches the cross-check fixture: Vad Atham on 10 Feb 2026 (ends 12 min after sunrise → review)', () => {
    const e = entries.find((x) => x.date === '2026-02-10');
    expect(e).toMatchObject({ paksha: 'vad', parva: 'atham' });
    expect(e?.review).toContain('near_sunrise');
  });

  it('Vad Chovdas on 18 Mar 2026 is plain provisional: the following Amas is neither kshaya nor vriddhi (the kshaya that week is Sud 1)', () => {
    const e = entries.find((x) => x.date === '2026-03-18' && x.parva === 'chovdas');
    expect(e).toMatchObject({ paksha: 'vad', adjustment: 'none', status: 'provisional' });
  });
});
