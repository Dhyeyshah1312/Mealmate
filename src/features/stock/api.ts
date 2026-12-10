import type { ItemConversion, Unit, UnitDimension } from '@/domain/stock/units';
import type { IsoDate } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

/** RLS turns unauthorised updates into "0 rows"; surface that as a permission error. */
function expectRows<T>(rows: T[]): T[] {
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
  return rows;
}

const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

/**
 * Everything under ['stock', householdId] is refreshed by the realtime `stock` area, so an
 * item's history (a sub-key) refreshes too.
 */
export const stockKeys = {
  all: (householdId: string) => ['stock', householdId] as const,
  history: (householdId: string, itemId: string) =>
    ['stock', householdId, 'history', itemId] as const,
  canManage: (householdId: string) => ['stock-can-manage', householdId] as const,
};

export interface StockCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface StorageLocation {
  id: string;
  name: string;
  sortOrder: number;
}

export interface StockItem {
  id: string;
  categoryId: string;
  name: string;
  /** null = Not counted. */
  quantity: number | null;
  stockUnitId: string;
  minThreshold: number | null;
  reorderQuantity: number | null;
  expiryDate: IsoDate | null;
  expiryWarningDays: number | null;
  storageLocationId: string | null;
  notes: string | null;
  isArchived: boolean;
  lastCountedAt: string | null;
  quantityUpdatedAt: string | null;
  conversions: ItemConversion[];
}

export interface StockData {
  units: Unit[];
  categories: StockCategory[];
  locations: StorageLocation[];
  items: StockItem[];
}

export async function fetchStock(householdId: string): Promise<StockData> {
  const sb = requireSupabase();
  const [units, categories, locations, items, conversions] = await Promise.all([
    // RLS returns the system units plus this household's own.
    sb.from('units').select('id, household_id, code, name, dimension, to_base_factor, sort_order'),
    sb.from('inventory_categories').select('id, name, sort_order').eq('household_id', householdId),
    sb.from('storage_locations').select('id, name, sort_order').eq('household_id', householdId),
    sb
      .from('inventory_items')
      .select(
        'id, category_id, name, quantity, stock_unit_id, min_threshold, reorder_quantity, expiry_date, expiry_warning_days, storage_location_id, notes, is_archived, last_counted_at, quantity_updated_at',
      )
      .eq('household_id', householdId),
    sb
      .from('item_unit_conversions')
      .select('inventory_item_id, unit_id, factor_to_stock_unit')
      .eq('household_id', householdId),
  ]);

  const byItem = new Map<string, ItemConversion[]>();
  for (const c of check(conversions)) {
    const list = byItem.get(c.inventory_item_id) ?? [];
    list.push({ unitId: c.unit_id, factor: Number(c.factor_to_stock_unit) });
    byItem.set(c.inventory_item_id, list);
  }

  return {
    units: check(units)
      .filter((u) => u.household_id === null || u.household_id === householdId)
      .map((u) => ({
        id: u.id,
        householdId: u.household_id,
        code: u.code,
        name: u.name,
        dimension: u.dimension as UnitDimension,
        toBaseFactor: num(u.to_base_factor),
        sortOrder: u.sort_order,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    categories: check(categories)
      .map((c) => ({ id: c.id, name: c.name, sortOrder: c.sort_order }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    locations: check(locations)
      .map((l) => ({ id: l.id, name: l.name, sortOrder: l.sort_order }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    items: check(items)
      .map((i) => ({
        id: i.id,
        categoryId: i.category_id,
        name: i.name,
        quantity: num(i.quantity),
        stockUnitId: i.stock_unit_id,
        minThreshold: num(i.min_threshold),
        reorderQuantity: num(i.reorder_quantity),
        expiryDate: i.expiry_date,
        expiryWarningDays: i.expiry_warning_days,
        storageLocationId: i.storage_location_id,
        notes: i.notes,
        isArchived: i.is_archived,
        lastCountedAt: i.last_counted_at,
        quantityUpdatedAt: i.quantity_updated_at,
        conversions: byItem.get(i.id) ?? [],
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function fetchCanManageStock(householdId: string): Promise<boolean> {
  return check<boolean>(await requireSupabase().rpc('can_manage_stock', { hid: householdId }));
}

export type StockOperation = 'add' | 'consume' | 'adjust';

export interface StockChangeResult {
  quantity_before: number | null;
  quantity_after: number;
}

/** The only way the app changes a quantity: a locked, validated, ledgered database operation. */
export async function recordStockTransaction(input: {
  itemId: string;
  type: StockOperation;
  quantity: number;
  unitId: string;
  note?: string | null;
  expiryDate?: IsoDate | null;
}): Promise<StockChangeResult> {
  const r = check(
    await requireSupabase().rpc('record_stock_transaction', {
      p_item: input.itemId,
      p_type: input.type,
      p_quantity: input.quantity,
      p_unit: input.unitId,
      ...(input.note ? { p_note: input.note } : {}),
      ...(input.expiryDate ? { p_expiry_date: input.expiryDate } : {}),
    }),
  ) as { quantity_before: number | string | null; quantity_after: number | string };
  return { quantity_before: num(r.quantity_before), quantity_after: Number(r.quantity_after) };
}

export async function changeStockUnit(
  itemId: string,
  unitId: string,
  newQuantity?: number,
): Promise<void> {
  check(
    await requireSupabase().rpc('change_stock_unit', {
      p_item: itemId,
      p_unit: unitId,
      ...(newQuantity !== undefined ? { p_new_quantity: newQuantity } : {}),
    }),
  );
}

export interface ItemDetailsInput {
  name: string;
  categoryId: string;
  minThreshold: number | null;
  reorderQuantity: number | null;
  expiryDate: IsoDate | null;
  expiryWarningDays: number | null;
  storageLocationId: string | null;
  notes: string | null;
}

function detailsRow(input: ItemDetailsInput) {
  return {
    name: input.name,
    category_id: input.categoryId,
    min_threshold: input.minThreshold,
    reorder_quantity: input.reorderQuantity,
    expiry_date: input.expiryDate,
    expiry_warning_days: input.expiryWarningDays,
    storage_location_id: input.storageLocationId,
    notes: input.notes,
  };
}

/** New items start Not counted; their first amount is recorded with Adjust or Add. */
export async function createStockItem(
  householdId: string,
  input: ItemDetailsInput & { stockUnitId: string },
): Promise<string> {
  const row = check<{ id: string }>(
    await requireSupabase()
      .from('inventory_items')
      .insert({ household_id: householdId, stock_unit_id: input.stockUnitId, ...detailsRow(input) })
      .select('id')
      .single(),
  );
  return row.id;
}

export async function updateStockItem(itemId: string, input: ItemDetailsInput): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('inventory_items')
        .update(detailsRow(input))
        .eq('id', itemId)
        .select('id'),
    ),
  );
}

export async function setStockItemArchived(itemId: string, archived: boolean): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('inventory_items')
        .update({ is_archived: archived })
        .eq('id', itemId)
        .select('id'),
    ),
  );
}

export async function createStockCategory(
  householdId: string,
  name: string,
  sortOrder: number,
): Promise<string> {
  return check<{ id: string }>(
    await requireSupabase()
      .from('inventory_categories')
      .insert({ household_id: householdId, name, sort_order: sortOrder })
      .select('id')
      .single(),
  ).id;
}

export async function createCustomUnit(householdId: string, name: string): Promise<string> {
  return check<{ id: string }>(
    await requireSupabase()
      .from('units')
      .insert({ household_id: householdId, name })
      .select('id')
      .single(),
  ).id;
}

export async function saveConversion(
  householdId: string,
  itemId: string,
  unitId: string,
  factor: number,
): Promise<void> {
  // Only the factor is updatable (an upsert would also try to set the key columns), so update
  // first and insert when there was nothing to update.
  const sb = requireSupabase();
  const updated = check(
    await sb
      .from('item_unit_conversions')
      .update({ factor_to_stock_unit: factor })
      .eq('inventory_item_id', itemId)
      .eq('unit_id', unitId)
      .select('id'),
  );
  if (updated.length > 0) return;
  check(
    await sb.from('item_unit_conversions').insert({
      household_id: householdId,
      inventory_item_id: itemId,
      unit_id: unitId,
      factor_to_stock_unit: factor,
    }),
  );
}

export async function deleteConversion(itemId: string, unitId: string): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('item_unit_conversions')
        .delete()
        .eq('inventory_item_id', itemId)
        .eq('unit_id', unitId)
        .select('id'),
    ),
  );
}

export interface StockTransaction {
  id: string;
  type: StockOperation;
  reason: 'manual' | 'purchase' | 'unit_change' | 'cooking';
  quantityEntered: number | null;
  unitEnteredId: string | null;
  quantityDelta: number;
  quantityBefore: number | null;
  quantityAfter: number;
  stockUnitId: string;
  expiryDateSet: IsoDate | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
}

export async function fetchItemHistory(itemId: string, limit = 30): Promise<StockTransaction[]> {
  const rows = check(
    await requireSupabase()
      .from('stock_transactions')
      .select(
        'id, type, reason, quantity_entered, unit_entered_id, quantity_delta, quantity_before, quantity_after, stock_unit_id, expiry_date_set, note, created_by, created_at',
      )
      .eq('inventory_item_id', itemId)
      .order('created_at', { ascending: false })
      .limit(limit),
  );
  return rows.map((r) => ({
    id: r.id,
    type: r.type as StockOperation,
    reason: r.reason as StockTransaction['reason'],
    quantityEntered: num(r.quantity_entered),
    unitEnteredId: r.unit_entered_id,
    quantityDelta: Number(r.quantity_delta),
    quantityBefore: num(r.quantity_before),
    quantityAfter: Number(r.quantity_after),
    stockUnitId: r.stock_unit_id,
    expiryDateSet: r.expiry_date_set,
    note: r.note,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));
}
