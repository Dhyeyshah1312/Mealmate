import { useHouseholdRealtime } from './useHouseholdRealtime';

/** Renders nothing; keeps the current household's data live (see useHouseholdRealtime). */
export function HouseholdRealtime({
  householdId,
  userId,
}: {
  householdId: string;
  userId: string;
}) {
  useHouseholdRealtime(householdId, userId);
  return null;
}
