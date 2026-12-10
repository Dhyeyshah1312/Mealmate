/**
 * Cooking analytics (M8). Reads CONFIRMED history only: unconfirmed plans never appear here,
 * and "didn't cook" entries count towards the outcome breakdown but never as cooked dishes.
 */
import { addDays, daysBetween, type IsoDate } from '@/lib/dates';
import {
  COUNTED_OUTCOMES,
  itemKey,
  OUTCOMES,
  type CookedStatus,
  type HistoryEntry,
} from './history';

export const ANALYTICS_WINDOWS = [7, 15, 30] as const;
export type AnalyticsWindow = (typeof ANALYTICS_WINDOWS)[number];

export interface DishCount {
  key: string;
  dishId: string | null;
  name: string;
  count: number;
  lastDate: IsoDate;
}

export interface RepeatedDish extends DishCount {
  /** Fewest days between two cookings of this dish in the window. */
  shortestGap: number;
}

export interface Analytics {
  from: IsoDate;
  to: IsoDate;
  /** Meals with any confirmation in the window. */
  confirmedMeals: number;
  /** Meals that were actually cooked (cooked as planned, partially, or menu changed). */
  cookedMeals: number;
  outcomes: Record<CookedStatus, number>;
  /** Share of confirmed meals cooked fully or partly as planned (0–1), null with none. */
  followedPlan: number | null;
  /** Main dishes (lunch mains and dinner dishes), most cooked first. */
  mostCooked: DishCount[];
  /** Main dishes cooked in the window, least cooked first. */
  leastCooked: DishCount[];
  popularDinners: DishCount[];
  /** Main dishes cooked more than once, shortest gap first. */
  repeats: RepeatedDish[];
  /** Lunch mains by category. */
  lunchCategories: { name: string; count: number }[];
  /** Active main dishes not cooked in the window (from the catalogue the caller passes). */
  notCooked: { id: string; name: string }[];
}

interface Tally {
  key: string;
  dishId: string | null;
  name: string;
  dates: IsoDate[];
}

function tally(entries: readonly HistoryEntry[], pick: (e: HistoryEntry) => boolean): Tally[] {
  const map = new Map<string, Tally>();
  // Oldest first so the latest snapshot name wins.
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const e of sorted) {
    if (!pick(e)) continue;
    for (const item of e.items) {
      if (item.role === 'accompaniment') continue;
      const k = itemKey(item);
      const t = map.get(k) ?? { key: k, dishId: item.dish_id, name: item.name, dates: [] };
      t.name = item.name;
      t.dates.push(e.date);
      map.set(k, t);
    }
  }
  return [...map.values()];
}

const toCount = (t: Tally): DishCount => ({
  key: t.key,
  dishId: t.dishId,
  name: t.name,
  count: t.dates.length,
  lastDate: t.dates[t.dates.length - 1]!,
});

const byCountDesc = (a: DishCount, b: DishCount) =>
  b.count - a.count || (a.lastDate < b.lastDate ? 1 : -1) || a.name.localeCompare(b.name);

export function computeAnalytics(
  entries: readonly HistoryEntry[],
  options: {
    today: IsoDate;
    days: number;
    /** Active lunch-main and dinner dishes, for "not cooked in this period". */
    mainDishes?: readonly { id: string; name: string }[];
    limit?: number;
  },
): Analytics {
  const { today, days, limit = 8 } = options;
  const from = addDays(today, -(days - 1));
  const inWindow = entries.filter((e) => e.date >= from && e.date <= today);
  const cooked = inWindow.filter((e) => COUNTED_OUTCOMES.has(e.status));

  const outcomes = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<CookedStatus, number>;
  for (const e of inWindow) outcomes[e.status] += 1;
  const followed = outcomes.cooked_as_planned + outcomes.partially_cooked;

  const all = tally(cooked, () => true);
  const counts = all.map(toCount);
  const mostCooked = [...counts].sort(byCountDesc).slice(0, limit);
  const leastCooked = [...counts]
    .sort(
      (a, b) =>
        a.count - b.count || (a.lastDate < b.lastDate ? -1 : 1) || a.name.localeCompare(b.name),
    )
    .slice(0, limit);
  const popularDinners = tally(cooked, (e) => e.slot === 'dinner')
    .map(toCount)
    .sort(byCountDesc)
    .slice(0, limit);

  const repeats: RepeatedDish[] = all
    .filter((t) => t.dates.length > 1)
    .map((t) => {
      const ds = [...t.dates].sort();
      let shortestGap = Infinity;
      for (let i = 1; i < ds.length; i++) {
        shortestGap = Math.min(shortestGap, daysBetween(ds[i - 1]!, ds[i]!));
      }
      return { ...toCount(t), shortestGap };
    })
    .sort(
      (a, b) => a.shortestGap - b.shortestGap || b.count - a.count || a.name.localeCompare(b.name),
    )
    .slice(0, limit);

  const cats = new Map<string, number>();
  for (const e of cooked) {
    if (e.slot !== 'lunch') continue;
    for (const i of e.items) {
      if (i.role !== 'primary') continue;
      const name = i.category_name ?? 'Other';
      cats.set(name, (cats.get(name) ?? 0) + 1);
    }
  }
  const lunchCategories = [...cats.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const cookedIds = new Set(all.flatMap((t) => (t.dishId ? [t.dishId] : [])));
  const notCooked = (options.mainDishes ?? [])
    .filter((d) => !cookedIds.has(d.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    from,
    to: today,
    confirmedMeals: inWindow.length,
    cookedMeals: cooked.length,
    outcomes,
    followedPlan: inWindow.length ? followed / inWindow.length : null,
    mostCooked,
    leastCooked,
    popularDinners,
    repeats,
    lunchCategories,
    notCooked,
  };
}
