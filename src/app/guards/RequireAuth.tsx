import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { FullPageSpinner } from './FullPageSpinner';
import { SetupRequiredPage } from './SetupRequiredPage';

/** Signed-in users only; everyone else goes to /sign-in and comes back afterwards. */
export function RequireAuth() {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === 'unconfigured') return <SetupRequiredPage />;
  if (state.status === 'loading') return <FullPageSpinner label="Checking sign-in" />;
  if (state.status === 'signed-out') {
    const next = location.pathname + location.search;
    const to = next === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`;
    return <Navigate to={to} replace />;
  }
  return <Outlet />;
}
