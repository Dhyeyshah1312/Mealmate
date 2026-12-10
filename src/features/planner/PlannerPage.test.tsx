import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/routes';
import type { Catalogue, Category, Dish } from '@/features/inventory/catalogue';
import { fakeMembership, readyHousehold, TestProviders } from '@/test/fakes';
import type { Combination, MealPlan } from './api';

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
vi.mock('./api', () => plannerApi);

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

const cat = (id: string, name: string, role: Category['role'], sort: number): Category => ({
  id,
  name,
  slug: id,
  role,
  sort_order: sort,
  is_archived: false,
});
const dish = (id: string, category_id: string, name: string): Dish => ({
  id,
  category_id,
  name,
  description: null,
  prep_notes: null,
  is_archived: false,
  tagIds: [],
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
    dish('chana', 'kathol', 'Chana'),
    dish('mag', 'kathol', 'Mag'),
    dish('jamrukh', 'fruit', 'Jamrukh Sabzi'),
    dish('roti', 'acc', 'Roti'),
    dish('rice', 'acc', 'Rice'),
    dish('paratha', 'acc', 'Paratha'),
    dish('dalfry', 'dal', 'Dal Fry'),
    dish('pav', 'dinner', 'Pav Bhaji'),
  ],
  tags: [],
  favouriteIds: new Set(),
};

const mondayLunch: MealPlan = {
  id: 'p1',
  plan_date: '2026-12-07',
  slot: 'lunch',
  status: 'planned',
  approval: 'approved',
  source: 'manual',
  notes: null,
  updated_at: '2026-12-06T10:00:00.123456+00:00',
  items: [
    { dish_id: 'chana', custom_name: null, role: 'primary' },
    { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
    { dish_id: 'rice', custom_name: null, role: 'accompaniment' },
  ],
};

const combos: Combination[] = [
  {
    id: 'c1',
    name: 'Kobi + Roti + Rice',
    slot: 'lunch',
    items: [
      { dish_id: 'kobi', custom_name: null, role: 'primary' },
      { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
      { dish_id: 'rice', custom_name: null, role: 'accompaniment' },
    ],
  },
];

const HID = fakeMembership().household.id;

beforeEach(() => {
  // Wednesday 9 Dec 2026, 10:00 IST.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T04:30:00Z'));
  vi.clearAllMocks();
  plannerApi.fetchPlans.mockResolvedValue([mondayLunch]);
  plannerApi.fetchCombinations.mockResolvedValue(combos);
  plannerApi.saveMealPlan.mockResolvedValue('id');
  plannerApi.clearMealPlan.mockResolvedValue(undefined);
  plannerApi.saveCombination.mockResolvedValue('c2');
  inventoryApi.fetchCatalogue.mockResolvedValue(catalogue);
  inventoryApi.fetchCanEdit.mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

function renderPlanner(role: 'admin' | 'member' | 'cook' = 'admin', path = '/planner') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <TestProviders household={readyHousehold([fakeMembership({}, role)])}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
}

const slot = (name: RegExp) => screen.findByRole('button', { name });
const dialog = () => screen.getByRole('dialog');

describe('weekly planner', () => {
  it('shows Monday–Sunday with today and the Sunday cook holiday', async () => {
    renderPlanner();
    expect(await screen.findByTestId('week-range')).toHaveTextContent('7 – 13 Dec 2026');
    const sunday = await screen.findByTestId('day-2026-12-13');
    expect(within(sunday).getByText('Cook Holiday')).toBeInTheDocument();
    expect(within(sunday).getAllByText('Cook holiday')).toHaveLength(2);
    expect(within(screen.getByTestId('day-2026-12-09')).getByText('Today')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('day-2026-12-07')).getByText('Chana · Roti, Rice'),
    ).toBeInTheDocument();
    expect(plannerApi.fetchPlans).toHaveBeenCalledWith(HID, '2026-12-07', '2026-12-13');
  });

  it('moves between weeks', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await screen.findByTestId('day-2026-12-07');
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByTestId('week-range')).toHaveTextContent('14 – 20 Dec 2026');
    expect(plannerApi.fetchPlans).toHaveBeenCalledWith(HID, '2026-12-14', '2026-12-20');
    await user.click(screen.getByRole('button', { name: 'This week' }));
    expect(screen.getByTestId('week-range')).toHaveTextContent('7 – 13 Dec 2026');
  });
});

describe('lunch editor', () => {
  it('one main dish from one category, plus any accompaniments; switching category never combines', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Lunch on Tuesday, 8 December 2026/));
    const sheet = dialog();
    // Only lunch-main categories are offered — Dal is not.
    const types = within(sheet).getByRole('radiogroup', { name: 'Main dish type' });
    expect(
      within(types)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Regular Sabzi', 'Kathol', 'Fruit Sabzi']);
    await user.click(within(types).getByRole('radio', { name: 'Kathol' }));
    await user.click(within(sheet).getByRole('radio', { name: 'Mag' }));
    await user.click(within(types).getByRole('radio', { name: 'Regular Sabzi' }));
    // Mag is gone, not combined.
    expect(within(sheet).queryByRole('radio', { name: 'Mag' })).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('radio', { name: 'Bhindi' }));
    await user.click(within(sheet).getByRole('radio', { name: 'Kobi' }));
    const mains = within(within(sheet).getByRole('radiogroup', { name: 'Main dish' })).getAllByRole(
      'radio',
    );
    expect(mains.filter((r) => (r as HTMLInputElement).checked)).toHaveLength(1);

    await user.click(within(sheet).getByRole('button', { name: 'Roti' }));
    await user.click(within(sheet).getByRole('button', { name: 'Rice' }));
    expect(within(sheet).queryByRole('button', { name: 'Dal Fry' })).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Save lunch' }));

    expect(plannerApi.saveMealPlan).toHaveBeenCalledWith(HID, {
      date: '2026-12-08',
      slot: 'lunch',
      status: 'planned',
      items: [
        { dish_id: 'kobi', custom_name: null, role: 'primary' },
        { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
        { dish_id: 'rice', custom_name: null, role: 'accompaniment' },
      ],
      notes: null,
      approval: 'approved',
      expectedUpdatedAt: null,
      confirmOverwrite: false,
    });
  });

  it('an accompaniment-only lunch must be a draft', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Lunch on Tuesday/));
    await user.click(within(dialog()).getByRole('button', { name: 'Roti' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Save lunch' }));
    expect(within(dialog()).getByText(/Choose one main dish/)).toBeInTheDocument();
    expect(plannerApi.saveMealPlan).not.toHaveBeenCalled();
    await user.click(within(dialog()).getByRole('button', { name: 'Save as draft' }));
    expect(plannerApi.saveMealPlan).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({ approval: 'draft' }),
    );
  });

  it('editing loads the saved lunch and sends the loaded version', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Lunch on Monday, 7 December 2026/));
    const sheet = dialog();
    expect(within(sheet).getByRole('radio', { name: 'Kathol' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(sheet).getByRole('radio', { name: 'Chana' })).toBeChecked();
    expect(within(sheet).getByRole('button', { name: 'Roti' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(sheet).getByRole('button', { name: 'Paratha' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save lunch' }));
    expect(plannerApi.saveMealPlan).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({ expectedUpdatedAt: mondayLunch.updated_at }),
    );
  });

  it('applies and saves combinations', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Lunch on Tuesday/));
    const sheet = dialog();
    await user.click(await within(sheet).findByRole('button', { name: 'Use Kobi + Roti + Rice' }));
    expect(within(sheet).getByRole('radio', { name: 'Kobi' })).toBeChecked();
    expect(within(sheet).getByRole('button', { name: 'Rice' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(within(sheet).getByRole('radio', { name: 'Bhindi' }));
    await user.click(
      within(sheet).getByRole('button', { name: 'Save this lunch as a combination' }),
    );
    const name = within(sheet).getByLabelText('Combination name');
    expect(name).toHaveValue('Bhindi + Roti + Rice');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(plannerApi.saveCombination).toHaveBeenCalledWith(HID, 'Bhindi + Roti + Rice', 'lunch', [
      { dish_id: 'bhindi', custom_name: null, role: 'primary' },
      { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
      { dish_id: 'rice', custom_name: null, role: 'accompaniment' },
    ]);
  });

  it('asks before replacing a meal someone else just planned', async () => {
    const user = userEvent.setup();
    plannerApi.saveMealPlan.mockRejectedValueOnce({ code: 'MMOVR', message: 'x' });
    renderPlanner();
    await user.click(await slot(/Lunch on Tuesday/));
    await user.click(within(dialog()).getByRole('radio', { name: 'Kathol' }));
    await user.click(within(dialog()).getByRole('radio', { name: 'Chana' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Save lunch' }));
    await user.click(await within(dialog()).findByRole('button', { name: 'Replace it' }));
    expect(plannerApi.saveMealPlan).toHaveBeenLastCalledWith(
      HID,
      expect.objectContaining({ confirmOverwrite: true }),
    );
  });

  it('refuses to overwrite a newer version and offers a reload', async () => {
    const user = userEvent.setup();
    plannerApi.saveMealPlan.mockRejectedValueOnce({ code: 'MMSTL', message: 'x' });
    renderPlanner();
    await user.click(await slot(/Lunch on Monday/));
    await user.click(within(dialog()).getByRole('button', { name: 'Save lunch' }));
    expect(
      await within(dialog()).findByRole('button', { name: 'Reload the latest version' }),
    ).toBeInTheDocument();
    expect(within(dialog()).queryByRole('button', { name: 'Replace it' })).not.toBeInTheDocument();
  });

  it('clears a meal after confirmation', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Lunch on Monday/));
    await user.click(within(dialog()).getByRole('button', { name: 'Clear' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Clear lunch' }));
    expect(plannerApi.clearMealPlan).toHaveBeenCalledWith('p1');
  });
});

describe('Sunday and statuses', () => {
  it('Sunday defaults to a special meal and never offers "Planned"', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Lunch on Sunday, 13 December 2026/));
    const sheet = dialog();
    expect(within(sheet).getAllByText(/Cook holiday/i).length).toBeGreaterThan(0);
    const status = within(sheet).getByLabelText("What's happening?");
    expect(status).toHaveValue('special');
    expect(within(status).queryByRole('option', { name: 'Planned' })).not.toBeInTheDocument();
  });

  it('records an unplanned meal with no dishes', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Dinner on Tuesday/));
    await user.selectOptions(within(dialog()).getByLabelText("What's happening?"), 'unplanned');
    expect(within(dialog()).queryByText(/Custom dish/)).not.toBeInTheDocument();
    await user.click(within(dialog()).getByRole('button', { name: 'Save dinner' }));
    expect(plannerApi.saveMealPlan).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({ status: 'unplanned', items: [] }),
    );
  });
});

describe('dinner editor', () => {
  it('several dishes, including Dal and custom dishes; lunch-only dishes are not offered', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Dinner on Tuesday/));
    const sheet = dialog();
    expect(within(sheet).queryByRole('button', { name: 'Bhindi' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Roti' })).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Pav Bhaji' }));
    await user.click(within(sheet).getByRole('button', { name: 'Dal Fry' }));
    await user.type(within(sheet).getByLabelText('Custom dish'), 'Masala Khichdi{Enter}');
    await user.click(within(sheet).getByRole('button', { name: 'Save dinner' }));
    expect(plannerApi.saveMealPlan).toHaveBeenCalledWith(
      HID,
      expect.objectContaining({
        slot: 'dinner',
        items: [
          { dish_id: 'pav', custom_name: null, role: 'dinner_dish' },
          { dish_id: 'dalfry', custom_name: null, role: 'dinner_dish' },
          { dish_id: null, custom_name: 'Masala Khichdi', role: 'dinner_dish' },
        ],
      }),
    );
  });

  it('an empty planned dinner cannot be saved', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await slot(/Dinner on Tuesday/));
    await user.click(within(dialog()).getByRole('button', { name: 'Save dinner' }));
    expect(within(dialog()).getByText(/at least one dish/)).toBeInTheDocument();
    expect(plannerApi.saveMealPlan).not.toHaveBeenCalled();
  });
});

describe('copy day / week', () => {
  it('previews conflicts and replaces only when asked', async () => {
    const user = userEvent.setup();
    plannerApi.duplicatePlans
      .mockResolvedValueOnce({
        copied: [],
        conflicts: [{ date: '2026-12-08', slot: 'lunch' }],
        skipped_cook_holiday: [],
      })
      .mockResolvedValueOnce({
        copied: [{ date: '2026-12-08', slot: 'lunch' }],
        conflicts: [],
        skipped_cook_holiday: [],
      });
    renderPlanner();
    await user.click(await screen.findByRole('button', { name: 'Copy Monday, 7 December 2026' }));
    const sheet = dialog();
    expect(within(sheet).getByLabelText('To')).toHaveValue('2026-12-08');
    await user.click(within(sheet).getByRole('button', { name: 'Copy' }));
    expect(plannerApi.duplicatePlans).toHaveBeenCalledWith(HID, '2026-12-07', '2026-12-08', 1, {
      overwrite: false,
      dryRun: true,
    });
    expect(
      await within(sheet).findByText(/1 approved meal is already planned/),
    ).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Replace them' }));
    expect(plannerApi.duplicatePlans).toHaveBeenLastCalledWith(HID, '2026-12-07', '2026-12-08', 1, {
      overwrite: true,
      dryRun: false,
    });
  });

  it('copies a week straight away when nothing would be replaced', async () => {
    const user = userEvent.setup();
    plannerApi.duplicatePlans.mockResolvedValue({
      copied: [{ date: '2026-12-14', slot: 'lunch' }],
      conflicts: [],
      skipped_cook_holiday: [],
    });
    renderPlanner();
    await user.click(await screen.findByRole('button', { name: 'Copy week' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Copy' }));
    expect(plannerApi.duplicatePlans).toHaveBeenNthCalledWith(
      2,
      HID,
      '2026-12-07',
      '2026-12-14',
      7,
      {
        overwrite: false,
        dryRun: false,
      },
    );
  });
});

describe('read-only roles', () => {
  it('a cook sees the plan but cannot change it', async () => {
    const user = userEvent.setup();
    renderPlanner('cook');
    await screen.findByText('Chana · Roti, Rice');
    expect(screen.queryByRole('button', { name: 'Copy week' })).not.toBeInTheDocument();
    await user.click(await slot(/Lunch on Monday/));
    expect(
      within(dialog()).getByText(/Only admins and members can change the plan/),
    ).toBeInTheDocument();
    expect(within(dialog()).queryByRole('button', { name: 'Save lunch' })).not.toBeInTheDocument();
  });
});

describe('dashboard', () => {
  it("shows today's planned meals", async () => {
    plannerApi.fetchPlans.mockResolvedValue([{ ...mondayLunch, plan_date: '2026-12-09' }]);
    renderPlanner('admin', '/');
    const menu = await screen.findByTestId('today-menu');
    expect(await within(menu).findByText('Chana · Roti, Rice')).toBeInTheDocument();
    expect(within(menu).getByText('Not planned')).toBeInTheDocument();
  });
});
