import { describe, expect, it } from 'vitest';
import {
  compareRequirements,
  compareWithDrafts,
  plannedDishes,
  plannedDishesByApproval,
  type ComparableItem,
} from './requirements';
import { lowStockSuggestions } from './shopping';
import {
  countStatuses,
  daysBetween,
  expiryState,
  expiryText,
  isLowOrOut,
  itemStatus,
  stockLevel,
} from './status';
import {
  autoConvertible,
  formatAmount,
  parseQuantity,
  quantityError,
  round3,
  toStockUnit,
  unitLabel,
  usableUnits,
  type Unit,
} from './units';

const u = (code: string, name: string, dimension: Unit['dimension'], f: number | null): Unit => ({
  id: code,
  householdId: null,
  code,
  name,
  dimension,
  toBaseFactor: f,
  sortOrder: 0,
});
const kg = u('kg', 'kg', 'mass', 1000);
const g = u('g', 'g', 'mass', 1);
const l = u('l', 'L', 'volume', 1000);
const ml = u('ml', 'ml', 'volume', 1);
const piece = u('piece', 'Pieces', 'count', null);
const packet = u('packet', 'Packets', 'count', null);
const bunch: Unit = { ...u('bunch', 'Bunch', 'count', null), code: null, householdId: 'h' };
const ALL = [kg, g, l, ml, piece, packet, bunch];

describe('unit conversion (mirrors mm_to_stock_unit)', () => {
  it('converts kg↔g and L↔ml automatically', () => {
    expect(toStockUnit(500, g, kg, [])).toBe(0.5);
    expect(toStockUnit(1.25, kg, g, [])).toBe(1250);
    expect(toStockUnit(250, ml, l, [])).toBe(0.25);
    expect(toStockUnit(2, l, ml, [])).toBe(2000);
    expect(toStockUnit(3, kg, kg, [])).toBe(3);
  });

  it('never converts across dimensions or count units without a conversion', () => {
    expect(toStockUnit(1, l, kg, [])).toBeNull();
    expect(toStockUnit(1, ml, g, [])).toBeNull();
    expect(toStockUnit(2, packet, kg, [])).toBeNull();
    expect(toStockUnit(1, piece, packet, [])).toBeNull();
    expect(toStockUnit(1, bunch, kg, [])).toBeNull();
    expect(autoConvertible(piece, packet)).toBe(false);
  });

  it('uses the item conversion the household entered', () => {
    const conv = [{ unitId: 'packet', factor: 0.5 }];
    expect(toStockUnit(3, packet, kg, conv)).toBe(1.5);
    // Only for that unit.
    expect(toStockUnit(3, piece, kg, conv)).toBeNull();
  });

  it('rounds to 3 decimals like Postgres numeric (half away from zero)', () => {
    expect(round3(1.0005)).toBe(1.001);
    expect(round3(0.0004)).toBe(0);
    expect(round3(2.3456)).toBe(2.346);
    expect(round3(-1.0005)).toBe(-1.001);
    expect(toStockUnit(1, g, kg, [])).toBe(0.001);
    expect(toStockUnit(0.4, g, kg, [])).toBe(0);
  });

  it('lists usable units: the stock unit, automatic pairs and conversions', () => {
    expect(usableUnits(kg, [], ALL).map((x) => x.id)).toEqual(['kg', 'g']);
    expect(usableUnits(kg, [{ unitId: 'packet', factor: 1 }], ALL).map((x) => x.id)).toEqual([
      'kg',
      'g',
      'packet',
    ]);
    expect(usableUnits(piece, [], ALL).map((x) => x.id)).toEqual(['piece']);
  });

  it('formats amounts and units for people', () => {
    expect(formatAmount(1.5, kg)).toBe('1.5 kg');
    expect(formatAmount(1, piece)).toBe('1 piece');
    expect(formatAmount(3, packet)).toBe('3 packets');
    expect(formatAmount(2, bunch)).toBe('2 Bunch');
    expect(formatAmount(1250, g)).toBe('1,250 g');
    expect(formatAmount(0.125, l)).toBe('0.125 L');
    expect(unitLabel(piece)).toBe('pieces');
  });

  it('parses and validates typed quantities', () => {
    expect(parseQuantity(' 1.5 ')).toBe(1.5);
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity('.5')).toBe(0.5);
    for (const bad of ['', 'abc', '-1', '1e3', '1.2.3', '½']) expect(parseQuantity(bad)).toBeNull();
    expect(quantityError(null)).toMatch(/Enter a number/);
    expect(quantityError(0)).toMatch(/greater than zero/);
    expect(quantityError(0, { allowZero: true })).toBeUndefined();
    expect(quantityError(1_000_001)).toMatch(/too large/);
    expect(quantityError(2)).toBeUndefined();
  });
});

describe('stock status', () => {
  const today = '2026-12-09';
  const base = { quantity: 2, minThreshold: 1, expiryDate: null, expiryWarningDays: null };

  it('Not counted is never Out; 0 is Out; at or below the minimum is Low', () => {
    expect(stockLevel(null, 1)).toBe('not_counted');
    expect(stockLevel(null, null)).toBe('not_counted');
    expect(stockLevel(0, null)).toBe('out');
    expect(stockLevel(0, 1)).toBe('out');
    expect(stockLevel(1, 1)).toBe('low');
    expect(stockLevel(0.5, 1)).toBe('low');
    expect(stockLevel(1.001, 1)).toBe('in_stock');
    expect(stockLevel(5, null)).toBe('in_stock');
    expect(isLowOrOut(null, 5)).toBe(false);
    expect(isLowOrOut(0, null)).toBe(true);
  });

  it('expiry: no date is never expiring; warning period counts whole days', () => {
    expect(expiryState(null, today, 7)).toBe('none');
    expect(expiryState('2026-12-08', today, 7)).toBe('expired');
    expect(expiryState('2026-12-09', today, 7)).toBe('expiring');
    expect(expiryState('2026-12-16', today, 7)).toBe('expiring');
    expect(expiryState('2026-12-17', today, 7)).toBe('fresh');
    expect(expiryState('2026-12-10', today, 0)).toBe('fresh');
    expect(expiryState('2026-12-09', today, 0)).toBe('expiring');
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    // Across the March DST change in other zones: still whole days (dates are zone-free).
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
  });

  it('an item can be Low and Expiring at once; the primary badge follows a fixed priority', () => {
    const s = itemStatus({ ...base, quantity: 1, expiryDate: '2026-12-10' }, today);
    expect(s.flags).toEqual(['expiring', 'low']);
    expect(s.primary).toBe('expiring');
    expect(s.daysLeft).toBe(1);
    expect(itemStatus({ ...base, quantity: 0, expiryDate: '2026-12-01' }, today).primary).toBe(
      'out',
    );
    expect(itemStatus({ ...base, quantity: null, expiryDate: '2026-12-01' }, today).flags).toEqual([
      'not_counted',
      'expired',
    ]);
    expect(itemStatus(base, today).flags).toEqual(['in_stock']);
  });

  it("the item's own warning period overrides the household default", () => {
    const item = { ...base, expiryDate: '2026-12-12', expiryWarningDays: 2 };
    expect(itemStatus(item, today, 7).expiry).toBe('fresh');
    expect(itemStatus({ ...item, expiryWarningDays: null }, today, 7).expiry).toBe('expiring');
    expect(itemStatus({ ...item, expiryWarningDays: null }, today, 1).expiry).toBe('fresh');
  });

  it('counts every status that applies', () => {
    const counts = countStatuses(
      [
        { ...base, quantity: null },
        { ...base, quantity: 0 },
        { ...base, quantity: 1, expiryDate: '2026-12-10' },
        { ...base, quantity: 5, expiryDate: '2026-12-01' },
        base,
      ],
      today,
    );
    expect(counts).toEqual({
      total: 5,
      not_counted: 1,
      out: 1,
      low: 1,
      expiring: 1,
      expired: 1,
      in_stock: 2,
    });
  });

  it('describes expiry in words', () => {
    expect(expiryText(0)).toBe('Expires today');
    expect(expiryText(1)).toBe('Expires tomorrow');
    expect(expiryText(5)).toBe('Expires in 5 days');
    expect(expiryText(-1)).toBe('Expired yesterday');
    expect(expiryText(-3)).toBe('Expired 3 days ago');
  });
});

describe('low-stock suggestions', () => {
  const item = (
    id: string,
    quantity: number | null,
    min: number | null,
    reorder: number | null,
  ) => ({
    id,
    name: id,
    quantity,
    minThreshold: min,
    reorderQuantity: reorder,
    stockUnitId: 'kg',
    isArchived: false,
  });

  it('suggests counted low/out items with their usual amount; never Not counted; no duplicates', () => {
    const items = [
      item('Rice', 0.5, 1, 5),
      item('Atta', 0, null, null),
      item('Tea', null, 1, 1),
      item('Sugar', 3, 1, 2),
      item('Ghee', 0.2, 0.5, 1),
      { ...item('Old', 0, 1, 1), isArchived: true },
    ];
    expect(
      lowStockSuggestions(items, new Set(['Ghee'])).map((s) => [s.item.id, s.quantity]),
    ).toEqual([
      ['Atta', null],
      ['Rice', 5],
    ]);
  });
});

describe('planned meals vs stock (never changes stock, never invents quantities)', () => {
  const units = [kg, g, l, ml, piece, packet];
  const items: ComparableItem[] = [
    {
      id: 'toor',
      name: 'Toor Dal',
      quantity: 0.5,
      stockUnitId: 'kg',
      reorderQuantity: 1,
      isArchived: false,
      conversions: [],
    },
    {
      id: 'hing',
      name: 'Hing',
      quantity: 50,
      stockUnitId: 'g',
      reorderQuantity: null,
      isArchived: false,
      conversions: [],
    },
    {
      id: 'oil',
      name: 'Cooking Oil',
      quantity: 0,
      stockUnitId: 'l',
      reorderQuantity: 1,
      isArchived: false,
      conversions: [],
    },
    {
      id: 'jam',
      name: 'Jamrukh',
      quantity: null,
      stockUnitId: 'kg',
      reorderQuantity: null,
      isArchived: false,
      conversions: [],
    },
    {
      id: 'besan',
      name: 'Besan',
      quantity: 2,
      stockUnitId: 'kg',
      reorderQuantity: null,
      isArchived: false,
      conversions: [],
    },
  ];
  const reqs = [
    { dishId: 'dal', inventoryItemId: 'toor', quantity: 200, unitId: 'g' },
    { dishId: 'dal', inventoryItemId: 'hing', quantity: null, unitId: null },
    { dishId: 'dal', inventoryItemId: 'oil', quantity: 20, unitId: 'ml' },
    { dishId: 'jamsabzi', inventoryItemId: 'jam', quantity: null, unitId: null },
    { dishId: 'kadhi', inventoryItemId: 'besan', quantity: 2, unitId: 'packet' },
    { dishId: 'kadhi', inventoryItemId: 'toor', quantity: 50, unitId: 'g' },
  ];

  it('sums per item across meals and classifies each line', () => {
    const planned = [
      { dishId: 'dal', date: '2026-12-10', slot: 'lunch' },
      { dishId: 'dal', date: '2026-12-11', slot: 'dinner' },
      { dishId: 'jamsabzi', date: '2026-12-10', slot: 'lunch' },
      { dishId: 'kadhi', date: '2026-12-11', slot: 'lunch' },
      { dishId: 'nolinks', date: '2026-12-11', slot: 'lunch' },
    ];
    const lines = compareRequirements(planned, reqs, items, units);
    const by = Object.fromEntries(lines.map((x) => [x.item.id, x]));
    // 200 g × 2 + 50 g = 0.45 kg needed, 0.5 kg in stock.
    expect(by.toor).toMatchObject({
      state: 'sufficient',
      required: 0.45,
      uses: 3,
      preselect: false,
    });
    expect(by.hing).toMatchObject({ state: 'unknown_quantity', required: null, hasUnknown: true });
    expect(by.oil).toMatchObject({
      state: 'missing',
      required: 0.04,
      shortfall: 0.04,
      preselect: true,
    });
    expect(by.oil!.suggestedQuantity).toBe(0.04);
    expect(by.jam).toMatchObject({
      state: 'not_counted',
      preselect: false,
      suggestedQuantity: null,
    });
    expect(by.besan).toMatchObject({ state: 'incompatible_units', hasIncompatible: true });
    expect(lines.map((x) => x.state)).toEqual([
      'missing',
      'incompatible_units',
      'unknown_quantity',
      'not_counted',
      'sufficient',
    ]);
  });

  it('reports a shortfall when more is needed than recorded', () => {
    const planned = ['a', 'b', 'c'].map((d) => ({ dishId: 'dal', date: d, slot: 'lunch' }));
    const toor = compareRequirements(planned, reqs, items, units).find(
      (x) => x.item.id === 'toor',
    )!;
    expect(toor).toMatchObject({
      state: 'insufficient',
      required: 0.6,
      shortfall: 0.1,
      preselect: true,
    });
    expect(toor.suggestedQuantity).toBe(0.1);
  });

  it('uses item conversions when the household entered them', () => {
    const withConv = items.map((i) =>
      i.id === 'besan' ? { ...i, conversions: [{ unitId: 'packet', factor: 0.5 }] } : i,
    );
    const besan = compareRequirements(
      [{ dishId: 'kadhi', date: 'x', slot: 'lunch' }],
      reqs,
      withConv,
      units,
    ).find((x) => x.item.id === 'besan')!;
    expect(besan).toMatchObject({ state: 'sufficient', required: 1 });
  });

  it('only planned and special meals with dishes count', () => {
    expect(
      plannedDishes([
        {
          plan_date: 'd1',
          slot: 'lunch',
          status: 'planned',
          items: [{ dish_id: 'a' }, { dish_id: null }],
        },
        { plan_date: 'd1', slot: 'dinner', status: 'special', items: [{ dish_id: 'b' }] },
        { plan_date: 'd2', slot: 'lunch', status: 'outside_food', items: [{ dish_id: 'c' }] },
        { plan_date: 'd2', slot: 'dinner', status: 'fasting', items: [] },
      ]),
    ).toEqual([
      { dishId: 'a', date: 'd1', slot: 'lunch' },
      { dishId: 'b', date: 'd1', slot: 'dinner' },
    ]);
  });

  it('ignores archived items and dishes without links', () => {
    const archived = items.map((i) => ({ ...i, isArchived: true }));
    expect(
      compareRequirements([{ dishId: 'dal', date: 'x', slot: 'l' }], reqs, archived, units),
    ).toEqual([]);
    expect(
      compareRequirements([{ dishId: 'none', date: 'x', slot: 'l' }], reqs, items, units),
    ).toEqual([]);
  });

  describe('draft meals', () => {
    const approved = [{ dishId: 'dal', date: 'd1', slot: 'lunch' }];
    const drafts = [
      { dishId: 'dal', date: 'd2', slot: 'lunch' },
      { dishId: 'dal', date: 'd3', slot: 'lunch' },
      { dishId: 'jamsabzi', date: 'd2', slot: 'lunch' },
    ];

    it('are left out unless the person includes them', () => {
      const lines = compareWithDrafts(approved, drafts, false, reqs, items, units);
      expect(lines.map((l) => l.item.id)).not.toContain('jam');
      const toor = lines.find((l) => l.item.id === 'toor')!;
      expect(toor).toMatchObject({ state: 'sufficient', required: 0.2, fromDrafts: false });
    });

    it('when included, never pre-select or pre-fill what only drafts need', () => {
      const lines = compareWithDrafts(approved, drafts, true, reqs, items, units);
      const toor = lines.find((l) => l.item.id === 'toor')!;
      // 3 × 200 g = 0.6 kg needed vs 0.5 kg: short only because of the drafts.
      expect(toor).toMatchObject({
        state: 'insufficient',
        required: 0.6,
        approvedRequired: 0.2,
        fromDrafts: true,
        preselect: false,
        suggestedQuantity: null,
      });
      expect(lines.find((l) => l.item.id === 'jam')).toMatchObject({
        fromDrafts: true,
        approvedRequired: null,
        preselect: false,
      });
    });

    it('keeps the approved pre-selection and quantity when drafts add to it', () => {
      // Oil is out of stock: approved meals already need 20 ml.
      const lines = compareWithDrafts(approved, drafts, true, reqs, items, units);
      expect(lines.find((l) => l.item.id === 'oil')).toMatchObject({
        state: 'missing',
        required: 0.06,
        approvedRequired: 0.02,
        fromDrafts: true,
        preselect: true,
        suggestedQuantity: 0.02,
      });
    });

    it('splits plans by approval', () => {
      const plan = (approval: string, dish: string) => ({
        plan_date: 'd',
        slot: 'lunch',
        status: 'planned',
        approval,
        items: [{ dish_id: dish }],
      });
      expect(plannedDishesByApproval([plan('approved', 'a'), plan('draft', 'b')])).toEqual({
        approved: [{ dishId: 'a', date: 'd', slot: 'lunch' }],
        drafts: [{ dishId: 'b', date: 'd', slot: 'lunch' }],
      });
    });
  });
});
