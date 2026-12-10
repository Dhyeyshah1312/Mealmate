import type { Page } from '@playwright/test';
import { expect, household, test } from './fake-supabase';

/**
 * M10 — responsive layout with realistic data (360 px, Pixel 7, 768 px tablet, 1280 px desktop):
 * every section and the main dialogs render without horizontal scrolling. Set SHOTS=<dir> to
 * also save full-page screenshots for visual review.
 */
const HOME = household();
const NOW = new Date('2026-12-10T04:30:00Z'); // Thu 10 Dec 2026, 10:00 IST
const D = {
  bhindi: 'dish-regular-sabzi-bhindi',
  roti: 'dish-main-accompaniments-roti',
  rice: 'dish-main-accompaniments-rice',
  pav: 'dish-dinner-options-pav-bhaji',
  paneer: 'dish-dinner-options-palak-paneer',
};

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page, supabase }) => {
  await page.clock.setFixedTime(NOW);
  supabase.nowOverride = NOW;
  supabase.todayOverride = '2026-12-10';
  supabase.withHousehold(HOME, 'admin');
  supabase.stock.seed(HOME.id);
  supabase.stock.set('Rice', { quantity: 0.5, min_threshold: 1 });
  supabase.stock.set('Atta', { quantity: 4 });
  supabase.stock.set('Milk', { quantity: 1, expiry_date: '2026-12-11' });
  supabase.stock.set('Paneer', { quantity: 200, expiry_date: '2026-12-08' });
  const base = { status: 'planned', approval: 'approved', notes: null };
  for (const date of ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']) {
    supabase.addPlan({
      ...base,
      plan_date: date,
      slot: 'lunch',
      items: [
        { dish_id: D.bhindi, custom_name: null, role: 'primary' },
        { dish_id: D.roti, custom_name: null, role: 'accompaniment' },
        { dish_id: D.rice, custom_name: null, role: 'accompaniment' },
      ],
    });
    supabase.addPlan({
      ...base,
      plan_date: date,
      slot: 'dinner',
      approval: date === '2026-12-12' ? 'draft' : 'approved',
      items: [
        { dish_id: D.pav, custom_name: null, role: 'dinner_dish' },
        { dish_id: null, custom_name: 'Chaas with a very long custom name', role: 'dinner_dish' },
      ],
    });
  }
  await supabase.signIn();
});

async function check(page: Page, name: string, testInfo: { project: { name: string } }) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${name}: horizontal overflow`).toBeLessThanOrEqual(0);
  const dir = process.env.SHOTS;
  if (dir) {
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-${name}.png`, fullPage: true });
  }
}

const PAGES = [
  ['dashboard', '/'],
  ['calendar', '/calendar'],
  ['planner', '/planner'],
  ['inventory', '/inventory'],
  ['stock', '/stock'],
  ['shopping', '/shopping'],
  ['suggestions', '/suggestions'],
  ['history', '/history'],
  ['settings', '/settings'],
] as const;

test('every section fits the screen with real data', async ({ page }, testInfo) => {
  for (const [name, path] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await check(page, name, testInfo);
  }
});

test('dialogs fit the screen', async ({ page }, testInfo) => {
  // Confirm sheet (Menu changed → lunch picker).
  await page.goto('/history');
  await page.getByRole('button', { name: 'Confirm lunch 2026-12-09' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Menu changed' }).click();
  await expect(sheet.getByRole('button', { name: 'Save what was cooked' })).toBeVisible();
  await check(page, 'dialog-confirm', testInfo);
  await page.keyboard.press('Escape');

  // Stock item detail.
  await page.goto('/stock');
  await page.getByRole('button', { name: /^Rice/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'dialog-stock-item', testInfo);
  await page.keyboard.press('Escape');

  // Planner meal editor.
  await page.goto('/planner');
  await page
    .getByRole('button', { name: /lunch/i })
    .filter({ hasText: /Bhindi/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'dialog-planner', testInfo);
});
