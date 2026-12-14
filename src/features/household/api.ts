import { requireSupabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';

export type MemberRole = Database['public']['Enums']['member_role'];
export type HouseholdRow = Database['public']['Tables']['households']['Row'];
export type PreferencesRow = Database['public']['Tables']['household_preferences']['Row'];

export interface Membership {
  role: MemberRole;
  household: Pick<
    HouseholdRow,
    | 'id'
    | 'name'
    | 'timezone'
    | 'location_name'
    | 'latitude'
    | 'longitude'
    | 'cook_holiday_weekdays'
    | 'week_starts_on'
  >;
}

export interface Profile {
  id: string;
  display_name: string | null;
  last_household_id: string | null;
}

export interface MemberSummary {
  user_id: string;
  role: MemberRole;
  joined_at: string;
  display_name: string | null;
}

export interface HouseholdDetailsInput {
  name: string;
  timezone: string;
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** Throw PostgREST errors; on success supabase-js guarantees `data` is set (for selects/RPCs). */
function check<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

export async function fetchProfile(userId: string): Promise<Profile> {
  return check<Profile>(
    await requireSupabase()
      .from('profiles')
      .select('id, display_name, last_household_id')
      .eq('id', userId)
      .single(),
  );
}

export async function fetchMemberships(userId: string): Promise<Membership[]> {
  const rows = check(
    await requireSupabase()
      .from('household_members')
      .select(
        'role, household:households!inner(id, name, timezone, location_name, latitude, longitude, cook_holiday_weekdays, week_starts_on)',
      )
      .eq('user_id', userId),
  );
  return rows
    .map((r) => ({ role: r.role, household: r.household }) as Membership)
    .sort((a, b) => a.household.name.localeCompare(b.household.name));
}

export async function autoJoinHousehold(): Promise<string | null> {
  const result = await requireSupabase().rpc('auto_join_household');
  if (result.error) throw result.error;
  return result.data as string | null;
}

export async function createHousehold(input: HouseholdDetailsInput): Promise<string> {
  return check(
    await requireSupabase().rpc('create_household', {
      p_name: input.name,
      p_timezone: input.timezone,
      p_location_name: input.locationName ?? undefined,
      p_latitude: input.latitude ?? undefined,
      p_longitude: input.longitude ?? undefined,
    }),
  );
}

export async function updateHousehold(id: string, input: HouseholdDetailsInput): Promise<void> {
  const rows = check(
    await requireSupabase()
      .from('households')
      .update({
        name: input.name,
        timezone: input.timezone,
        location_name: input.locationName,
        latitude: input.latitude,
        longitude: input.longitude,
      })
      .eq('id', id)
      .select('id'),
  );
  // RLS turns an unauthorised update into "0 rows", not an error. Surface it.
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

export async function setCurrentHousehold(userId: string, householdId: string): Promise<void> {
  check(
    await requireSupabase()
      .from('profiles')
      .update({ last_household_id: householdId })
      .eq('id', userId),
  );
}

export async function updateDisplayName(userId: string, displayName: string): Promise<void> {
  check(
    await requireSupabase().from('profiles').update({ display_name: displayName }).eq('id', userId),
  );
}

export async function fetchMembers(householdId: string): Promise<MemberSummary[]> {
  const rows = check(
    await requireSupabase()
      .from('household_members')
      .select(
        'user_id, role, joined_at, profile:profiles!household_members_profile_fk(display_name)',
      )
      .eq('household_id', householdId)
      .order('joined_at'),
  );
  return rows.map((r) => ({
    user_id: r.user_id,
    role: r.role,
    joined_at: r.joined_at,
    display_name: (r.profile as { display_name: string | null } | null)?.display_name ?? null,
  }));
}

export async function fetchPreferences(householdId: string): Promise<PreferencesRow> {
  return check<PreferencesRow>(
    await requireSupabase()
      .from('household_preferences')
      .select('*')
      .eq('household_id', householdId)
      .single(),
  );
}

export async function setMembersCanEditCatalogue(
  householdId: string,
  value: boolean,
): Promise<void> {
  const rows = check<{ household_id: string }[]>(
    await requireSupabase()
      .from('household_preferences')
      .update({ members_can_edit_inventory: value })
      .eq('household_id', householdId)
      .select('household_id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

/** Kitchen stock preferences (M7). Admin-only (RLS); 0 rows updated → permission error. */
export async function updateStockPreferences(
  householdId: string,
  patch: {
    members_can_edit_stock?: boolean;
    default_expiry_warning_days?: number;
    /** M9: offer "Deduct ingredients from stock?" after confirming a cooked meal. */
    offer_stock_deduction_on_confirm?: boolean;
  },
): Promise<void> {
  const rows = check<{ household_id: string }[]>(
    await requireSupabase()
      .from('household_preferences')
      .update(patch)
      .eq('household_id', householdId)
      .select('household_id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}

/** Suggestion and confirmation preferences (M8). Admin-only (RLS); 0 rows → permission error. */
export async function updateSuggestionPreferences(
  householdId: string,
  patch: Partial<
    Pick<
      PreferencesRow,
      | 'suggestion_lunch_repeat_days'
      | 'suggestion_dinner_repeat_days'
      | 'suggestion_limit_tag_id'
      | 'suggestion_limit_per_week'
      | 'suggestion_avoid_same_lunch_category'
      | 'default_lunch_accompaniment_ids'
      | 'confirmation_lookback_days'
    >
  >,
): Promise<void> {
  const rows = check<{ household_id: string }[]>(
    await requireSupabase()
      .from('household_preferences')
      .update(patch)
      .eq('household_id', householdId)
      .select('household_id'),
  );
  if (rows.length === 0) throw Object.assign(new Error('permission denied'), { code: '42501' });
}
