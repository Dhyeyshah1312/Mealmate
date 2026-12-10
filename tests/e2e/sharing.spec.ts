import type { Browser, Page } from '@playwright/test';
import { expect, household, test, type FakeSupabase } from './fake-supabase';

const HOME = household();
const KOBI = 'dish-regular-sabzi-kobi';
const CHANA = 'dish-kathol-chana';
const MAG = 'dish-kathol-mag';
const NOW = new Date('2026-12-09T04:30:00Z'); // Wed 9 Dec 2026, 10:00 IST

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page, supabase }) => {
  await page.clock.setFixedTime(NOW);
  supabase.todayOverride = '2026-12-09';
  // Invite expiry is computed by the fake server; keep it on the same fixed clock.
  supabase.nowOverride = NOW;
});

/** A second phone, served by the same fake (same household data). */
async function secondPhone(browser: Browser, supabase: FakeSupabase, signIn = true): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await supabase.attach(page, { signIn });
  return page;
}

test.describe('members and invites (admin)', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(HOME, 'admin');
    supabase.sharing.members = [{ user_id: 'u-riya', role: 'member', display_name: 'Riya' }];
    await supabase.signIn();
  });

  test('create a one-time member invite link, see it listed, then revoke it', async ({
    page,
    supabase,
  }) => {
    await page.goto('/settings');
    const members = page.getByRole('list', { name: 'Household members' });
    await expect(members.getByRole('listitem')).toHaveCount(2);

    await page.getByRole('radio', { name: 'Member' }).click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const link = page.getByRole('region', { name: /Invite link for a new member/ });
    const token = supabase.sharing.invites[0]!.token;
    await expect(link.getByLabel('Link')).toHaveValue(new RegExp(`/invite#${token}$`));
    await expect(link).toContainText('shown only once');
    expect(supabase.sharing.calls[0]).toEqual({
      fn: 'create_invite',
      body: { p_household: HOME.id, p_role: 'member', p_expires_in_days: 7, p_max_uses: 1 },
    });
    await link.getByRole('button', { name: 'Done' }).click();
    await expect(link).toBeHidden();

    const open = page.getByRole('list', { name: 'Open invites' });
    await expect(open.getByRole('listitem')).toHaveCount(1);
    await expect(open).toContainText('Expires 16 Dec 2026');
    // The raw token never comes back from the server after creation.
    await expect(page.getByText(token)).toHaveCount(0);

    await open.getByRole('button', { name: 'Revoke member invite' }).click();
    await open.getByRole('button', { name: 'Revoke invite' }).click();
    await expect(page.getByRole('list', { name: 'Open invites' })).toHaveCount(0);
    expect(supabase.sharing.invites[0]!.revoked_at).not.toBeNull();
  });

  test('an admin invite can be created too', async ({ page, supabase }) => {
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Admin' }).click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    await expect(page.getByRole('region', { name: /Invite link for a new admin/ })).toBeVisible();
    expect(supabase.sharing.invites[0]!.role).toBe('admin');
  });

  test('change a role and remove a member (with confirmation)', async ({ page, supabase }) => {
    await page.goto('/settings');
    await page.getByLabel('Role for Riya').selectOption('admin');
    await expect(page.getByText('Riya is now admin')).toBeVisible();
    expect(supabase.sharing.members[0]!.role).toBe('admin');

    await page.getByRole('button', { name: 'Remove Riya' }).click();
    await page.getByRole('button', { name: 'Remove Riya' }).click();
    await expect(page.getByText('Riya removed')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Household members' }).getByRole('listitem'),
    ).toHaveCount(1);
    expect(supabase.sharing.members).toEqual([]);
  });

  test('the only admin cannot demote themselves or leave', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByLabel('Role for family')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Leave' })).toBeDisabled();
  });
});

test.describe('members (member role)', () => {
  test('a member sees the list but no invite, role or remove controls', async ({
    page,
    supabase,
  }) => {
    supabase.withHousehold(HOME, 'member');
    supabase.sharing.members = [{ user_id: 'u-asha', role: 'admin', display_name: 'Asha' }];
    await supabase.signIn();
    await page.goto('/settings');
    await expect(
      page.getByText('Only a household admin can invite people or change roles.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create invite link' })).toHaveCount(0);
    await expect(page.getByLabel('Role for Asha')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove Asha' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'New Cook View link' })).toHaveCount(0);
  });
});

test.describe('accepting an invite', () => {
  const PATEL = {
    household_id: '30000000-0000-4000-8000-0000000000e2',
    household_name: 'Patel Home',
  };

  test('signed out: sign in with a code, then join; the token leaves the address bar', async ({
    page,
    supabase,
  }) => {
    const invite = supabase.sharing.addInvite(PATEL);
    await page.goto(`/invite#${invite.token}`);
    await expect(page).toHaveURL('/invite');
    await page.getByRole('link', { name: 'Sign in to continue' }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite$/);
    await page.getByLabel('Email address').fill('family@example.com');
    await page.getByRole('button', { name: 'Email me a sign-in code' }).click();
    await page.getByLabel('Sign-in code').fill('123456');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL('/invite');
    await expect(page.getByText('Join Patel Home as a member?')).toBeVisible();
    await page.getByRole('button', { name: 'Join household' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByText('Patel Home').filter({ visible: true }).first()).toBeVisible();
    expect(invite.use_count).toBe(1);
    expect(supabase.memberships.map((m) => [m.household.name, m.role])).toEqual([
      ['Patel Home', 'member'],
    ]);
    // The pending token is gone from this device.
    expect(await page.evaluate(() => localStorage.getItem('mealmate.pendingInvite'))).toBeNull();
  });

  test('already a member: no use consumed, offers to open the household', async ({
    page,
    supabase,
  }) => {
    supabase.withHousehold(HOME, 'member');
    await supabase.signIn();
    const invite = supabase.sharing.addInvite({
      household_id: HOME.id,
      household_name: HOME.name,
      role: 'admin',
    });
    await page.goto(`/invite#${invite.token}`);
    await expect(page.getByText('You are already a member of Shah Family.')).toBeVisible();
    await page.getByRole('button', { name: 'Open Shah Family' }).click();
    await expect(page).toHaveURL('/');
    expect(invite.use_count).toBe(0);
    expect(supabase.memberships[0]!.role).toBe('member');
  });

  test('revoked, expired, used and malformed links are refused safely', async ({
    page,
    supabase,
  }) => {
    await supabase.signIn();
    const revoked = supabase.sharing.addInvite({ ...PATEL, revoked_at: '2026-12-08T00:00:00Z' });
    const expired = supabase.sharing.addInvite({ ...PATEL, expires_at: '2026-12-01T00:00:00Z' });
    const used = supabase.sharing.addInvite({ ...PATEL, use_count: 1 });

    for (const [token, text] of [
      [revoked.token, 'not valid'],
      [expired.token, 'has expired'],
      [used.token, 'already been used'],
    ] as const) {
      await page.goto(`/invite#${token}`);
      await expect(page.getByRole('alert')).toContainText(text);
      await expect(page.getByRole('button', { name: 'Join household' })).toHaveCount(0);
    }
    await page.goto('/invite#not-a-real-token');
    await expect(page.getByText('This invite link is incomplete')).toBeVisible();
    expect(supabase.memberships).toEqual([]);
  });
});

test.describe('Cook View', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(HOME, 'admin');
    supabase.addPlan({
      plan_date: '2026-12-09',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      notes: 'Less oil please',
      items: [
        { dish_id: KOBI, custom_name: null, role: 'primary' },
        { dish_id: 'dish-main-accompaniments-roti', custom_name: null, role: 'accompaniment' },
      ],
    });
    supabase.addPlan({
      plan_date: '2026-12-09',
      slot: 'dinner',
      status: 'planned',
      approval: 'draft',
      notes: null,
      items: [{ dish_id: null, custom_name: 'Secret draft', role: 'dinner_dish' }],
    });
    supabase.addPlan({
      plan_date: '2026-12-10',
      slot: 'dinner',
      status: 'outside_food',
      approval: 'approved',
      notes: null,
      items: [],
    });
    const kobi = supabase.catalogue.dishes.find((d) => d.id === KOBI)!;
    kobi.prep_notes = 'No onion, no garlic';
  });

  test('admin creates a PIN link; the cook opens it, enters the PIN, sees a read-only menu', async ({
    page,
    supabase,
    browser,
  }) => {
    await supabase.signIn();
    await page.goto('/settings');
    await page.getByRole('button', { name: 'New Cook View link' }).click();
    await page.getByLabel('Name for this link').fill('Kitchen phone');
    await page.getByLabel('PIN (optional)').fill('12');
    await page.getByRole('button', { name: 'Create link' }).click();
    await expect(page.getByText('Use 4 to 8 digits')).toBeVisible();
    expect(supabase.sharing.cookLinks).toHaveLength(0);
    await page.getByLabel('PIN (optional)').fill('2468');
    await page.getByRole('button', { name: 'Create link' }).click();
    const region = page.getByRole('region', { name: 'Cook View link' });
    const link = supabase.sharing.cookLinks[0]!;
    await expect(region.getByLabel('Link')).toHaveValue(new RegExp(`/cook#${link.token}$`));
    await region.getByRole('button', { name: 'Done' }).click();
    const list = page.getByRole('list', { name: 'Cook View links' });
    await expect(list).toContainText('Kitchen phone');
    await expect(list).toContainText('PIN');
    await expect(list).toContainText('not used yet');

    // The cook's phone: not signed in, no account.
    const cook = await secondPhone(browser, supabase, false);
    await cook.goto(`/cook#${link.token}`);
    await expect(cook).toHaveURL('/cook');
    await cook.getByLabel('Enter the PIN').fill('1111');
    await cook.getByRole('button', { name: 'Open menu' }).click();
    await expect(cook.getByRole('alert')).toContainText('Wrong PIN. 4 tries left');
    await cook.getByLabel('Enter the PIN').fill('2468');
    await cook.getByRole('button', { name: 'Open menu' }).click();

    await expect(cook.getByRole('heading', { level: 1, name: 'Shah Family' })).toBeVisible();
    const today = cook.getByRole('region', { name: 'Today · Wednesday, 9 December' });
    await expect(today).toContainText('Kobi');
    await expect(today).toContainText('With Roti');
    await expect(today).toContainText('No onion, no garlic');
    await expect(today).toContainText('Less oil please');
    await expect(today).toContainText('Menu not final yet');
    await expect(cook.getByText('Secret draft')).toHaveCount(0);
    const tomorrow = cook.getByRole('region', { name: 'Tomorrow · Thursday, 10 December' });
    await expect(tomorrow).toContainText('Eating out · no cooking');
    // Read-only: no editing controls at all.
    await expect(cook.getByRole('textbox')).toHaveCount(0);
    await expect(cook.getByRole('combobox')).toHaveCount(0);
    // Only the session token is stored on the phone — never the link token or the PIN.
    const stored = await cook.evaluate(() => JSON.stringify(localStorage));
    expect(stored).not.toContain(link.token);
    expect(stored).not.toContain('2468');
    expect(stored).toContain(link.sessions[0]!);

    // Reopening the app later keeps working without the link.
    await cook.goto('/cook');
    await expect(cook.getByRole('heading', { level: 1, name: 'Shah Family' })).toBeVisible();
    await cook.context().close();
  });

  test('revoking the link stops an open Cook View on its next refresh', async ({
    page,
    supabase,
    browser,
  }) => {
    const link = supabase.sharing.addCookLink({ label: 'Kitchen phone' });
    const cook = await secondPhone(browser, supabase, false);
    await cook.goto(`/cook#${link.token}`);
    await expect(cook.getByText('Kobi')).toBeVisible();

    await supabase.signIn();
    await page.goto('/settings');
    const list = page.getByRole('list', { name: 'Cook View links' });
    await list.getByRole('button', { name: 'Revoke Kitchen phone' }).click();
    await list.getByRole('button', { name: 'Revoke link' }).click();
    await expect(list).toContainText('Revoked');
    expect(link.sessions).toEqual([]);

    await cook.getByRole('button', { name: 'Refresh' }).click();
    await expect(cook.getByText('Link not working')).toBeVisible();
    await expect(cook.getByText('Kobi')).toHaveCount(0);
    expect(await cook.evaluate(() => localStorage.getItem('mealmate.cookSession'))).toBeNull();
    await cook.goto(`/cook#${link.token}`);
    await expect(cook.getByText('Link not working')).toBeVisible();
    await cook.context().close();
  });

  test('five wrong PINs lock the link; an admin can reset the PIN', async ({ page, supabase }) => {
    const link = supabase.sharing.addCookLink({ pin: '2468' });
    await page.goto(`/cook#${link.token}`);
    for (let i = 0; i < 5; i++) {
      await page.getByLabel('Enter the PIN').fill('0000');
      await page.getByRole('button', { name: 'Open menu' }).click();
      if (i < 4) await expect(page.getByRole('alert')).toContainText(`${4 - i} tr`);
    }
    await expect(page.getByText('Too many wrong PINs')).toBeVisible();
    await expect(page.getByText(/locked for \d+ more minutes/)).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Too many wrong PINs')).toBeVisible();
    expect(link.locked_until).not.toBeNull();
  });

  test('a link without a PIN opens directly; invalid links say so', async ({ page, supabase }) => {
    const link = supabase.sharing.addCookLink();
    await page.goto(`/cook#${'A'.repeat(43)}`);
    await expect(page.getByText('Link not working')).toBeVisible();
    await page.goto('/cook');
    await expect(page.getByText('No menu open on this phone')).toBeVisible();
    await page.goto(`/cook#${link.token}`);
    await expect(page.getByText('Kobi')).toBeVisible();
    await page.getByRole('button', { name: 'Close on this phone' }).click();
    await expect(page.getByText('No menu open on this phone')).toBeVisible();
    expect(link.sessions).toEqual([]);
  });
});

test.describe('realtime: two phones', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(HOME, 'admin');
    await supabase.signIn();
  });

  test('a meal planned on one phone appears on the other without refreshing', async ({
    page,
    supabase,
    browser,
  }) => {
    const phoneB = await secondPhone(browser, supabase);
    await page.goto('/planner');
    await phoneB.goto('/planner');
    await expect(phoneB.getByTestId('week-range')).toHaveText('7 – 13 Dec 2026');
    await expect.poll(() => supabase.realtime.subscribers(HOME.id)).toBe(2);
    const requestsBefore = supabase.realtime.pushed.length;

    await page.getByRole('button', { name: 'Lunch on Tuesday, 8 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Kathol' }).click();
    await sheet.getByRole('radio', { name: 'Mag' }).check();
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheet).toBeHidden();

    await expect(phoneB.getByTestId('day-2026-12-08')).toContainText('Mag');
    expect(supabase.realtime.pushed.slice(requestsBefore)).toEqual([
      { householdId: HOME.id, area: 'plans' },
    ]);
    await phoneB.context().close();
  });

  test('stale-write protection still applies: an open editor is never silently updated', async ({
    page,
    supabase,
    browser,
  }) => {
    supabase.addPlan({
      plan_date: '2026-12-08',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      notes: null,
      items: [{ dish_id: CHANA, custom_name: null, role: 'primary' }],
    });
    const phoneB = await secondPhone(browser, supabase);
    await page.goto('/planner');
    await phoneB.goto('/planner');
    await expect.poll(() => supabase.realtime.subscribers(HOME.id)).toBe(2);

    // Phone A starts editing Tuesday's lunch…
    await page.getByRole('button', { name: 'Lunch on Tuesday, 8 December 2026' }).click();
    const sheetA = page.getByRole('dialog');
    await sheetA.getByRole('radio', { name: 'Mag' }).check();

    // …while phone B changes the same meal.
    await phoneB.getByRole('button', { name: 'Lunch on Tuesday, 8 December 2026' }).click();
    const sheetB = phoneB.getByRole('dialog');
    await sheetB.getByRole('radio', { name: 'Regular Sabzi' }).click();
    await sheetB.getByRole('radio', { name: 'Kobi' }).check();
    await sheetB.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheetB).toBeHidden();

    // Phone A's week updates live behind the open sheet, but the sheet keeps A's edit…
    await expect(page.getByTestId('day-2026-12-08')).toContainText('Kobi');
    await expect(sheetA.getByRole('radio', { name: 'Mag' })).toBeChecked();
    // …and saving it is refused instead of overwriting B's change.
    await sheetA.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheetA.getByText('This meal was changed by someone else')).toBeVisible();
    expect(supabase.plans[0]!.items[0]!.dish_id).toBe(KOBI);
    expect(supabase.plans[0]!.items[0]!.dish_id).not.toBe(MAG);
    await phoneB.context().close();
  });

  test('after the connection drops, the app reconnects and catches up', async ({
    page,
    supabase,
  }) => {
    await page.goto('/planner');
    await expect.poll(() => supabase.realtime.subscribers(HOME.id)).toBe(1);
    await supabase.realtime.dropAll();
    // A change made while this phone was disconnected (no event reaches it).
    supabase.addPlan({
      plan_date: '2026-12-10',
      slot: 'dinner',
      status: 'planned',
      approval: 'approved',
      notes: null,
      items: [{ dish_id: null, custom_name: 'Khichdi', role: 'dinner_dish' }],
    });
    // realtime-js reconnects on its own; the app then refetches everything once.
    await expect.poll(() => supabase.realtime.subscribers(HOME.id), { timeout: 20_000 }).toBe(1);
    await expect(page.getByTestId('day-2026-12-10')).toContainText('Khichdi', { timeout: 10_000 });
  });

  test('an invite created on one phone shows up in the other phone’s settings', async ({
    page,
    supabase,
    browser,
  }) => {
    const phoneB = await secondPhone(browser, supabase);
    await page.goto('/settings');
    await phoneB.goto('/settings');
    await expect.poll(() => supabase.realtime.subscribers(HOME.id)).toBe(2);
    await page.getByRole('button', { name: 'Create invite link' }).click();
    await expect(
      phoneB.getByRole('list', { name: 'Open invites' }).getByRole('listitem'),
    ).toHaveCount(1);
    await phoneB.context().close();
  });
});
