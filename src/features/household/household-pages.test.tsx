import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/routes';
import {
  fakeMembership,
  fakePreferences,
  FAKE_USER,
  readyHousehold,
  TestProviders,
} from '@/test/fakes';
import type { HouseholdState } from './household-context';

const api = vi.hoisted(() => ({
  createHousehold: vi.fn(),
  updateHousehold: vi.fn(),
  updateDisplayName: vi.fn(),
  fetchMembers: vi.fn(),
  fetchPreferences: vi.fn(),
  setMembersCanEditCatalogue: vi.fn(),
}));
vi.mock('./api', () => api);
const calendarApi = vi.hoisted(() => ({
  updateCalendarPreferences: vi.fn(),
  updateCookingDays: vi.fn(),
}));
vi.mock('@/features/calendar/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...calendarApi,
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchMembers.mockResolvedValue([
    { user_id: FAKE_USER.id, role: 'admin', joined_at: '2026-12-01', display_name: 'Parent' },
    { user_id: 'u2', role: 'member', joined_at: '2026-12-02', display_name: 'Riya' },
  ]);
  api.fetchPreferences.mockResolvedValue(fakePreferences());
  calendarApi.updateCalendarPreferences.mockResolvedValue(undefined);
  calendarApi.updateCookingDays.mockResolvedValue(undefined);
  api.setMembersCanEditCatalogue.mockResolvedValue(undefined);
});

function renderAt(path: string, household: HouseholdState = readyHousehold()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <TestProviders household={household}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
  return router;
}

describe('Onboarding', () => {
  it('creates a household with the Ahmedabad defaults and opens the dashboard', async () => {
    const user = userEvent.setup();
    api.createHousehold.mockResolvedValue('new-id');
    const router = renderAt('/onboarding', readyHousehold([]));
    await user.type(await screen.findByLabelText('Household name'), 'Shah Family');
    await user.click(screen.getByRole('button', { name: 'Create household' }));
    expect(api.createHousehold).toHaveBeenCalledWith({
      name: 'Shah Family',
      locationName: 'Ahmedabad, Gujarat',
      latitude: 23.0225,
      longitude: 72.5714,
      timezone: 'Asia/Kolkata',
    });
    expect(router.state.location.pathname).toBe('/');
  });

  it('lets the location be changed before creating', async () => {
    const user = userEvent.setup();
    api.createHousehold.mockResolvedValue('new-id');
    renderAt('/onboarding', readyHousehold([]));
    await user.type(await screen.findByLabelText('Household name'), 'Mehta');
    const place = screen.getByLabelText('Place name');
    await user.clear(place);
    await user.type(place, 'Mumbai');
    await user.clear(screen.getByLabelText('Latitude'));
    await user.type(screen.getByLabelText('Latitude'), '19.076');
    await user.clear(screen.getByLabelText('Longitude'));
    await user.type(screen.getByLabelText('Longitude'), '72.8777');
    await user.click(screen.getByRole('button', { name: 'Create household' }));
    expect(api.createHousehold).toHaveBeenCalledWith(
      expect.objectContaining({ locationName: 'Mumbai', latitude: 19.076, longitude: 72.8777 }),
    );
  });

  it('shows validation errors and does not submit', async () => {
    const user = userEvent.setup();
    renderAt('/onboarding', readyHousehold([]));
    await user.clear(await screen.findByLabelText('Longitude'));
    await user.click(screen.getByRole('button', { name: 'Create household' }));
    expect(screen.getByText('Give your household a name')).toBeInTheDocument();
    expect(screen.getByText(/Enter both latitude and longitude/)).toBeInTheDocument();
    expect(api.createHousehold).not.toHaveBeenCalled();
  });

  it('shows a friendly server error', async () => {
    const user = userEvent.setup();
    api.createHousehold.mockRejectedValue(new TypeError('Failed to fetch'));
    renderAt('/onboarding', readyHousehold([]));
    await user.type(await screen.findByLabelText('Household name'), 'Shah');
    await user.click(screen.getByRole('button', { name: 'Create household' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/connection/i);
  });
});

describe('Household & Settings', () => {
  it('admins can edit and save household details', async () => {
    const user = userEvent.setup();
    api.updateHousehold.mockResolvedValue(undefined);
    renderAt('/settings');
    const name = await screen.findByLabelText('Household name');
    expect(name).toBeEnabled();
    await user.clear(name);
    await user.type(name, 'Shah Parivar');
    await user.selectOptions(screen.getByLabelText('Timezone'), 'Europe/London');
    await user.click(screen.getByRole('button', { name: 'Save household' }));
    expect(api.updateHousehold).toHaveBeenCalledWith(
      fakeMembership().household.id,
      expect.objectContaining({
        name: 'Shah Parivar',
        timezone: 'Europe/London',
        latitude: 23.0225,
      }),
    );
  });

  it('members see household details read-only', async () => {
    renderAt('/settings', readyHousehold([fakeMembership({}, 'member')]));
    expect(await screen.findByLabelText('Household name')).toBeDisabled();
    expect(screen.getByLabelText('Latitude')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save household' })).not.toBeInTheDocument();
    expect(screen.getByText('View only')).toBeInTheDocument();
  });

  it('lists members by display name with roles', async () => {
    renderAt('/settings');
    const riya = await screen.findByText('Riya');
    expect(within(riya.closest('li')!).getByText('Member')).toBeInTheDocument();
    expect(screen.getByText('(you)')).toBeInTheDocument();
  });

  it('shows the calendar settings: only Pacham/Atham/Chovdas, both pakshas, Sunday cook holiday', async () => {
    renderAt('/settings');
    const form = await screen.findByRole('form', { name: 'Calendar settings' });
    const f = within(form);
    for (const t of ['Pacham (5)', 'Atham (8)', 'Chovdas (14)'])
      expect(f.getByText(t)).toBeInTheDocument();
    expect(f.getByRole('button', { name: /Sud/ })).toHaveAttribute('aria-pressed', 'true');
    expect(f.getByRole('button', { name: /Vad/ })).toHaveAttribute('aria-pressed', 'true');
    expect(f.getByRole('button', { name: 'Sunday' })).toHaveAttribute('aria-pressed', 'true');
    expect(f.getByRole('radio', { name: /Provisional \(basic rule\)/ })).toBeChecked();
    // Ek-tithi / Be-tithi stay unavailable until the family confirms them.
    expect(f.getByRole('radio', { name: /Tapagachh Ek-tithi/ })).toBeDisabled();
    expect(f.getByRole('radio', { name: /Tapagachh Be-tithi/ })).toBeDisabled();
    // Bank holidays are off by default.
    expect(f.getByRole('checkbox', { name: /Bank holidays/ })).not.toBeChecked();
    expect(f.getByRole('checkbox', { name: /Gujarat public holidays/ })).toBeChecked();
    expect(f.getByRole('button', { name: 'Save calendar settings' })).toBeDisabled();
  });

  it('admins can change and save calendar settings', async () => {
    const user = userEvent.setup();
    renderAt('/settings');
    const form = await screen.findByRole('form', { name: 'Calendar settings' });
    const f = within(form);
    await user.click(f.getByRole('button', { name: /Vad/ }));
    await user.click(f.getByRole('checkbox', { name: /Bank holidays/ }));
    await user.click(f.getByRole('button', { name: 'Saturday' }));
    await user.click(f.getByRole('button', { name: 'Save calendar settings' }));
    const id = fakeMembership().household.id;
    await vi.waitFor(() =>
      expect(calendarApi.updateCalendarPreferences).toHaveBeenCalledWith(id, {
        jain_pakshas: ['sud'],
        jain_convention_code: 'provisional_basic',
        sunrise_convention: 'upper_limb_refraction',
        holiday_regions: ['IN', 'IN-GJ'],
        holiday_types: [
          'national',
          'central_gazetted',
          'state_public',
          'optional',
          'festival',
          'bank',
        ],
      }),
    );
    expect(calendarApi.updateCookingDays).toHaveBeenCalledWith(id, {
      cook_holiday_weekdays: [0, 6],
      week_starts_on: 1,
    });
  });

  it('requires at least one paksha', async () => {
    const user = userEvent.setup();
    renderAt('/settings');
    const f = within(await screen.findByRole('form', { name: 'Calendar settings' }));
    await user.click(f.getByRole('button', { name: /Sud/ }));
    await user.click(f.getByRole('button', { name: /Vad/ }));
    await user.click(f.getByRole('button', { name: 'Save calendar settings' }));
    expect(await f.findByText('Choose at least one paksha.')).toBeInTheDocument();
    expect(calendarApi.updateCalendarPreferences).not.toHaveBeenCalled();
  });

  it('members see calendar settings read-only', async () => {
    renderAt('/settings', readyHousehold([fakeMembership({}, 'member')]));
    const f = within(await screen.findByRole('form', { name: 'Calendar settings' }));
    expect(f.getByRole('button', { name: /Sud/ })).toBeDisabled();
    expect(f.getByRole('button', { name: 'Sunday' })).toBeDisabled();
    expect(f.getByRole('checkbox', { name: /Bank holidays/ })).toBeDisabled();
    expect(f.queryByRole('button', { name: 'Save calendar settings' })).not.toBeInTheDocument();
    expect(screen.getByText(/Only an admin can change these/)).toBeInTheDocument();
  });

  it('admins can let members edit the dish catalogue (off by default)', async () => {
    const user = userEvent.setup();
    renderAt('/settings');
    const toggle = await screen.findByRole('checkbox', {
      name: /Members can edit the dish catalogue/,
    });
    await vi.waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(api.setMembersCanEditCatalogue).toHaveBeenCalledWith(
      fakeMembership().household.id,
      true,
    );
  });

  it('members cannot change the catalogue permission', async () => {
    renderAt('/settings', readyHousehold([fakeMembership({}, 'member')]));
    const toggle = await screen.findByRole('checkbox', {
      name: /Members can edit the dish catalogue/,
    });
    expect(toggle).toBeDisabled();
  });

  it('saves the display name', async () => {
    const user = userEvent.setup();
    api.updateDisplayName.mockResolvedValue(undefined);
    renderAt('/settings');
    const field = await screen.findByLabelText('Your name');
    await user.clear(field);
    await user.type(field, 'Dhruv');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(api.updateDisplayName).toHaveBeenCalledWith(FAKE_USER.id, 'Dhruv');
  });

  it('shows a switcher when the user belongs to several households', async () => {
    const two = [
      fakeMembership(),
      fakeMembership({ id: '10000000-0000-4000-8000-000000000002', name: 'Patel Home' }, 'member'),
    ];
    renderAt('/settings', readyHousehold(two));
    const switchers = await screen.findAllByLabelText('Current household');
    expect(switchers.length).toBeGreaterThan(0);
    expect(within(switchers[0]!).getByRole('option', { name: 'Patel Home' })).toBeInTheDocument();
  });
});

describe('Dashboard', () => {
  it('uses the household timezone for today', async () => {
    renderAt('/', readyHousehold([fakeMembership({ timezone: 'Pacific/Kiritimati' })]));
    const heading = await screen.findByRole('heading', { level: 1 });
    const expected = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Pacific/Kiritimati',
      weekday: 'long',
    }).format(new Date());
    expect(heading.textContent).toContain(expected);
  });
});
