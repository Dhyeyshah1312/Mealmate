/**
 * Optional stock deduction after a meal is confirmed as cooked (M9).
 *
 * The list is built ONLY from the dishes a cooking-history record says were actually cooked,
 * using each dish's stock-item links (dish_ingredient_requirements). Quantities are pre-filled
 * only when every link for that item has a configured quantity that converts to the item's stock
 * unit; anything else is flagged and left unticked with no amount, so nothing is ever guessed.
 * The person can tick, untick and edit every line; the database checks it all again.
 */
import { round3, toStockUnit, type ItemConversion, type Unit } from './units';

export type DeductionFlag =
  /** Configured quantity converted cleanly; ticked by default. */
  | 'ok'
  /** At least one linked dish has no quantity configured: the person must enter it. */
  | 'unknown_quantity'
  /** The configured unit can't be converted to the item's stock unit. */
  | 'no_conversion'
  /** The item has never been counted, so there is nothing to consume from. */
  | 'not_counted'
  /** Archived items can't change stock. */
  | 'archived';

/** Flags that make a line impossible to deduct in this sheet. */
export const BLOCKING_FLAGS: ReadonlySet<DeductionFlag> = new Set(['not_counted', 'archived']);

export const FLAG_TEXT: Record<Exclude<DeductionFlag, 'ok'>, string> = {
  unknown_quantity:
    'Quantity not set for this dish. Enter how much was used, or leave it unticked.',
  no_conversion:
    "The configured unit can't be converted to this item's stock unit. Choose another unit.",
  not_counted: 'Not counted yet. Adjust the stock first to deduct from it.',
  archived: 'This item is archived.',
};

export interface CookedDish {
  id: string;
  name: string;
}

export interface DeductionRequirement {
  dishId: string;
  inventoryItemId: string;
  quantity: number | null;
  unitId: string | null;
}

export interface DeductionStockItem {
  id: string;
  name: string;
  quantity: number | null;
  stockUnitId: string;
  isArchived: boolean;
  conversions: readonly ItemConversion[];
}

export interface DeductionLine {
  itemId: string;
  itemName: string;
  /** Cooked dishes that use this item. */
  dishNames: string[];
  flag: DeductionFlag;
  /** Pre-filled amount, or null when unknown (never guessed). */
  quantity: number | null;
  /** Pre-selected unit: the configured one, or the stock unit when unknown. */
  unitId: string;
  /** Ticked by default only when the amount is known and convertible. */
  checked: boolean;
}

export interface DeductionInput {
  cookedDishes: readonly CookedDish[];
  requirements: readonly DeductionRequirement[];
  items: ReadonlyMap<string, DeductionStockItem>;
  units: ReadonlyMap<string, Unit>;
}

/** One line per stock item linked to a dish that was actually cooked, sorted by name. */
export function buildDeductionLines({
  cookedDishes,
  requirements,
  items,
  units,
}: DeductionInput): DeductionLine[] {
  const dishName = new Map(cookedDishes.map((d) => [d.id, d.name]));
  const byItem = new Map<string, DeductionRequirement[]>();
  for (const r of requirements) {
    if (!dishName.has(r.dishId)) continue;
    const list = byItem.get(r.inventoryItemId) ?? [];
    list.push(r);
    byItem.set(r.inventoryItemId, list);
  }

  const lines: DeductionLine[] = [];
  for (const [itemId, reqs] of byItem) {
    const item = items.get(itemId);
    const stock = item ? units.get(item.stockUnitId) : undefined;
    if (!item || !stock) continue;
    const base = {
      itemId,
      itemName: item.name,
      dishNames: [...new Set(reqs.map((r) => dishName.get(r.dishId)!))].sort((a, b) =>
        a.localeCompare(b),
      ),
    };
    const unknown = (flag: DeductionFlag): DeductionLine => ({
      ...base,
      flag,
      quantity: null,
      unitId: stock.id,
      checked: false,
    });

    if (item.isArchived) {
      lines.push(unknown('archived'));
      continue;
    }
    if (item.quantity === null) {
      lines.push(unknown('not_counted'));
      continue;
    }
    if (reqs.some((r) => r.quantity === null || r.unitId === null)) {
      lines.push(unknown('unknown_quantity'));
      continue;
    }

    const unitIds = new Set(reqs.map((r) => r.unitId!));
    if (unitIds.size === 1) {
      // One configured unit: keep it (e.g. "250 g" rather than "0.25 kg").
      const unitId = reqs[0]!.unitId!;
      const quantity = round3(reqs.reduce((s, r) => s + r.quantity!, 0));
      const from = units.get(unitId);
      const convertible = from ? toStockUnit(quantity, from, stock, item.conversions) : null;
      lines.push({
        ...base,
        flag: convertible === null ? 'no_conversion' : 'ok',
        quantity,
        unitId,
        checked: convertible !== null,
      });
      continue;
    }

    // Several units: add them up in the stock unit, if every one converts.
    let total = 0;
    let ok = true;
    for (const r of reqs) {
      const from = units.get(r.unitId!);
      const q = from ? toStockUnit(r.quantity!, from, stock, item.conversions) : null;
      if (q === null) {
        ok = false;
        break;
      }
      total += q;
    }
    lines.push(
      ok
        ? { ...base, flag: 'ok', quantity: round3(total), unitId: stock.id, checked: true }
        : unknown('no_conversion'),
    );
  }
  return lines.sort((a, b) => a.itemName.localeCompare(b.itemName));
}

/** Cooked dishes (by name) that have no stock-item links, including custom dishes. */
export function dishesWithoutLinks(
  cooked: readonly { dishId: string | null; name: string }[],
  requirements: readonly DeductionRequirement[],
): string[] {
  const linked = new Set(requirements.map((r) => r.dishId));
  return cooked.filter((d) => d.dishId === null || !linked.has(d.dishId)).map((d) => d.name);
}

/**
 * Why a ticked line can't be deducted as entered, or undefined when it can. Mirrors the
 * database: positive amount ≤ 1,000,000, a convertible unit, and no stock below zero.
 */
export function deductionLineError(
  quantity: number | null,
  unit: Unit | undefined,
  item: DeductionStockItem,
  stockUnit: Unit,
): string | undefined {
  if (item.isArchived) return FLAG_TEXT.archived;
  if (item.quantity === null) return FLAG_TEXT.not_counted;
  if (quantity === null) return 'Enter how much was used';
  if (quantity <= 0) return 'Enter a quantity greater than zero';
  if (quantity > 1_000_000) return 'That amount is too large';
  if (!unit) return 'Choose a unit';
  const inStock = toStockUnit(quantity, unit, stockUnit, item.conversions);
  if (inStock === null) return `Can't convert ${unit.name} to ${stockUnit.name}`;
  if (inStock === 0) return `That quantity is too small to record in ${stockUnit.name}`;
  if (inStock > item.quantity) return 'More than the recorded stock';
  return undefined;
}

export interface DeductionPayloadLine {
  inventory_item_id: string;
  quantity: number;
  unit_id: string;
}
