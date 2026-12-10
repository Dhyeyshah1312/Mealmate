import { useState } from 'react';
import type { CookedStatus } from '@/domain/history';
import type { MealSlot } from '@/domain/meals';
import { usePreferences } from '@/features/calendar/hooks';
import { useCanManageStock } from '@/features/stock/hooks';
import { useIngredients } from '@/features/stock/ingredients';
import type { IsoDate } from '@/lib/dates';
import { DeductSheet, type DeductTarget } from './DeductSheet';

export interface ConfirmedMeal {
  id: string;
  date: IsoDate;
  slot: MealSlot;
  outcome: CookedStatus;
  /** Catalogue dishes confirmed as cooked (the sheet itself re-reads the saved record). */
  dishIds: string[];
  /** The record was already deducted before this correction: never offer again. */
  alreadyDeducted?: boolean;
}

/**
 * The optional "Deduct ingredients from stock?" step (M9).
 *
 * `offer` runs after a successful confirmation and opens the sheet only when something was
 * cooked, at least one cooked dish has stock items linked, the household has the offer
 * switched on (default) and this person may change stock.
 * `open` is the explicit "Deduct ingredients" action from History (ignores the preference).
 */
export function useDeductionOffer() {
  const prefs = usePreferences();
  const canManageStock = useCanManageStock();
  const ingredients = useIngredients();
  const [target, setTarget] = useState<DeductTarget | null>(null);
  const enabled = prefs.data?.offer_stock_deduction_on_confirm ?? true;

  function offer(meal: ConfirmedMeal) {
    if (meal.outcome === 'not_cooked' || meal.alreadyDeducted) return;
    if (!enabled || !canManageStock) return;
    if (!ingredients.data?.some((r) => meal.dishIds.includes(r.dishId))) return;
    setTarget({ historyId: meal.id, date: meal.date, slot: meal.slot });
  }

  return {
    offer,
    open: (t: DeductTarget) => setTarget(t),
    canDeduct: canManageStock,
    sheet: <DeductSheet target={target} onClose={() => setTarget(null)} />,
  };
}
