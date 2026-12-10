import type { IsoDate } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';
import type { Json } from '@/types/database.types';
import type { MealSlot, MealStatus, PlanApproval, PlanItem } from '@/domain/meals';

export interface MealPlan {
  id: string;
  plan_date: IsoDate;
  slot: MealSlot;
  status: MealStatus;
  approval: PlanApproval;
  source: string;
  notes: string | null;
  updated_at: string;
  items: PlanItem[];
}

export interface Combination {
  id: string;
  name: string;
  slot: MealSlot;
  items: PlanItem[];
}

export interface DuplicateResult {
  copied: { date: IsoDate; slot: MealSlot }[];
  conflicts: { date: IsoDate; slot: MealSlot }[];
  skipped_cook_holiday: { date: IsoDate; slot: MealSlot }[];
}

export const plannerKeys = {
  range: (householdId: string, from: IsoDate, to: IsoDate) =>
    ['meal-plans', householdId, from, to] as const,
  all: (householdId: string) => ['meal-plans', householdId] as const,
  combinations: (householdId: string) => ['saved-combinations', householdId] as const,
};

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

const toItem = (i: {
  dish_id: string | null;
  custom_name: string | null;
  role: PlanItem['role'];
}) => ({
  dish_id: i.dish_id,
  custom_name: i.custom_name,
  role: i.role,
});

export async function fetchPlans(
  householdId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<MealPlan[]> {
  const rows = check(
    await requireSupabase()
      .from('meal_plans')
      .select(
        'id, plan_date, slot, status, approval, source, notes, updated_at, meal_plan_items(dish_id, custom_name, role, position)',
      )
      .eq('household_id', householdId)
      .gte('plan_date', from)
      .lte('plan_date', to),
  );
  return rows.map(({ meal_plan_items, ...p }) => ({
    ...p,
    items: [...meal_plan_items].sort((a, b) => a.position - b.position).map(toItem),
  }));
}

export interface SavePlanInput {
  date: IsoDate;
  slot: MealSlot;
  status: MealStatus;
  items: PlanItem[];
  notes: string | null;
  approval: PlanApproval;
  /** updated_at of the version being edited; null when creating. */
  expectedUpdatedAt: string | null;
  confirmOverwrite?: boolean;
}

export async function saveMealPlan(householdId: string, input: SavePlanInput): Promise<string> {
  return check<string>(
    await requireSupabase().rpc('upsert_meal_plan', {
      p_household: householdId,
      p_date: input.date,
      p_slot: input.slot,
      p_status: input.status,
      p_items: input.items as unknown as Json,
      p_notes: input.notes ?? undefined,
      p_approval: input.approval,
      p_expected_updated_at: input.expectedUpdatedAt ?? undefined,
      p_confirm_overwrite: input.confirmOverwrite ?? false,
    }),
  );
}

export async function clearMealPlan(planId: string): Promise<void> {
  const rows = check(
    await requireSupabase().from('meal_plans').delete().eq('id', planId).select('id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

export async function duplicatePlans(
  householdId: string,
  from: IsoDate,
  to: IsoDate,
  days: number,
  options: { overwrite: boolean; dryRun: boolean },
): Promise<DuplicateResult> {
  return check(
    await requireSupabase().rpc('duplicate_meal_plans', {
      p_household: householdId,
      p_from: from,
      p_to: to,
      p_days: days,
      p_overwrite: options.overwrite,
      p_dry_run: options.dryRun,
    }),
  ) as unknown as DuplicateResult;
}

export async function fetchCombinations(householdId: string): Promise<Combination[]> {
  const rows = check(
    await requireSupabase()
      .from('saved_combinations')
      .select('id, name, slot, saved_combination_items(dish_id, custom_name, role, position)')
      .eq('household_id', householdId)
      .order('name'),
  );
  return rows.map(({ saved_combination_items, ...c }) => ({
    ...c,
    items: [...saved_combination_items].sort((a, b) => a.position - b.position).map(toItem),
  }));
}

export async function saveCombination(
  householdId: string,
  name: string,
  slot: MealSlot,
  items: PlanItem[],
): Promise<string> {
  return check<string>(
    await requireSupabase().rpc('save_combination', {
      p_household: householdId,
      p_name: name,
      p_slot: slot,
      p_items: items as unknown as Json,
    }),
  );
}

export async function deleteCombination(id: string): Promise<void> {
  const rows = check(
    await requireSupabase().from('saved_combinations').delete().eq('id', id).select('id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}
