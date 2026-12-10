import type { CookedStatus, HistoryEntry } from '@/domain/history';
import type { MealSlot, PlanItem } from '@/domain/meals';
import type { IsoDate } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';
import type { Json } from '@/types/database.types';

export const historyKeys = {
  all: (householdId: string) => ['cooking-history', householdId] as const,
  range: (householdId: string, from: IsoDate, to: IsoDate) =>
    ['cooking-history', householdId, from, to] as const,
  entry: (householdId: string, id: string) =>
    ['cooking-history', householdId, 'entry', id] as const,
};

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

const HISTORY_SELECT =
  'id, cooked_date, slot, status, meal_plan_id, notes, recorded_by, recorded_at, updated_at, stock_deducted_at, cooking_history_items(dish_id, custom_name, dish_name_snapshot, category_id_snapshot, category_name_snapshot, role, position)';

interface HistoryRow {
  id: string;
  cooked_date: string;
  slot: MealSlot;
  status: CookedStatus;
  meal_plan_id: string | null;
  notes: string | null;
  recorded_by: string | null;
  recorded_at: string;
  updated_at: string;
  stock_deducted_at: string | null;
  cooking_history_items: {
    dish_id: string | null;
    custom_name: string | null;
    dish_name_snapshot: string;
    category_id_snapshot: string | null;
    category_name_snapshot: string | null;
    role: PlanItem['role'];
    position: number;
  }[];
}

function toEntry({ cooking_history_items, cooked_date, ...h }: HistoryRow): HistoryEntry {
  return {
    ...h,
    date: cooked_date,
    items: [...cooking_history_items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        dish_id: i.dish_id,
        custom_name: i.custom_name,
        role: i.role,
        name: i.dish_name_snapshot,
        category_id: i.category_id_snapshot,
        category_name: i.category_name_snapshot,
      })),
  };
}

/** Confirmed history between two dates (inclusive), newest first. */
export async function fetchHistory(
  householdId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<HistoryEntry[]> {
  const rows = check(
    await requireSupabase()
      .from('cooking_history')
      .select(HISTORY_SELECT)
      .eq('household_id', householdId)
      .gte('cooked_date', from)
      .lte('cooked_date', to)
      .order('cooked_date', { ascending: false }),
  ) as unknown as HistoryRow[];
  return rows
    .map(toEntry)
    .sort((a, b) =>
      a.date === b.date
        ? a.slot === b.slot
          ? 0
          : a.slot === 'lunch'
            ? 1
            : -1
        : a.date < b.date
          ? 1
          : -1,
    );
}

/** One confirmation, exactly as recorded (null if it no longer exists). */
export async function fetchHistoryEntry(id: string): Promise<HistoryEntry | null> {
  const rows = check(
    await requireSupabase().from('cooking_history').select(HISTORY_SELECT).eq('id', id),
  ) as unknown as HistoryRow[];
  return rows[0] ? toEntry(rows[0]) : null;
}

export interface ConfirmInput {
  date: IsoDate;
  slot: MealSlot;
  outcome: CookedStatus;
  /** Partially cooked: the ticked plan items. Menu changed: what was cooked. */
  items?: PlanItem[];
  notes?: string | null;
  /** updated_at of the confirmation being corrected; null for a new one. */
  expectedUpdatedAt?: string | null;
  /** updated_at of the plan the user saw (refused if it changed meanwhile). */
  planUpdatedAt?: string | null;
}

export async function confirmCooking(
  householdId: string,
  input: ConfirmInput,
): Promise<{ id: string; updated_at: string }> {
  return check(
    await requireSupabase().rpc('confirm_cooking', {
      p_household: householdId,
      p_date: input.date,
      p_slot: input.slot,
      p_outcome: input.outcome,
      p_items: (input.items ?? []) as unknown as Json,
      p_notes: input.notes ?? undefined,
      p_expected_updated_at: input.expectedUpdatedAt ?? undefined,
      p_plan_updated_at: input.planUpdatedAt ?? undefined,
    }),
  ) as unknown as { id: string; updated_at: string };
}

/** Admins only (RLS); 0 rows deleted → permission error. */
export async function deleteConfirmation(id: string): Promise<void> {
  const rows = check(
    await requireSupabase().from('cooking_history').delete().eq('id', id).select('id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

export interface DeductionResult {
  history_id: string;
  stock_deducted_at: string;
  transactions: number;
}

/**
 * M9: the explicit, user-approved deduction of a cooked meal's ingredients. The database
 * checks every line against the dishes recorded as cooked and refuses a second deduction
 * (MMDED) or a changed record (MMSTL).
 */
export async function deductCookingIngredients(
  historyId: string,
  lines: { inventory_item_id: string; quantity: number; unit_id: string }[],
  expectedUpdatedAt: string | null,
): Promise<DeductionResult> {
  return check(
    await requireSupabase().rpc('deduct_cooking_ingredients', {
      p_history: historyId,
      p_lines: lines as unknown as Json,
      p_expected_updated_at: expectedUpdatedAt ?? undefined,
    }),
  ) as unknown as DeductionResult;
}
