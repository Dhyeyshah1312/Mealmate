import { describe, expect, it } from 'vitest';
import {
  chooseLunchCategory,
  chooseLunchPrimary,
  defaultStatus,
  EMPTY_LUNCH,
  isCookHoliday,
  lunchItems,
  lunchSelectionFromItems,
  statusOptions,
  summariseItems,
  toggleAccompaniment,
  validateMeal,
  type CategoryRole,
  type PlanItem,
} from './meals';

const SUN = '2026-12-13';
const MON = '2026-12-07';
const SUNDAY = [0];

const categoryOf: Record<string, string> = {
  bhindi: 'sabzi',
  chana: 'kathol',
  mag: 'kathol',
  jamrukh: 'fruit',
};
const roleOf: Record<string, CategoryRole> = {
  bhindi: 'lunch_primary',
  chana: 'lunch_primary',
  mag: 'lunch_primary',
  jamrukh: 'lunch_primary',
  roti: 'accompaniment',
  rice: 'accompaniment',
  dalfry: 'general',
  pav: 'dinner',
};
const role = (id: string) => roleOf[id];
const item = (dish_id: string, r: PlanItem['role']): PlanItem => ({
  dish_id,
  custom_name: null,
  role: r,
});

describe('cook holiday', () => {
  it('Sunday is a cook holiday by default and is never offered as "planned"', () => {
    expect(isCookHoliday(SUN, SUNDAY)).toBe(true);
    expect(isCookHoliday(MON, SUNDAY)).toBe(false);
    expect(statusOptions(SUN, SUNDAY)).not.toContain('planned');
    expect(statusOptions(SUN, SUNDAY)).toContain('special');
    expect(defaultStatus(SUN, SUNDAY)).toBe('special');
    expect(defaultStatus(MON, SUNDAY)).toBe('planned');
  });
  it('follows the household’s configured weekdays', () => {
    expect(isCookHoliday(SUN, [6])).toBe(false);
    expect(isCookHoliday('2026-12-12', [6])).toBe(true);
  });
});

describe('lunch selection', () => {
  it('holds exactly one main dish; switching category replaces it (never combines)', () => {
    let sel = chooseLunchCategory(EMPTY_LUNCH, 'sabzi');
    sel = chooseLunchPrimary(sel, 'bhindi', (id) => categoryOf[id]);
    sel = chooseLunchCategory(sel, 'kathol');
    expect(sel.primaryId).toBeNull();
    sel = chooseLunchPrimary(sel, 'chana', (id) => categoryOf[id]);
    sel = chooseLunchPrimary(sel, 'mag', (id) => categoryOf[id]);
    expect(lunchItems(sel).filter((i) => i.role === 'primary')).toEqual([item('mag', 'primary')]);
  });

  it('accompaniments are independent, multi-select and kept when the main dish changes', () => {
    let sel = chooseLunchPrimary(EMPTY_LUNCH, 'chana', (id) => categoryOf[id]);
    sel = toggleAccompaniment(sel, 'roti', true);
    sel = toggleAccompaniment(sel, 'rice', true);
    sel = chooseLunchCategory(sel, 'fruit');
    expect(sel.accompanimentIds).toEqual(['roti', 'rice']);
    sel = toggleAccompaniment(sel, 'roti', false);
    expect(sel.accompanimentIds).toEqual(['rice']);
  });

  it('never adds anything by itself (no Dal, no extra dishes)', () => {
    const sel = chooseLunchPrimary(EMPTY_LUNCH, 'bhindi', (id) => categoryOf[id]);
    expect(lunchItems(sel)).toEqual([item('bhindi', 'primary')]);
  });

  it('round-trips from saved items', () => {
    const items = [
      item('chana', 'primary'),
      item('roti', 'accompaniment'),
      item('rice', 'accompaniment'),
    ];
    const sel = lunchSelectionFromItems(items, (id) => categoryOf[id]);
    expect(sel).toEqual({
      categoryId: 'kathol',
      primaryId: 'chana',
      accompanimentIds: ['roti', 'rice'],
    });
    expect(lunchItems(sel)).toEqual(items);
  });
});

describe('validateMeal (mirror of the database rules)', () => {
  const lunch = (
    items: PlanItem[],
    approval: 'approved' | 'draft' = 'approved',
    status: 'planned' | 'special' = 'planned',
  ) => validateMeal({ slot: 'lunch', status, approval, items }, MON, SUNDAY, role);

  it('accepts one main dish with any number of accompaniments', () => {
    expect(
      lunch([
        item('chana', 'primary'),
        item('roti', 'accompaniment'),
        item('rice', 'accompaniment'),
      ]),
    ).toEqual([]);
  });
  it('rejects two main dishes', () => {
    expect(lunch([item('bhindi', 'primary'), item('chana', 'primary')])).toContain(
      'Lunch can have only one main dish.',
    );
  });
  it('rejects Dal or an accompaniment as the main dish, and a lunch dish as an accompaniment', () => {
    expect(lunch([item('dalfry', 'primary')]).join()).toMatch(/lunch main category/);
    expect(lunch([item('roti', 'primary')]).join()).toMatch(/lunch main category/);
    expect(lunch([item('bhindi', 'primary'), item('chana', 'accompaniment')]).join()).toMatch(
      /accompaniment category/,
    );
  });
  it('an accompaniment-only lunch needs a main dish unless saved as a draft', () => {
    expect(lunch([item('roti', 'accompaniment')]).join()).toMatch(/Choose one main dish/);
    expect(lunch([item('roti', 'accompaniment')], 'draft')).toEqual([]);
  });
  it('dinner: several dishes and custom names; not lunch-only categories; not empty when approved', () => {
    const dinner = (items: PlanItem[]) =>
      validateMeal(
        { slot: 'dinner', status: 'planned', approval: 'approved', items },
        MON,
        SUNDAY,
        role,
      );
    expect(
      dinner([
        item('pav', 'dinner_dish'),
        item('dalfry', 'dinner_dish'),
        { dish_id: null, custom_name: 'Khichdi', role: 'dinner_dish' },
      ]),
    ).toEqual([]);
    expect(dinner([item('roti', 'dinner_dish')]).join()).toMatch(/dinner or other category/);
    expect(dinner([]).join()).toMatch(/at least one dish/);
  });
  it('Sunday: planned is refused; special and no-dish statuses are fine', () => {
    expect(
      validateMeal(
        {
          slot: 'lunch',
          status: 'planned',
          approval: 'approved',
          items: [item('bhindi', 'primary')],
        },
        SUN,
        SUNDAY,
        role,
      ).join(),
    ).toMatch(/cook holiday/);
    expect(
      validateMeal(
        {
          slot: 'lunch',
          status: 'special',
          approval: 'approved',
          items: [item('bhindi', 'primary')],
        },
        SUN,
        SUNDAY,
        role,
      ),
    ).toEqual([]);
    expect(
      validateMeal(
        { slot: 'dinner', status: 'outside_food', approval: 'approved', items: [] },
        SUN,
        SUNDAY,
        role,
      ),
    ).toEqual([]);
  });
  it('statuses without dishes cannot carry dishes', () => {
    expect(
      validateMeal(
        {
          slot: 'dinner',
          status: 'unplanned',
          approval: 'approved',
          items: [item('pav', 'dinner_dish')],
        },
        MON,
        SUNDAY,
        role,
      ).join(),
    ).toMatch(/Only planned or special/);
  });
});

describe('summariseItems', () => {
  const names: Record<string, string> = {
    chana: 'Chana',
    roti: 'Roti',
    rice: 'Rice',
    pav: 'Pav Bhaji',
  };
  it('formats lunch as main · sides and dinner as a list', () => {
    expect(
      summariseItems(
        [item('chana', 'primary'), item('roti', 'accompaniment'), item('rice', 'accompaniment')],
        (id) => names[id],
      ),
    ).toBe('Chana · Roti, Rice');
    expect(
      summariseItems(
        [
          item('pav', 'dinner_dish'),
          { dish_id: null, custom_name: 'Khichdi', role: 'dinner_dish' },
        ],
        (id) => names[id],
      ),
    ).toBe('Pav Bhaji, Khichdi');
  });
});
