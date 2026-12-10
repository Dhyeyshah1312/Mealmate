/**
 * Units and conversions for kitchen stock. Mirrors `public.mm_to_stock_unit` (migration
 * 20261209000500) exactly so that previews in the app agree with what the database records.
 *
 * Only kg↔g and L↔ml convert automatically. Pieces, packets, containers and custom units only
 * convert when the household has entered a conversion for that particular item
 * (e.g. "1 packet of besan = 0.5 kg"). Nothing is ever assumed.
 */

export type UnitDimension = 'mass' | 'volume' | 'count';

export interface Unit {
  id: string;
  householdId: string | null;
  /** System units: kg, g, l, ml, piece, packet, container. Custom units: null. */
  code: string | null;
  name: string;
  dimension: UnitDimension;
  /** Grams per unit (mass) or millilitres per unit (volume); null for count units. */
  toBaseFactor: number | null;
  sortOrder: number;
}

/** "1 <unit> = factor × stock unit" for one item. */
export interface ItemConversion {
  unitId: string;
  factor: number;
}

/** Postgres `round(x, 3)`: half away from zero, done on a decimal string to avoid float drift. */
export function round3(value: number): number {
  const sign = value < 0 ? -1 : 1;
  const scaled = Math.abs(value) * 1000;
  // Nudge by a relative epsilon so 1.0005 (stored as 1.000499…) still rounds up like numeric does.
  return (sign * Math.round(scaled + scaled * Number.EPSILON * 4)) / 1000;
}

export function autoConvertible(a: Unit, b: Unit): boolean {
  return a.toBaseFactor !== null && b.toBaseFactor !== null && a.dimension === b.dimension;
}

/**
 * Convert `quantity` in `from` into the item's stock unit, or null when that isn't possible.
 * Same rules as the database: identical unit → as is; kg/g/L/ml in the same dimension →
 * automatic; otherwise the item's own conversion; otherwise null (no guessing).
 */
export function toStockUnit(
  quantity: number,
  from: Unit,
  stock: Unit,
  conversions: readonly ItemConversion[],
): number | null {
  if (from.id === stock.id) return quantity;
  if (autoConvertible(from, stock)) {
    return round3((quantity * from.toBaseFactor!) / stock.toBaseFactor!);
  }
  const c = conversions.find((x) => x.unitId === from.id);
  return c ? round3(quantity * c.factor) : null;
}

/** Units this item can be measured in: its stock unit, automatic pairs, and its conversions. */
export function usableUnits(
  stock: Unit,
  conversions: readonly ItemConversion[],
  all: readonly Unit[],
): Unit[] {
  return all.filter(
    (u) =>
      u.id === stock.id || autoConvertible(u, stock) || conversions.some((c) => c.unitId === u.id),
  );
}

const quantityFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

export function formatQuantity(quantity: number): string {
  return quantityFormat.format(quantity);
}

const COUNT_LABELS: Record<string, [string, string]> = {
  piece: ['piece', 'pieces'],
  packet: ['packet', 'packets'],
  container: ['container', 'containers'],
};

/** "kg", "L", "1 piece" / "3 pieces"; custom unit names are shown as entered. */
export function unitLabel(unit: Pick<Unit, 'code' | 'name'>, quantity?: number): string {
  const count = unit.code ? COUNT_LABELS[unit.code] : undefined;
  if (count) return quantity === 1 ? count[0] : count[1];
  return unit.name;
}

/** "1.5 kg", "250 g", "3 packets", "2 Bunch". */
export function formatAmount(quantity: number, unit: Pick<Unit, 'code' | 'name'>): string {
  return `${formatQuantity(quantity)} ${unitLabel(unit, quantity)}`;
}

/** Parse a user-typed amount ("1.5", "1,5", " 2 "). Returns null for anything else. */
export function parseQuantity(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** Same limits as the database: 0 < q ≤ 1,000,000 (adjust also allows 0). */
export function quantityError(
  quantity: number | null,
  { allowZero = false }: { allowZero?: boolean } = {},
): string | undefined {
  if (quantity === null) return 'Enter a number, e.g. 1.5';
  if (quantity > 1_000_000) return 'That amount is too large';
  if (quantity < 0 || (!allowZero && quantity === 0)) return 'Enter a quantity greater than zero';
  return undefined;
}
