import type { MealSlot, MealStatus, PlanItem } from '@/domain/meals';
import type { MealRule } from '@/domain/rules';
import type { IsoDate } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';
import type { Database, Json } from '@/types/database.types';

export const ruleKeys = {
  all: (householdId: string) => ['meal-rules', householdId] as const,
};

function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

const RULE_COLUMNS =
  'id, name, is_active, trigger, parva, paksha, weekday, event_type, slot, effect, target_type, target_tag_id, target_category_id, target_dish_id, status_value, weight';

export async function fetchRules(householdId: string): Promise<MealRule[]> {
  return check(
    await requireSupabase()
      .from('meal_rules')
      .select(RULE_COLUMNS)
      .eq('household_id', householdId)
      .order('created_at'),
  ) as MealRule[];
}

export type RuleInput = Omit<MealRule, 'id'>;

export async function createRule(householdId: string, rule: RuleInput): Promise<void> {
  check(
    await requireSupabase()
      .from('meal_rules')
      .insert({
        household_id: householdId,
        ...rule,
      } as Database['public']['Tables']['meal_rules']['Insert'])
      .select('id'),
  );
}

export async function updateRule(id: string, patch: Partial<RuleInput>): Promise<void> {
  const rows = check(
    await requireSupabase()
      .from('meal_rules')
      .update(patch as Database['public']['Tables']['meal_rules']['Update'])
      .eq('id', id)
      .select('id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

export async function deleteRule(id: string): Promise<void> {
  const rows = check(await requireSupabase().from('meal_rules').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

// ---------------------------------------------------------------- saving and approval

export type SuggestionSource = 'quick_suggestion' | 'fill_week' | 'random';

export interface SuggestedPlanInput {
  date: IsoDate;
  slot: MealSlot;
  status: MealStatus;
  items: PlanItem[];
  /** Replace the meal that is already there (asked for this specific meal). */
  replace?: boolean;
  /** Required to replace an approved meal: the version the user saw. */
  expected_updated_at?: string | null;
}

export type SkipReason = 'cook_holiday' | 'past' | 'approved_exists' | 'draft_exists' | 'changed';

export interface SaveSuggestionsResult {
  saved: { date: IsoDate; slot: MealSlot; id: string }[];
  skipped: { date: IsoDate; slot: MealSlot; reason: SkipReason }[];
}

/** Writes DRAFTS only. Existing meals are kept unless `replace` is set for that meal. */
export async function saveSuggestedPlans(
  householdId: string,
  source: SuggestionSource,
  plans: SuggestedPlanInput[],
): Promise<SaveSuggestionsResult> {
  return check(
    await requireSupabase().rpc('save_suggested_plans', {
      p_household: householdId,
      p_source: source,
      p_plans: plans as unknown as Json,
    }),
  ) as unknown as SaveSuggestionsResult;
}

export type ApproveSkipReason = 'not_found' | 'already_approved' | 'changed' | 'incomplete';

export interface ApproveResult {
  approved: string[];
  skipped: { id: string; reason: ApproveSkipReason }[];
}

export async function approvePlans(
  householdId: string,
  plans: { id: string; expected_updated_at: string }[],
): Promise<ApproveResult> {
  return check(
    await requireSupabase().rpc('approve_meal_plans', {
      p_household: householdId,
      p_plans: plans as unknown as Json,
    }),
  ) as unknown as ApproveResult;
}

export const SKIP_TEXT: Record<SkipReason | ApproveSkipReason, string> = {
  cook_holiday: 'cook holiday',
  past: 'date has passed',
  approved_exists: 'an approved meal is already planned',
  draft_exists: 'a draft is already there',
  changed: 'someone changed it meanwhile',
  not_found: 'no longer exists',
  already_approved: 'already approved',
  incomplete: 'incomplete (lunch needs one main dish)',
};
