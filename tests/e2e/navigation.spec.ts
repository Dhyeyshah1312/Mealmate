import type { Page } from '@playwright/test';
import { expect, test } from './fake-supabase';

// Every navigation test runs signed in, with one household.
test.beforeEach(async ({ supabase }) => {
  supabase.withHousehold();
  await supabase.signIn();
});

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

const MAIN_SECTIONS = [
  { label: 'Dashboard', path: '/' },
  { label: 'Calendar', path: '/calendar' },
  { label: 'Menu Planner', path: '/planner' },
  { label: 'Food Inventory', path: '/inventory' },
  { label: 'Kitchen Stock', path: '/stock' },
  { label: 'Shopping List', path: '/shopping' },
  { label: 'Smart Suggestions', path: '/suggestions' },
  { label: 'Meal History', path: '/history' },
];

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('desktop navigation', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop only');

  test('sidebar shows the 8 sections in two groups plus settings; bottom bar hidden', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('Plan', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Kitchen', { exact: true })).toBeVisible();
    await expect(sidebar.getByRole('navigation').getByRole('link')).toHaveCount(8);
    await expect(page.getByRole('link', { name: 'Household & Settings' })).toBeVisible();
    await expect(page.getByTestId('bottom-nav')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('every section is reachable from the sidebar', async ({ page }) => {
    await page.goto('/');
    const sidebar = page.getByTestId('sidebar');
    for (const section of MAIN_SECTIONS.slice(1)) {
      await sidebar.getByRole('link', { name: section.label }).click();
      await expect(page).toHaveURL(section.path);
      await expect(page.getByRole('heading', { level: 1, name: section.label })).toBeVisible();
      await expect(sidebar.getByRole('link', { name: section.label })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
    await page.getByRole('link', { name: 'Household & Settings' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Household & Settings' }),
    ).toBeVisible();
  });
});

test.describe('mobile navigation', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile only');

  test('bottom bar shows 4 destinations + More; sidebar hidden', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/');
    const bottom = page.getByTestId('bottom-nav');
    await expect(bottom).toBeVisible();
    await expect(bottom.getByRole('link')).toHaveText(['Today', 'Planner', 'Calendar', 'Shopping']);
    await expect(bottom.getByRole('button', { name: 'More' })).toBeVisible();
    await expect(page.getByTestId('sidebar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('More sheet reaches the remaining sections and settings', async ({ page }) => {
    await page.goto('/');
    const bottom = page.getByTestId('bottom-nav');
    for (const label of [
      'Food Inventory',
      'Kitchen Stock',
      'Smart Suggestions',
      'Meal History',
      'Household & Settings',
    ]) {
      await bottom.getByRole('button', { name: 'More' }).click();
      const sheet = page.getByRole('dialog', { name: 'More' });
      await expect(sheet).toBeVisible();
      await sheet.getByText(label, { exact: true }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
    }
  });

  test('More sheet closes with Escape and via the close button', async ({ page }) => {
    await page.goto('/');
    const bottom = page.getByTestId('bottom-nav');
    await bottom.getByRole('button', { name: 'More' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await bottom.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('top bar settings shortcut works', async ({ page }) => {
    await page.goto('/planner');
    await page.getByRole('banner').getByRole('link', { name: 'Household & Settings' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Household & Settings' }),
    ).toBeVisible();
  });
});

test.describe('layout', () => {
  test('no horizontal scrolling on any section', async ({ page }) => {
    for (const section of [...MAIN_SECTIONS, { label: 'Settings', path: '/settings' }]) {
      await page.goto(section.path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });

  test('deep links load directly (SPA fallback) and unknown paths show not-found', async ({
    page,
  }) => {
    await page.goto('/stock');
    await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Stock' })).toBeVisible();
    await page.goto('/nope');
    await expect(page.getByText('Page not found')).toBeVisible();
  });
});
