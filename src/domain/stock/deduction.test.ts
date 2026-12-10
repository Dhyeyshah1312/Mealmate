import { describe, expect, it } from 'vitest';
import {
  buildDeductionLines,
  deductionLineError,
  dishesWithoutLinks,
  type DeductionRequirement,
  type DeductionStockItem,
} from './deduction';
import type { Unit } from './units';

const u = (id: string, dimension: Unit['dimension'], toBaseFactor: number | null): Unit => ({
  id,
  householdId: null,
  code: id,
  name: id === 'l' ? 'L' : id,
  dimension,
  toBaseFactor,
  sortOrder: 0,
});
const units = new Map(
  [
    u('kg', 'mass', 1000),
    u('g', 'mass', 1),
    u('l', 'volume', 1000),
    u('ml', 'volume', 1),
    u('piece', 'count', null),
    u('packet', 'count', null),
  ].map((x) => [x.id, x]),
);

const item = (
  id: string,
  stockUnitId: string,
  quantity: number | null,
  over: Partial<DeductionStockItem> = {},
): DeductionStockItem => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  quantity,
  stockUnitId,
  isArchived: false,
  conversions: [],
  ...over,
});
const items = new Map(
  [
    item('rice', 'kg', 2),
    item('atta', 'kg', 1),
    item('oil', 'l', 1),
    item('paneer', 'g', 500),
    item('besan', 'kg', 1, { conversions: [{ unitId: 'packet', factor: 0.5 }] }),
    item('saffron', 'g', null),
    item('ghee', 'kg', 1, { isArchived: true }),
  ].map((x) => [x.id, x]),
);
const req = (
  dishId: string,
  inventoryItemId: string,
  quantity: number | null,
  unitId: string | null,
): DeductionRequirement => ({ dishId, inventoryItemId, quantity, unitId });

const requirements = [
  req('rice-dish', 'rice', 200, 'g'),
  req('roti', 'atta', 150, 'g'),
  req('kobi', 'oil', null, null),
  req('paratha', 'paneer', 100, 'g'),
  req('paratha', 'atta', 100, 'g'),
  req('khaman', 'besan', 1, 'packet'),
  req('dhokla', 'besan', 2, 'piece'),
  req('kesar', 'saffron', 1, 'g'),
  req('halwa', 'ghee', 50, 'g'),
  req('pulao', 'rice', 0.1, 'kg'),
];

const dishes = (...ids: string[]) => ids.map((id) => ({ id, name: id }));
const build = (...ids: string[]) =>
  buildDeductionLines({ cookedDishes: dishes(...ids), requirements, items, units });

describe('buildDeductionLines', () => {
  it('lists only items linked to dishes that were actually cooked', () => {
    const lines = build('rice-dish', 'kobi');
    expect(lines.map((l) => l.itemId)).toEqual(['oil', 'rice']);
    expect(lines.some((l) => l.itemId === 'atta' || l.itemId === 'paneer')).toBe(false);
  });

  it('pre-fills a configured quantity in its own unit and ticks it', () => {
    expect(build('rice-dish')).toEqual([
      {
        itemId: 'rice',
        itemName: 'Rice',
        dishNames: ['rice-dish'],
        flag: 'ok',
        quantity: 200,
        unitId: 'g',
        checked: true,
      },
    ]);
  });

  it('never guesses an unknown quantity: empty, unticked, flagged', () => {
    const [oil] = build('kobi');
    expect(oil).toMatchObject({
      itemId: 'oil',
      flag: 'unknown_quantity',
      quantity: null,
      unitId: 'l',
      checked: false,
    });
  });

  it('sums the same item across cooked dishes (same unit stays in that unit)', () => {
    const atta = build('roti', 'paratha').find((l) => l.itemId === 'atta')!;
    expect(atta).toMatchObject({ quantity: 250, unitId: 'g', checked: true, flag: 'ok' });
    expect(atta.dishNames).toEqual(['paratha', 'roti']);
  });

  it('sums mixed units in the stock unit when every one converts', () => {
    const rice = build('rice-dish', 'pulao').find((l) => l.itemId === 'rice')!;
    expect(rice).toMatchObject({ quantity: 0.3, unitId: 'kg', checked: true });
  });

  it('uses an item conversion, and flags a unit with none', () => {
    expect(build('khaman')[0]).toMatchObject({ quantity: 1, unitId: 'packet', flag: 'ok' });
    expect(build('dhokla')[0]).toMatchObject({
      flag: 'no_conversion',
      quantity: 2,
      unitId: 'piece',
      checked: false,
    });
    // Mixed: one convertible, one not → nothing pre-filled.
    expect(build('khaman', 'dhokla')[0]).toMatchObject({
      flag: 'no_conversion',
      quantity: null,
      checked: false,
    });
  });

  it('an unknown quantity on any linked dish leaves the whole item unknown', () => {
    const reqs = [...requirements, req('kobi', 'rice', null, null)];
    const lines = buildDeductionLines({
      cookedDishes: dishes('rice-dish', 'kobi'),
      requirements: reqs,
      items,
      units,
    });
    expect(lines.find((l) => l.itemId === 'rice')).toMatchObject({
      flag: 'unknown_quantity',
      quantity: null,
      checked: false,
    });
  });

  it('flags not-counted and archived items and never ticks them', () => {
    expect(build('kesar')[0]).toMatchObject({
      flag: 'not_counted',
      checked: false,
      quantity: null,
    });
    expect(build('halwa')[0]).toMatchObject({ flag: 'archived', checked: false, quantity: null });
  });

  it('returns nothing when no cooked dish has links', () => {
    expect(build('unknown-dish')).toEqual([]);
    expect(build()).toEqual([]);
  });
});

describe('dishesWithoutLinks', () => {
  it('names cooked dishes (and custom dishes) that have no stock links', () => {
    expect(
      dishesWithoutLinks(
        [
          { dishId: 'rice-dish', name: 'Rice' },
          { dishId: 'bhindi', name: 'Bhindi' },
          { dishId: null, name: 'Khichdi' },
        ],
        requirements,
      ),
    ).toEqual(['Bhindi', 'Khichdi']);
  });
});

describe('deductionLineError', () => {
  const kg = units.get('kg')!;
  const g = units.get('g')!;
  const rice = items.get('rice')!;
  it('accepts a valid amount', () => {
    expect(deductionLineError(250, g, rice, kg)).toBeUndefined();
    expect(deductionLineError(2, kg, rice, kg)).toBeUndefined();
  });
  it('requires an amount and refuses zero or too much', () => {
    expect(deductionLineError(null, g, rice, kg)).toMatch(/how much/);
    expect(deductionLineError(0, g, rice, kg)).toMatch(/greater than zero/);
    expect(deductionLineError(2_000_000, g, rice, kg)).toMatch(/too large/);
  });
  it('refuses going below the recorded stock', () => {
    expect(deductionLineError(2.5, kg, rice, kg)).toMatch(/More than the recorded stock/);
  });
  it('refuses a unit without a conversion', () => {
    expect(deductionLineError(1, units.get('piece'), rice, kg)).toMatch(
      /Can't convert piece to kg/,
    );
  });
  it('refuses an amount too small for the stock unit', () => {
    expect(deductionLineError(0.0001, g, rice, kg)).toMatch(/too small/);
  });
  it('refuses archived and not-counted items', () => {
    expect(deductionLineError(1, g, items.get('ghee')!, kg)).toMatch(/archived/);
    expect(deductionLineError(1, g, items.get('saffron')!, g)).toMatch(/Not counted/);
  });
});
