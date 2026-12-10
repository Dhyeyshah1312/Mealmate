/**
 * Smart suggestion engine (M8): deterministic scoring plus a seeded random pick.
 *
 * Guarantees (each covered by tests):
 *  - Never schedules a cook-holiday weekday (Sunday) or a past date.
 *  - Never repeats a main dish within the household's repeat window (lunch and dinner
 *    windows), counting CONFIRMED cooking, plans from today on, and its own earlier picks.
 *    Unconfirmed past plans are ignored: a plan is not proof that something was cooked.
 *  - Never suggests the same main dish on the day before or after.
 *  - Respects meal rules: `exclude` removes dishes, `prefer` raises their score,
 *    `set_status` turns the meal into that status with no dishes.
 *  - Limits a tag (Paneer by default) to N times per week.
 *  - Lunch = exactly one main dish (from a lunch-main category) plus the household's default
 *    accompaniments (none unless configured). Never Dal, never a second category.
 *  - Dinner = one dish from a dinner category ("other" categories such as Dal are never
 *    suggested on their own).
 *  - Output is a proposal only; saving writes drafts and approval is a separate step.
 */
import { addDays, daysBetween, startOfWeek, weekdayOf, type IsoDate } from '@/lib/dates';
import { COUNTED_OUTCOMES, type CookedStatus } from './history';
import type { CategoryRole, MealSlot, MealStatus, PlanItem } from './meals';
import { ruleTargetsDish, rulesFor, type DayContext, type MealRule } from './rules';

export interface EngineDish {
  id: string;
  name: string;
  category_id: string;
  categoryRole: CategoryRole;
  tagIds: readonly string[];
  isFavourite: boolean;
  /** Dish or its category archived: never suggested. */
  isArchived: boolean;
}

export interface SuggestionSettings {
  lunchRepeatDays: number;
  dinnerRepeatDays: number;
  limitTagId: string | null;
  limitPerWeek: number;
  avoidSameLunchCategory: boolean;
  defaultAccompanimentIds: readonly string[];
}

export const DEFAULT_SUGGESTION_SETTINGS: SuggestionSettings = {
  lunchRepeatDays: 7,
  dinnerRepeatDays: 7,
  limitTagId: null,
  limitPerWeek: 2,
  avoidSameLunchCategory: true,
  defaultAccompanimentIds: [],
};

export interface EngineMeal {
  date: IsoDate;
  slot: MealSlot;
  items: readonly PlanItem[];
}

export interface EngineInput {
  dishes: readonly EngineDish[];
  settings: SuggestionSettings;
  rules: readonly MealRule[];
  cookHolidayWeekdays: readonly number[];
  weekStartsOn: number;
  today: IsoDate;
  /** Confirmed history (any outcome; only cooked outcomes count). */
  history: readonly (EngineMeal & { status: CookedStatus })[];
  /** Existing plans. Past ones are ignored (unconfirmed ≠ cooked). */
  plans: readonly EngineMeal[];
  /** Calendar facts for a date (highlighted parvas, holiday types). */
  day: (date: IsoDate) => DayContext;
}

export interface MealTarget {
  date: IsoDate;
  slot: MealSlot;
}

export interface Suggestion extends MealTarget {
  status: MealStatus;
  items: PlanItem[];
  /** The suggested main dish (lunch main or dinner dish); null for a status-only meal. */
  mainDishId: string | null;
  /** Short explanations shown next to the suggestion. */
  reasons: string[];
}

export interface Unfilled extends MealTarget {
  reason: 'cook_holiday' | 'past' | 'no_candidates';
}

export type SuggestionResult = Suggestion | Unfilled;

export const isSuggestion = (r: SuggestionResult): r is Suggestion => 'items' in r;

export const UNFILLED_TEXT: Record<Unfilled['reason'], string> = {
  cook_holiday: 'Cook holiday: never planned automatically',
  past: 'Date has passed',
  no_candidates: 'No dish fits the rules and repeat window',
};

// ---------------------------------------------------------------- random

/** Small, fast, seedable PRNG (mulberry32). Same seed → same sequence. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

// ---------------------------------------------------------------- helpers

/** Main dishes of a meal: the lunch main or the dinner dishes (accompaniments excluded). */
export function mainDishIds(items: readonly PlanItem[]): string[] {
  return items.flatMap((i) => (i.role !== 'accompaniment' && i.dish_id ? [i.dish_id] : []));
}

interface Occurrence {
  date: IsoDate;
  slot: MealSlot;
  dishId: string;
}

const key = (t: MealTarget) => `${t.date}|${t.slot}`;

/** Everything that counts as "eaten or going to be eaten", except the target meal itself. */
function occurrences(
  input: EngineInput,
  picks: readonly Suggestion[],
  target: MealTarget,
): Occurrence[] {
  const skip = key(target);
  const out: Occurrence[] = [];
  const add = (m: EngineMeal) => {
    if (key(m) === skip) return;
    for (const dishId of mainDishIds(m.items)) out.push({ date: m.date, slot: m.slot, dishId });
  };
  for (const h of input.history) if (COUNTED_OUTCOMES.has(h.status)) add(h);
  // Plans from today on. A confirmed meal today is already covered by history.
  const confirmed = new Set(input.history.map(key));
  for (const p of input.plans) if (p.date >= input.today && !confirmed.has(key(p))) add(p);
  for (const p of picks) add(p);
  return out;
}

function isCookHoliday(input: EngineInput, date: IsoDate) {
  return input.cookHolidayWeekdays.includes(weekdayOf(date));
}

interface Scored {
  dish: EngineDish;
  score: number;
  reasons: string[];
}

/** Hard filters, then scores, for one meal. Empty list → nothing fits. */
export function candidatesFor(
  input: EngineInput,
  target: MealTarget,
  picks: readonly Suggestion[] = [],
): Scored[] {
  const { settings } = input;
  const { date, slot } = target;
  const day = input.day(date);
  const rules = rulesFor(input.rules, day, slot);
  const seen = occurrences(input, picks, target);
  const byId = new Map(input.dishes.map((d) => [d.id, d]));
  const window = slot === 'lunch' ? settings.lunchRepeatDays : settings.dinnerRepeatDays;
  const wantRole: CategoryRole = slot === 'lunch' ? 'lunch_primary' : 'dinner';

  // Tag limit for the week containing the date.
  const weekStart = startOfWeek(date, input.weekStartsOn);
  const weekEnd = addDays(weekStart, 6);
  const limitTag = settings.limitTagId;
  const tagCount = limitTag
    ? seen.filter(
        (o) =>
          o.date >= weekStart && o.date <= weekEnd && byId.get(o.dishId)?.tagIds.includes(limitTag),
      ).length
    : 0;
  const limitReached = limitTag !== null && tagCount >= settings.limitPerWeek;

  let pool = input.dishes.filter((d) => {
    if (d.isArchived || d.categoryRole !== wantRole) return false;
    if (rules.exclude.some((r) => ruleTargetsDish(r, d))) return false;
    if (limitReached && limitTag && d.tagIds.includes(limitTag)) return false;
    for (const o of seen) {
      if (o.dishId !== d.id) continue;
      const gap = Math.abs(daysBetween(o.date, date));
      if (gap <= 1 || gap < window) return false;
    }
    return true;
  });

  // Lunch category balance: avoid the category of the lunch the day before or after,
  // as long as another category still has a candidate.
  const neighbourCategories = new Set<string>();
  if (slot === 'lunch') {
    for (const o of seen) {
      if (o.slot !== 'lunch') continue;
      if (Math.abs(daysBetween(o.date, date)) !== 1) continue;
      const c = byId.get(o.dishId)?.category_id;
      if (c) neighbourCategories.add(c);
    }
    if (settings.avoidSameLunchCategory && neighbourCategories.size > 0) {
      const other = pool.filter((d) => !neighbourCategories.has(d.category_id));
      if (other.length > 0) pool = other;
    }
  }

  // Category share of lunches in the 14 days before the date.
  const recentLunchCats = new Map<string, number>();
  let recentLunches = 0;
  if (slot === 'lunch') {
    for (const o of seen) {
      if (o.slot !== 'lunch') continue;
      const ago = daysBetween(o.date, date);
      if (ago <= 0 || ago > 14) continue;
      const c = byId.get(o.dishId)?.category_id;
      if (!c) continue;
      recentLunchCats.set(c, (recentLunchCats.get(c) ?? 0) + 1);
      recentLunches += 1;
    }
  }

  return pool.map((d) => {
    const reasons: string[] = [];
    const gaps = seen.filter((o) => o.dishId === d.id).map((o) => daysBetween(o.date, date));
    const before = gaps.filter((g) => g > 0);
    const nearest = gaps.length ? Math.min(...gaps.map(Math.abs)) : Infinity;
    let score = Math.min(nearest, 30);
    if (before.length === 0) reasons.push('Not cooked recently');
    else reasons.push(`Last cooked ${Math.min(...before)} days before`);

    for (const r of rules.prefer) {
      if (ruleTargetsDish(r, d)) {
        score += 8 * r.weight;
        reasons.push(`Preferred: ${r.name}`);
      }
    }
    if (d.isFavourite) {
      score += 6;
      reasons.push('Favourite');
    }
    if (slot === 'lunch') {
      const share = recentLunches ? (recentLunchCats.get(d.category_id) ?? 0) / recentLunches : 0;
      score += 10 * (1 - share);
      if (neighbourCategories.size > 0 && !neighbourCategories.has(d.category_id)) {
        reasons.push('Different category from the next or previous day');
      }
    }
    return { dish: d, score: Math.max(score, 1), reasons };
  });
}

function weightedPick<T extends { score: number }>(
  items: readonly T[],
  rand: () => number,
): T | null {
  if (items.length === 0) return null;
  const weights = items.map((i) => i.score * i.score);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]!;
    if (r < 0) return items[i]!;
  }
  return items[items.length - 1]!;
}

function buildItems(input: EngineInput, slot: MealSlot, dishId: string): PlanItem[] {
  if (slot === 'dinner') return [{ dish_id: dishId, custom_name: null, role: 'dinner_dish' }];
  const byId = new Map(input.dishes.map((d) => [d.id, d]));
  const sides = input.settings.defaultAccompanimentIds.filter((id) => {
    const d = byId.get(id);
    return d && !d.isArchived && d.categoryRole === 'accompaniment';
  });
  return [
    { dish_id: dishId, custom_name: null, role: 'primary' },
    ...sides.map((id) => ({ dish_id: id, custom_name: null, role: 'accompaniment' as const })),
  ];
}

export type PickMode = 'scored' | 'random';

/** One suggestion for one meal (or why there is none). */
export function suggestMeal(
  input: EngineInput,
  target: MealTarget,
  rand: () => number,
  options: { mode?: PickMode; picks?: readonly Suggestion[]; avoid?: ReadonlySet<string> } = {},
): SuggestionResult {
  const { date, slot } = target;
  if (isCookHoliday(input, date)) return { date, slot, reason: 'cook_holiday' };
  if (date < input.today) return { date, slot, reason: 'past' };

  const rules = rulesFor(input.rules, input.day(date), slot);
  if (rules.status?.status_value) {
    return {
      date,
      slot,
      status: rules.status.status_value,
      items: [],
      mainDishId: null,
      reasons: [`Rule: ${rules.status.name}`],
    };
  }

  let pool = candidatesFor(input, target, options.picks ?? []);
  if (options.avoid) pool = pool.filter((c) => !options.avoid!.has(c.dish.id));
  const chosen =
    options.mode === 'random'
      ? (pool[Math.floor(rand() * pool.length)] ?? null)
      : weightedPick(pool, rand);
  if (!chosen) return { date, slot, reason: 'no_candidates' };
  return {
    date,
    slot,
    status: 'planned',
    items: buildItems(input, slot, chosen.dish.id),
    mainDishId: chosen.dish.id,
    reasons: options.mode === 'random' ? ['Random pick'] : chosen.reasons.slice(0, 3),
  };
}

/** Quick suggestion: up to `count` different options for one meal. */
export function quickSuggestions(
  input: EngineInput,
  target: MealTarget,
  seed: number,
  count = 3,
): SuggestionResult[] {
  const rand = seededRandom(seed);
  const first = suggestMeal(input, target, rand);
  if (!isSuggestion(first) || first.mainDishId === null) return [first];
  const out: Suggestion[] = [first];
  const avoid = new Set([first.mainDishId]);
  while (out.length < count) {
    const next = suggestMeal(input, target, rand, { avoid });
    if (!isSuggestion(next) || next.mainDishId === null) break;
    avoid.add(next.mainDishId);
    out.push(next);
  }
  return out;
}

/** Random: one uniformly random dish from those that pass the hard filters. */
export function randomSuggestion(
  input: EngineInput,
  target: MealTarget,
  seed: number,
): SuggestionResult {
  return suggestMeal(input, target, seededRandom(seed), { mode: 'random' });
}

/**
 * The meals Fill My Week may fill: the given dates × slots, minus cook-holiday days,
 * past dates and every meal that already has a plan (approved or draft).
 */
export function fillWeekTargets(
  dates: readonly IsoDate[],
  slots: readonly MealSlot[],
  existing: readonly MealTarget[],
  cookHolidayWeekdays: readonly number[],
  today: IsoDate,
): {
  targets: MealTarget[];
  skipped: (MealTarget & { reason: 'cook_holiday' | 'past' | 'planned' })[];
} {
  const taken = new Set(existing.map(key));
  const targets: MealTarget[] = [];
  const skipped: (MealTarget & { reason: 'cook_holiday' | 'past' | 'planned' })[] = [];
  for (const date of dates) {
    for (const slot of slots) {
      if (cookHolidayWeekdays.includes(weekdayOf(date)))
        skipped.push({ date, slot, reason: 'cook_holiday' });
      else if (date < today) skipped.push({ date, slot, reason: 'past' });
      else if (taken.has(key({ date, slot }))) skipped.push({ date, slot, reason: 'planned' });
      else targets.push({ date, slot });
    }
  }
  return { targets, skipped };
}

/** Fill My Week: suggestions for each target in order, feeding picks forward (no repeats). */
export function fillWeek(
  input: EngineInput,
  targets: readonly MealTarget[],
  seed: number,
): SuggestionResult[] {
  const rand = seededRandom(seed);
  const ordered = [...targets].sort((a, b) =>
    a.date === b.date ? (a.slot === 'lunch' ? -1 : 1) : a.date < b.date ? -1 : 1,
  );
  const picks: Suggestion[] = [];
  const out: SuggestionResult[] = [];
  for (const t of ordered) {
    const r = suggestMeal(input, t, rand, { picks });
    if (isSuggestion(r)) picks.push(r);
    out.push(r);
  }
  return out;
}
