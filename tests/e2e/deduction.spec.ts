import type { Page } from '@playwright/test';
import { expect, household, test, type FakeSupabase } from './fake-supabase';

/** Milestone 9 — cooking confirmation → optional, user-approved stock deduction. */
const HOME = household();
const NOW = new Date('2026-12-10T04:30:00Z'); // Thu 10 Dec 2026, 10:00 IST
const D = {
  bhindi: 'dish-regular-sabzi-bhindi',
  roti: 'dish-main-accompaniments-roti',
  rice: 'dish-main-accompaniments-rice',
  pav: 'dish-dinner-options-pav-bhaji',
};
const lunch = (main: string, ...sides: string[]) => [
  { dish_id: main, custom_name: null, role: 'primary' },
  ...sides.map((s) => ({ dish_id: s, custom_name: null, role: 'accompaniment' })),
];

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page, supabase }) => {
  await page.clock.setFixedTime(NOW);
  supabase.nowOverride = NOW;
  supabase.todayOverride = '2026-12-10';
  supabase.withHousehold(HOME, 'admin');
  supabase.stock.seed(HOME.id);
  supabase.stock.set('Atta', { quantity: 1 });
  supabase.stock.set('Rice', { quantity: 2 });
  supabase.stock.set('Cooking Oil', { quantity: 1 });
  supabase.stock.set('Besan', { quantity: 1 });
  const link = (dish: string, item: string, quantity: number | null, unit: string | null) =>
    supabase.stock.requirements.push({
      id: `req-${dish}-${item}`,
      household_id: HOME.id,
      dish_id: dish,
      inventory_item_id: item,
      quantity,
      unit_id: unit,
      notes: null,
    });
  link(D.roti, 'item-atta', 150, 'unit-g');
  link(D.rice, 'item-rice', 200, 'unit-g');
  link(D.bhindi, 'item-cooking-oil', null, null); // quantity not configured
  link(D.pav, 'item-besan', 50, 'unit-g');
  const base = { status: 'planned', approval: 'approved', notes: null };
  supabase.addPlan({
    ...base,
    plan_date: '2026-12-09',
    slot: 'lunch',
    items: lunch(D.bhindi, D.roti, D.rice),
  });
  supabase.addPlan({
    ...base,
    plan_date: '2026-12-09',
    slot: 'dinner',
    items: [{ dish_id: D.pav, custom_name: null, role: 'dinner_dish' }],
  });
  await supabase.signIn();
});

const deductSheet = (page: Page) =>
  page.getByRole('dialog', { name: 'Deduct ingredients from stock?' });
const line = (page: Page, name: string) => deductSheet(page).getByTestId(`deduct-line-${name}`);
const cookingTxns = (supabase: FakeSupabase) =>
  supabase.stock.transactions.filter((t) => t.reason === 'cooking');

async function cookLunchAsPlanned(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('confirm-pending').getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Lunch 2026-12-09: cooked as planned' }).click();
  await expect(deductSheet(page)).toBeVisible();
  await expect(deductSheet(page).getByTestId('deduct-lines')).toBeVisible();
}

test.describe('Deduct ingredients after cooking', () => {
  test('approval records exactly the edited lines; unknown amounts are never guessed; corrections never re-deduct', async ({
    page,
    supabase,
  }) => {
    await cookLunchAsPlanned(page);
    const sheet = deductSheet(page);
    // Only the cooked dishes' items; Pav Bhaji (dinner, not confirmed) → no Besan.
    await expect(sheet.getByTestId('deduct-lines').getByRole('listitem')).toHaveCount(3);
    await expect(sheet).not.toContainText('Besan');
    await expect(line(page, 'Atta').getByRole('checkbox')).toBeChecked();
    await expect(line(page, 'Atta').getByLabel('Quantity of Atta')).toHaveValue('150');
    await expect(line(page, 'Rice').getByLabel('Quantity of Rice')).toHaveValue('200');
    // Unknown: unticked, empty, flagged.
    const oil = line(page, 'Cooking Oil');
    await expect(oil.getByRole('checkbox')).not.toBeChecked();
    await expect(oil.getByLabel('Quantity of Cooking Oil')).toHaveValue('');
    await expect(oil).toContainText('Quantity not set');

    // Edit Atta to 0.2 kg, untick Rice, type 15 ml of oil.
    await line(page, 'Atta').getByLabel('Quantity of Atta').fill('0.2');
    await line(page, 'Atta').getByLabel('Unit of Atta').selectOption({ label: 'kg' });
    await line(page, 'Rice').getByRole('checkbox').uncheck();
    await oil.getByLabel('Unit of Cooking Oil').selectOption({ label: 'ml' });
    await oil.getByLabel('Quantity of Cooking Oil').fill('15');
    await expect(oil.getByRole('checkbox')).toBeChecked();
    await sheet.getByRole('button', { name: 'Deduct 2 items' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Deducted 2 ingredients from stock')).toBeVisible();

    const entry = supabase.history.entries[0]!;
    expect(supabase.stock.item('Atta').quantity).toBe(0.8);
    expect(supabase.stock.item('Cooking Oil').quantity).toBe(0.985);
    expect(supabase.stock.item('Rice').quantity).toBe(2);
    expect(cookingTxns(supabase)).toMatchObject([
      {
        inventory_item_id: 'item-atta',
        type: 'consume',
        quantity_entered: 0.2,
        unit_entered_id: 'unit-kg',
        cooking_history_id: entry.id,
        note: 'Lunch, 2026-12-09',
      },
      {
        inventory_item_id: 'item-cooking-oil',
        type: 'consume',
        quantity_entered: 15,
        unit_entered_id: 'unit-ml',
        cooking_history_id: entry.id,
      },
    ]);

    // History shows it, with no second "Deduct ingredients".
    await page.goto('/history');
    const row = page.getByTestId('history-2026-12-09-lunch');
    await expect(row.getByTestId('stock-deducted')).toBeVisible();
    await expect(row.getByRole('button', { name: /Deduct ingredients/ })).toHaveCount(0);

    // Correcting the meal warns and never deducts again.
    await row.getByRole('button', { name: 'Change lunch 2026-12-09' }).click();
    const confirm = page.getByRole('dialog', { name: /Lunch/ });
    await expect(
      confirm.getByText('Ingredients were already deducted from stock for this meal'),
    ).toBeVisible();
    await confirm.getByRole('button', { name: 'Menu changed' }).click();
    await confirm.getByRole('button', { name: 'Save what was cooked' }).click();
    await expect(confirm).toBeHidden();
    await expect(deductSheet(page)).toBeHidden();
    expect(cookingTxns(supabase)).toHaveLength(2);
    expect(
      supabase.history.calls.filter((c) => c.fn === 'deduct_cooking_ingredients'),
    ).toHaveLength(1);
  });

  test('skipping leaves stock unchanged; "didn\'t cook" never offers; History can deduct later', async ({
    page,
    supabase,
  }) => {
    await cookLunchAsPlanned(page);
    await deductSheet(page).getByRole('button', { name: 'Skip' }).click();
    await expect(deductSheet(page)).toBeHidden();
    expect(supabase.stock.transactions).toHaveLength(0);
    expect(supabase.stock.item('Atta').quantity).toBe(1);

    // Didn't cook: no offer, no stock calls.
    await page.getByRole('button', { name: /Didn.t cook/ }).click();
    await expect(page.getByTestId('confirm-none')).toBeVisible();
    await expect(deductSheet(page)).toBeHidden();
    expect(supabase.stock.transactions).toHaveLength(0);
    expect(supabase.history.calls.map((c) => c.fn)).toEqual(['confirm_cooking', 'confirm_cooking']);

    // Later, from History.
    await page.goto('/history');
    await expect(
      page
        .getByTestId('history-2026-12-09-dinner')
        .getByRole('button', { name: /Deduct ingredients/ }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Deduct ingredients for lunch 2026-12-09' }).click();
    await expect(deductSheet(page).getByTestId('deduct-lines')).toBeVisible();
    await deductSheet(page).getByRole('button', { name: 'Deduct 2 items' }).click();
    await expect(deductSheet(page)).toBeHidden();
    expect(supabase.stock.item('Atta').quantity).toBe(0.85);
    expect(supabase.stock.item('Rice').quantity).toBe(1.8);
    await expect(
      page.getByTestId('history-2026-12-09-lunch').getByTestId('stock-deducted'),
    ).toBeVisible();
  });

  test('partially cooked lists only what was cooked; an unknown amount is never deducted until typed', async ({
    page,
    supabase,
  }) => {
    await page.goto('/');
    await page
      .getByTestId('confirm-pending')
      .getByRole('listitem')
      .filter({ hasText: /Lunch/ })
      .getByRole('button', { name: 'Partially' })
      .click();
    const confirm = page.getByRole('dialog', { name: /Lunch/ });
    await confirm.getByRole('checkbox', { name: /Roti/ }).uncheck();
    await confirm.getByRole('checkbox', { name: /Rice/ }).uncheck();
    await confirm.getByRole('button', { name: 'Save partially cooked' }).click();
    const sheet = deductSheet(page);
    await expect(sheet.getByTestId('deduct-lines').getByRole('listitem')).toHaveCount(1);
    await expect(line(page, 'Cooking Oil')).toBeVisible();
    // Nothing ticked by default → nothing to deduct.
    await expect(sheet.getByRole('button', { name: 'Deduct', exact: true })).toBeDisabled();
    await line(page, 'Cooking Oil').getByRole('checkbox').check();
    await expect(line(page, 'Cooking Oil')).toContainText('Enter how much was used');
    await expect(sheet.getByRole('button', { name: 'Deduct 1 item' })).toBeDisabled();
    await sheet.getByRole('button', { name: 'Skip' }).click();
    expect(supabase.stock.transactions).toHaveLength(0);
  });

  test('a repeated submission cannot deduct twice', async ({ page, supabase }) => {
    await cookLunchAsPlanned(page);
    // Another phone deducts first.
    const entry = supabase.history.entries[0]!;
    entry.stock_deducted_at = '2026-12-10T04:35:00Z';
    await deductSheet(page).getByRole('button', { name: 'Deduct 2 items' }).click();
    await expect(
      deductSheet(page).getByText('Ingredients for this meal were already deducted from stock'),
    ).toBeVisible();
    await expect(deductSheet(page).getByRole('button', { name: /^Deduct/ })).toHaveCount(0);
    expect(supabase.stock.transactions).toHaveLength(0);
    expect(supabase.stock.item('Atta').quantity).toBe(1);
  });

  test('the household can switch the offer off in Settings', async ({ page, supabase }) => {
    await page.goto('/settings');
    const toggle = page.getByRole('checkbox', {
      name: /Offer to deduct ingredients after cooking/,
    });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(page.getByText('Saved')).toBeVisible();
    expect(supabase.prefs.offer_stock_deduction_on_confirm).toBe(false);

    await page.goto('/');
    await page.getByRole('button', { name: 'Lunch 2026-12-09: cooked as planned' }).click();
    await expect(page.getByTestId('confirm-pending').getByRole('listitem')).toHaveCount(1);
    await expect(deductSheet(page)).toBeHidden();
    // History still offers the explicit action.
    await page.goto('/history');
    await expect(
      page.getByRole('button', { name: 'Deduct ingredients for lunch 2026-12-09' }),
    ).toBeVisible();
    expect(supabase.stock.transactions).toHaveLength(0);
  });
});
