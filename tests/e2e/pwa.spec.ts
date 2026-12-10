import { expect, test, type Page } from '@playwright/test';

/**
 * M10 — PWA: manifests, icons, Cook View shortcut, service worker, offline app shell and the
 * Cook View's last menu offline. Runs against the production build with service workers
 * allowed. Nothing here signs in, so no Supabase traffic is needed.
 */
test.use({ serviceWorkers: 'allow' });

async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first load isn't controlled yet; a reload is.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

test('the app manifest is installable, with icons and a Cook View shortcut', async ({
  page,
  request,
}) => {
  await page.goto('/sign-in');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon-180x180.png',
  );
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({
    name: 'MealMate',
    short_name: 'MealMate',
    start_url: '/',
    scope: '/',
    display: 'standalone',
  });
  const sizes = manifest.icons.map(
    (i: { sizes: string; purpose?: string }) => `${i.sizes}${i.purpose ? ` ${i.purpose}` : ''}`,
  );
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512', '512x512 maskable']));
  expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toContain('/cook');
  for (const icon of [...manifest.icons, { src: '/icons/apple-touch-icon-180x180.png' }]) {
    const res = await request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
  }
});

test('the Cook View installs as its own app that opens on /cook', async ({ page, request }) => {
  await page.goto('/cook');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/cook.webmanifest');
  await expect(page).toHaveTitle("Today's menu · MealMate");
  const manifest = await (await request.get('/cook.webmanifest')).json();
  expect(manifest).toMatchObject({ start_url: '/cook', scope: '/cook', display: 'standalone' });
});

test('a service worker controls the app and the app shell opens offline', async ({
  page,
  context,
}) => {
  await page.goto('/sign-in');
  await waitForServiceWorker(page);
  await context.setOffline(true);
  // A deep link that was never visited still opens (navigation fallback to the cached shell).
  await page.goto('/planner');
  await expect(page.getByRole('heading', { level: 1, name: 'MealMate' })).toBeVisible();
  await page.goto('/cook');
  await expect(page.getByText('Cook View', { exact: true })).toBeVisible();
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await context.setOffline(false);
});

test('offline, the Cook View still shows the last menu this phone loaded', async ({
  page,
  context,
}) => {
  await page.goto('/sign-in');
  await waitForServiceWorker(page);
  await page.evaluate(() => {
    const menu = {
      status: 'ok',
      household_name: 'Shah Family',
      label: 'Kitchen',
      today: '2026-12-10',
      generated_at: '2026-12-10T04:30:00Z',
      show_prep_notes: true,
      days: [
        {
          date: '2026-12-10',
          cook_holiday: false,
          meals: [
            {
              slot: 'lunch',
              status: 'planned',
              notes: null,
              items: [{ name: 'Bhindi', role: 'primary', prep_notes: null }],
            },
          ],
        },
      ],
    };
    localStorage.setItem('mealmate.cookSession', 'session-1');
    localStorage.setItem(
      'mealmate.cookMenu',
      JSON.stringify({ session: 'session-1', menu, savedAt: Date.now() - 60_000 }),
    );
  });
  await context.setOffline(true);
  await page.goto('/cook');
  await expect(page.getByRole('heading', { name: 'Shah Family' })).toBeVisible();
  await expect(page.getByText('Bhindi')).toBeVisible();
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await expect(page.getByText(/Couldn.t refresh\. Showing the menu from/)).toBeVisible({
    timeout: 15_000,
  });
  await context.setOffline(false);
});
