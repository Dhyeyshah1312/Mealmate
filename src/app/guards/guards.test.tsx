import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/routes';
import type { AuthState } from '@/features/auth/auth-context';
import type { HouseholdState } from '@/features/household/household-context';
import { readyHousehold, TestProviders } from '@/test/fakes';

function renderAt(path: string, auth?: AuthState, household?: HouseholdState) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <TestProviders auth={auth} household={household}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
  return router;
}

describe('route guards', () => {
  it('signed-out users are sent to sign-in, remembering where they were going', async () => {
    const router = renderAt('/planner?week=2', { status: 'signed-out' }, { status: 'idle' });
    expect(await screen.findByRole('heading', { name: /who.s here/i })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/planner?week=2')}`);
  });

  it('signed-out at the root goes to sign-in without a next parameter', async () => {
    const router = renderAt('/', { status: 'signed-out' }, { status: 'idle' });
    await screen.findByRole('heading', { name: /who.s here/i });
    expect(router.state.location.search).toBe('');
  });

  it('shows a setup screen when Supabase is not configured', async () => {
    renderAt('/', { status: 'unconfigured' }, { status: 'idle' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Supabase is not configured');
  });

  it('shows a spinner while the session is being restored', () => {
    renderAt('/', { status: 'loading' }, { status: 'idle' });
    expect(screen.getByText('Checking sign-in')).toBeInTheDocument();
  });

  it('users without a household go to onboarding', async () => {
    const router = renderAt('/', undefined, readyHousehold([]));
    expect(
      await screen.findByRole('heading', { name: 'Set up your household' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/onboarding');
    // Ahmedabad defaults are prefilled and editable.
    expect(screen.getByLabelText('Place name')).toHaveValue('Ahmedabad, Gujarat');
    expect(screen.getByLabelText('Latitude')).toHaveValue('23.0225');
    expect(screen.getByLabelText('Longitude')).toHaveValue('72.5714');
    expect(screen.getByLabelText('Timezone')).toHaveValue('Asia/Kolkata');
  });

  it('household load errors offer a retry instead of a blank screen', async () => {
    renderAt('/', undefined, {
      status: 'error',
      error: new TypeError('Failed to fetch'),
      retry: () => {},
    });
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('signed-in users with a household see the app, with the household name', async () => {
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByTestId('current-household')).toHaveTextContent('Shah Family');
  });

  it('signed-in users visiting /sign-in are redirected into the app', async () => {
    const router = renderAt('/sign-in?next=/calendar');
    expect(await screen.findByRole('heading', { level: 1, name: 'Calendar' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/calendar');
  });
});
