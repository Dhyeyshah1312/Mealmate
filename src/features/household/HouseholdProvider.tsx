import { useCallback, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/auth-context';
import { householdKeys } from './keys';
import {
  autoJoinHousehold,
  fetchMemberships,
  fetchProfile,
  setCurrentHousehold,
  type Profile,
} from './api';
import {
  HouseholdContext,
  pickCurrent,
  type HouseholdApi,
  type HouseholdState,
} from './household-context';

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { state: auth } = useAuth();
  const userId = auth.status === 'signed-in' ? auth.user.id : null;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: householdKeys.session(userId ?? 'none'),
    enabled: userId !== null,
    queryFn: async () => {
      let [profile, memberships] = await Promise.all([
        fetchProfile(userId!),
        fetchMemberships(userId!),
      ]);
      if (memberships.length === 0) {
        const joined = await autoJoinHousehold();
        if (joined) {
          [profile, memberships] = await Promise.all([
            fetchProfile(userId!),
            fetchMemberships(userId!),
          ]);
        }
      }
      return { profile, memberships };
    },
  });

  const refresh = useCallback(async () => {
    if (!userId) return;
    await queryClient.invalidateQueries({ queryKey: householdKeys.session(userId) });
  }, [queryClient, userId]);

  const switchHousehold = useCallback(
    async (householdId: string) => {
      if (!userId) return;
      const key = householdKeys.session(userId);
      // Switch immediately in the UI, then persist the choice.
      queryClient.setQueryData<{ profile: Profile; memberships: unknown[] }>(key, (old) =>
        old ? { ...old, profile: { ...old.profile, last_household_id: householdId } } : old,
      );
      try {
        await setCurrentHousehold(userId, householdId);
      } finally {
        await queryClient.invalidateQueries({ queryKey: key });
      }
    },
    [queryClient, userId],
  );

  const state: HouseholdState = useMemo(() => {
    if (!userId) return { status: 'idle' };
    if (query.data) {
      return {
        status: 'ready',
        profile: query.data.profile,
        memberships: query.data.memberships,
        current: pickCurrent(query.data.memberships, query.data.profile.last_household_id),
      };
    }
    if (query.error)
      return { status: 'error', error: query.error, retry: () => void query.refetch() };
    return { status: 'loading' };
  }, [userId, query]);

  const api: HouseholdApi = useMemo(
    () => ({ state, switchHousehold, refresh }),
    [state, switchHousehold, refresh],
  );

  return <HouseholdContext.Provider value={api}>{children}</HouseholdContext.Provider>;
}
