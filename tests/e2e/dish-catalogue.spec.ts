import { expect, household, test } from './fake-supabase';

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.describe('dish catalogue (admin)', () => {
  test.beforeEach(async ({ supabase }) => {
    supabase.withHousehold();
    await supabase.signIn();
  });

  test('shows the seeded catalogue grouped by type, with Chana in Kathol', async ({ page }) => {
    await page.goto('/inventory');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'Lunch mains',
      'Accompaniments',
      'Dinner',
      'Other dishes',
    ]);
    await expect(
      page.getByTestId('category-kathol').getByText('Chana', { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId('category-fruit-sabzi')).toContainText('Jamrukh Sabzi');
  });

  test('add, edit, archive, restore and delete a dish', async ({ page, supabase }) => {
    await page.goto('/inventory');
    await page.getByRole('button', { name: 'Add dish to Regular Sabzi' }).click();
    let sheet = page.getByRole('dialog', { name: 'Add dish' });
    await sheet.getByLabel('Dish name').fill('Turiya');
    await sheet.getByLabel('Preparation notes (optional)').fill('Less oil');
    await sheet.getByLabel('New tag').fill('Quick');
    await sheet.getByRole('button', { name: 'Add tag' }).click();
    await expect(sheet.getByRole('button', { name: 'Quick', pressed: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Add dish' }).click();
    await expect(sheet).toBeHidden();
    const turiya = page.getByTestId('category-regular-sabzi').getByText('Turiya');
    await expect(turiya).toBeVisible();
    expect(supabase.catalogue.dishes.find((d) => d.name === 'Turiya')).toMatchObject({
      prep_notes: 'Less oil',
    });

    // Edit: rename.
    await turiya.click();
    sheet = page.getByRole('dialog', { name: 'Edit dish' });
    await sheet.getByLabel('Dish name').fill('Turiya Sev');
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Turiya Sev/ })).toBeVisible();

    // Archive hides it; "Show archived" reveals it; restore brings it back.
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Turiya Sev/ })
      .click();
    await page
      .getByRole('dialog', { name: 'Edit dish' })
      .getByRole('button', { name: 'Archive' })
      .click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Turiya Sev/ })).toBeHidden();
    await page.getByRole('button', { name: 'Show archived' }).click();
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Turiya Sev/ })
      .click();
    await page
      .getByRole('dialog', { name: 'Edit dish' })
      .getByRole('button', { name: 'Restore' })
      .click();
    await page.getByRole('button', { name: 'Show archived' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Turiya Sev/ })).toBeVisible();

    // Delete needs confirmation.
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Turiya Sev/ })
      .click();
    sheet = page.getByRole('dialog', { name: 'Edit dish' });
    await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
    await sheet.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Turiya Sev/ })).toBeHidden();
    expect(supabase.catalogue.dishes.some((d) => d.name === 'Turiya Sev')).toBe(false);
  });

  test('search, filter and favourites', async ({ page }) => {
    await page.goto('/inventory');
    await page.getByLabel('Search dishes').fill('paneer');
    await expect(page.getByText('1 dish found')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('button', { name: /^Palak Paneer/ }),
    ).toBeVisible();
    await page.getByLabel('Search dishes').fill('');

    await page.getByRole('button', { name: 'Add Rajma to favourites' }).click();
    await page.getByRole('button', { name: 'Favourites', exact: true }).click();
    await expect(page.getByText('1 dish found')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Rajma', exact: true }),
    ).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Favourites', exact: true }).click();
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Rajma', exact: true }),
    ).toBeVisible();
  });

  test('a category with dishes cannot be deleted; a new one can be added', async ({ page }) => {
    await page.goto('/inventory');
    await page.getByRole('button', { name: 'Categories' }).click();
    const sheet = page.getByRole('dialog', { name: 'Categories' });
    await expect(sheet.getByRole('button', { name: 'Delete Kathol' })).toBeDisabled();
    await sheet.getByLabel('Name', { exact: true }).fill('Farsan');
    await sheet.getByLabel('Type').selectOption({ label: 'Other' });
    await sheet.getByRole('button', { name: 'Add category' }).click();
    await expect(sheet.getByRole('button', { name: 'Delete Farsan' })).toBeEnabled();
    await sheet.getByRole('button', { name: 'Delete Farsan' }).click();
    await expect(sheet.getByRole('button', { name: 'Delete Farsan' })).toHaveCount(0);
  });

  test('category order can be changed and persists across reloads', async ({ page, supabase }) => {
    await page.goto('/inventory');
    await page.getByRole('button', { name: 'Categories' }).click();
    const sheet = page.getByRole('dialog', { name: 'Categories' });
    await sheet.getByRole('button', { name: 'Move Fruit Sabzi up' }).click();
    await sheet.getByRole('button', { name: 'Move Fruit Sabzi up' }).click();
    await expect(sheet.getByRole('button', { name: 'Move Fruit Sabzi up' })).toBeDisabled();
    await sheet.getByRole('button', { name: 'Close' }).click();

    const lunchOrder = () =>
      page
        .getByRole('region', { name: 'Lunch mains' })
        .getByRole('heading', { level: 3 })
        .allTextContents();
    await expect.poll(lunchOrder).toEqual(['Fruit Sabzi', 'Regular Sabzi', 'Kathol']);
    // Stored on the server (shared by the household), so it survives a reload.
    await page.reload();
    await expect.poll(lunchOrder).toEqual(['Fruit Sabzi', 'Regular Sabzi', 'Kathol']);
    expect(
      [...supabase.catalogue.categories]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((c) => c.slug)
        .slice(0, 3),
    ).toEqual(['fruit-sabzi', 'regular-sabzi', 'kathol']);
  });

  test('no horizontal scrolling on the catalogue page', async ({ page }) => {
    await page.goto('/inventory');
    await expect(page.getByText('Chana', { exact: true })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test('members are read-only until an admin allows editing', async ({ page, supabase }) => {
  supabase.withHousehold(household(), 'member');
  await supabase.signIn();
  await page.goto('/inventory');
  await expect(page.getByText(/Only admins can change the catalogue/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add dish' })).toHaveCount(0);
  // Favourites still work for members.
  await page.getByRole('button', { name: 'Add Mag to favourites' }).click();
  await expect(page.getByRole('button', { name: 'Remove Mag from favourites' })).toBeVisible();

  // Order set by an admin is shared: members see it too.
  supabase.catalogue.categories.find((c) => c.slug === 'kathol')!.sort_order = 1;
  supabase.membersCanEdit = true;
  await page.reload();
  await expect
    .poll(() =>
      page
        .getByRole('region', { name: 'Lunch mains' })
        .getByRole('heading', { level: 3 })
        .first()
        .textContent(),
    )
    .toBe('Kathol');
  await expect(page.getByRole('button', { name: 'Add dish', exact: true })).toBeVisible();
});

test('admin toggles member editing in Settings', async ({ page, supabase }) => {
  supabase.withHousehold();
  await supabase.signIn();
  await page.goto('/settings');
  const toggle = page.getByRole('checkbox', { name: /Members can edit the dish catalogue/ });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(toggle).toBeChecked();
  expect(supabase.membersCanEdit).toBe(true);
});
