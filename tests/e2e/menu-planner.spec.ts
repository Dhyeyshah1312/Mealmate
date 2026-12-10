import { expect, household, test } from './fake-supabase';

const D = (slug: string, name: string) =>
  `dish-${slug}-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
const KOBI = D('regular-sabzi', 'Kobi');
const CHANA = D('kathol', 'Chana');
const MAG = D('kathol', 'Mag');
const ROTI = D('main-accompaniments', 'Roti');
const RICE = D('main-accompaniments', 'Rice');
const PAV = D('dinner-options', 'Pav Bhaji');
const DAL = D('dal', 'Dal Fry');

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page }) => {
  // Wednesday 9 Dec 2026, 10:00 IST → the week is Mon 7 – Sun 13 Dec.
  await page.clock.setFixedTime(new Date('2026-12-09T04:30:00Z'));
});

test.describe('menu planner (member)', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(household(), 'member');
    await supabase.signIn();
  });

  test('week view with Sunday cook holiday and week navigation', async ({ page }) => {
    await page.goto('/planner');
    await expect(page.getByTestId('week-range')).toHaveText('7 – 13 Dec 2026');
    const sunday = page.getByTestId('day-2026-12-13');
    await expect(sunday.getByText('Cook Holiday', { exact: true })).toBeVisible();
    await expect(page.getByTestId('day-2026-12-09').getByText('Today')).toBeVisible();
    await page.getByRole('button', { name: 'Next week' }).click();
    await expect(page.getByTestId('week-range')).toHaveText('14 – 20 Dec 2026');
    await page.getByRole('button', { name: 'This week' }).click();
    await expect(page.getByTestId('week-range')).toHaveText('7 – 13 Dec 2026');
  });

  test('plan a lunch: one main dish, Roti + Rice, persists after reload', async ({
    page,
    supabase,
  }) => {
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Lunch on Tuesday, 8 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    const types = sheet.getByRole('radiogroup', { name: 'Main dish type' });
    await expect(types.getByRole('radio')).toHaveText(['Regular Sabzi', 'Kathol', 'Fruit Sabzi']);

    await types.getByRole('radio', { name: 'Kathol' }).click();
    await sheet.getByRole('radio', { name: 'Mag' }).check();
    // Switching category replaces — never combines.
    await types.getByRole('radio', { name: 'Regular Sabzi' }).click();
    await expect(sheet.getByRole('radio', { name: 'Mag' })).toHaveCount(0);
    await sheet.getByRole('radio', { name: 'Kobi' }).check();
    await sheet.getByRole('button', { name: 'Roti', exact: true }).click();
    await sheet.getByRole('button', { name: 'Rice', exact: true }).click();
    await expect(sheet.getByRole('button', { name: 'Dal Fry' })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheet).toBeHidden();

    expect(supabase.plans).toHaveLength(1);
    expect(supabase.plans[0]).toMatchObject({
      plan_date: '2026-12-08',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      items: [
        { dish_id: KOBI, custom_name: null, role: 'primary' },
        { dish_id: ROTI, custom_name: null, role: 'accompaniment' },
        { dish_id: RICE, custom_name: null, role: 'accompaniment' },
      ],
    });
    // No Dal was added automatically.
    expect(JSON.stringify(supabase.plans)).not.toContain(DAL);

    await page.reload();
    await expect(page.getByTestId('day-2026-12-08')).toContainText('Kobi · Roti, Rice');
  });

  test('plan a dinner with several dishes, Dal and a custom dish', async ({ page, supabase }) => {
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Dinner on Thursday, 10 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Pav Bhaji' }).click();
    await sheet.getByRole('button', { name: 'Dal Fry' }).click();
    await sheet.getByLabel('Custom dish').fill('Masala Khichdi');
    await sheet.getByRole('button', { name: 'Add', exact: true }).click();
    await sheet.getByRole('button', { name: 'Save dinner' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('day-2026-12-10')).toContainText(
      'Pav Bhaji, Dal Fry, Masala Khichdi',
    );
    expect(supabase.plans[0]?.items).toEqual([
      { dish_id: PAV, custom_name: null, role: 'dinner_dish' },
      { dish_id: DAL, custom_name: null, role: 'dinner_dish' },
      { dish_id: null, custom_name: 'Masala Khichdi', role: 'dinner_dish' },
    ]);
  });

  test('Sunday never offers "Planned"; unplanned and eating-out meals record no dishes', async ({
    page,
    supabase,
  }) => {
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Dinner on Sunday, 13 December 2026' }).click();
    let sheet = page.getByRole('dialog');
    const status = sheet.getByLabel("What's happening?");
    await expect(status.getByRole('option', { name: 'Planned', exact: true })).toHaveCount(0);
    await status.selectOption('outside_food');
    await sheet.getByRole('button', { name: 'Save dinner' }).click();
    await expect(sheet).toBeHidden();

    await page.getByRole('button', { name: 'Lunch on Friday, 11 December 2026' }).click();
    sheet = page.getByRole('dialog');
    await sheet.getByLabel("What's happening?").selectOption('unplanned');
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('day-2026-12-11')).toContainText('Unplanned');
    expect(supabase.plans.map((p) => [p.plan_date, p.status, p.items.length])).toEqual([
      ['2026-12-13', 'outside_food', 0],
      ['2026-12-11', 'unplanned', 0],
    ]);
  });

  test('saved combinations can be created and reused', async ({ page, supabase }) => {
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Lunch on Monday, 7 December 2026' }).click();
    let sheet = page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Kathol' }).click();
    await sheet.getByRole('radio', { name: 'Chana' }).check();
    await sheet.getByRole('button', { name: 'Roti', exact: true }).click();
    await sheet.getByRole('button', { name: 'Save this lunch as a combination' }).click();
    await expect(sheet.getByLabel('Combination name')).toHaveValue('Chana + Roti');
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet.getByRole('button', { name: 'Use Chana + Roti' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheet).toBeHidden();
    expect(supabase.combinations).toHaveLength(1);

    await page.getByRole('button', { name: 'Lunch on Wednesday, 9 December 2026' }).click();
    sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Use Chana + Roti' }).click();
    await expect(sheet.getByRole('radio', { name: 'Chana' })).toBeChecked();
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(page.getByTestId('day-2026-12-09')).toContainText('Chana · Roti');
    await page.goto('/');
    await expect(page.getByTestId('today-menu')).toContainText('Chana · Roti');
  });

  test('asks before replacing a meal another member already planned', async ({
    page,
    supabase,
  }) => {
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Lunch on Tuesday, 8 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Kathol' }).click();
    await sheet.getByRole('radio', { name: 'Mag' }).check();
    // Meanwhile someone else plans Tuesday's lunch.
    supabase.addPlan({
      plan_date: '2026-12-08',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      notes: null,
      items: [{ dish_id: CHANA, custom_name: null, role: 'primary' }],
    });
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheet.getByRole('button', { name: 'Keep theirs' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Replace it' }).click();
    await expect(sheet).toBeHidden();
    expect(supabase.plans[0]?.items[0]?.dish_id).toBe(MAG);
  });

  test('refuses to save over a newer version', async ({ page, supabase }) => {
    const plan = supabase.addPlan({
      plan_date: '2026-12-08',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      notes: null,
      items: [{ dish_id: CHANA, custom_name: null, role: 'primary' }],
    });
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Lunch on Tuesday, 8 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Mag' }).check();
    plan.updated_at = '2026-12-03T11:00:00.000000+00:00';
    await sheet.getByRole('button', { name: 'Save lunch' }).click();
    await expect(sheet.getByRole('button', { name: 'Reload the latest version' })).toBeVisible();
    expect(plan.items[0]?.dish_id).toBe(CHANA);
  });

  test('copy a week skips the Sunday cook holiday and keeps approved meals unless asked', async ({
    page,
    supabase,
  }) => {
    const lunch = (date: string, dish: string) =>
      supabase.addPlan({
        plan_date: date,
        slot: 'lunch',
        status: 'planned',
        approval: 'approved',
        notes: null,
        items: [{ dish_id: dish, custom_name: null, role: 'primary' }],
      });
    lunch('2026-12-07', CHANA);
    lunch('2026-12-08', KOBI);
    lunch('2026-12-15', MAG); // already approved in the target week
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Copy week' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByLabel('To the week containing')).toHaveValue('2026-12-14');
    await sheet.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(sheet).toContainText('1 approved meal is already planned');
    await sheet.getByRole('button', { name: 'Keep them, copy the rest' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Copied 1 meal')).toBeVisible();

    await page.getByRole('button', { name: 'Next week' }).click();
    await expect(page.getByTestId('day-2026-12-14')).toContainText('Chana');
    await expect(page.getByTestId('day-2026-12-15')).toContainText('Mag');
  });

  test('clear a planned meal', async ({ page, supabase }) => {
    supabase.addPlan({
      plan_date: '2026-12-08',
      slot: 'dinner',
      status: 'planned',
      approval: 'approved',
      notes: null,
      items: [{ dish_id: PAV, custom_name: null, role: 'dinner_dish' }],
    });
    await page.goto('/planner');
    await page.getByRole('button', { name: 'Dinner on Tuesday, 8 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Clear', exact: true }).click();
    await sheet.getByRole('button', { name: 'Clear dinner' }).click();
    await expect(sheet).toBeHidden();
    expect(supabase.plans).toHaveLength(0);
  });
});

test.describe('menu planner (cook)', () => {
  test('a cook can read the plan but not change it', async ({ page, supabase }) => {
    supabase.withHousehold(household(), 'cook');
    await supabase.signIn();
    supabase.addPlan({
      plan_date: '2026-12-09',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      notes: 'Less spicy',
      items: [
        { dish_id: CHANA, custom_name: null, role: 'primary' },
        { dish_id: ROTI, custom_name: null, role: 'accompaniment' },
      ],
    });
    await page.goto('/planner');
    await expect(page.getByTestId('day-2026-12-09')).toContainText('Chana · Roti');
    await expect(page.getByRole('button', { name: 'Copy week' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Lunch on Wednesday, 9 December 2026' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Less spicy');
    await expect(sheet.getByRole('button', { name: 'Save lunch' })).toHaveCount(0);
    expect(supabase.plannerCalls).toEqual([]);
  });
});

test.describe('dish deletion and the planner (admin)', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold(household(), 'admin');
    await supabase.signIn();
  });

  test('deleting a dish removes its saved combinations; a dish in a plan is protected', async ({
    page,
    supabase,
  }) => {
    const BHINDI = D('regular-sabzi', 'Bhindi');
    supabase.combinations.push(
      {
        id: 'combo-a',
        name: 'Bhindi + Roti',
        slot: 'lunch',
        items: [
          { dish_id: BHINDI, custom_name: null, role: 'primary' },
          { dish_id: ROTI, custom_name: null, role: 'accompaniment' },
        ],
      },
      {
        id: 'combo-b',
        name: 'Kobi + Roti',
        slot: 'lunch',
        items: [
          { dish_id: KOBI, custom_name: null, role: 'primary' },
          { dish_id: ROTI, custom_name: null, role: 'accompaniment' },
        ],
      },
    );
    supabase.addPlan({
      plan_date: '2026-12-08',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      notes: null,
      items: [{ dish_id: KOBI, custom_name: null, role: 'primary' }],
    });

    await page.goto('/inventory');
    const main = page.getByRole('main');
    await main.getByRole('button', { name: /^Bhindi/ }).click();
    let sheet = page.getByRole('dialog', { name: 'Edit dish' });
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await expect(sheet).toContainText('Saved combinations that include this dish are deleted');
    await sheet.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(sheet).toBeHidden();
    expect(supabase.combinations.map((c) => c.name)).toEqual(['Kobi + Roti']);

    await main.getByRole('button', { name: /^Kobi/ }).click();
    sheet = page.getByRole('dialog', { name: 'Edit dish' });
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await sheet.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(sheet).toContainText(/archive/i);
    expect(supabase.catalogue.dishes.some((d) => d.id === KOBI)).toBe(true);
  });
});
