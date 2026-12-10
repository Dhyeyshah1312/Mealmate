/**
 * Compare the ingredients that planned meals need with what is in stock.
 *
 * This is read-only arithmetic over data the household entered: dish → stock-item links with
 * an optional quantity per dish. Nothing here (or anywhere in the planner) changes stock —
 * planned meals never reduce inventory. Quantities are never invented: a link without a
 * quantity is reported as "quantity unknown", a unit that can't be converted is reported as
 * "units don't match", and a Not-counted item is reported as such rather than as missing.
 */
import { round3, toStockUnit, type ItemConversion, type Unit } from './units';

export interface IngredientRequirement {
  dishId: string;
  inventoryItemId: string;
  quantity: number | null;
  unitId: string | null;
}

export interface ComparableItem {
  id: string;
  name: string;
  quantity: number | null;
  stockUnitId: string;
  reorderQuantity: number | null;
  isArchived: boolean;
  conversions: readonly ItemConversion[];
}

/** One occurrence of a dish in a planned meal. */
export interface PlannedDish {
  dishId: string;
  date: string;
  slot: string;
}

export type RequirementState =
  | 'sufficient'
  | 'insufficient'
  | 'missing'
  | 'not_counted'
  | 'unknown_quantity'
  | 'incompatible_units';

export const REQUIREMENT_STATE_INFO: Record<
  RequirementState,
  { label: string; tone: 'sage' | 'amber' | 'danger' | 'neutral' | 'info' | 'plum' }
> = {
  sufficient: { label: 'Enough', tone: 'sage' },
  insufficient: { label: 'Not enough', tone: 'amber' },
  missing: { label: 'Out of stock', tone: 'danger' },
  not_counted: { label: 'Not counted', tone: 'neutral' },
  unknown_quantity: { label: 'Quantity unknown', tone: 'info' },
  incompatible_units: { label: "Units don't match", tone: 'plum' },
};

export interface RequirementLine {
  item: ComparableItem;
  state: RequirementState;
  /** Sum of the known requirements, in the item's stock unit (null if none are known). */
  required: number | null;
  /** How much more is needed (insufficient / missing with a known requirement). */
  shortfall: number | null;
  /** Number of planned dishes that use this item. */
  uses: number;
  dishIds: string[];
  /** Some links had no quantity. */
  hasUnknown: boolean;
  /** Some links used a unit that doesn't convert to the stock unit. */
  hasIncompatible: boolean;
  /** Quantity to pre-fill when adding to the shopping list; null = let the person decide. */
  suggestedQuantity: number | null;
  /** Pre-selected for "add to shopping list". Only items clearly short are pre-selected. */
  preselect: boolean;
}

const STATE_ORDER: RequirementState[] = [
  'missing',
  'insufficient',
  'incompatible_units',
  'unknown_quantity',
  'not_counted',
  'sufficient',
];

export function compareRequirements(
  planned: readonly PlannedDish[],
  requirements: readonly IngredientRequirement[],
  items: readonly ComparableItem[],
  units: readonly Unit[],
): RequirementLine[] {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const unitById = new Map(units.map((u) => [u.id, u]));
  const byDish = new Map<string, IngredientRequirement[]>();
  for (const r of requirements) {
    const list = byDish.get(r.dishId) ?? [];
    list.push(r);
    byDish.set(r.dishId, list);
  }

  interface Acc {
    item: ComparableItem;
    required: number;
    known: number;
    uses: number;
    dishIds: Set<string>;
    hasUnknown: boolean;
    hasIncompatible: boolean;
  }
  const acc = new Map<string, Acc>();

  for (const p of planned) {
    for (const r of byDish.get(p.dishId) ?? []) {
      const item = itemById.get(r.inventoryItemId);
      if (!item || item.isArchived) continue;
      const a = acc.get(item.id) ?? {
        item,
        required: 0,
        known: 0,
        uses: 0,
        dishIds: new Set<string>(),
        hasUnknown: false,
        hasIncompatible: false,
      };
      a.uses += 1;
      a.dishIds.add(p.dishId);
      if (r.quantity === null || r.unitId === null) {
        a.hasUnknown = true;
      } else {
        const from = unitById.get(r.unitId);
        const stock = unitById.get(item.stockUnitId);
        const converted =
          from && stock ? toStockUnit(r.quantity, from, stock, item.conversions) : null;
        if (converted === null) {
          a.hasIncompatible = true;
        } else {
          a.required += converted;
          a.known += 1;
        }
      }
      acc.set(item.id, a);
    }
  }

  const lines: RequirementLine[] = [];
  for (const a of acc.values()) {
    const required = a.known > 0 ? round3(a.required) : null;
    const have = a.item.quantity;
    let state: RequirementState;
    let shortfall: number | null = null;
    if (have === null) {
      state = 'not_counted';
    } else if (have === 0) {
      state = 'missing';
      shortfall = required;
    } else if (a.hasIncompatible) {
      state = 'incompatible_units';
    } else if (a.hasUnknown) {
      // Even if the known part fits, we can't say the whole requirement is covered.
      state = required !== null && required > have ? 'insufficient' : 'unknown_quantity';
      if (state === 'insufficient') shortfall = round3(required! - have);
    } else if (required !== null && required > have) {
      state = 'insufficient';
      shortfall = round3(required - have);
    } else {
      state = 'sufficient';
    }
    const suggestedQuantity =
      shortfall !== null && shortfall > 0 ? shortfall : (a.item.reorderQuantity ?? null);
    lines.push({
      item: a.item,
      state,
      required,
      shortfall,
      uses: a.uses,
      dishIds: [...a.dishIds],
      hasUnknown: a.hasUnknown,
      hasIncompatible: a.hasIncompatible,
      suggestedQuantity: state === 'sufficient' ? null : suggestedQuantity,
      preselect: state === 'missing' || state === 'insufficient',
    });
  }

  return lines.sort(
    (x, y) =>
      STATE_ORDER.indexOf(x.state) - STATE_ORDER.indexOf(y.state) ||
      x.item.name.localeCompare(y.item.name),
  );
}

/** Dishes in planned meals that have dishes (planned / special), any approval state. */
export function plannedDishes(
  plans: readonly {
    plan_date: string;
    slot: string;
    status: string;
    items: readonly { dish_id: string | null }[];
  }[],
): PlannedDish[] {
  const out: PlannedDish[] = [];
  for (const p of plans) {
    if (p.status !== 'planned' && p.status !== 'special') continue;
    for (const i of p.items) {
      if (i.dish_id) out.push({ dishId: i.dish_id, date: p.plan_date, slot: p.slot });
    }
  }
  return out;
}

export interface DraftAwareLine extends RequirementLine {
  /** Some of this item's need comes from draft (unapproved) meals. */
  fromDrafts: boolean;
  /** Need from approved meals only (null when only drafts need it, or unknown). */
  approvedRequired: number | null;
}

/**
 * Approved meals are compared by default. Draft meals are only included when the person asks,
 * and even then a draft's need is never pre-selected or pre-filled for the shopping list:
 * pre-selection and the pre-filled quantity come from the approved meals alone, so draft
 * ingredients reach the list only by an explicit tick or edit.
 */
export function compareWithDrafts(
  approved: readonly PlannedDish[],
  drafts: readonly PlannedDish[],
  includeDrafts: boolean,
  requirements: readonly IngredientRequirement[],
  items: readonly ComparableItem[],
  units: readonly Unit[],
): DraftAwareLine[] {
  const approvedLines = compareRequirements(approved, requirements, items, units);
  const byId = new Map(approvedLines.map((l) => [l.item.id, l]));
  if (!includeDrafts) {
    return approvedLines.map((l) => ({ ...l, fromDrafts: false, approvedRequired: l.required }));
  }
  const draftItems = new Set(
    compareRequirements(drafts, requirements, items, units).map((l) => l.item.id),
  );
  return compareRequirements([...approved, ...drafts], requirements, items, units).map((line) => {
    const fromDrafts = draftItems.has(line.item.id);
    const own = byId.get(line.item.id);
    if (!fromDrafts) return { ...line, fromDrafts, approvedRequired: line.required };
    return {
      ...line,
      fromDrafts,
      approvedRequired: own?.required ?? null,
      preselect: own?.preselect ?? false,
      // Pre-fill only what approved meals need; the draft share is added by the person.
      suggestedQuantity: own?.preselect ? own.suggestedQuantity : null,
    };
  });
}

/** Split plans into approved and draft dish occurrences. */
export function plannedDishesByApproval(
  plans: readonly {
    plan_date: string;
    slot: string;
    status: string;
    approval: string;
    items: readonly { dish_id: string | null }[];
  }[],
): { approved: PlannedDish[]; drafts: PlannedDish[] } {
  return {
    approved: plannedDishes(plans.filter((p) => p.approval !== 'draft')),
    drafts: plannedDishes(plans.filter((p) => p.approval === 'draft')),
  };
}
