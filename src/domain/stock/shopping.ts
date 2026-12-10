import { isLowOrOut } from './status';

export interface SuggestableItem {
  id: string;
  name: string;
  quantity: number | null;
  minThreshold: number | null;
  reorderQuantity: number | null;
  stockUnitId: string;
  isArchived: boolean;
}

export interface LowStockSuggestion<T extends SuggestableItem = SuggestableItem> {
  item: T;
  /** The item's reorder quantity in its stock unit, or null when the household hasn't set one. */
  quantity: number | null;
}

/**
 * Low-stock shopping suggestions: counted items that are Low or Out (same rule as the database),
 * not archived, and not already waiting on the list. Not-counted items are never suggested.
 * Suggestions are only a starting point: the person reviews and edits them before anything is
 * added, and nothing is ever bought automatically.
 */
export function lowStockSuggestions<T extends SuggestableItem>(
  items: readonly T[],
  pendingItemIds: ReadonlySet<string>,
): LowStockSuggestion<T>[] {
  return items
    .filter(
      (i) => !i.isArchived && !pendingItemIds.has(i.id) && isLowOrOut(i.quantity, i.minThreshold),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((item) => ({ item, quantity: item.reorderQuantity }));
}
