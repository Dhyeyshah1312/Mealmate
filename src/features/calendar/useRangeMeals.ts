import { useMemo } from 'react';
import { STATUS_INFO, summariseItems, type MealSlot, type PlanApproval } from '@/domain/meals';
import { useCatalogue } from '@/features/inventory/hooks';
import { useDishIndex, usePlans, type DishIndex } from '@/features/planner/hooks';
import type { MealPlan } from '@/features/planner/api';
import type { IsoDate } from '@/lib/dates';
import { dishImage } from '@/lib/media/resolve';
import type { MediaKey } from '@/lib/media/manifest';

export interface DayMeal {
  slot: MealSlot;
  /** e.g. "Bhindi · Roti, Rice", or the status label when the slot has no dishes. */
  text: string;
  hasDishes: boolean;
  approval: PlanApproval;
  /** Photo of the main dish (first primary / dinner dish), chosen by the dish's name. */
  mediaKey: MediaKey | null;
  /** Name used for the monogram fallback. */
  label: string;
}

export type DayMeals = Partial<Record<MealSlot, DayMeal>>;

/** The main dish of a plan: lunch primary first, then the first dinner dish, then anything. */
function mainItem(plan: MealPlan) {
  return (
    plan.items.find((i) => i.role === 'primary') ??
    plan.items.find((i) => i.role === 'dinner_dish') ??
    plan.items[0]
  );
}

export function describeMeal(plan: MealPlan, index: DishIndex): DayMeal {
  const main = mainItem(plan);
  const dish = main?.dish_id ? index.dish.get(main.dish_id) : undefined;
  const category = dish ? index.category.get(dish.category_id) : undefined;
  const label = dish?.name ?? main?.custom_name ?? STATUS_INFO[plan.status].label;
  return {
    slot: plan.slot,
    text:
      plan.items.length > 0
        ? summariseItems(plan.items, index.nameOf)
        : STATUS_INFO[plan.status].label,
    hasDishes: plan.items.length > 0,
    approval: plan.approval,
    mediaKey: main
      ? dishImage({
          name: label,
          categorySlug: category?.slug ?? null,
          categoryRole: category?.role ?? null,
        })
      : null,
    label,
  };
}

/** Planned lunch/dinner for every day in [from, to], read from the existing meal plans. */
export function useRangeMeals(from: IsoDate, to: IsoDate) {
  const plans = usePlans(from, to);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  const byDate = useMemo(() => {
    const map = new Map<IsoDate, DayMeals>();
    for (const plan of plans.data ?? []) {
      const entry = map.get(plan.plan_date) ?? {};
      entry[plan.slot] = describeMeal(plan, index);
      map.set(plan.plan_date, entry);
    }
    return map;
  }, [plans.data, index]);
  return { byDate, loading: plans.isPending || catalogue.isPending };
}

/** Spoken meal summary appended to a day's label, e.g. "Lunch: Bhindi · Roti". */
export function mealsLabel(meals: DayMeals | undefined): string[] {
  if (!meals) return [];
  return (['lunch', 'dinner'] as const).flatMap((slot) => {
    const meal = meals[slot];
    if (!meal) return [];
    return [
      `${slot === 'lunch' ? 'Lunch' : 'Dinner'}: ${meal.text}${meal.approval === 'draft' ? ' (draft)' : ''}`,
    ];
  });
}
