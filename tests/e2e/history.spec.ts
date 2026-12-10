import type { Browser, Page } from '@playwright/test';
import { expect, household, test, type FakeSupabase } from './fake-supabase';

/** Milestone 8 — daily confirmation, history, analytics, smart suggestions, rules, realtime. */
const HOME = household();
const NOW = new Date('2026-12-10T04:30:00Z'); // Thu 10 Dec 2026, 10:00 IST
const D = {
  bhindi: 'dish-regular-sabzi-bhindi',
  kobi: 'dish-regular-sabzi-kobi',
  mag: 'dish-kathol-mag',
  roti: 'dish-main-accompaniments-roti',
  pav: 'dish-dinner-options-pav-bhaji',
  paneer: 'dish-dinner-options-palak-paneer',
  bhakri: 'dish-dinner-options-bhakri',
};
const lunch = (main: string, ...sides: string[]) => [
  { dish_id: main, custom_name: null, role: 'primary' },
  ...sides.map((s) => ({ dish_id: s, custom_name: null, role: 'accompaniment' })),
];
const dinner = (...ids: string[]) =>
  ids.map((id) => ({ dish_id: id, custom_name: null, role: 'dinner_dish' }));

test.afterEach(({ supabase }) => {
  expect(supabase.unhandled).toEqual([]);
});

test.beforeEach(async ({ page, supabase }) => {
  await page.clock.setFixedTime(NOW);
  supabase.nowOverride = NOW;
  supabase.todayOverride = '2026-12-10';
  supabase.withHousehold(HOME, 'admin');
  await supabase.signIn();
});

function seedPastWeek(supabase: FakeSupabase) {
  const base = { status: 'planned', approval: 'approved', notes: null };
  supabase.addPlan({ ...base, plan_date: '2026-12-07', slot: 'dinner', items: dinner(D.paneer) });
  supabase.addPlan({
    ...base,
    plan_date: '2026-12-08',
    slot: 'lunch',
    items: lunch(D.bhindi, D.roti),
  });
  supabase.addPlan({ ...base, plan_date: '2026-12-08', slot: 'dinner', items: dinner(D.pav) });
  supabase.addPlan({ ...base, plan_date: '2026-12-09', slot: 'lunch', items: lunch(D.mag) });
}

async function secondPhone(browser: Browser, supabase: FakeSupabase): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await supabase.attach(page);
  return page;
}

const pendingRow = (page: Page, text: RegExp) =>
  page.getByTestId('confirm-pending').getByRole('listitem').filter({ hasText: text });

test.describe('Cooking confirmation and history', () => {
  test('all four outcomes from the dashboard; only confirmed cooking reaches history and analytics', async ({
    page,
    supabase,
  }) => {
    seedPastWeek(supabase);
    await page.goto('/');
    const card = page.getByTestId('confirm-pending');
    await expect(card.getByRole('listitem')).toHaveCount(4);

    // 1. Cooked as planned: one tap.
    await page.getByRole('button', { name: 'Lunch 2026-12-09: cooked as planned' }).click();
    await expect(card.getByRole('listitem')).toHaveCount(3);

    // 2. Partially cooked: only Bhindi (Roti unticked).
    await pendingRow(page, /8 Dec · Lunch/)
      .getByRole('button', { name: 'Partially' })
      .click();
    let sheet = page.getByRole('dialog');
    await sheet.getByRole('checkbox', { name: /Roti/ }).uncheck();
    await sheet.getByRole('button', { name: 'Save partially cooked' }).click();
    await expect(sheet).toBeHidden();

    // 3. Menu changed: Bhakri instead of Pav Bhaji.
    await pendingRow(page, /8 Dec · Dinner/)
      .getByRole('button', { name: 'Menu changed' })
      .click();
    sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Remove Pav Bhaji' }).click();
    await sheet.getByRole('button', { name: 'Bhakri', exact: true }).click();
    await sheet.getByLabel('Notes (optional)').fill('No pav at the bakery');
    await sheet.getByRole('button', { name: 'Save what was cooked' }).click();
    await expect(sheet).toBeHidden();

    // 4. Didn't cook.
    await pendingRow(page, /7 Dec · Dinner/)
      .getByRole('button', { name: 'Didn’t cook' })
      .click();
    await expect(page.getByTestId('confirm-none')).toBeVisible();

    const recorded = Object.fromEntries(
      supabase.history.entries.map((e) => [
        `${e.cooked_date} ${e.slot}`,
        [e.status, e.cooking_history_items.map((i) => i.dish_name_snapshot)],
      ]),
    );
    expect(recorded).toEqual({
      '2026-12-09 lunch': ['cooked_as_planned', ['Mag']],
      '2026-12-08 lunch': ['partially_cooked', ['Bhindi']],
      '2026-12-08 dinner': ['menu_changed', ['Bhakri']],
      '2026-12-07 dinner': ['not_cooked', []],
    });

    // History page: each outcome labelled; the never-confirmed past plan stays "Not confirmed".
    supabase.addPlan({
      status: 'planned',
      approval: 'approved',
      notes: null,
      plan_date: '2026-12-02',
      slot: 'lunch',
      items: lunch(D.kobi),
    });
    await page.goto('/history');
    await expect(page.getByTestId('history-2026-12-08-dinner')).toContainText('Menu changed');
    await expect(page.getByTestId('history-2026-12-08-dinner')).toContainText(
      'No pav at the bakery',
    );
    await expect(page.getByTestId('history-2026-12-07-dinner')).toContainText("Didn't cook");
    await expect(page.getByTestId('history-2026-12-02-lunch')).toContainText('Not confirmed');

    await page.getByRole('radio', { name: 'Analytics' }).click();
    const overview = page.getByTestId('analytics-overview');
    await expect(overview).toContainText('Meals cooked3');
    const most = page.getByTestId('most-cooked');
    await expect(most).toContainText('Mag');
    await expect(most).toContainText('Bhakri');
    // Planned-only (Kobi, unconfirmed) and not-cooked (Palak Paneer) never count.
    await expect(most).not.toContainText('Kobi');
    await expect(most).not.toContainText('Palak Paneer');
    await expect(page.getByTestId('not-cooked')).toContainText('Kobi');
  });

  test('a confirmation can be corrected, and confirming twice on two phones is refused', async ({
    page,
    browser,
    supabase,
  }) => {
    seedPastWeek(supabase);
    const other = await secondPhone(browser, supabase);
    await page.goto('/');
    await other.goto('/');
    await expect(other.getByTestId('confirm-pending').getByRole('listitem')).toHaveCount(4);

    // Phone A confirms; phone B's list updates by itself (realtime).
    await page.getByRole('button', { name: 'Lunch 2026-12-09: cooked as planned' }).click();
    await expect(other.getByTestId('confirm-pending').getByRole('listitem')).toHaveCount(3);

    // Phone B corrects it from History: "Didn't cook", sent with the version it loaded.
    await other.goto('/history');
    await other.getByRole('button', { name: 'Change lunch 2026-12-09' }).click();
    const sheet = other.getByRole('dialog');
    await expect(sheet.getByTestId('confirm-recorded')).toContainText('Cooked as planned');
    await sheet.getByRole('button', { name: "Didn't cook" }).click();
    await expect(other.getByTestId('history-2026-12-09-lunch')).toContainText("Didn't cook");
    const call = supabase.history.calls.filter((c) => c.fn === 'confirm_cooking').at(-1)!;
    expect(call.body.p_expected_updated_at).toBeTruthy();
    expect(supabase.history.entries.find((e) => e.cooked_date === '2026-12-09')!.status).toBe(
      'not_cooked',
    );
    await other.context().close();
  });

  test('cooks see what is waiting but cannot confirm', async ({ page, supabase }) => {
    supabase.memberships[0]!.role = 'cook';
    seedPastWeek(supabase);
    await page.goto('/');
    await expect(page.getByTestId('confirm-pending').getByRole('listitem')).toHaveCount(4);
    await expect(page.getByRole('button', { name: /cooked as planned/ })).toHaveCount(0);
  });
});

test.describe('Smart suggestions', () => {
  test('Fill my week: drafts only, never Sunday, existing meals kept, then explicit approval', async ({
    page,
    supabase,
  }) => {
    const kept = supabase.addPlan({
      status: 'planned',
      approval: 'approved',
      notes: null,
      plan_date: '2026-12-14',
      slot: 'lunch',
      items: lunch(D.kobi, D.roti),
    });
    await page.goto('/suggestions');
    await expect(page.getByTestId('suggest-week')).toContainText('14');
    await page.getByRole('button', { name: 'Suggest' }).click();
    await expect(page.getByTestId('suggest-skipped')).toContainText(
      'Sun, 20 Dec lunch (cook holiday)',
    );
    await expect(page.getByTestId('suggest-skipped')).toContainText(
      'Mon, 14 Dec lunch (already planned)',
    );
    // Only three dinner dishes exist and none may repeat within 7 days: the rest say so.
    await expect(
      page.getByTestId('suggestions').getByText('No dish fits the rules and repeat window'),
    ).toHaveCount(3);
    const save = page.getByRole('button', { name: /^Save \d+ as drafts$/ });
    await expect(save).toHaveText('Save 8 as drafts');
    await save.click();
    await expect(page.getByTestId('drafts').getByRole('listitem')).toHaveCount(8);

    const drafts = supabase.plans.filter((p) => p.approval === 'draft');
    expect(drafts).toHaveLength(8);
    expect(drafts.every((p) => p.source === 'fill_week')).toBe(true);
    expect(drafts.some((p) => p.plan_date === '2026-12-20')).toBe(false);
    for (const p of drafts.filter((x) => x.slot === 'lunch')) {
      expect(p.items.filter((i) => i.role === 'primary')).toHaveLength(1);
      expect(p.items.some((i) => i.dish_id === 'dish-dal-dal-fry')).toBe(false);
    }
    const dinners = drafts.filter((p) => p.slot === 'dinner').map((p) => p.items[0]!.dish_id);
    expect(new Set(dinners).size).toBe(dinners.length);
    // The approved Monday lunch is untouched.
    expect(supabase.plans.find((p) => p.id === kept.id)).toMatchObject({
      approval: 'approved',
      items: lunch(D.kobi, D.roti),
    });

    // The planner shows them as suggested drafts.
    await page.goto('/planner?date=2026-12-14');
    await expect(page.getByText('Suggested')).toHaveCount(8);
    await page.getByRole('button', { name: 'Approve 8 drafts' }).click();
    // Approved: no longer drafts (the Suggested label only marks drafts awaiting approval).
    await expect(page.getByText('Draft', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Suggested')).toHaveCount(0);
    expect(supabase.plans.filter((p) => p.approval === 'draft')).toHaveLength(0);
  });

  test('Quick suggestion asks before replacing an approved meal', async ({ page, supabase }) => {
    const existing = supabase.addPlan({
      status: 'planned',
      approval: 'approved',
      notes: null,
      plan_date: '2026-12-11',
      slot: 'dinner',
      items: dinner(D.pav),
    });
    const loaded = existing.updated_at;
    await page.goto('/suggestions');
    await page.getByRole('radio', { name: 'Quick' }).click();
    await page.getByLabel('Date').fill('2026-12-11');
    await page.getByLabel('Meal').selectOption('dinner');
    await page.getByRole('button', { name: 'Suggest' }).click();
    const replace = page.getByTestId('replace-existing');
    await expect(replace).toContainText('An approved meal is already planned here: Pav Bhaji');
    const save = page.getByRole('button', { name: 'Save as draft' }).first();
    await expect(save).toBeDisabled();
    await replace.getByRole('checkbox').check();
    await save.click();
    await expect(page.getByTestId('drafts').getByRole('listitem')).toHaveCount(1);
    const call = supabase.history.calls.find((c) => c.fn === 'save_suggested_plans')!;
    expect(call.body.p_source).toBe('quick_suggestion');
    expect(call.body.p_plans).toEqual([
      expect.objectContaining({ replace: true, expected_updated_at: loaded }),
    ]);
    expect(supabase.plans.find((p) => p.id === existing.id)!.approval).toBe('draft');
  });

  test('recently confirmed dishes are not suggested; unconfirmed plans do not count', async ({
    page,
    supabase,
  }) => {
    // Pav Bhaji confirmed yesterday; Palak Paneer only planned (never confirmed) yesterday.
    supabase.addPlan({
      status: 'planned',
      approval: 'approved',
      notes: null,
      plan_date: '2026-12-09',
      slot: 'dinner',
      items: dinner(D.paneer),
    });
    supabase.history.addEntry({
      cooked_date: '2026-12-08',
      slot: 'dinner',
      status: 'cooked_as_planned',
      items: dinner(D.pav),
    });
    await page.goto('/suggestions');
    await page.getByRole('radio', { name: 'Random' }).click();
    await page.getByLabel('Date').fill('2026-12-12');
    await page.getByLabel('Meal').selectOption('dinner');
    for (let i = 0; i < 6; i++) {
      await page.getByRole('button', { name: i === 0 ? 'Suggest' : 'Regenerate' }).click();
      const text = page.getByTestId('suggestion-text');
      await expect(text).toHaveCount(1);
      await expect(text).not.toHaveText('Pav Bhaji');
    }
  });

  test('a meal rule set in Settings shapes the suggestions; members cannot change rules', async ({
    page,
    supabase,
  }) => {
    await page.goto('/settings');
    await expect(page.getByTestId('rules-empty')).toBeVisible();
    await page.getByRole('button', { name: 'Add a rule' }).click();
    const form = page.getByRole('form', { name: 'New meal rule' });
    await form.getByLabel('Rule name').fill('Monday dinner fast');
    await form.getByLabel('When').selectOption('weekday');
    await form.getByLabel('Day').selectOption('1');
    await form.getByLabel('Meal').selectOption('dinner');
    await form.getByLabel('Then').selectOption('set_status');
    await form.getByLabel('Status').selectOption('fasting');
    await form.getByRole('button', { name: 'Save rule' }).click();
    await expect(page.getByTestId('rules')).toContainText('Every Monday, dinner: Fasting');

    await page.goto('/suggestions');
    await page.getByRole('button', { name: 'Suggest' }).click();
    const monday = page
      .getByTestId('suggestions')
      .getByRole('listitem')
      .filter({ hasText: 'Mon, 14 Dec · Dinner' });
    await expect(monday).toContainText('Fasting');
    await expect(monday).toContainText('Rule: Monday dinner fast');

    supabase.memberships[0]!.role = 'member';
    await page.goto('/settings');
    await expect(page.getByTestId('rules')).toContainText('Monday dinner fast');
    await expect(page.getByRole('button', { name: 'Add a rule' })).toHaveCount(0);
    await expect(page.getByText('Only an admin can change meal rules.')).toBeVisible();
  });
});
