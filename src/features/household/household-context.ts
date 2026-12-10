import { createContext, useContext } from 'react';
import type { Membership, MemberRole, Profile } from './api';

export type HouseholdState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: unknown; retry: () => void }
  | {
      status: 'ready';
      profile: Profile;
      memberships: Membership[];
      /** null only when the user belongs to no household yet. */
      current: Membership | null;
    };

export interface HouseholdApi {
  state: HouseholdState;
  switchHousehold: (householdId: string) => Promise<void>;
  /** Re-fetch profile + memberships (after creating/editing a household). */
  refresh: () => Promise<void>;
}

export const HouseholdContext = createContext<HouseholdApi | null>(null);

export function useHouseholdApi(): HouseholdApi {
  const api = useContext(HouseholdContext);
  if (!api) throw new Error('useHouseholdApi must be used inside <HouseholdProvider>');
  return api;
}

export interface CurrentHousehold {
  household: Membership['household'];
  role: MemberRole;
  isAdmin: boolean;
  memberships: Membership[];
  profile: Profile;
  switchHousehold: HouseholdApi['switchHousehold'];
  refresh: HouseholdApi['refresh'];
}

/** The selected household; only call below <RequireHousehold>. */
export function useCurrentHousehold(): CurrentHousehold {
  const { state, switchHousehold, refresh } = useHouseholdApi();
  if (state.status !== 'ready' || !state.current) {
    throw new Error('useCurrentHousehold called before a household is selected');
  }
  return {
    household: state.current.household,
    role: state.current.role,
    isAdmin: state.current.role === 'admin',
    memberships: state.memberships,
    profile: state.profile,
    switchHousehold,
    refresh,
  };
}

/** Pick the profile's last household if still a member, else the first. */
export function pickCurrent(
  memberships: Membership[],
  lastHouseholdId: string | null,
): Membership | null {
  return memberships.find((m) => m.household.id === lastHouseholdId) ?? memberships[0] ?? null;
}
