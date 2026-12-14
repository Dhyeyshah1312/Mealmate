import { expect, household, test } from './fake-supabase';

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test('signed-out visitors are sent to sign-in and returned afterwards', async ({
  page,
  supabase,
}) => {
  supabase.withHousehold();
  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcalendar$/);

  await expect(page.getByRole('heading', { name: /who.s here/i })).toBeVisible();
  await page.getByRole('button', { name: 'Dhyey' }).click();
  await expect(page).toHaveURL('/calendar');
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
});

test('profile buttons are shown on sign-in page', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Dhyey' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prasham' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Smit' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Harsh' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hitesh Bhai' })).toBeVisible();
});

test('a new user sets up a household with Ahmedabad defaults', async ({ page, supabase }) => {
  await supabase.signIn();
  await page.goto('/');
  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByRole('heading', { name: 'Set up your household' })).toBeVisible();
  await expect(page.getByLabel('Place name')).toHaveValue('Ahmedabad, Gujarat');
  await expect(page.getByLabel('Timezone')).toHaveValue('Asia/Kolkata');

  await page.getByLabel('Household name').fill('Shah Family');
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page).toHaveURL('/');
  expect(supabase.created).toEqual([
    {
      p_name: 'Shah Family',
      p_timezone: 'Asia/Kolkata',
      p_location_name: 'Ahmedabad, Gujarat',
      p_latitude: 23.0225,
      p_longitude: 72.5714,
    },
  ]);
  await expect(page.getByText('Shah Family').filter({ visible: true }).first()).toBeVisible();
});

test('an admin edits the household location and timezone', async ({ page, supabase }) => {
  supabase.withHousehold();
  await supabase.signIn();
  await page.goto('/settings');
  await page.getByLabel('Place name').fill('Surat, Gujarat');
  await page.getByLabel('Latitude').fill('21.1702');
  await page.getByLabel('Longitude').fill('72.8311');
  await page.getByLabel('Timezone').selectOption('Asia/Kolkata');
  await page.getByRole('button', { name: 'Save household' }).click();
  await expect(page.getByText('Household saved')).toBeVisible();
  expect(supabase.memberships[0]!.household).toMatchObject({
    location_name: 'Surat, Gujarat',
    latitude: 21.1702,
    longitude: 72.8311,
  });
});

test('a member sees household details read-only', async ({ page, supabase }) => {
  supabase.withHousehold(household(), 'member');
  await supabase.signIn();
  await page.goto('/settings');
  await expect(page.getByLabel('Household name')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save household' })).toHaveCount(0);
});

test('switching between two households', async ({ page, supabase, isMobile }) => {
  supabase
    .withHousehold()
    .withHousehold(household({ id: '10000000-0000-4000-8000-0000000000f3', name: 'Patel Home' }));
  await supabase.signIn();
  await page.goto('/settings');
  await expect(page.getByLabel('Household name')).toHaveValue('Shah Family');
  const switcher = isMobile
    ? page.getByRole('main').getByLabel('Current household')
    : page.getByTestId('sidebar').getByLabel('Current household');
  await switcher.selectOption({ label: 'Patel Home' });
  await expect(page.getByLabel('Household name')).toHaveValue('Patel Home');
  expect(supabase.profile.last_household_id).toBe('10000000-0000-4000-8000-0000000000f3');
});

test('sign out returns to the sign-in page and clears the session', async ({ page, supabase }) => {
  supabase.withHousehold();
  await supabase.signIn();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
});
