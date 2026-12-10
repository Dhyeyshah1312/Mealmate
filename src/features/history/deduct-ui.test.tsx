import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { HistoryEntry } from '@/domain/history';
import type { Unit } from '@/domain/stock/units';
import type { Catalogue, Category, Dish } from '@/features/inventory/catalogue';
import type { MealPlan } from '@/features/planner/api';
import type { StockData, StockItem } from '@/features/stock/api';
import { fakeMembership, fakePreferences, readyHousehold, TestProviders } from '@/test/fakes';
import { ConfirmationCard } from './ConfirmationCard';
import HistoryPage from './HistoryPage';

/** M9 — the optional "Deduct ingredients from stock?" step. */

const historyApi = vi.hoisted(() => ({
  historyKeys: {
    all: (h: string) => ['cooking-history', h],
    range: (h: string, a: string, b: string) => ['cooking-history', h, a, b],
    entry: (h: string, id: string) => ['cooking-history', h, 'entry', id],
  },
  fetchHistory: vi.fn(),
  fetchHistoryEntry: vi.fn(),
  confirmCooking: vi.fn(),
  deleteConfirmation: vi.fn(),
  deductCookingIngredients: vi.fn(),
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

const prefs = vi.hoisted(() => ({ offer: true }));
vi.mock('@/features/household/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchPreferences: vi.fn(async () =>
    fakePreferences({ offer_stock_deduction_on_confirm: prefs.offer }),
  ),
}));

const stockApi = vi.hoisted(() => ({ fetchStock: vi.fn(), fetchCanManageStock: vi.fn() }));
vi.mock('@/features/stock/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...stockApi,
}));

const ingredientsApi = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@/features/stock/ingredients', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  return {
    ingredientKeys: { all: (h: string) => ['catalogue', h, 'ingredients'] },
    useIngredients: () =>
      useQuery({ queryKey: ['catalogue', 'test', 'ingredients'], queryFn: ingredientsApi.fetch }),
  };
});

vi.mock('@/features/calendar/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchJainEntries: vi.fn(async () => []),
  fetchObservances: vi.fn(async () => []),
  fetchHolidays: vi.fn(async () => []),
  fetchCoverage: vi.fn(async () => []),
}));

// ---------------------------------------------------------------------------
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
    cat('acc', 'Main Accompaniments', 'accompaniment', 40),
    cat('dinner', 'Dinner Options', 'dinner', 60),
  ],
  dishes: [
    dish('bhindi', 'sabzi', 'Bhindi'),
    dish('roti', 'acc', 'Roti'),
    dish('rice', 'acc', 'Rice'),
    dish('pav', 'dinner', 'Pav Bhaji'),
  ],
  tags: [],
  favouriteIds: new Set(),
};

const unit = (id: string, name: string, dimension: Unit['dimension'], f: number | null): Unit => ({
  id,
  householdId: null,
  code: id,
  name,
  dimension,
  toBaseFactor: f,
  sortOrder: 0,
});
const stockItem = (
  id: string,
  name: string,
  stockUnitId: string,
  quantity: number | null,
): StockItem => ({
  id,
  categoryId: 'c',
  name,
  quantity,
  stockUnitId,
  minThreshold: null,
  reorderQuantity: null,
  expiryDate: null,
  expiryWarningDays: null,
  storageLocationId: null,
  notes: null,
  isArchived: false,
  lastCountedAt: null,
  quantityUpdatedAt: null,
  conversions: [],
});
const STOCK: StockData = {
  units: [
    unit('kg', 'kg', 'mass', 1000),
    unit('g', 'g', 'mass', 1),
    unit('l', 'L', 'volume', 1000),
    unit('ml', 'ml', 'volume', 1),
  ],
  categories: [],
  locations: [],
  items: [
    stockItem('atta', 'Atta', 'kg', 1),
    stockItem('oil', 'Cooking Oil', 'l', 1),
    stockItem('rice', 'Rice', 'kg', 2),
    stockItem('besan', 'Besan', 'kg', 1),
  ],
};
const INGREDIENTS = [
  { id: 'r1', dishId: 'roti', inventoryItemId: 'atta', quantity: 150, unitId: 'g', notes: null },
  { id: 'r2', dishId: 'bhindi', inventoryItemId: 'oil', quantity: null, unitId: null, notes: null },
  { id: 'r3', dishId: 'rice', inventoryItemId: 'rice', quantity: 200, unitId: 'g', notes: null },
  { id: 'r4', dishId: 'pav', inventoryItemId: 'besan', quantity: 50, unitId: 'g', notes: null },
];

const TODAY = '2026-12-10';
const LUNCH: MealPlan = {
  id: 'p-lunch',
  plan_date: '2026-12-09',
  slot: 'lunch',
  status: 'planned',
  approval: 'approved',
  source: 'manual',
  notes: null,
  updated_at: '2026-12-09T01:00:00Z',
  items: [
    { dish_id: 'bhindi', custom_name: null, role: 'primary' },
    { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
    { dish_id: 'rice', custom_name: null, role: 'accompaniment' },
  ],
};

function recorded(
  status: HistoryEntry['status'],
  dishIds: string[],
  over: Partial<HistoryEntry> = {},
): HistoryEntry {
  const names: Record<string, string> = { bhindi: 'Bhindi', roti: 'Roti', rice: 'Rice' };
  return {
    id: 'h1',
    date: '2026-12-09',
    slot: 'lunch',
    status,
    meal_plan_id: 'p-lunch',
    notes: null,
    recorded_by: null,
    recorded_at: '',
    updated_at: '2026-12-10T04:31:00Z',
    stock_deducted_at: null,
    items: dishIds.map((id, i) => ({
      dish_id: id,
      custom_name: null,
      role: i === 0 ? 'primary' : 'accompaniment',
      name: names[id] ?? id,
      category_id: null,
      category_name: null,
    })),
    ...over,
  };
}

let history: HistoryEntry[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T04:30:00Z'));
  vi.clearAllMocks();
  prefs.offer = true;
  history = [];
  plannerApi.fetchPlans.mockImplementation(async (_h: string, from: string, to: string) =>
    [LUNCH].filter((p) => p.plan_date >= from && p.plan_date <= to),
  );
  plannerApi.fetchCombinations.mockResolvedValue([]);
  historyApi.fetchHistory.mockImplementation(async () => history);
  // What the database recorded: as planned → all three dishes.
  historyApi.fetchHistoryEntry.mockImplementation(
    async () => history[0] ?? recorded('cooked_as_planned', ['bhindi', 'roti', 'rice']),
  );
  historyApi.confirmCooking.mockResolvedValue({ id: 'h1', updated_at: '2026-12-10T04:31:00Z' });
  historyApi.deductCookingIngredients.mockResolvedValue({
    history_id: 'h1',
    stock_deducted_at: '2026-12-10T04:32:00Z',
    transactions: 2,
  });
  inventoryApi.fetchCatalogue.mockResolvedValue(catalogue);
  inventoryApi.fetchCanEdit.mockResolvedValue(true);
  stockApi.fetchStock.mockResolvedValue(STOCK);
  stockApi.fetchCanManageStock.mockResolvedValue(true);
  ingredientsApi.fetch.mockResolvedValue(INGREDIENTS);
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

async function cookAsPlanned() {
  const user = userEvent.setup();
  show(<ConfirmationCard today={TODAY} />);
  await screen.findByTestId('confirm-pending');
  // Let the stock permission and preference load before tapping.
  await waitFor(() => expect(stockApi.fetchCanManageStock).toHaveBeenCalled());
  await waitFor(() => expect(ingredientsApi.fetch).toHaveBeenCalled());
  await user.click(
    await screen.findByRole('button', { name: 'Lunch 2026-12-09: cooked as planned' }),
  );
  return user;
}

const sheet = () => screen.findByRole('dialog', { name: 'Deduct ingredients from stock?' });

// ============================================================================
describe('deduction offer after confirming', () => {
  it('opens after "cooked as planned" with only the cooked dishes’ items, unknowns unticked', async () => {
    await cookAsPlanned();
    const dialog = await sheet();
    const lines = await within(dialog).findByTestId('deduct-lines');
    const rows = within(lines).getAllByRole('listitem');
    expect(rows.map((r) => within(r).getByRole('checkbox').closest('label')!.textContent)).toEqual([
      expect.stringMatching(/^Atta.*For Roti/),
      expect.stringMatching(/^Cooking Oil.*For Bhindi/),
      expect.stringMatching(/^Rice.*For Rice/),
    ]);
    // Pav Bhaji (not cooked) → Besan never appears.
    expect(dialog.textContent).not.toContain('Besan');

    const atta = within(dialog).getByTestId('deduct-line-Atta');
    expect(within(atta).getByRole('checkbox')).toBeChecked();
    expect(within(atta).getByLabelText('Quantity of Atta')).toHaveValue('150');
    expect(within(atta).getByLabelText('Unit of Atta')).toHaveValue('g');

    const oil = within(dialog).getByTestId('deduct-line-Cooking Oil');
    expect(within(oil).getByRole('checkbox')).not.toBeChecked();
    expect(within(oil).getByLabelText('Quantity of Cooking Oil')).toHaveValue('');
    expect(oil.textContent).toContain('Quantity not set');
    expect(within(dialog).getByRole('button', { name: /Deduct 2 items/ })).toBeEnabled();
  });

  it('Skip closes without deducting anything', async () => {
    const user = await cookAsPlanned();
    const dialog = await sheet();
    await within(dialog).findByTestId('deduct-lines');
    await user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Deduct ingredients from stock?' })).toBeNull(),
    );
    expect(historyApi.deductCookingIngredients).not.toHaveBeenCalled();
  });

  it('deducts exactly the ticked, edited lines (an unknown amount only when typed)', async () => {
    const user = await cookAsPlanned();
    const dialog = await sheet();
    await within(dialog).findByTestId('deduct-lines');
    const atta = within(dialog).getByTestId('deduct-line-Atta');
    await user.clear(within(atta).getByLabelText('Quantity of Atta'));
    await user.type(within(atta).getByLabelText('Quantity of Atta'), '0.2');
    await user.selectOptions(within(atta).getByLabelText('Unit of Atta'), 'kg');
    // Untick rice.
    await user.click(within(within(dialog).getByTestId('deduct-line-Rice')).getByRole('checkbox'));
    // Type an amount for the unknown oil line (ticks it) in ml.
    const oil = within(dialog).getByTestId('deduct-line-Cooking Oil');
    await user.selectOptions(within(oil).getByLabelText('Unit of Cooking Oil'), 'ml');
    await user.type(within(oil).getByLabelText('Quantity of Cooking Oil'), '15');
    expect(within(oil).getByRole('checkbox')).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: /Deduct 2 items/ }));
    await waitFor(() => expect(historyApi.deductCookingIngredients).toHaveBeenCalledTimes(1));
    expect(historyApi.deductCookingIngredients).toHaveBeenCalledWith(
      'h1',
      [
        { inventory_item_id: 'atta', quantity: 0.2, unit_id: 'kg' },
        { inventory_item_id: 'oil', quantity: 15, unit_id: 'ml' },
      ],
      '2026-12-10T04:31:00Z',
    );
    expect(await screen.findByText('Deducted 2 ingredients from stock')).toBeInTheDocument();
  });

  it('blocks more than the recorded stock and an empty amount', async () => {
    const user = await cookAsPlanned();
    const dialog = await sheet();
    await within(dialog).findByTestId('deduct-lines');
    const rice = within(dialog).getByTestId('deduct-line-Rice');
    await user.clear(within(rice).getByLabelText('Quantity of Rice'));
    await user.type(within(rice).getByLabelText('Quantity of Rice'), '3000');
    expect(rice.textContent).toContain('More than the recorded stock');
    expect(within(dialog).getByRole('button', { name: /Deduct 2 items/ })).toBeDisabled();
    await user.clear(within(rice).getByLabelText('Quantity of Rice'));
    expect(rice.textContent).toContain('Enter how much was used');
    // Untick everything → nothing to deduct.
    await user.click(within(rice).getByRole('checkbox'));
    await user.click(within(within(dialog).getByTestId('deduct-line-Atta')).getByRole('checkbox'));
    expect(within(dialog).getByRole('button', { name: 'Deduct' })).toBeDisabled();
    expect(historyApi.deductCookingIngredients).not.toHaveBeenCalled();
  });

  it('a second submission that the server refuses shows "already deducted"', async () => {
    historyApi.deductCookingIngredients.mockRejectedValue(
      Object.assign(new Error('already'), { code: 'MMDED' }),
    );
    const user = await cookAsPlanned();
    const dialog = await sheet();
    await within(dialog).findByTestId('deduct-lines');
    await user.click(within(dialog).getByRole('button', { name: /Deduct 2 items/ }));
    expect(
      await within(dialog).findByText('Ingredients for this meal were already deducted from stock'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Deduct/ })).toBeNull();
  });

  it('is not offered for "didn\'t cook"', async () => {
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    await screen.findByTestId('confirm-pending');
    await waitFor(() => expect(stockApi.fetchCanManageStock).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: /Didn.t cook/ }));
    await waitFor(() => expect(historyApi.confirmCooking).toHaveBeenCalled());
    expect(screen.queryByRole('dialog', { name: 'Deduct ingredients from stock?' })).toBeNull();
  });

  it('is not offered when the household preference is off', async () => {
    prefs.offer = false;
    await cookAsPlanned();
    await waitFor(() => expect(historyApi.confirmCooking).toHaveBeenCalled());
    await screen.findByText(/^Lunch .*9 Dec: cooked as planned$/);
    expect(screen.queryByRole('dialog', { name: 'Deduct ingredients from stock?' })).toBeNull();
  });

  it('is not offered to someone who cannot change stock', async () => {
    stockApi.fetchCanManageStock.mockResolvedValue(false);
    await cookAsPlanned();
    await waitFor(() => expect(historyApi.confirmCooking).toHaveBeenCalled());
    await screen.findByText(/^Lunch .*9 Dec: cooked as planned$/);
    expect(screen.queryByRole('dialog', { name: 'Deduct ingredients from stock?' })).toBeNull();
  });

  it('is not offered when no cooked dish has stock items linked', async () => {
    ingredientsApi.fetch.mockResolvedValue(INGREDIENTS.filter((r) => r.dishId === 'pav'));
    await cookAsPlanned();
    await waitFor(() => expect(historyApi.confirmCooking).toHaveBeenCalled());
    await screen.findByText(/^Lunch .*9 Dec: cooked as planned$/);
    expect(screen.queryByRole('dialog', { name: 'Deduct ingredients from stock?' })).toBeNull();
  });

  it('partially cooked: lists only the ticked dishes as recorded', async () => {
    historyApi.fetchHistoryEntry.mockResolvedValue(
      recorded('partially_cooked', ['bhindi', 'rice']),
    );
    const user = userEvent.setup();
    show(<ConfirmationCard today={TODAY} />);
    await screen.findByTestId('confirm-pending');
    await waitFor(() => expect(stockApi.fetchCanManageStock).toHaveBeenCalled());
    await waitFor(() => expect(ingredientsApi.fetch).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: 'Partially' }));
    const confirm = await screen.findByRole('dialog', { name: /Lunch/ });
    await user.click(within(confirm).getByRole('checkbox', { name: /Roti/ }));
    await user.click(within(confirm).getByRole('button', { name: /Save partially cooked/ }));
    const dialog = await sheet();
    await within(dialog).findByTestId('deduct-lines');
    expect(within(dialog).queryByTestId('deduct-line-Atta')).toBeNull();
    expect(within(dialog).getByTestId('deduct-line-Rice')).toBeInTheDocument();
    expect(within(dialog).getByTestId('deduct-line-Cooking Oil')).toBeInTheDocument();
  });
});

// ============================================================================
describe('history page', () => {
  it('shows "Stock deducted" and offers "Deduct ingredients" only for counted, undeducted meals', async () => {
    history = [
      recorded('cooked_as_planned', ['bhindi', 'roti'], {
        stock_deducted_at: '2026-12-10T04:32:00Z',
      }),
      recorded('menu_changed', ['rice'], {
        id: 'h2',
        date: '2026-12-08',
        updated_at: '2026-12-08T12:00:00Z',
      }),
      recorded('not_cooked', [], { id: 'h3', date: '2026-12-07' }),
    ];
    show(<HistoryPage />);
    const deducted = await screen.findByTestId('history-2026-12-09-lunch');
    expect(within(deducted).getByTestId('stock-deducted')).toHaveTextContent('Stock deducted');
    expect(within(deducted).queryByRole('button', { name: /Deduct ingredients/ })).toBeNull();
    const skipped = screen.getByTestId('history-2026-12-07-lunch');
    expect(within(skipped).queryByRole('button', { name: /Deduct ingredients/ })).toBeNull();

    const changed = screen.getByTestId('history-2026-12-08-lunch');
    historyApi.fetchHistoryEntry.mockResolvedValue(history[1]);
    const user = userEvent.setup();
    await user.click(
      await within(changed).findByRole('button', {
        name: 'Deduct ingredients for lunch 2026-12-08',
      }),
    );
    const dialog = await sheet();
    await within(dialog).findByTestId('deduct-lines');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).getByTestId('deduct-line-Rice')).toBeInTheDocument();
  });

  it('correcting a deducted meal warns that stock will not change, and does not offer again', async () => {
    history = [
      recorded('cooked_as_planned', ['bhindi', 'roti', 'rice'], {
        stock_deducted_at: '2026-12-10T04:32:00Z',
      }),
    ];
    const user = userEvent.setup();
    show(<HistoryPage />);
    const row = await screen.findByTestId('history-2026-12-09-lunch');
    await user.click(within(row).getByRole('button', { name: 'Change lunch 2026-12-09' }));
    const confirm = await screen.findByRole('dialog', { name: /Lunch/ });
    expect(
      within(confirm).getByText('Ingredients were already deducted from stock for this meal'),
    ).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Yes, cooked as planned' }));
    await waitFor(() => expect(historyApi.confirmCooking).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Lunch/ })).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Deduct ingredients from stock?' })).toBeNull();
    expect(historyApi.deductCookingIngredients).not.toHaveBeenCalled();
  });
});
