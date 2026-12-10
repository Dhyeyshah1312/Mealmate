import { useQuery } from '@tanstack/react-query';
import type { IngredientRequirement } from '@/domain/stock/requirements';
import { useCurrentHousehold } from '@/features/household/household-context';
import { requireSupabase } from '@/lib/supabase';

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

function expectRows<T>(rows: T[]): T[] {
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
  return rows;
}

/**
 * Dish → stock-item links belong to the dish catalogue (same edit permission), so they live
 * under the ['catalogue', householdId] key and refresh with the realtime `catalogue` area.
 */
export const ingredientKeys = {
  all: (householdId: string) => ['catalogue', householdId, 'ingredients'] as const,
};

export interface DishIngredient extends IngredientRequirement {
  id: string;
  notes: string | null;
}

export async function fetchIngredients(householdId: string): Promise<DishIngredient[]> {
  const rows = check(
    await requireSupabase()
      .from('dish_ingredient_requirements')
      .select('id, dish_id, inventory_item_id, quantity, unit_id, notes')
      .eq('household_id', householdId),
  );
  return rows.map((r) => ({
    id: r.id,
    dishId: r.dish_id,
    inventoryItemId: r.inventory_item_id,
    quantity: r.quantity === null ? null : Number(r.quantity),
    unitId: r.unit_id,
    notes: r.notes,
  }));
}

export interface IngredientInput {
  quantity: number | null;
  unitId: string | null;
  notes: string | null;
}

export async function addIngredient(
  householdId: string,
  dishId: string,
  itemId: string,
  input: IngredientInput,
): Promise<void> {
  check(
    await requireSupabase().from('dish_ingredient_requirements').insert({
      household_id: householdId,
      dish_id: dishId,
      inventory_item_id: itemId,
      quantity: input.quantity,
      unit_id: input.unitId,
      notes: input.notes,
    }),
  );
}

export async function updateIngredient(id: string, input: IngredientInput): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('dish_ingredient_requirements')
        .update({ quantity: input.quantity, unit_id: input.unitId, notes: input.notes })
        .eq('id', id)
        .select('id'),
    ),
  );
}

export async function removeIngredient(id: string): Promise<void> {
  expectRows(
    check(
      await requireSupabase()
        .from('dish_ingredient_requirements')
        .delete()
        .eq('id', id)
        .select('id'),
    ),
  );
}

export function useIngredients() {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: ingredientKeys.all(household.id),
    queryFn: () => fetchIngredients(household.id),
  });
}
