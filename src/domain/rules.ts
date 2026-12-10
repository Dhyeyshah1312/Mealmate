/**
 * Household meal rules (M8). All rules are created by the household; none are preloaded and
 * no Jain dietary restriction is assumed.
 *
 *  - Trigger: always · a Jain parva (Pacham / Atham / Chovdas, optionally Sud or Vad only) ·
 *    a weekday · a holiday type.
 *  - Effect: exclude or prefer a tag / category / dish, or set the meal's status
 *    (fasting, skipped, eating out) with no dishes.
 *  - Optional slot: lunch or dinner only.
 *
 * The database checks the shape (migration 20261210000200); this module decides when a rule
 * applies, using the same day information the calendar shows.
 */
import type { HolidayType } from '@/domain/calendar/holidays';
import type { Paksha } from '@/domain/calendar/tithi';
import type { IsoDate } from '@/lib/dates';
import { weekdayOf } from '@/lib/dates';
import type { Database } from '@/types/database.types';
import type { MealSlot, MealStatus } from './meals';

type Enums = Database['public']['Enums'];
export type RuleTrigger = Enums['rule_trigger'];
export type RuleEffect = Enums['rule_effect'];
export type RuleTarget = Enums['rule_target'];
export type Parva = Enums['jain_parva'];

export interface MealRule {
  id: string;
  name: string;
  is_active: boolean;
  trigger: RuleTrigger;
  parva: Parva | null;
  paksha: Paksha | null;
  weekday: number | null;
  event_type: HolidayType | null;
  slot: MealSlot | null;
  effect: RuleEffect;
  target_type: RuleTarget | null;
  target_tag_id: string | null;
  target_category_id: string | null;
  target_dish_id: string | null;
  status_value: MealStatus | null;
  weight: number;
}

/** What a day "is", for rule matching. Parvas are the highlighted ones the calendar shows. */
export interface DayContext {
  date: IsoDate;
  parvas: { paksha: Paksha; parva: Parva }[];
  holidayTypes: HolidayType[];
}

export const RULE_STATUSES: MealStatus[] = ['fasting', 'skipped', 'outside_food'];

export const PARVA_LABEL: Record<Parva, string> = {
  pacham: 'Pacham',
  atham: 'Atham',
  chovdas: 'Chovdas',
};

export const WEEKDAY_LABEL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const HOLIDAY_TYPE_LABEL: Record<HolidayType, string> = {
  national: 'National holiday',
  central_gazetted: 'Central government holiday',
  state_public: 'State public holiday',
  optional: 'Optional holiday',
  festival: 'Festival',
  bank: 'Bank holiday',
};

/** Does the rule's trigger (and slot) apply to this meal? Inactive rules never apply. */
export function ruleApplies(rule: MealRule, day: DayContext, slot: MealSlot): boolean {
  if (!rule.is_active) return false;
  if (rule.slot && rule.slot !== slot) return false;
  switch (rule.trigger) {
    case 'always':
      return true;
    case 'weekday':
      return rule.weekday === weekdayOf(day.date);
    case 'jain_parva':
      return day.parvas.some(
        (p) => p.parva === rule.parva && (rule.paksha === null || rule.paksha === p.paksha),
      );
    case 'calendar_event':
      return rule.event_type !== null && day.holidayTypes.includes(rule.event_type);
  }
}

export interface RuleDish {
  id: string;
  category_id: string;
  tagIds: readonly string[];
}

/** Does an exclude/prefer rule's target cover this dish? */
export function ruleTargetsDish(rule: MealRule, dish: RuleDish): boolean {
  switch (rule.target_type) {
    case 'dish':
      return rule.target_dish_id === dish.id;
    case 'category':
      return rule.target_category_id === dish.category_id;
    case 'tag':
      return rule.target_tag_id !== null && dish.tagIds.includes(rule.target_tag_id);
    default:
      return false;
  }
}

/** Rules that apply to a meal, split by effect. The strongest status rule wins. */
export function rulesFor(
  rules: readonly MealRule[],
  day: DayContext,
  slot: MealSlot,
): { exclude: MealRule[]; prefer: MealRule[]; status: MealRule | null } {
  const applying = rules.filter((r) => ruleApplies(r, day, slot));
  const status =
    applying
      .filter((r) => r.effect === 'set_status' && r.status_value)
      .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name))[0] ?? null;
  return {
    exclude: applying.filter((r) => r.effect === 'exclude'),
    prefer: applying.filter((r) => r.effect === 'prefer'),
    status,
  };
}

/** Plain-English summary of a rule, e.g. "On Chovdas (Sud), dinner: exclude tag Paneer". */
export function describeRule(
  rule: MealRule,
  names: {
    tag: (id: string) => string | undefined;
    category: (id: string) => string | undefined;
    dish: (id: string) => string | undefined;
    status: (s: MealStatus) => string;
  },
): string {
  let when: string;
  switch (rule.trigger) {
    case 'always':
      when = 'Always';
      break;
    case 'weekday':
      when = `Every ${WEEKDAY_LABEL[rule.weekday ?? 0]}`;
      break;
    case 'jain_parva':
      when = `On ${rule.parva ? PARVA_LABEL[rule.parva] : '?'}${
        rule.paksha ? ` (${rule.paksha === 'sud' ? 'Sud' : 'Vad'})` : ' (Sud and Vad)'
      }`;
      break;
    case 'calendar_event':
      when = `On a ${rule.event_type ? HOLIDAY_TYPE_LABEL[rule.event_type].toLowerCase() : '?'}`;
      break;
  }
  const slot = rule.slot ? `, ${rule.slot}` : '';
  if (rule.effect === 'set_status') {
    return `${when}${slot}: ${rule.status_value ? names.status(rule.status_value) : '?'}`;
  }
  const target =
    rule.target_type === 'tag'
      ? `dishes tagged ${names.tag(rule.target_tag_id ?? '') ?? '(deleted tag)'}`
      : rule.target_type === 'category'
        ? `${names.category(rule.target_category_id ?? '') ?? '(deleted category)'}`
        : `${names.dish(rule.target_dish_id ?? '') ?? '(deleted dish)'}`;
  return `${when}${slot}: ${rule.effect === 'exclude' ? 'never suggest' : 'prefer'} ${target}`;
}
