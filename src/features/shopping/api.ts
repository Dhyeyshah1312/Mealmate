import type { IsoDate } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';
import type { Json } from '@/types/database.types';

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

function expectRows<T>(rows: T[]): T[] {
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
  return rows;
}

const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

/** Refreshed by the realtime `shopping` area. */
export const shoppingKeys = {
  all: (householdId: string) => ['shopping', householdId] as const,
};

export interface ShoppingList {
  id: string;
  name: string;
  isDefault: boolean;
  archivedAt: string | null;
}

export type LineSource = 'manual' | 'low_stock' | 'meal_plan';

export interface ShoppingLine {
  id: string;
  listId: string;
  inventoryItemId: string | null;
  customName: string | null;
  quantity: number | null;
  unitId: string | null;
  notes: string | null;
  status: 'pending' | 'purchased';
  source: LineSource;
  requirementFrom: IsoDate | null;
  requirementTo: IsoDate | null;
  addedBy: string | null;
  createdAt: string;
  purchasedBy: string | null;
  purchasedAt: string | null;
  purchasedQuantity: number | null;
  purchasedUnitId: string | null;
}

export interface ShoppingData {
  lists: ShoppingList[];
  lines: ShoppingLine[];
}

/** How many bought lines to show as recent history. */
export const PURCHASED_HISTORY_LIMIT = 30;

const LINE_COLUMNS =
  'id, list_id, inventory_item_id, custom_name, quantity, unit_id, notes, status, source, requirement_from, requirement_to, added_by, created_at, purchased_by, purchased_at, purchased_quantity, purchased_unit_id';

type LineRow = {
  id: string;
  list_id: string;
  inventory_item_id: string | null;
  custom_name: string | null;
  quantity: number | null;
  unit_id: string | null;
  notes: string | null;
  status: string;
  source: string;
  requirement_from: string | null;
  requirement_to: string | null;
  added_by: string | null;
  created_at: string;
  purchased_by: string | null;
  purchased_at: string | null;
  purchased_quantity: number | null;
  purchased_unit_id: string | null;
};

function toLine(r: LineRow): ShoppingLine {
  return {
    id: r.id,
    listId: r.list_id,
    inventoryItemId: r.inventory_item_id,
    customName: r.custom_name,
    quantity: num(r.quantity),
    unitId: r.unit_id,
    notes: r.notes,
    status: r.status as ShoppingLine['status'],
    source: r.source as LineSource,
    requirementFrom: r.requirement_from,
    requirementTo: r.requirement_to,
    addedBy: r.added_by,
    createdAt: r.created_at,
    purchasedBy: r.purchased_by,
    purchasedAt: r.purchased_at,
    purchasedQuantity: num(r.purchased_quantity),
    purchasedUnitId: r.purchased_unit_id,
  };
}

export async function fetchShopping(householdId: string): Promise<ShoppingData> {
  const sb = requireSupabase();
  const [lists, pending, purchased] = await Promise.all([
    sb
      .from('shopping_lists')
      .select('id, name, is_default, archived_at')
      .eq('household_id', householdId),
    sb
      .from('shopping_list_items')
      .select(LINE_COLUMNS)
      .eq('household_id', householdId)
      .eq('status', 'pending')
      .order('created_at'),
    sb
      .from('shopping_list_items')
      .select(LINE_COLUMNS)
      .eq('household_id', householdId)
      .eq('status', 'purchased')
      .order('purchased_at', { ascending: false })
      .limit(PURCHASED_HISTORY_LIMIT),
  ]);
  return {
    lists: check(lists)
      .map((l) => ({
        id: l.id,
        name: l.name,
        isDefault: l.is_default,
        archivedAt: l.archived_at,
      }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)),
    lines: [...check<LineRow[]>(pending), ...check<LineRow[]>(purchased)].map(toLine),
  };
}

export interface NewLine {
  inventory_item_id?: string;
  custom_name?: string;
  quantity?: number | null;
  unit_id?: string | null;
  notes?: string | null;
}

export interface AddResult {
  added: { id: string; name: string }[];
  skipped: { name: string; reason: 'already_on_list' }[];
}

/** Adds lines; anything already waiting on the list is skipped (never duplicated). */
export async function addShoppingItems(
  listId: string,
  items: NewLine[],
  source: LineSource = 'manual',
  range?: { from: IsoDate; to: IsoDate },
): Promise<AddResult> {
  return check(
    await requireSupabase().rpc('add_shopping_items', {
      p_list: listId,
      p_items: items as unknown as Json,
      p_source: source,
      ...(range ? { p_from: range.from, p_to: range.to } : {}),
    }),
  ) as unknown as AddResult;
}

export async function updateShoppingLine(
  lineId: string,
  patch: {
    quantity: number | null;
    unitId: string | null;
    notes: string | null;
    customName?: string;
  },
): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('shopping_list_items')
        .update({
          quantity: patch.quantity,
          unit_id: patch.unitId,
          notes: patch.notes,
          ...(patch.customName !== undefined ? { custom_name: patch.customName } : {}),
        })
        .eq('id', lineId)
        .select('id'),
    ),
  );
}

export async function removeShoppingLine(lineId: string): Promise<void> {
  expectRows(
    check(
      await requireSupabase().from('shopping_list_items').delete().eq('id', lineId).select('id'),
    ),
  );
}

export interface PurchaseInput {
  lineId: string;
  quantity: number | null;
  unitId: string | null;
  /** Custom line: link to an existing stock item… */
  linkItemId?: string | null;
  /** …or create a new stock item from it. */
  newItem?: { name: string; category_id: string; unit_id: string } | null;
  /** Custom line that stays off the stock list (e.g. "Birthday candles"). */
  updateStock: boolean;
  note?: string | null;
}

export interface PurchaseResult {
  line_id: string;
  inventory_item_id: string | null;
  transaction_id: string | null;
  quantity_after: number | null;
}

/**
 * Marks a line bought. When it is (or becomes) a stock item, the stock is increased in the same
 * database transaction and recorded in the item's history as a purchase — all or nothing.
 */
export async function confirmPurchase(input: PurchaseInput): Promise<PurchaseResult> {
  return check(
    await requireSupabase().rpc('confirm_purchase', {
      p_line: input.lineId,
      ...(input.quantity !== null ? { p_quantity: input.quantity } : {}),
      ...(input.unitId ? { p_unit: input.unitId } : {}),
      ...(input.linkItemId ? { p_link_item: input.linkItemId } : {}),
      ...(input.newItem ? { p_new_item: input.newItem as unknown as Json } : {}),
      ...(input.note ? { p_note: input.note } : {}),
      p_update_stock: input.updateStock,
    }),
  ) as unknown as PurchaseResult;
}

export async function createShoppingList(householdId: string, name: string): Promise<string> {
  return check<{ id: string }>(
    await requireSupabase()
      .from('shopping_lists')
      .insert({ household_id: householdId, name })
      .select('id')
      .single(),
  ).id;
}

export async function archiveShoppingList(listId: string): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('shopping_lists')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', listId)
        .select('id'),
    ),
  );
}
