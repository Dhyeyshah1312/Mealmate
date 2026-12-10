import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { Session, User } from '@supabase/supabase-js';
import { ToastProvider } from '@/components/ui';
import { AuthContext, type AuthState } from '@/features/auth/auth-context';
import type { Membership, PreferencesRow } from '@/features/household/api';
import { HouseholdContext, type HouseholdState } from '@/features/household/household-context';
import { createQueryClient } from '@/lib/queryClient';

export const FAKE_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'parent@example.com',
  aud: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-12-01T00:00:00Z',
} as User;

export function fakeMembership(
  over: Partial<Membership['household']> = {},
  role: Membership['role'] = 'admin',
): Membership {
  return {
    role,
    household: {
      id: '10000000-0000-4000-8000-000000000001',
      name: 'Shah Family',
      timezone: 'Asia/Kolkata',
      location_name: 'Ahmedabad, Gujarat',
      latitude: 23.0225,
      longitude: 72.5714,
      cook_holiday_weekdays: [0],
      week_starts_on: 1,
      ...over,
    },
  };
}

/** Household preferences as created by the database defaults. */
export function fakePreferences(over: Partial<PreferencesRow> = {}): PreferencesRow {
  return {
    household_id: '10000000-0000-4000-8000-000000000001',
    jain_pakshas: ['sud', 'vad'],
    jain_convention_code: 'provisional_basic',
    sunrise_convention: 'upper_limb_refraction',
    holiday_regions: ['IN', 'IN-GJ'],
    holiday_types: ['national', 'central_gazetted', 'state_public', 'optional', 'festival'],
    members_can_edit_inventory: false,
    members_can_edit_stock: true,
    default_expiry_warning_days: 7,
    confirmation_lookback_days: 3,
    suggestion_lunch_repeat_days: 7,
    suggestion_dinner_repeat_days: 7,
    suggestion_limit_tag_id: null,
    suggestion_limit_per_week: 2,
    suggestion_avoid_same_lunch_category: true,
    default_lunch_accompaniment_ids: [],
    offer_stock_deduction_on_confirm: true,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...over,
  };
}

export const signedIn: AuthState = {
  status: 'signed-in',
  user: FAKE_USER,
  session: { user: FAKE_USER, access_token: 'x' } as Session,
};

export function readyHousehold(memberships: Membership[] = [fakeMembership()]): HouseholdState {
  return {
    status: 'ready',
    profile: {
      id: FAKE_USER.id,
      display_name: 'Parent',
      last_household_id: memberships[0]?.household.id ?? null,
    },
    memberships,
    current: memberships[0] ?? null,
  };
}

/** App providers with auth/household state injected (no network). */
export function TestProviders({
  auth = signedIn,
  household = readyHousehold(),
  children,
}: {
  auth?: AuthState;
  household?: HouseholdState;
  children: ReactNode;
}) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ state: auth, signOut: async () => {} }}>
        <HouseholdContext.Provider
          value={{ state: household, switchHousehold: async () => {}, refresh: async () => {} }}
        >
          <ToastProvider>{children}</ToastProvider>
        </HouseholdContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
