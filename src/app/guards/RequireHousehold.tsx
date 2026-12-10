import { Navigate, Outlet } from 'react-router';
import { RefreshCw } from 'lucide-react';
import { Alert, Button } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useHouseholdApi } from '@/features/household/household-context';
import { HouseholdRealtime } from '@/features/sharing/HouseholdRealtime';
import { toUserMessage } from '@/lib/errors';
import { FullPageSpinner } from './FullPageSpinner';

/** Requires a selected household; users without one are sent to onboarding. */
export function RequireHousehold() {
  const { state } = useHouseholdApi();
  const { signOut, state: auth } = useAuth();

  if (state.status === 'idle' || state.status === 'loading') {
    return <FullPageSpinner label="Loading your household" />;
  }
  if (state.status === 'error') {
    return (
      <div className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 px-4">
        <Alert title="Couldn't load your household">{toUserMessage(state.error)}</Alert>
        <div className="flex gap-2">
          <Button onClick={state.retry} icon={<RefreshCw className="size-4" aria-hidden />}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    );
  }
  if (!state.current) return <Navigate to="/onboarding" replace />;
  return (
    <>
      {auth.status === 'signed-in' && (
        <HouseholdRealtime householdId={state.current.household.id} userId={auth.user.id} />
      )}
      <Outlet />
    </>
  );
}
