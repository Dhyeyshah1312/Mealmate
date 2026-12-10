import type { Browser, Page } from '@playwright/test';
import { expect, household, test, type FakeSupabase } from './fake-supabase';

/** Milestone 7 — kitchen stock, shopping list, purchases, ingredient check, realtime. */
const HOME = household();
const NOW = new Date('2026-12-09T04:30:00Z'); // Wed 9 Dec 2026, 10:00 IST
const DAL_FRY = 'dish-dal-dal-fry';

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page, supabase }) => {
  await page.clock.setFixedTime(NOW);
  supabase.withHousehold(HOME, 'admin');
  supabase.stock.seed(HOME.id);
  await supabase.signIn();
});

async function secondPhone(browser: Browser, supabase: FakeSupabase): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await supabase.attach(page);
  return page;
}

const row = (page: Page, name: string) =>
  page.getByTestId('stock-row').filter({ has: page.getByText(name, { exact: true }) });

test.describe('Kitchen Stock', () => {
  test('starter items are Not counted; record, consume in grams, and see the history', async ({
    page,
    supabase,
  }) => {
    await page.goto('/stock');
    await expect(page.getByRole('heading', { name: 'Masalas & Spices' })).toBeVisible();
    const overview = page.getByTestId('stock-overview');
    await expect(overview.getByLabel(`Not counted: ${supabase.stock.items.length}`)).toBeVisible();
    // Butter appears once, under Dairy.
    await expect(page.getByText('Butter', { exact: true })).toHaveCount(1);

    // Consume is not possible until counted: the sheet opens on Adjust.
    await page.getByRole('button', { name: 'Consume Potato' }).click();
    let sheet = page.getByRole('dialog', { name: 'Potato' });
    await expect(sheet.getByRole('radio', { name: 'Adjust' })).toBeChecked();
    await sheet.getByLabel('Amount you have').fill('2');
    await sheet.getByRole('button', { name: 'Save amount' }).click();
    await expect(sheet).toBeHidden();
    await expect(row(page, 'Potato')).toContainText('2 kg');

    await page.getByRole('button', { name: 'Consume Potato' }).click();
    sheet = page.getByRole('dialog', { name: 'Potato' });
    await sheet.getByLabel('Quantity').fill('500');
    await sheet.getByLabel('Unit').selectOption({ label: 'g' });
    await expect(sheet.getByTestId('stock-preview')).toContainText('1.5 kg');
    await sheet.getByRole('button', { name: 'Consume' }).click();
    await expect(row(page, 'Potato')).toContainText('1.5 kg');

    // More than recorded: refused, with an Adjust shortcut.
    await page.getByRole('button', { name: 'Consume Potato' }).click();
    sheet = page.getByRole('dialog', { name: 'Potato' });
    await sheet.getByLabel('Quantity').fill('2');
    await expect(sheet.getByText(/Only 1.5 kg recorded/)).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Consume' })).toBeDisabled();
    await sheet.getByRole('button', { name: 'Close' }).click();

    // Packets don't convert until the household enters a packet size.
    await page.getByRole('button', { name: 'Add Papad' }).click();
    sheet = page.getByRole('dialog', { name: 'Papad' });
    await expect(sheet.getByLabel('Unit').locator('option')).toHaveText(['packets']);
    await sheet.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: /^Potato/ }).click();
    sheet = page.getByRole('dialog', { name: 'Potato' });
    const history = sheet.getByTestId('stock-history');
    await expect(history.getByRole('listitem')).toHaveCount(2);
    await expect(history.getByRole('listitem').first()).toContainText('Used 500 g');
    await expect(history.getByRole('listitem').first()).toContainText('2 kg → 1.5 kg');
    await expect(history.getByRole('listitem').last()).toContainText('Not counted → 2 kg');
    expect(supabase.stock.transactions.map((t) => t.type)).toEqual(['adjust', 'consume']);
  });

  test('status filter and expiry warnings follow the household warning period', async ({
    page,
    supabase,
  }) => {
    supabase.stock.set('Milk', { quantity: 1, expiry_date: '2026-12-12' });
    supabase.stock.set('Paneer', { quantity: 200, expiry_date: '2026-12-08' });
    supabase.stock.set('Rice', { quantity: 0.5, min_threshold: 1 });
    await page.goto('/stock');
    await expect(row(page, 'Milk')).toContainText('Expires in 3 days');
    await expect(row(page, 'Paneer')).toContainText('Expired');
    await page.getByRole('button', { name: 'Low', exact: true }).click();
    await expect(page.getByTestId('stock-row')).toHaveCount(1);
    await expect(page.getByTestId('stock-row')).toContainText('Rice');
    await page.getByRole('button', { name: 'Expiring soon', exact: true }).click();
    await expect(page.getByTestId('stock-row')).toHaveText([/Milk/]);

    // With a 2-day warning period, Milk is no longer "expiring soon".
    await page.goto('/settings');
    await page.getByLabel('Warn before expiry (days)').fill('2');
    await page.getByLabel('Warn before expiry (days)').press('Enter');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    expect(supabase.prefs.default_expiry_warning_days).toBe(2);
    await page.goto('/stock');
    await expect(row(page, 'Milk')).not.toContainText('Expiring soon');
  });

  test('members are read-only when an admin turns off stock changes', async ({
    page,
    supabase,
  }) => {
    supabase.memberships[0]!.role = 'member';
    supabase.prefs.members_can_edit_stock = false;
    await page.goto('/stock');
    await expect(page.getByText(/turned off stock changes for members/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Consume Potato' })).toHaveCount(0);
  });
});

test.describe('Shopping list', () => {
  test('low-stock suggestions are reviewed, added once, then bought into stock', async ({
    page,
    supabase,
  }) => {
    supabase.stock.set('Rice', { quantity: 0.5, min_threshold: 1, reorder_quantity: 5 });
    supabase.stock.set('Ghee', { quantity: 0, reorder_quantity: 1 });
    // Tomato is Not counted: never suggested.
    await page.goto('/shopping');
    await page.getByRole('button', { name: 'Review' }).click();
    let sheet = page.getByRole('dialog', { name: 'Low-stock suggestions' });
    await expect(sheet.getByRole('checkbox')).toHaveCount(2);
    await expect(sheet).not.toContainText('Tomato');
    await sheet.getByLabel('Quantity of Rice').fill('10');
    await sheet.getByRole('button', { name: 'Add 2 to list' }).click();
    const pending = page.getByTestId('pending-lines');
    await expect(pending.getByTestId('pending-line')).toHaveCount(2);
    await expect(pending).toContainText('10 kg');
    await expect(page.getByRole('button', { name: 'Review' })).toHaveCount(0);

    // A manual "rice" is the same stock item: not duplicated.
    await page.getByLabel('Item').fill('rice');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Rice is already on the list')).toBeVisible();
    await expect(pending.getByTestId('pending-line')).toHaveCount(2);

    // Bought less than planned: the received amount goes into stock.
    await page.getByRole('button', { name: 'Bought Rice' }).click();
    sheet = page.getByRole('dialog', { name: 'Bought Rice?' });
    await sheet.getByLabel('Amount bought').fill('5');
    await expect(sheet.getByTestId('purchase-preview')).toContainText('5.5 kg');
    await sheet.getByTestId('confirm-purchase').click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('purchased-lines')).toContainText('Rice');
    expect(supabase.stock.item('Rice').quantity).toBe(5.5);
    expect(supabase.stock.transactions.at(-1)).toMatchObject({
      reason: 'purchase',
      quantity_after: 5.5,
    });

    await page.goto('/stock');
    await expect(row(page, 'Rice')).toContainText('5.5 kg');
  });

  test('a manual entry can stay off stock, or create a stock item when bought', async ({
    page,
    supabase,
  }) => {
    await page.goto('/shopping');
    for (const name of ['Birthday candles', 'Kokum']) {
      await page.getByLabel('Item').fill(name);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(page.getByTestId('pending-lines')).toContainText(name);
    }
    await page.getByRole('button', { name: 'Bought Birthday candles' }).click();
    let sheet = page.getByRole('dialog', { name: 'Bought Birthday candles?' });
    await sheet.getByRole('button', { name: 'Mark bought' }).click();
    await expect(sheet).toBeHidden();

    await page.getByRole('button', { name: 'Bought Kokum' }).click();
    sheet = page.getByRole('dialog', { name: 'Bought Kokum?' });
    await sheet.getByRole('radio', { name: 'New item' }).click();
    await sheet.getByLabel('Category').selectOption({ label: 'Masalas & Spices' });
    await sheet.getByLabel('Stock unit').selectOption({ label: 'g' });
    await sheet.getByLabel('Amount bought').fill('200');
    await sheet.getByTestId('confirm-purchase').click();
    await expect(sheet).toBeHidden();
    expect(supabase.stock.item('Kokum')).toMatchObject({ quantity: 200, stock_unit_id: 'unit-g' });
    expect(supabase.stock.transactions).toHaveLength(1);
  });
});

test.describe('Planner ingredients check', () => {
  test('link an ingredient, check the week, add only what is selected — stock untouched', async ({
    page,
    supabase,
  }) => {
    supabase.stock.set('Toor Dal', { quantity: 0.1 });
    supabase.plans.push({
      id: 'plan-1',
      plan_date: '2026-12-10',
      slot: 'lunch',
      status: 'planned',
      approval: 'approved',
      source: 'manual',
      notes: null,
      updated_at: NOW.toISOString(),
      items: [
        { dish_id: 'dish-kathol-chana', custom_name: null, role: 'primary' },
        { dish_id: DAL_FRY, custom_name: null, role: 'accompaniment' },
      ],
    });

    // A draft meal with Dal Fry: listed separately, not compared unless included.
    supabase.plans.push({
      ...supabase.plans[0]!,
      id: 'plan-2',
      plan_date: '2026-12-11',
      approval: 'draft',
    });

    // Link Toor Dal (200 g per meal) to Dal Fry in the dish catalogue.
    await page.goto('/inventory');
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Dal Fry/ })
      .click();
    const dish = page.getByRole('dialog', { name: 'Edit dish' });
    await dish.getByRole('button', { name: 'Link a stock item' }).click();
    await dish.getByLabel('Stock item').selectOption({ label: 'Toor Dal' });
    await dish.getByLabel('Quantity per meal (optional)').fill('200');
    await dish.getByLabel('Unit').last().selectOption({ label: 'g' });
    await dish.getByRole('button', { name: 'Link item' }).click();
    await expect(dish.getByTestId('dish-ingredients')).toContainText('Toor Dal 200 g');

    await page.goto('/planner');
    await page.getByRole('button', { name: 'Ingredients' }).click();
    const sheet = page.getByRole('dialog', { name: 'Ingredients check' });
    await expect(sheet.getByTestId('ingredient-check-intro')).toContainText(
      '1 planned dish has no ingredients linked',
    );
    await expect(sheet.getByTestId('review-rows')).toContainText(
      'Not enough · need 0.2 kg · have 0.1 kg',
    );
    await expect(sheet.getByTestId('draft-meals')).toContainText('1 draft meal');
    await expect(sheet.getByTestId('draft-meals')).toContainText('Dal Fry');
    await expect(sheet.getByLabel('Quantity of Toor Dal')).toHaveValue('0.1');
    // Including drafts: 0.4 kg needed, but only the approved shortfall stays pre-filled.
    await sheet.getByRole('checkbox', { name: /Include draft meals/ }).check();
    await expect(sheet.getByTestId('review-rows')).toContainText('need 0.4 kg');
    await expect(sheet.getByTestId('review-rows')).toContainText(
      'approved meals alone need 0.2 kg',
    );
    await expect(sheet.getByLabel('Quantity of Toor Dal')).toHaveValue('0.1');
    await sheet.getByRole('button', { name: 'Add 1 to list' }).click();
    await expect(sheet).toBeHidden();

    expect(supabase.stock.lines).toMatchObject([
      {
        inventory_item_id: 'item-toor-dal',
        quantity: 0.1,
        source: 'meal_plan',
        requirement_from: '2026-12-09',
        requirement_to: '2026-12-13',
      },
    ]);
    // Planning and checking never change stock.
    expect(supabase.stock.calls.map((c) => c.fn)).toEqual(['add_shopping_items']);
    expect(supabase.stock.item('Toor Dal').quantity).toBe(0.1);
  });
});

test.describe('dashboard and realtime', () => {
  test('dashboard shows the stock summary', async ({ page, supabase }) => {
    supabase.stock.set('Rice', { quantity: 0.5, min_threshold: 1 });
    supabase.stock.set('Ghee', { quantity: 0 });
    await page.goto('/');
    const card = page.getByTestId('stock-summary');
    await expect(card.getByLabel('Low: 1')).toBeVisible();
    await expect(card.getByLabel('Out of stock: 1')).toBeVisible();
    await expect(card).toContainText('Ghee');
    await expect(card).toContainText('0 on the shopping list');
  });

  test('another phone sees stock and shopping changes without reloading', async ({
    page,
    browser,
    supabase,
  }) => {
    supabase.stock.set('Onion', { quantity: 3 });
    const other = await secondPhone(browser, supabase);
    await other.goto('/stock');
    await expect(row(other, 'Onion')).toContainText('3 kg');
    await expect.poll(() => supabase.realtime.subscribers(HOME.id)).toBeGreaterThan(0);

    await page.goto('/stock');
    await page.getByRole('button', { name: 'Consume Onion' }).click();
    const sheet = page.getByRole('dialog', { name: 'Onion' });
    await sheet.getByLabel('Quantity').fill('1');
    await sheet.getByRole('button', { name: 'Consume' }).click();
    await expect(row(other, 'Onion')).toContainText('2 kg');

    await other.goto('/shopping');
    await expect(other.getByText('Nothing to buy')).toBeVisible();
    await page.goto('/shopping');
    await page.getByLabel('Item').fill('Matchbox');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(other.getByTestId('pending-lines')).toContainText('Matchbox');
    await other.context().close();
  });
});
