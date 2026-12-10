/**
 * Confirmed cooking history (M8). Plans are intent; history is confirmed fact.
 *
 *  - A history entry exists only after someone confirms what happened (`confirm_cooking`).
 *  - Four outcomes. Only `cooked_as_planned`, `partially_cooked` and `menu_changed` count
 *    as cooked; `not_cooked` is recorded (so the prompt goes away) but never counted.
 *  - Unconfirmed past plans are never treated as cooked anywhere (analytics, repetition).
 */
import { addDays, type IsoDate } from '@/lib/dates';
import type { Database } from '@/types/database.types';
import type { MealSlot, MealStatus, PlanApproval, PlanItem } from './meals';

export type CookedStatus = Database['public']['Enums']['cooked_status'];

export const OUTCOMES: CookedStatus[] = [
  'cooked_as_planned',
  'partially_cooked',
  'menu_changed',
  'not_cooked',
];

export const OUTCOME_INFO: Record<
  CookedStatus,
  { label: string; action: string; hint: string; tone: 'sage' | 'amber' | 'info' | 'neutral' }
> = {
  cooked_as_planned: {
    label: 'Cooked as planned',
    action: 'Yes, cooked as planned',
    hint: 'Everything on the plan was cooked.',
    tone: 'sage',
  },
  partially_cooked: {
    label: 'Partially cooked',
    action: 'Partially cooked',
    hint: 'Tick the planned dishes that were cooked.',
    tone: 'amber',
  },
  menu_changed: {
    label: 'Menu changed',
    action: 'Menu changed',
    hint: 'Choose what was actually cooked.',
    tone: 'info',
  },
  not_cooked: {
    label: "Didn't cook",
    action: "Didn't cook",
    hint: 'Nothing was cooked for this meal.',
    tone: 'neutral',
  },
};

/** Outcomes whose dishes count as cooked (analytics, repetition, suggestions). */
export const COUNTED_OUTCOMES: ReadonlySet<CookedStatus> = new Set([
  'cooked_as_planned',
  'partially_cooked',
  'menu_changed',
]);

export interface HistoryItem extends PlanItem {
  /** Name when it was cooked (snapshot; renaming a dish later doesn't change it). */
  name: string;
  category_id: string | null;
  category_name: string | null;
}

export interface HistoryEntry {
  id: string;
  date: IsoDate;
  slot: MealSlot;
  status: CookedStatus;
  meal_plan_id: string | null;
  notes: string | null;
  recorded_by: string | null;
  recorded_at: string;
  updated_at: string;
  /** M9: when its ingredients were deducted from stock (once per record), else null. */
  stock_deducted_at?: string | null;
  items: HistoryItem[];
}

export function isCounted(entry: Pick<HistoryEntry, 'status'>): boolean {
  return COUNTED_OUTCOMES.has(entry.status);
}

/** Only the entries that count as cooked. */
export function countedEntries<T extends Pick<HistoryEntry, 'status'>>(entries: readonly T[]): T[] {
  return entries.filter(isCounted);
}

/** The minimal plan shape the confirmation prompt needs. */
export interface ConfirmablePlan {
  id: string;
  plan_date: IsoDate;
  slot: MealSlot;
  status: MealStatus;
  approval: PlanApproval;
  updated_at: string;
  items: PlanItem[];
}

/** A plan can be confirmed "as planned" or "partially" only if it has dishes. */
export function hasDishes(plan: Pick<ConfirmablePlan, 'status' | 'items'>): boolean {
  return (plan.status === 'planned' || plan.status === 'special') && plan.items.length > 0;
}

/** First date of the confirmation window: today and the previous `lookbackDays` days. */
export function lookbackStart(today: IsoDate, lookbackDays: number): IsoDate {
  return addDays(today, -Math.max(0, lookbackDays));
}

/**
 * Meals waiting for a confirmation: plans with dishes, from `today − lookbackDays` up to
 * today, that have no history entry yet. Statuses without dishes (outside food, skipped,
 * fasting…) and cook-holiday days without a plan are not asked about. Most recent first,
 * lunch before dinner.
 */
export function pendingConfirmations<P extends ConfirmablePlan>(
  plans: readonly P[],
  history: readonly Pick<HistoryEntry, 'date' | 'slot'>[],
  today: IsoDate,
  lookbackDays: number,
): P[] {
  const from = lookbackStart(today, lookbackDays);
  const done = new Set(history.map((h) => `${h.date}|${h.slot}`));
  return plans
    .filter(
      (p) =>
        p.plan_date >= from &&
        p.plan_date <= today &&
        hasDishes(p) &&
        !done.has(`${p.plan_date}|${p.slot}`),
    )
    .sort((a, b) =>
      a.plan_date === b.plan_date
        ? a.slot === b.slot
          ? 0
          : a.slot === 'lunch'
            ? -1
            : 1
        : a.plan_date < b.plan_date
          ? 1
          : -1,
    );
}

/** Key that identifies "the same dish" across entries (catalogue id, or custom name). */
export function itemKey(item: Pick<PlanItem, 'dish_id' | 'custom_name'>): string {
  return item.dish_id ?? `custom:${(item.custom_name ?? '').trim().toLowerCase()}`;
}

/** Summary line for a history entry: the dishes cooked, or the outcome. */
export function entrySummary(entry: Pick<HistoryEntry, 'items' | 'status'>): string {
  return entry.items.length > 0
    ? entry.items.map((i) => i.name).join(' + ')
    : OUTCOME_INFO[entry.status].label;
}
