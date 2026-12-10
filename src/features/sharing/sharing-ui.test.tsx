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
import type { AuthState } from '@/features/auth/auth-context';
import type { HouseholdState } from '@/features/household/household-context';

const TOKEN = 'abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1234';

// The cook page needs a configured client to render; every call it makes is mocked below.
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  requireSupabase: () => {
    throw new Error('Unexpected Supabase call in a unit test');
  },
}));
// Realtime has its own tests (useHouseholdRealtime.test.tsx).
vi.mock('./HouseholdRealtime', () => ({ HouseholdRealtime: () => null }));
const householdApi = vi.hoisted(() => ({
  fetchMembers: vi.fn(),
  fetchPreferences: vi.fn(),
  setMembersCanEditCatalogue: vi.fn(),
}));
vi.mock('@/features/household/api', async (orig) => ({
  ...(await orig<object>()),
  ...householdApi,
}));
const sharingApi = vi.hoisted(() => ({
  fetchInvites: vi.fn(),
  createInvite: vi.fn(),
  revokeInvite: vi.fn(),
  previewInvite: vi.fn(),
  acceptInvite: vi.fn(),
  setMemberRole: vi.fn(),
  removeMember: vi.fn(),
  fetchCookLinks: vi.fn(),
  createCookLink: vi.fn(),
  updateCookLink: vi.fn(),
  setCookLinkPin: vi.fn(),
  revokeCookLink: vi.fn(),
  deleteCookLink: vi.fn(),
}));
vi.mock('./api', async (orig) => ({ ...(await orig<object>()), ...sharingApi }));
const cookApi = vi.hoisted(() => ({
  openCookSession: vi.fn(),
  fetchCookMenu: vi.fn(),
  endCookSession: vi.fn(),
}));
vi.mock('@/features/cook/api', async (orig) => ({ ...(await orig<object>()), ...cookApi }));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  householdApi.fetchMembers.mockResolvedValue([
    { user_id: FAKE_USER.id, role: 'admin', joined_at: '2026-12-01', display_name: 'Parent' },
    { user_id: 'u2', role: 'member', joined_at: '2026-12-02', display_name: 'Riya' },
  ]);
  householdApi.fetchPreferences.mockResolvedValue(fakePreferences());
  sharingApi.fetchInvites.mockResolvedValue([]);
  sharingApi.fetchCookLinks.mockResolvedValue([]);
});

function renderAt(path: string, household: HouseholdState = readyHousehold(), auth?: AuthState) {
  window.history.replaceState(null, '', path);
  const router = createMemoryRouter(routes, { initialEntries: [path.replace(/#.*$/, '')] });
  render(
    <TestProviders household={household} auth={auth}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
  return router;
}

describe('Members card', () => {
  it('admin creates an invite and sees the one-time link', async () => {
    const user = userEvent.setup();
    sharingApi.createInvite.mockResolvedValue({
      id: 'i1',
      token: TOKEN,
      role: 'member',
      expires_at: '2026-12-16T04:30:00Z',
      max_uses: 1,
    });
    renderAt('/settings');
    await user.click(await screen.findByRole('button', { name: 'Create invite link' }));
    expect(sharingApi.createInvite).toHaveBeenCalledWith(fakeMembership().household.id, 'member');
    const region = await screen.findByRole('region', { name: /Invite link for a new member/ });
    expect(within(region).getByLabelText('Link')).toHaveValue(
      `${window.location.origin}/invite#${TOKEN}`,
    );
    expect(region).toHaveTextContent('expires on 16 Dec 2026');
  });

  it('lists only open invites and revokes after confirmation', async () => {
    const user = userEvent.setup();
    const base = {
      created_at: '2026-12-09T00:00:00Z',
      max_uses: 1,
      last_used_at: null,
      revoked_at: null,
    };
    sharingApi.fetchInvites.mockResolvedValue([
      { ...base, id: 'open', role: 'admin', expires_at: '2099-01-01T00:00:00Z', use_count: 0 },
      { ...base, id: 'used', role: 'member', expires_at: '2099-01-01T00:00:00Z', use_count: 1 },
      { ...base, id: 'old', role: 'member', expires_at: '2020-01-01T00:00:00Z', use_count: 0 },
    ]);
    sharingApi.revokeInvite.mockResolvedValue(undefined);
    renderAt('/settings');
    const list = await screen.findByRole('list', { name: 'Open invites' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await user.click(within(list).getByRole('button', { name: 'Revoke admin invite' }));
    expect(sharingApi.revokeInvite).not.toHaveBeenCalled();
    await user.click(within(list).getByRole('button', { name: 'Revoke invite' }));
    expect(sharingApi.revokeInvite).toHaveBeenCalledWith('open');
  });

  it('admin changes a role; the only admin cannot demote themselves', async () => {
    const user = userEvent.setup();
    sharingApi.setMemberRole.mockResolvedValue(undefined);
    renderAt('/settings');
    await user.selectOptions(await screen.findByLabelText('Role for Riya'), 'admin');
    expect(sharingApi.setMemberRole).toHaveBeenCalledWith(
      fakeMembership().household.id,
      'u2',
      'admin',
    );
    expect(screen.getByLabelText('Role for Parent')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeDisabled();
  });

  it('members get no invite, role or cook-link controls', async () => {
    renderAt('/settings', readyHousehold([fakeMembership({}, 'member')]));
    expect(
      await screen.findByText('Only a household admin can invite people or change roles.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create invite link' })).toBeNull();
    expect(screen.queryByLabelText('Role for Riya')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Riya' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New Cook View link' })).toBeNull();
    expect(sharingApi.fetchInvites).not.toHaveBeenCalled();
    expect(sharingApi.fetchCookLinks).not.toHaveBeenCalled();
  });
});

describe('Cook View links card', () => {
  it('validates the PIN and shows the new link once', async () => {
    const user = userEvent.setup();
    sharingApi.createCookLink.mockResolvedValue({ id: 'c1', token: TOKEN });
    renderAt('/settings');
    await user.click(await screen.findByRole('button', { name: 'New Cook View link' }));
    await user.type(screen.getByLabelText('PIN (optional)'), '12ab');
    // Letters are dropped as you type.
    expect(screen.getByLabelText('PIN (optional)')).toHaveValue('12');
    await user.click(screen.getByRole('button', { name: 'Create link' }));
    expect(screen.getByText('Use 4 to 8 digits')).toBeInTheDocument();
    expect(sharingApi.createCookLink).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('PIN (optional)'), '34');
    await user.click(screen.getByRole('button', { name: 'Create link' }));
    expect(sharingApi.createCookLink).toHaveBeenCalledWith(fakeMembership().household.id, {
      label: 'Kitchen phone',
      pin: '1234',
      upcomingDays: 1,
      showPrepNotes: true,
      expiresAt: null,
    });
    const region = await screen.findByRole('region', { name: 'Cook View link' });
    expect(within(region).getByLabelText('Link')).toHaveValue(
      `${window.location.origin}/cook#${TOKEN}`,
    );
  });

  it('shows status, never a hash, and revokes with confirmation', async () => {
    const user = userEvent.setup();
    sharingApi.fetchCookLinks.mockResolvedValue([
      {
        id: 'c1',
        label: 'Kitchen phone',
        has_pin: true,
        upcoming_days: 1,
        show_prep_notes: true,
        expires_at: null,
        revoked_at: null,
        locked_until: '2099-01-01T00:00:00Z',
        last_used_at: '2026-12-09T04:30:00Z',
        created_at: '2026-12-01T00:00:00Z',
      },
    ]);
    sharingApi.revokeCookLink.mockResolvedValue(undefined);
    renderAt('/settings');
    const list = await screen.findByRole('list', { name: 'Cook View links' });
    expect(list).toHaveTextContent('Active');
    expect(list).toHaveTextContent('PIN');
    expect(list).toHaveTextContent('Locked');
    expect(list).toHaveTextContent('last used 9 Dec 2026');
    expect(within(list).getByRole('button', { name: 'Reset PIN' })).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Revoke Kitchen phone' }));
    await user.click(within(list).getByRole('button', { name: 'Revoke link' }));
    expect(sharingApi.revokeCookLink).toHaveBeenCalledWith('c1');
  });
});

describe('Invite page', () => {
  it('signed out: keeps the token on the device, clears the address bar, asks to sign in', async () => {
    renderAt(`/invite#${TOKEN}`, readyHousehold([]), { status: 'signed-out' });
    expect(await screen.findByRole('link', { name: 'Sign in to continue' })).toHaveAttribute(
      'href',
      '/sign-in?next=%2Finvite',
    );
    expect(window.location.hash).toBe('');
    expect(window.localStorage.getItem('mealmate.pendingInvite')).toContain(TOKEN);
    expect(sharingApi.previewInvite).not.toHaveBeenCalled();
  });

  it('signed in: previews, joins and forgets the token', async () => {
    const user = userEvent.setup();
    sharingApi.previewInvite.mockResolvedValue({
      household_id: 'h9',
      household_name: 'Patel Home',
      role: 'member',
      already_member: false,
      expires_at: '2026-12-16T00:00:00Z',
    });
    sharingApi.acceptInvite.mockResolvedValue({ household_id: 'h9', already_member: false });
    const router = renderAt(`/invite#${TOKEN}`, readyHousehold([]));
    const join = await screen.findByRole('button', { name: 'Join household' });
    expect(document.body).toHaveTextContent('Join Patel Home as a member?');
    await user.click(join);
    expect(sharingApi.acceptInvite).toHaveBeenCalledWith(TOKEN);
    expect(window.localStorage.getItem('mealmate.pendingInvite')).toBeNull();
    expect(router.state.location.pathname).not.toBe('/invite');
  });

  it('shows the database message for an unusable invite', async () => {
    sharingApi.previewInvite.mockRejectedValue({
      code: 'MMINV',
      message: 'This invite link has expired. Ask a household admin for a new one.',
    });
    renderAt(`/invite#${TOKEN}`, readyHousehold([]));
    expect(await screen.findByRole('alert')).toHaveTextContent('This invite link has expired');
    expect(screen.queryByRole('button', { name: 'Join household' })).toBeNull();
  });

  it('an incomplete link says so', async () => {
    renderAt('/invite#nope', readyHousehold([]));
    expect(await screen.findByText('This invite link is incomplete')).toBeInTheDocument();
  });
});

describe('Cook page', () => {
  const menu = {
    status: 'ok',
    household_name: 'Shah Family',
    label: 'Kitchen phone',
    today: '2026-12-09',
    generated_at: '2026-12-09T04:30:00Z',
    show_prep_notes: true,
    days: [
      {
        date: '2026-12-09',
        cook_holiday: false,
        meals: [
          {
            slot: 'lunch',
            status: 'planned',
            notes: 'Less oil',
            items: [
              { name: 'Kobi', role: 'primary', prep_notes: 'No garlic' },
              { name: 'Roti', role: 'accompaniment', prep_notes: null },
              { name: 'Rice', role: 'accompaniment', prep_notes: null },
            ],
          },
          { slot: 'dinner', status: 'cook_holiday', notes: null, items: [] },
        ],
      },
    ],
  };

  it('asks for the PIN, reports wrong attempts, then shows the read-only menu', async () => {
    const user = userEvent.setup();
    cookApi.openCookSession
      .mockResolvedValueOnce({ status: 'pin_required' })
      .mockResolvedValueOnce({ status: 'wrong_pin', attempts_left: 2 })
      .mockResolvedValueOnce({ status: 'ok', session: 'S'.repeat(43), expires_at: 'x' });
    cookApi.fetchCookMenu.mockResolvedValue(menu);
    renderAt(`/cook#${TOKEN}`, readyHousehold([]), { status: 'signed-out' });
    const pin = await screen.findByLabelText('Enter the PIN');
    expect(window.location.hash).toBe('');
    expect(cookApi.openCookSession).toHaveBeenCalledWith(TOKEN, null);
    await user.type(pin, '1111');
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong PIN. 2 tries left');
    await user.clear(screen.getByLabelText('Enter the PIN'));
    await user.type(screen.getByLabelText('Enter the PIN'), '2468');
    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    expect(await screen.findByRole('heading', { name: 'Shah Family' })).toBeInTheDocument();
    expect(screen.getByText('Kobi')).toBeInTheDocument();
    expect(screen.getByText('No garlic')).toBeInTheDocument();
    expect(screen.getByText(/Roti, Rice/)).toBeInTheDocument();
    expect(screen.getByText('Less oil')).toBeInTheDocument();
    expect(screen.getByText('Cook Holiday')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(window.localStorage.getItem('mealmate.cookSession')).toBe('S'.repeat(43));
    expect(JSON.stringify(window.localStorage)).not.toContain(TOKEN);
  });

  it('a locked link explains the wait', async () => {
    cookApi.openCookSession.mockResolvedValue({
      status: 'locked',
      locked_until: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
    renderAt(`/cook#${TOKEN}`, readyHousehold([]), { status: 'signed-out' });
    expect(await screen.findByText('Too many wrong PINs')).toBeInTheDocument();
    expect(screen.getByText(/locked for 15 more minutes/)).toBeInTheDocument();
  });

  it('a revoked session is forgotten on this phone', async () => {
    window.localStorage.setItem('mealmate.cookSession', 'S'.repeat(43));
    cookApi.fetchCookMenu.mockResolvedValue({ status: 'invalid' });
    renderAt('/cook', readyHousehold([]), { status: 'signed-out' });
    expect(await screen.findByText('Link not working')).toBeInTheDocument();
    expect(window.localStorage.getItem('mealmate.cookSession')).toBeNull();
  });
});
