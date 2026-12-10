import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentHousehold } from '@/features/household/household-context';
import type { Catalogue, Category, Dish } from '@/features/inventory/catalogue';
import type { IsoDate } from '@/lib/dates';
import { fetchCombinations, fetchPlans, plannerKeys } from './api';

export function usePlans(from: IsoDate, to: IsoDate) {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: plannerKeys.range(household.id, from, to),
    queryFn: () => fetchPlans(household.id, from, to),
  });
}

export function useCombinations() {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: plannerKeys.combinations(household.id),
    queryFn: () => fetchCombinations(household.id),
  });
}

export function useInvalidatePlanner() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: plannerKeys.all(household.id) }),
      queryClient.invalidateQueries({ queryKey: plannerKeys.combinations(household.id) }),
    ]);
}

/** Admins and members plan meals; cooks (and anyone else) only read. */
export function useCanPlan(): boolean {
  const { role } = useCurrentHousehold();
  return role === 'admin' || role === 'member';
}

export interface DishIndex {
  dish: Map<string, Dish>;
  category: Map<string, Category>;
  nameOf: (dishId: string) => string | undefined;
  categoryOf: (dishId: string) => string | undefined;
  roleOf: (dishId: string) => Category['role'] | undefined;
}

export function useDishIndex(catalogue: Catalogue | undefined): DishIndex {
  return useMemo(() => {
    const dish = new Map((catalogue?.dishes ?? []).map((d) => [d.id, d]));
    const category = new Map((catalogue?.categories ?? []).map((c) => [c.id, c]));
    return {
      dish,
      category,
      nameOf: (id) => dish.get(id)?.name,
      categoryOf: (id) => dish.get(id)?.category_id,
      roleOf: (id) => {
        const d = dish.get(id);
        return d ? category.get(d.category_id)?.role : undefined;
      },
    };
  }, [catalogue]);
}
