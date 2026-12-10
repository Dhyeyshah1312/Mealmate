import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentHousehold } from '@/features/household/household-context';
import { plannerKeys } from '@/features/planner/api';
import type { IsoDate } from '@/lib/dates';
import { fetchHistory, historyKeys } from './api';

export function useHistory(from: IsoDate, to: IsoDate) {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: historyKeys.range(household.id, from, to),
    queryFn: () => fetchHistory(household.id, from, to),
  });
}

/** After a confirmation: history (and analytics) plus plans (suggestions read both). */
export function useInvalidateHistory() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: historyKeys.all(household.id) }),
      queryClient.invalidateQueries({ queryKey: plannerKeys.all(household.id) }),
    ]);
}

/** Admins and members confirm cooking; cooks only read. */
export function useCanConfirm(): boolean {
  const { role } = useCurrentHousehold();
  return role === 'admin' || role === 'member';
}
