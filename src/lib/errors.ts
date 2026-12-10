/**
 * Turn Supabase / Postgres / network errors into short messages a household member can act on.
 * Never leaks raw SQL; falls back to a generic message.
 */
export function toUserMessage(error: unknown): string {
  const e = (error ?? {}) as { message?: string; code?: string; status?: number; name?: string };
  const message = e.message ?? '';

  if (e.name === 'TypeError' && /fetch/i.test(message)) {
    return "Can't reach the server. Check your internet connection and try again.";
  }
  if (e.status === 429 || /rate limit|too many/i.test(message)) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (/token has expired|otp.*(expired|invalid)|invalid.*otp/i.test(message)) {
    return 'That code is invalid or has expired. Request a new one.';
  }
  if (/time zone/i.test(message)) return 'That timezone is not recognised.';
  if (/households_location_pair/.test(message)) {
    return 'Enter both latitude and longitude, or leave both empty.';
  }
  if (/maximum number of households/i.test(message)) return message;
  if (/at least one admin/i.test(message)) return 'A household must keep at least one admin.';
  // Meal-planner rules raised by the database are already written for people; pass them on.
  if (e.code === 'MMSTL')
    return 'This meal was changed by someone else. Reload to see the latest version.';
  if (e.code === 'MMOVR') return 'An approved meal is already planned here.';
  if (e.code === 'MMHST') return 'This meal has already been confirmed. Reload to see it.';
  if (/one_primary/.test(message)) return 'Lunch can have only one main dish.';
  if (
    /cook holiday|exactly one main dish|at least one dish|lunch main category|accompaniment category|dinner or other category|Only planned or special|one main dish and optional|source and target days overlap|between 1 and 14 days/i.test(
      message,
    )
  ) {
    return message;
  }
  // Calendar rules raised by the database. These only reach a household admin (non-admins are
  // refused with "permission denied" before any date is looked up) and contain no other data.
  if (e.code === 'MMJCF') return message;
  if (
    /^Row \d+: |Expected a list of at most 2000 rows|Jain calendar convention is not implemented|Only a household admin can import/.test(
      message,
    )
  ) {
    return message;
  }
  if (/jain_observances_unique/.test(message)) {
    return 'This observance is already entered on that date.';
  }
  // Sharing (M6): invite and Cook View messages are written for people and contain no data
  // beyond what the caller already holds (their own link, or their own household's limits).
  if (e.code === 'MMINV') return message;
  if (
    /Only a household admin can (invite|revoke invites|manage Cook View)|Invites can be for an admin or a member only|An invite (must expire|can be used)|open invites\. Revoke|active Cook View links\. Revoke|maximum number of members|The PIN must be 4 to 8 digits|The expiry must be in the future|Cook View link has been revoked|Sign in to accept an invite/.test(
      message,
    )
  ) {
    return message;
  }
  // Kitchen stock & shopping (M7): written for people; they only name the caller's own items and
  // units. MMUNT = no conversion between units, MMNEG = would go below the recorded amount,
  // MMPUR = the line was already bought (e.g. on another phone).
  if (e.code === 'MMUNT' || e.code === 'MMNEG' || e.code === 'MMPUR') return message;
  // Cooking -> stock deduction (M9). MMDED = this meal's ingredients were already deducted.
  if (e.code === 'MMDED') return 'Ingredients for this meal were already deducted from stock.';
  if (
    /^(That ingredient is not linked to a dish that was cooked|Enter a quantity and unit for every ingredient|Each ingredient can appear only once|Nothing was cooked for this meal|Choose at least one ingredient to deduct|Too many ingredients in one deduction|Invalid ingredient line)/.test(
      message,
    )
  ) {
    return message;
  }
  if (
    /^(Can't convert |Only .+ recorded\. |This item has not been counted yet|This item is archived|That quantity is too small to record|.+ don't convert automatically|.+ already convert automatically|That is already the item's stock unit|An expiry date can only be set|Enter a quantity greater than zero|That unit is not available in this household|Give a quantity with its unit|Each line needs a stock item or a name|Choose a stock category|This list is archived|A purchased line can't be changed|A stock item's purchase always updates|Add between 1 and 200 items|.+ is not low or out of stock|Low-stock suggestions must be stock items|Stock history cannot be changed|You don't have permission to change (this household's stock|this shopping list))/.test(
      message,
    )
  ) {
    return message;
  }
  if (/inventory_categories_name|storage_locations_name|units_name/.test(message)) {
    return 'That name is already used here. Choose a different name.';
  }
  if (/archived category/i.test(message)) {
    return 'That category is archived. Restore it before adding dishes to it.';
  }
  if (/same type/i.test(message)) return 'A dish can only move to a category of the same type.';
  if (e.code === '23505' || /duplicate key/i.test(message)) {
    return 'That name is already used here. Choose a different name.';
  }
  if (e.code === '23503' || /foreign key/i.test(message)) {
    return "It's still in use, so it can't be deleted. Archive it instead.";
  }
  if (e.code === '42501' || /permission denied|row-level security/i.test(message)) {
    return "You don't have permission to do that.";
  }
  if (e.code === '23514' || /check constraint/i.test(message)) {
    return 'Some of the values are not valid. Please check the form.';
  }
  return 'Something went wrong. Please try again.';
}
