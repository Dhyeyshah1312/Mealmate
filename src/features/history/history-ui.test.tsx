import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { HistoryEntry } from '@/domain/history';
import type { MealRule } from '@/domain/rules';
import type { Catalogue, Category, Dish } from '@/features/inventory/catalogue';
import type { MealPlan } from '@/features/planner/api';
import { fakeMembership, fakePreferences, readyHousehold, TestProviders } from '@/test/fakes';
import HistoryPage from './HistoryPage';
import { ConfirmationCard } from './ConfirmationCard';
import SuggestionsPage from '@/features/suggestions/SuggestionsPage';
import { MealRulesCard } from '@/features/suggestions/MealRulesCard';

const historyApi = vi.hoisted(() => ({
  historyKeys: {
    all: (h: string) => ['cooking-history', h],
    range: (h: string, a: string, b: string) => ['cooking-history', h, a, b],
  },
  fetchHistory: vi.fn(),
  confirmCooking: vi.fn(),
  deleteConfirmation: vi.fn(),
}));
vi.mock('./api', () => historyApi);

const plannerApi = vi.hoisted(() => ({
  plannerKeys: {
    range: (h: string, a: string, b: string) => ['meal-plans', h, a, b],
    all: (h: string) => ['meal-plans', h],
    combinations: (h: string) => ['saved-combinations', h],
  },
  fetchPlans: vi.fn(),
  saveMealPlan: vi.fn(),
  clearMealPlan: vi.fn(),
  duplicatePlans: vi.fn(),
  fetchCombinations: vi.fn(),
  saveCombination: vi.fn(),
  deleteCombination: vi.fn(),
}));
vi.mock('@/features/planner/api', () => plannerApi);

const inventoryApi = vi.hoisted(() => ({
  catalogueKeys: {
    all: (h: string) => ['catalogue', h],
    canEdit: (h: string) => ['catalogue-can-edit', h],
  },
  fetchCatalogue: vi.fn(),
  fetchCanEdit: vi.fn(),
  setFavourite: vi.fn(),
}));
vi.mock('@/features/inventory/api', () => inventoryApi);

const suggestionsApi = vi.hoisted(() => ({
  fetchRules: vi.fn(),
  createRule: vi.fn(),
  updateRule: vi.fn(),
  deleteRule: vi.fn(),
  saveSuggestedPlans: vi.fn(),
  approvePlans: vi.fn(),
}));
vi.mock('@/features/suggestions/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...suggestionsApi,
}));

vi.mock('@/features/household/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchPreferences: vi.fn(async () => fakePreferences({ suggestion_limit_tag_id: 'paneer' })),
}));

vi.mock('@/features/calendar/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchJainEntries: vi.fn(async () => []),
  fetchObservances: vi.fn(async () => []),
  fetchHolidays: vi.fn(async () => []),
  fetchCoverage: vi.fn(async () => []),
}));

const cat = (id: string, name: string, role: Category['role'], sort: number): Category => ({
  id,
  name,
  slug: id,
  role,
  sort_order: sort,
  is_archived: false,
});
const dish = (id: string, category_id: string, name: string, tagIds: string[] = []): Dish => ({
  id,
  category_id,
  name,
  description: null,
  prep_notes: null,
  is_archived: false,
  tagIds,
});

const catalogue: Catalogue = {
  categories: [
    cat('sabzi', 'Regular Sabzi', 'lunch_primary', 10),
    cat('kathol', 'Kathol', 'lunch_primary', 20),
    cat('fruit', 'Fruit Sabzi', 'lunch_primary', 30),
    cat('acc', 'Main Accompaniments', 'accompaniment', 40),
    cat('dal', 'Dal', 'general', 50),
    cat('dinner', 'Dinner Options', 'dinner', 60),
  ],
  dishes: [
    dish('bhindi', 'sabzi', 'Bhindi'),
    dish('kobi', 'sabzi', 'Kobi'),
    dish('palak', 'sabzi', 'Palak'),
    dish('chana', 'kathol', 'Chana'),
    dish('mag', 'kathol', 'Mag'),
    dish('rajma', 'kathol', 'Rajma'),
    dish('jamrukh', 'fruit', 'Jamrukh Sabzi'),
    dish('roti', 'acc', 'Roti'),
    dish('rice', 'acc', 'Rice'),
    dish('dalfry', 'dal', 'Dal Fry'),
    dish('pav', 'dinner', 'Pav Bhaji'),
    dish('pulao', 'dinner', 'Pulao'),
    dish('poha', 'dinner', 'Poha'),
    dish('thepla', 'dinner', 'Thepla'),
    dish('pasta', 'dinner', 'Pasta'),
    dish('sev', 'dinner', 'Sev Tameta'),
    dish('palak-paneer', 'dinner', 'Palak Paneer', ['paneer']),
  ],
  tags: [{ id: 'paneer', name: 'Paneer', color: 'amber' }],
  favouriteIds: new Set(),
};

// Thursday 10 Dec 2026, 10:00 IST.
const TODAY = '2026-12-10';

function plan(
  id: string,
  date: string,
  slot: 'lunch' | 'dinner',
  over: Partial<MealPlan> = {},
): MealPlan {
  return {
    id,
    plan_date: date,
    slot,
    status: 'planned',
    approval: 'approved',
    source: 'manual',
    notes: null,
    updated_at: `${date}T01:00:00.000000+00:00`,
    items:
      slot === 'lunch'
        ? [
            { dish_id: 'bhindi', custom_name: null, role: 'primary' },
            { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
          ]
        : [{ dish_id: 'pav', custom_name: null, role: 'dinner_dish' }],
    ...over,
  };
}

function entry(
  date: string,
  slot: 'lunch' | 'dinner',
  status: HistoryEntry['status'],
  names: string[],
): HistoryEntry {
  return {
    id: `h-${date}-${slot}`,
    date,
    slot,
    status,
    meal_plan_id: null,
    notes: null,
    recorded_by: null,
    recorded_at: '',
    updated_at: `${date}T12:00:00.000000+00:00`,
    items: names.map((n) => ({
      dish_id: n.toLowerCase(),
      custom_name: null,
      role: slot === 'lunch' ? 'primary' : 'dinner_dish',
      name: n,
      category_id: null,
      category_name: slot === 'lunch' ? 'Regular Sabzi' : null,
    })),
  };
}

const PLANS = [
  plan('p-wed-lunch', '2026-12-09', 'lunch'),
  plan('p-wed-dinner', '2026-12-09', 'dinner'),
  plan('p-tue-dinner', '2026-12-08', 'dinner', {
    items: [
      { dish_id: 'pulao', custom_name: null, role: 'dinner_dish' },
      { dish_id: null, custom_name: 'Chaas', role: 'dinner_dish' },
    ],
  }),
  plan('p-mon-lunch', '2026-12-07', 'lunch', {
    items: [{ dish_id: 'kobi', custom_name: null, role: 'primary' }],
  }),
  plan('p-old', '2026-12-01', 'lunch'), // outside the 3-day look-back
];

const HISTORY = [entry('2026-12-09', 'dinner', 'cooked_as_planned', ['Pav Bhaji'])];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T04:30:00Z'));
  vi.clearAllMocks();
  plannerApi.fetchPlans.mockImplementation(async (_h: string, from: string, to: string) =>
    PLANS.filter((p) => p.plan_date >= from && p.plan_date <= to),
  );
  plannerApi.fetchCombinations.mockResolvedValue([]);
  historyApi.fetchHistory.mockImplementation(async (_h: string, from: string, to: string) =>
    HISTORY.filter((e) => e.date >= from && e.date <= to),
  );
  historyApi.confirmCooking.mockResolvedValue({ id: 'h1', updated_at: 'x' });
  inventoryApi.fetchCatalogue.mockResolvedValue(catalogue);
  inventoryApi.fetchCanEdit.mockResolvedValue(true);
  suggestionsApi.fetchRules.mockResolvedValue([]);
  suggestionsApi.saveSuggestedPlans.mockImplementation(
    async (_h, _s, plans: { date: string; slot: string }[]) => ({
      saved: plans.map((p, i) => ({ date: p.date, slot: p.slot, id: `s${i}` })),
      skipped: [],
    }),
  );
  suggestionsApi.approvePlans.mockImplementation(async (_h, plans: { id: string }[]) => ({
    approved: plans.map((p) => p.id),
    skipped: [],
  }));
  suggestionsApi.createRule.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

function show(ui: React.ReactNode, role: 'admin' | 'member' | 'cook' = 'admin') {
  return render(
    <TestProviders household={readyHousehold([fakeMembership({}, role)])}>
      <MemoryRouter>{ui}</MemoryRouter>
    </TestProviders>,
  );
}

const HID = fakeMembership().household.id;

// ============================================================================
describe('daily confirmation card', () => {
  it('lists unconfirmed planned meals in the look-back window, newest first', async () => {
    show(<ConfirmationCard today={TODAY} />);
    const list = await screen.findByTestId('confirm-pending');
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Wed, 9 Dec · Lunch — Bhindi/),
      expect.stringMatching(/Tue, 8 Dec · Dinner — Pulao, Chaas/),
      expect.stringMatching(/Mon, 7 Dec · Lunch — Kobi/),
    ]);
    // Wednesday dinner is already confirmed; 1 Dec is outside the window.
    expect(list.textContent).not.toContain('Pav Bhaji');
  });

  it('one tap records "cooked as planned" with the plan version the user saw', async () => {
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    await user.click(
      await screen.findByRole('button', { name: 'Lunch 2026-12-09: cooked as planned' }),
    );
    expect(historyApi.confirmCooking).toHaveBeenCalledWith(HID, {
      date: '2026-12-09',
      slot: 'lunch',
      outcome: 'cooked_as_planned',
      planUpdatedAt: '2026-12-09T01:00:00.000000+00:00',
    });
  });

  it("didn't cook is one tap too", async () => {
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    const list = await screen.findByTestId('confirm-pending');
    const monday = within(list).getAllByRole('listitem')[2]!;
    await user.click(within(monday).getByRole('button', { name: 'Didn’t cook' }));
    expect(historyApi.confirmCooking).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({ date: '2026-12-07', slot: 'lunch', outcome: 'not_cooked' }),
    );
  });

  it('partially cooked records only the ticked dishes', async () => {
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    const list = await screen.findByTestId('confirm-pending');
    const tuesday = within(list).getAllByRole('listitem')[1]!;
    await user.click(within(tuesday).getByRole('button', { name: 'Partially' }));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('checkbox', { name: /Chaas/ }));
    await user.click(within(sheet).getByRole('button', { name: 'Save partially cooked' }));
    expect(historyApi.confirmCooking).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({
        date: '2026-12-08',
        slot: 'dinner',
        outcome: 'partially_cooked',
        items: [{ dish_id: 'pulao', custom_name: null, role: 'dinner_dish' }],
      }),
    );
  });

  it('partially cooked with nothing ticked asks for a dish', async () => {
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    const list = await screen.findByTestId('confirm-pending');
    await user.click(
      within(within(list).getAllByRole('listitem')[2]!).getByRole('button', { name: 'Partially' }),
    );
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('checkbox', { name: /Kobi/ }));
    await user.click(within(sheet).getByRole('button', { name: 'Save partially cooked' }));
    expect(within(sheet).getByText(/Tick at least one dish/)).toBeInTheDocument();
    expect(historyApi.confirmCooking).not.toHaveBeenCalled();
  });

  it('menu changed uses the lunch picker: exactly one main dish', async () => {
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    const list = await screen.findByTestId('confirm-pending');
    await user.click(
      within(within(list).getAllByRole('listitem')[0]!).getByRole('button', {
        name: 'Menu changed',
      }),
    );
    const sheet = await screen.findByRole('dialog');
    // Switch category: the main dish is replaced, never combined.
    await user.click(within(sheet).getByRole('radio', { name: 'Kathol' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save what was cooked' }));
    expect(within(sheet).getByText('Choose the main dish that was cooked.')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('radio', { name: 'Mag' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save what was cooked' }));
    expect(historyApi.confirmCooking).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({
        date: '2026-12-09',
        outcome: 'menu_changed',
        items: [
          { dish_id: 'mag', custom_name: null, role: 'primary' },
          { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
        ],
        planUpdatedAt: null,
      }),
    );
  });

  it('cooks see the list but cannot confirm', async () => {
    show(<ConfirmationCard today={TODAY} />, 'cook');
    await screen.findByTestId('confirm-pending');
    expect(screen.queryByRole('button', { name: /cooked as planned/ })).toBeNull();
  });
});

describe('meal history page', () => {
  it('shows confirmed and unconfirmed meals separately, and analytics count only confirmed', async () => {
    const user = userEvent.setup();
    show(<HistoryPage />);
    const dinner = await screen.findByTestId('history-2026-12-09-dinner');
    expect(dinner.textContent).toContain('Cooked as planned');
    expect(screen.getByTestId('history-2026-12-09-lunch').textContent).toContain('Not confirmed');
    await user.click(screen.getByRole('radio', { name: 'Analytics' }));
    const overview = await screen.findByTestId('analytics-overview');
    expect(within(overview).getByText('Meals cooked').nextSibling?.textContent).toBe('1');
    expect(screen.getByTestId('most-cooked').textContent).toContain('Pav Bhaji');
    // Bhindi was only planned: never counted.
    expect(screen.getByTestId('most-cooked').textContent).not.toContain('Bhindi');
    expect(screen.getByTestId('not-cooked').textContent).toContain('Bhindi');
  });

  it('a confirmed meal can be corrected with its loaded version', async () => {
    const user = userEvent.setup();
    show(<HistoryPage />);
    await user.click(await screen.findByRole('button', { name: 'Change dinner 2026-12-09' }));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: "Didn't cook" }));
    expect(historyApi.confirmCooking).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({
        outcome: 'not_cooked',
        expectedUpdatedAt: '2026-12-09T12:00:00.000000+00:00',
      }),
    );
  });
});

// ============================================================================
describe('smart suggestions', () => {
  it('fill my week proposes drafts for empty meals, never on Sunday, and saves them as drafts', async () => {
    const user = userEvent.setup();
    show(<SuggestionsPage />);
    expect(await screen.findByTestId('suggest-week')).toHaveTextContent('14');
    const suggest = screen.getByRole('button', { name: 'Suggest' });
    await waitFor(() => expect(suggest).toBeEnabled());
    await user.click(suggest);
    const list = await screen.findByTestId('suggestions');
    expect(within(list).getAllByTestId('suggestion-text')).toHaveLength(12);
    expect(screen.getByTestId('suggest-skipped').textContent).toContain(
      'Sun, 20 Dec lunch (cook holiday)',
    );
    await user.click(screen.getByRole('button', { name: 'Save 12 as drafts' }));
    expect(suggestionsApi.saveSuggestedPlans).toHaveBeenCalledTimes(1);
    const [, source, plans] = suggestionsApi.saveSuggestedPlans.mock.calls[0]!;
    expect(source).toBe('fill_week');
    expect(plans).toHaveLength(12);
    for (const p of plans as {
      date: string;
      slot: string;
      items: { role: string; dish_id: string }[];
      replace?: boolean;
    }[]) {
      expect(p.date).not.toBe('2026-12-20');
      expect(p.replace).toBeUndefined();
      if (p.slot === 'lunch') {
        expect(p.items.filter((i) => i.role === 'primary')).toHaveLength(1);
        expect(p.items.some((i) => i.dish_id === 'dalfry')).toBe(false);
      }
    }
    // Paneer limit 2 a week.
    expect(
      plans.filter((p: { items: { dish_id: string }[] }) =>
        p.items.some((i) => i.dish_id === 'palak-paneer'),
      ).length,
    ).toBeLessThanOrEqual(1);
  });

  it('regenerate gives a different set', async () => {
    const user = userEvent.setup();
    show(<SuggestionsPage />);
    const suggest = await screen.findByRole('button', { name: 'Suggest' });
    await waitFor(() => expect(suggest).toBeEnabled());
    await user.click(suggest);
    const first = (await screen.findAllByTestId('suggestion-text'))
      .map((e) => e.textContent)
      .join();
    let changed = false;
    for (let i = 0; i < 5 && !changed; i++) {
      await user.click(screen.getByRole('button', { name: 'Regenerate' }));
      changed =
        (await screen.findAllByTestId('suggestion-text')).map((e) => e.textContent).join() !==
        first;
    }
    expect(changed).toBe(true);
  });

  it('quick suggestion never silently replaces an approved meal', async () => {
    const user = userEvent.setup();
    const approved = plan('p-fri-dinner', '2026-12-11', 'dinner', {
      items: [{ dish_id: 'poha', custom_name: null, role: 'dinner_dish' }],
    });
    plannerApi.fetchPlans.mockImplementation(async (_h: string, from: string, to: string) =>
      [...PLANS, approved].filter((p) => p.plan_date >= from && p.plan_date <= to),
    );
    show(<SuggestionsPage />);
    await user.click(await screen.findByRole('radio', { name: 'Quick' }));
    const suggest = screen.getByRole('button', { name: 'Suggest' });
    await waitFor(() => expect(suggest).toBeEnabled());
    await user.click(suggest);
    const saves = await screen.findAllByRole('button', { name: 'Save as draft' });
    expect(saves).toHaveLength(3);
    expect(saves[0]).toBeDisabled();
    expect(screen.getByTestId('replace-existing').textContent).toContain(
      'An approved meal is already planned here: Poha',
    );
    await user.click(within(screen.getByTestId('replace-existing')).getByRole('checkbox'));
    await user.click(saves[0]!);
    const [, source, plans] = suggestionsApi.saveSuggestedPlans.mock.calls[0]!;
    expect(source).toBe('quick_suggestion');
    expect(plans).toEqual([
      expect.objectContaining({
        date: '2026-12-11',
        slot: 'dinner',
        replace: true,
        expected_updated_at: approved.updated_at,
      }),
    ]);
  });

  it('drafts are approved explicitly, at the version shown', async () => {
    const user = userEvent.setup();
    const draft = plan('p-draft', '2026-12-12', 'dinner', {
      approval: 'draft',
      source: 'fill_week',
    });
    plannerApi.fetchPlans.mockImplementation(async (_h: string, from: string, to: string) =>
      [...PLANS, draft].filter((p) => p.plan_date >= from && p.plan_date <= to),
    );
    show(<SuggestionsPage />);
    const drafts = await screen.findByTestId('drafts');
    expect(drafts.textContent).toContain('Suggested');
    await user.click(within(drafts).getByRole('button', { name: 'Approve dinner 2026-12-12' }));
    expect(suggestionsApi.approvePlans).toHaveBeenCalledWith(HID, [
      { id: 'p-draft', expected_updated_at: draft.updated_at },
    ]);
  });

  it('cooks cannot use suggestions', async () => {
    show(<SuggestionsPage />, 'cook');
    expect(
      await screen.findByText('Only admins and members can use suggestions'),
    ).toBeInTheDocument();
  });
});

describe('meal rules settings', () => {
  it('admins add a rule: Chovdas dinner, never suggest Paneer', async () => {
    const user = userEvent.setup();
    show(<MealRulesCard />);
    expect(await screen.findByTestId('rules-empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a rule' }));
    const form = screen.getByRole('form', { name: 'New meal rule' });
    await user.type(within(form).getByLabelText('Rule name'), 'No paneer on Chovdas');
    await user.selectOptions(within(form).getByLabelText('Meal'), 'dinner');
    await user.selectOptions(within(form).getByLabelText('Tag'), 'paneer');
    await user.click(within(form).getByRole('button', { name: 'Save rule' }));
    expect(suggestionsApi.createRule).toHaveBeenCalledWith(HID, {
      name: 'No paneer on Chovdas',
      is_active: true,
      trigger: 'jain_parva',
      parva: 'chovdas',
      paksha: null,
      weekday: null,
      event_type: null,
      slot: 'dinner',
      effect: 'exclude',
      target_type: 'tag',
      target_tag_id: 'paneer',
      target_category_id: null,
      target_dish_id: null,
      status_value: null,
      weight: 2,
    });
  });

  it('members see rules read-only', async () => {
    const rule: MealRule = {
      id: 'r1',
      name: 'Fast on Atham',
      is_active: true,
      trigger: 'jain_parva',
      parva: 'atham',
      paksha: null,
      weekday: null,
      event_type: null,
      slot: 'dinner',
      effect: 'set_status',
      target_type: null,
      target_tag_id: null,
      target_category_id: null,
      target_dish_id: null,
      status_value: 'fasting',
      weight: 2,
    };
    suggestionsApi.fetchRules.mockResolvedValue([rule]);
    show(<MealRulesCard />, 'member');
    expect(await screen.findByText('On Atham (Sud and Vad), dinner: Fasting')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a rule' })).toBeNull();
    expect(screen.getByText('Only an admin can change meal rules.')).toBeInTheDocument();
  });
});
