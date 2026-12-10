import { expect, household, test } from './fake-supabase';

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page }) => {
  // Wednesday 9 Dec 2026, 10:00 IST.
  await page.clock.setFixedTime(new Date('2026-12-09T04:30:00Z'));
});

// Calculated for Ahmedabad by the app's engine (provisional_basic): Sud Pacham falls on Mon 14 Dec 2026.
const SUD_PACHAM = '2026-12-14';

test.describe('calendar (admin)', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(household(), 'admin');
    await supabase.signIn();
  });

  test('month view: tithis, provisional parva, holidays, cook holiday, coverage notice', async ({
    page,
  }) => {
    await page.goto('/calendar');
    await expect(page.getByTestId('calendar-title')).toHaveText('December 2026');
    await expect(page.getByTestId(`day-${SUD_PACHAM}`)).toHaveAttribute(
      'aria-label',
      /Sud Pacham, Provisional/,
    );
    await expect(page.getByTestId('day-2026-12-25')).toHaveAttribute('aria-label', /Christmas Day/);
    await expect(page.getByTestId('day-2026-12-24')).toHaveAttribute(
      'aria-label',
      /Test optional holiday, unverified/,
    );
    // Bank holidays are off by default.
    await expect(page.getByTestId('day-2026-12-26')).not.toHaveAttribute('aria-label', /bank/i);
    await expect(page.getByTestId('day-2026-12-13')).toHaveAttribute('aria-label', /Cook Holiday/);
    await expect(page.getByTestId('day-2026-12-09')).toHaveAttribute('aria-current', 'date');
    const notices = page.getByTestId('coverage-notices');
    await expect(notices).toContainText('Some holiday lists are incomplete');
    await expect(notices).toContainText(
      'Partial list only for 2026, 2027: Optional / restricted holidays (India (central government)) — The 3 optional holidays chosen locally for Ahmedabad are not included.',
    );
    await expect(notices).toContainText('Partial list only for 2026, 2027: Festivals (Gujarat)');

    // A year with no data loaded says so instead of looking empty.
    await page.goto('/calendar?date=2027-12-15');
    await expect(page.getByTestId('coverage-notices')).toContainText(
      '2028: holiday data not loaded yet',
    );
  });

  test('verify a calculated date, then move it; it survives reload as a protected date', async ({
    page,
    supabase,
  }) => {
    await page.goto(`/calendar?date=${SUD_PACHAM}`);
    const card = page.getByTestId('parva-sud-pacham');
    await expect(card.getByText('Provisional')).toBeVisible();
    await card.getByRole('button', { name: 'Matches printed calendar' }).click();
    await expect(card.getByText('Verified', { exact: true })).toBeVisible();
    expect(supabase.jainEntries).toMatchObject([
      { entry_date: SUD_PACHAM, paksha: 'sud', parva: 'pacham', source: 'computed' },
    ]);

    await card.getByRole('button', { name: 'Move date' }).click();
    await card.getByLabel('New date').fill('2026-12-15');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Date moved')).toBeVisible();
    expect(supabase.jainEntries[0]).toMatchObject({ entry_date: '2026-12-15', source: 'manual' });

    await page.goto('/calendar?date=2026-12-15');
    const moved = page.getByTestId('parva-sud-pacham');
    await expect(moved.getByText('Verified', { exact: true })).toBeVisible();
    await expect(moved).toContainText('Entered by an admin');
    await expect(moved).toContainText('The calculation gives Mon, 14 Dec');
    // The calculated twin stays visible on its own day, superseded and not highlighted.
    const calcDay = page.getByTestId(`day-${SUD_PACHAM}`);
    await expect(calcDay).toHaveAttribute(
      'aria-label',
      /calculated Sud Pacham superseded by the protected date on Tuesday, 15 December 2026/,
    );
    await expect(calcDay).not.toHaveAttribute('aria-label', /Provisional|Verified/);
    await calcDay.click();
    await expect(page.getByTestId('superseded-sud-pacham')).toContainText(
      'Calculated Sud Pacham — superseded, for reference only',
    );
    await expect(page.getByTestId('parva-sud-pacham')).toHaveCount(0);

    // A second protected date for the same occurrence is refused with a clear message.
    await page.getByTestId('day-2026-12-16').click();
    await page.getByRole('button', { name: 'Add from printed calendar' }).click();
    await page.getByLabel('Parva', { exact: true }).selectOption('pacham');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByText(
        'Sud Pacham already has a protected date on 15 Dec 2026. Move or remove that date first.',
      ),
    ).toBeVisible();
    expect(supabase.jainEntries).toHaveLength(1);
  });

  test('a flagged date reads "Provisional · Needs review"', async ({ page }) => {
    // Sud Chovdas on 23 Dec 2026 sits next to a kshaya Poonam.
    await page.goto('/calendar?date=2026-12-23');
    await expect(
      page.getByTestId('parva-sud-chovdas').getByText('Provisional · Needs review'),
    ).toBeVisible();
    await expect(page.getByTestId('day-2026-12-23')).toHaveAttribute(
      'aria-label',
      /Sud Chovdas, Provisional · Needs review/,
    );
  });

  test('import from the printed calendar: preview, import, re-run changes nothing', async ({
    page,
    supabase,
  }) => {
    await page.goto('/calendar');
    await page.getByRole('button', { name: 'Import Jain calendar' }).click();
    const sheet = page.getByRole('dialog');
    const csv =
      'date,paksha,parva,observance,notes\n14/12/2026,sud,pacham,,\n2026-12-20,,,Test observance,';
    await sheet.getByLabel('…or paste the rows').fill(csv);
    await sheet.getByRole('button', { name: 'Check file' }).click();
    await expect(sheet.getByTestId('import-summary')).toContainText('Preview — nothing saved yet');
    expect(supabase.jainEntries).toHaveLength(0);
    await sheet.getByRole('button', { name: 'Import 2 dates' }).click();
    await expect(sheet.getByTestId('import-summary')).toContainText('Import finished');
    await sheet.getByRole('button', { name: 'Done' }).click();

    await page.getByTestId(`day-${SUD_PACHAM}`).click();
    const card = page.getByTestId('parva-sud-pacham');
    await expect(card.getByText('Verified', { exact: true })).toBeVisible();
    await expect(card).toContainText('Imported from printed calendar');
    await expect(page.getByTestId('day-2026-12-20')).toHaveAttribute(
      'aria-label',
      /Test observance/,
    );

    // Same file again: nothing new.
    await page.getByRole('button', { name: 'Import Jain calendar' }).click();
    await sheet.getByLabel('…or paste the rows').fill(csv);
    await sheet.getByRole('button', { name: 'Check file' }).click();
    await expect(sheet.getByTestId('import-summary')).toContainText('Already saved, unchanged: 2');
    await expect(sheet.getByRole('button', { name: 'Import 0 dates' })).toBeDisabled();
    expect(supabase.importCalls.map((c) => c.dryRun)).toEqual([true, false, true]);
  });

  test('settings change what the calendar shows', async ({ page, supabase }) => {
    await page.goto('/settings');
    const form = page.getByRole('form', { name: 'Calendar settings' });
    await form.getByRole('button', { name: /Vad/ }).click();
    await form.getByRole('checkbox', { name: /Bank holidays/ }).check();
    await form.getByRole('button', { name: 'Save calendar settings' }).click();
    await expect(page.getByText('Calendar settings saved')).toBeVisible();
    expect(supabase.prefs).toMatchObject({
      jain_pakshas: ['sud'],
      holiday_types: expect.arrayContaining(['bank']),
    });

    await page.goto('/calendar');
    await expect(page.getByTestId('day-2026-12-26')).toHaveAttribute(
      'aria-label',
      /Test bank holiday/,
    );
    // No Vad parva anywhere this month.
    await expect(page.getByTestId('month-grid')).toBeVisible();
    const labels = await page
      .getByTestId('month-grid')
      .getByRole('button')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
    expect(labels.some((l) => /Sud (Pacham|Atham|Chovdas)/.test(l))).toBe(true);
    expect(labels.some((l) => /Vad (Pacham|Atham|Chovdas)/.test(l))).toBe(false);
  });

  test('week view and the planner link', async ({ page }) => {
    await page.goto('/calendar');
    await page.getByRole('radio', { name: 'Week' }).click();
    await expect(page.getByTestId('calendar-title')).toHaveText('7 – 13 Dec 2026');
    await expect(page.getByTestId('week-list').getByRole('button')).toHaveCount(7);
    await page.getByRole('link', { name: 'Open in planner' }).click();
    await expect(page).toHaveURL(/\/planner\?date=2026-12-09/);
    await expect(page.getByTestId('week-range')).toHaveText('7 – 13 Dec 2026');
  });

  test('dashboard shows today and upcoming parva dates', async ({ page }) => {
    await page.goto('/');
    const summary = page.getByTestId('calendar-summary');
    await expect(summary).toContainText(/Tithi today: (Sud|Vad) \d+ · /);
    await expect(summary).toContainText('Sud Pacham');
    await expect(summary).toContainText('Provisional');
  });
});

test.describe('calendar (member)', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(household(), 'member');
    await supabase.signIn();
  });

  test('sees everything, changes nothing', async ({ page }) => {
    await page.goto(`/calendar?date=${SUD_PACHAM}`);
    await expect(page.getByTestId('parva-sud-pacham').getByText('Provisional')).toBeVisible();
    await expect(page.getByTestId('parva-sud-pacham').getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Import Jain calendar' })).toHaveCount(0);
    await page.goto('/settings');
    const form = page.getByRole('form', { name: 'Calendar settings' });
    await expect(form.getByRole('button', { name: /Sud/ })).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Save calendar settings' })).toHaveCount(0);
  });
});

test.describe('calendar on a phone', () => {
  test.use({ viewport: { width: 360, height: 760 } });
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(household(), 'admin');
    await supabase.signIn();
  });

  test('month grid fits without sideways scrolling; details sit below', async ({ page }) => {
    await page.goto('/calendar');
    const grid = page.getByTestId('month-grid');
    await expect(grid).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByTestId(`day-${SUD_PACHAM}`).click();
    const detail = page.getByTestId('day-detail');
    await expect(detail).toContainText('Sud Pacham');
    const g = (await grid.boundingBox())!;
    const d = (await detail.boundingBox())!;
    expect(d.y).toBeGreaterThan(g.y + g.height - 1);
  });

  test('an unverified holiday has its own marker on a phone', async ({ page }) => {
    await page.goto('/calendar');
    const unverified = page.getByTestId('day-2026-12-24');
    const verified = page.getByTestId('day-2026-12-25');
    await expect(unverified.locator('[data-marker="unverified-holiday"]').first()).toBeVisible();
    await expect(unverified.locator('[data-marker="holiday"]')).toHaveCount(0);
    await expect(verified.locator('[data-marker="holiday"]')).toBeVisible();
    await expect(verified.locator('[data-marker="unverified-holiday"]')).toHaveCount(0);
  });
});
