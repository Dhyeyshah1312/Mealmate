/**
 * Meal rules, mirrored from the database (supabase/migrations/…_menu_planner.sql) so the UI can
 * give instant feedback. The database remains the authority.
 *
 *  - Lunch: exactly ONE main dish from ONE lunch-main category (Regular Sabzi / Kathol /
 *    Fruit Sabzi / household-added), plus zero or more accompaniments chosen independently.
 *    Nothing is ever combined or added automatically (no Dal, no second category).
 *  - Dinner: any number of dishes from dinner/other categories, or custom dishes.
 *  - Cook-holiday weekdays (Sunday by default) never hold a `planned` meal.
 *  - Planning never touches kitchen stock.
 */
import type { IsoDate } from '@/lib/dates';
import { weekdayOf } from '@/lib/dates';
import type { Database } from '@/types/database.types';

type Enums = Database['public']['Enums'];
export type MealSlot = Enums['meal_slot'];
export type MealStatus = Enums['meal_status'];
export type PlanApproval = Enums['plan_approval'];
export type ItemRole = Enums['item_role'];
export type CategoryRole = Enums['category_role'];

export interface PlanItem {
  dish_id: string | null;
  custom_name: string | null;
  role: ItemRole;
}

export const SLOT_LABEL: Record<MealSlot, string> = { lunch: 'Lunch', dinner: 'Dinner' };

export const STATUS_INFO: Record<MealStatus, { label: string; hint: string; hasDishes: boolean }> =
  {
    planned: { label: 'Planned', hint: 'Cook makes the chosen dishes', hasDishes: true },
    special: {
      label: 'Special meal',
      hint: 'A special meal, e.g. on a cook holiday or for guests',
      hasDishes: true,
    },
    unplanned: {
      label: 'Unplanned',
      hint: 'Deliberately left open — decide on the day',
      hasDishes: false,
    },
    outside_food: { label: 'Eating out / ordering in', hint: '', hasDishes: false },
    skipped: { label: 'Skipped', hint: 'No meal for this slot', hasDishes: false },
    fasting: { label: 'Fasting', hint: '', hasDishes: false },
    cook_holiday: { label: 'Cook holiday', hint: 'The cook is off', hasDishes: false },
  };

export function isCookHoliday(date: IsoDate, cookHolidayWeekdays: readonly number[]): boolean {
  return cookHolidayWeekdays.includes(weekdayOf(date));
}

/** Statuses offered for a day. A cook-holiday day can't be `planned` (use `special`). */
export function statusOptions(date: IsoDate, cookHolidayWeekdays: readonly number[]): MealStatus[] {
  return isCookHoliday(date, cookHolidayWeekdays)
    ? ['special', 'outside_food', 'cook_holiday', 'skipped', 'fasting', 'unplanned']
    : ['planned', 'unplanned', 'outside_food', 'skipped', 'fasting', 'special', 'cook_holiday'];
}

export function defaultStatus(date: IsoDate, cookHolidayWeekdays: readonly number[]): MealStatus {
  return isCookHoliday(date, cookHolidayWeekdays) ? 'special' : 'planned';
}

// ---------------------------------------------------------------- lunch selection

export interface LunchSelection {
  /** The single lunch-main category chosen (segmented control). */
  categoryId: string | null;
  /** The single main dish (must belong to categoryId). */
  primaryId: string | null;
  /** Independently chosen accompaniments, in the order picked. */
  accompanimentIds: string[];
}

export const EMPTY_LUNCH: LunchSelection = {
  categoryId: null,
  primaryId: null,
  accompanimentIds: [],
};

/**
 * Switching the category replaces the main dish — it never adds a second one.
 * (Sabzi, Kathol and Fruit Sabzi are never combined.)
 */
export function chooseLunchCategory(sel: LunchSelection, categoryId: string): LunchSelection {
  if (sel.categoryId === categoryId) return sel;
  return { ...sel, categoryId, primaryId: null };
}

export function chooseLunchPrimary(
  sel: LunchSelection,
  dishId: string | null,
  categoryOf: (dishId: string) => string | undefined,
): LunchSelection {
  if (dishId === null) return { ...sel, primaryId: null };
  return { ...sel, categoryId: categoryOf(dishId) ?? sel.categoryId, primaryId: dishId };
}

export function toggleAccompaniment(
  sel: LunchSelection,
  dishId: string,
  on: boolean,
): LunchSelection {
  const without = sel.accompanimentIds.filter((id) => id !== dishId);
  return { ...sel, accompanimentIds: on ? [...without, dishId] : without };
}

export function lunchItems(sel: LunchSelection): PlanItem[] {
  return [
    ...(sel.primaryId
      ? [{ dish_id: sel.primaryId, custom_name: null, role: 'primary' as const }]
      : []),
    ...sel.accompanimentIds.map((id) => ({
      dish_id: id,
      custom_name: null,
      role: 'accompaniment' as const,
    })),
  ];
}

export function lunchSelectionFromItems(
  items: readonly PlanItem[],
  categoryOf: (dishId: string) => string | undefined,
): LunchSelection {
  const primary = items.find((i) => i.role === 'primary' && i.dish_id);
  return {
    categoryId: primary?.dish_id ? (categoryOf(primary.dish_id) ?? null) : null,
    primaryId: primary?.dish_id ?? null,
    accompanimentIds: items
      .filter((i) => i.role === 'accompaniment' && i.dish_id)
      .map((i) => i.dish_id!),
  };
}

// ---------------------------------------------------------------- validation (DB mirror)

export interface MealDraft {
  slot: MealSlot;
  status: MealStatus;
  approval: PlanApproval;
  items: readonly PlanItem[];
}

/** Returns human-readable problems; empty when the meal can be saved. */
export function validateMeal(
  meal: MealDraft,
  date: IsoDate,
  cookHolidayWeekdays: readonly number[],
  roleOfDish: (dishId: string) => CategoryRole | undefined,
): string[] {
  const problems: string[] = [];
  const { slot, status, approval, items } = meal;

  if (status === 'planned' && isCookHoliday(date, cookHolidayWeekdays)) {
    problems.push('This day is a cook holiday. Plan a special meal instead.');
  }
  if (!STATUS_INFO[status].hasDishes) {
    if (items.length > 0) problems.push('Only planned or special meals can have dishes.');
    return problems;
  }

  const dishIds = items.flatMap((i) => (i.dish_id ? [i.dish_id] : []));
  if (new Set(dishIds).size !== dishIds.length) problems.push('A dish is listed twice.');

  if (slot === 'lunch') {
    const primaries = items.filter((i) => i.role === 'primary');
    if (primaries.length > 1) problems.push('Lunch can have only one main dish.');
    for (const item of items) {
      if (item.role === 'dinner_dish' || !item.dish_id) {
        problems.push('Lunch has one main dish and optional accompaniments only.');
        break;
      }
      const role = roleOfDish(item.dish_id);
      if (item.role === 'primary' && role !== 'lunch_primary') {
        problems.push('The lunch main dish must come from a lunch main category.');
      }
      if (item.role === 'accompaniment' && role !== 'accompaniment') {
        problems.push('Lunch accompaniments must come from an accompaniment category.');
      }
    }
    if (approval === 'approved' && primaries.length !== 1) {
      problems.push('Choose one main dish, or save as a draft for now.');
    }
  } else {
    for (const item of items) {
      if (item.role !== 'dinner_dish') {
        problems.push('Dinner items must be dinner dishes.');
        break;
      }
      if (item.dish_id) {
        const role = roleOfDish(item.dish_id);
        if (role !== 'dinner' && role !== 'general') {
          problems.push('Dinner dishes must come from a dinner or other category, or be custom.');
          break;
        }
      }
    }
    if (approval === 'approved' && items.length === 0) {
      problems.push('Add at least one dish, or save as a draft for now.');
    }
  }
  return [...new Set(problems)];
}

/** One-line summary, e.g. "Chana · Roti, Rice" or "Pav Bhaji, Masala Khichdi". */
export function summariseItems(
  items: readonly PlanItem[],
  nameOf: (dishId: string) => string | undefined,
): string {
  const name = (i: PlanItem) =>
    i.dish_id ? (nameOf(i.dish_id) ?? 'Unknown dish') : i.custom_name!;
  const primary = items.filter((i) => i.role === 'primary').map(name);
  const sides = items.filter((i) => i.role === 'accompaniment').map(name);
  const dinner = items.filter((i) => i.role === 'dinner_dish').map(name);
  if (dinner.length > 0) return dinner.join(', ');
  if (primary.length > 0) return sides.length ? `${primary[0]} · ${sides.join(', ')}` : primary[0]!;
  return sides.join(', ');
}
