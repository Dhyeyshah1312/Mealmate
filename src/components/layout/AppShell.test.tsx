import { describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { TestProviders } from '@/test/fakes';
import { routes } from '@/app/routes';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <TestProviders>
      <RouterProvider router={router} />
    </TestProviders>,
  );
  return router;
}

function navs() {
  // Two <nav aria-label="Main">: the desktop sidebar first, then the mobile bottom bar.
  const [sidebar, bottom] = screen.getAllByRole('navigation', { name: 'Main' });
  return { sidebar: sidebar!, bottom: bottom! };
}

describe('AppShell navigation', () => {
  it('desktop sidebar lists the 8 main sections, plus settings separately', async () => {
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    const { sidebar } = navs();
    expect(
      within(sidebar)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      'Dashboard',
      'Calendar',
      'Menu Planner',
      'Smart Suggestions',
      'Meal History',
      'Food Inventory',
      'Kitchen Stock',
      'Shopping List',
    ]);
    expect(screen.getAllByRole('link', { name: 'Household & Settings' }).length).toBeGreaterThan(0);
  });

  it('mobile bar shows 4 destinations + More; More opens the remaining sections', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    const { bottom } = navs();
    expect(
      within(bottom)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Today', 'Planner', 'Calendar', 'Shopping']);

    await user.click(within(bottom).getByRole('button', { name: 'More' }));
    const sheet = screen.getByRole('dialog', { name: 'More' });
    const labels = within(sheet)
      .getAllByRole('button')
      .map((b) => b.querySelector('[data-nav-label]')?.textContent)
      .filter(Boolean);
    expect(labels).toEqual([
      'Food Inventory',
      'Kitchen Stock',
      'Smart Suggestions',
      'Meal History',
      'Household & Settings',
    ]);
  });

  it('navigating from the More sheet opens the section and closes the sheet', async () => {
    const user = userEvent.setup();
    const router = renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    await user.click(within(navs().bottom).getByRole('button', { name: 'More' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'More' })).getByText('Kitchen Stock'),
    );
    expect(router.state.location.pathname).toBe('/stock');
    expect(await screen.findByRole('heading', { level: 1, name: 'Kitchen Stock' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('marks the current section as active', async () => {
    renderAt('/shopping');
    await screen.findByRole('heading', { level: 1, name: 'Shopping List' });
    const { sidebar, bottom } = navs();
    expect(within(sidebar).getByRole('link', { name: 'Shopping List' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(bottom).getByRole('link', { name: 'Shopping' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('every section route renders its page heading', async () => {
    const expected: Record<string, string> = {
      '/calendar': 'Calendar',
      '/planner': 'Menu Planner',
      '/inventory': 'Food Inventory',
      '/stock': 'Kitchen Stock',
      '/shopping': 'Shopping List',
      '/suggestions': 'Smart Suggestions',
      '/history': 'Meal History',
    };
    for (const [path, heading] of Object.entries(expected)) {
      renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
      cleanup();
    }
  });

  it('unknown paths show a not-found page inside the shell', async () => {
    renderAt('/does-not-exist');
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
  });
});
