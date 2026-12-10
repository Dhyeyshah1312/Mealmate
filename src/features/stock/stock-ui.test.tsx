import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/routes';
import { addDays, localDateIn } from '@/lib/dates';
import { fakeMembership, fakePreferences, readyHousehold, TestProviders } from '@/test/fakes';
import type { Unit } from '@/domain/stock/units';
import type { StockData, StockItem } from './api';
import type { ShoppingData, ShoppingLine } from '@/features/shopping/api';
import { IngredientCheckSheet } from './IngredientCheckSheet';
import { StockSummaryCard } from './StockSummaryCard';

const stockApi = vi.hoisted(() => ({
  stockKeys: {
    all: (h: string) => ['stock', h],
    history: (h: string, i: string) => ['stock', h, 'history', i],
    canManage: (h: string) => ['stock-can-manage', h],
  },
  fetchStock: vi.fn(),
  fetchCanManageStock: vi.fn(),
  recordStockTransaction: vi.fn(),
  changeStockUnit: vi.fn(),
  createStockItem: vi.fn(),
  updateStockItem: vi.fn(),
  setStockItemArchived: vi.fn(),
  createStockCategory: vi.fn(),
  createCustomUnit: vi.fn(),
  saveConversion: vi.fn(),
  deleteConversion: vi.fn(),
  fetchItemHistory: vi.fn(),
}));
vi.mock('./api', () => stockApi);

const shoppingApi = vi.hoisted(() => ({
  shoppingKeys: { all: (h: string) => ['shopping', h] },
  PURCHASED_HISTORY_LIMIT: 30,
  fetchShopping: vi.fn(),
  addShoppingItems: vi.fn(),
  updateShoppingLine: vi.fn(),
  removeShoppingLine: vi.fn(),
  confirmPurchase: vi.fn(),
  createShoppingList: vi.fn(),
  archiveShoppingList: vi.fn(),
}));
vi.mock('@/features/shopping/api', () => shoppingApi);

const ingredients = vi.hoisted(() => ({
  data: [] as {
    id: string;
    dishId: string;
    inventoryItemId: string;
    quantity: number | null;
    unitId: string | null;
    notes: string | null;
  }[],
}));
vi.mock('./ingredients', () => ({
  ingredientKeys: { all: (h: string) => ['catalogue', h, 'ingredients'] },
  useIngredients: () => ({ data: ingredients.data, isPending: false, error: null }),
  addIngredient: vi.fn(),
  updateIngredient: vi.fn(),
  removeIngredient: vi.fn(),
}));

vi.mock('@/features/household/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchPreferences: vi.fn(async () => fakePreferences()),
  fetchMembers: vi.fn(async () => [
    { user_id: 'u1', role: 'admin', joined_at: '', display_name: 'Asha' },
  ]),
}));

const unit = (id: string, name: string, dimension: Unit['dimension'], f: number | null): Unit => ({
  id,
  householdId: null,
  code: id,
  name,
  dimension,
  toBaseFactor: f,
  sortOrder: 0,
});
const UNITS = [
  unit('kg', 'kg', 'mass', 1000),
  unit('g', 'g', 'mass', 1),
  unit('l', 'L', 'volume', 1000),
  unit('ml', 'ml', 'volume', 1),
  unit('piece', 'Pieces', 'count', null),
  unit('packet', 'Packets', 'count', null),
];

const today = localDateIn('Asia/Kolkata');

function item(id: string, name: string, cat: string, over: Partial<StockItem> = {}): StockItem {
  return {
    id,
    categoryId: cat,
    name,
    quantity: null,
    stockUnitId: 'kg',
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
    ...over,
  };
}

function seedStock(): StockData {
  return {
    units: UNITS,
    categories: [
      { id: 'veg', name: 'Vegetables & Fruits', sortOrder: 10 },
      { id: 'grain', name: 'Grains, Flour & Pulses', sortOrder: 20 },
      { id: 'dairy', name: 'Dairy & Refrigerated', sortOrder: 50 },
    ],
    locations: [{ id: 'fridge', name: 'Fridge', sortOrder: 20 }],
    items: [
      item('potato', 'Potato', 'veg', { quantity: 2, minThreshold: 1, reorderQuantity: 3 }),
      item('tomato', 'Tomato', 'veg'),
      item('rice', 'Rice', 'grain', { quantity: 0.5, minThreshold: 1, reorderQuantity: 5 }),
      item('toor', 'Toor Dal', 'grain', { quantity: 0, reorderQuantity: 1 }),
      item('milk', 'Milk', 'dairy', {
        quantity: 1,
        stockUnitId: 'l',
        expiryDate: addDays(today, 2),
      }),
      item('paneer', 'Paneer', 'dairy', {
        quantity: 200,
        stockUnitId: 'g',
        expiryDate: addDays(today, -1),
      }),
      item('old', 'Old pickle', 'dairy', { isArchived: true }),
    ],
  };
}

function line(id: string, over: Partial<ShoppingLine> = {}): ShoppingLine {
  return {
    id,
    listId: 'list1',
    inventoryItemId: null,
    customName: null,
    quantity: null,
    unitId: null,
    notes: null,
    status: 'pending',
    source: 'manual',
    requirementFrom: null,
    requirementTo: null,
    addedBy: 'u1',
    createdAt: '2026-12-09T00:00:00Z',
    purchasedBy: null,
    purchasedAt: null,
    purchasedQuantity: null,
    purchasedUnitId: null,
    ...over,
  };
}

function seedShopping(lines: ShoppingLine[] = []): ShoppingData {
  return {
    lists: [{ id: 'list1', name: 'Shopping list', isDefault: true, archivedAt: null }],
    lines,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  ingredients.data = [];
  stockApi.fetchStock.mockResolvedValue(seedStock());
  stockApi.fetchCanManageStock.mockResolvedValue(true);
  stockApi.fetchItemHistory.mockResolvedValue([]);
  stockApi.recordStockTransaction.mockResolvedValue({ quantity_before: 2, quantity_after: 1.5 });
  shoppingApi.fetchShopping.mockResolvedValue(seedShopping());
  shoppingApi.addShoppingItems.mockResolvedValue({ added: [{ id: 'n', name: 'x' }], skipped: [] });
  shoppingApi.confirmPurchase.mockResolvedValue({
    line_id: 'l1',
    inventory_item_id: 'rice',
    transaction_id: 't1',
    quantity_after: 5.5,
  });
});

function renderAt(path: string, role: 'admin' | 'member' | 'cook' = 'admin') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <TestProviders household={readyHousehold([fakeMembership({}, role as 'admin')])}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
}

const row = (name: string) =>
  screen.getAllByTestId('stock-row').find((r) => within(r).queryByText(name))!;

describe('Kitchen Stock page', () => {
  it('shows overview counts and items grouped by category with their status', async () => {
    renderAt('/stock');
    await screen.findByText('Potato');
    const overview = screen.getByTestId('stock-overview');
    // Archived items are not counted. Tomato is Not counted, never "Out".
    expect(within(overview).getByLabelText('Not counted: 1')).toBeInTheDocument();
    expect(within(overview).getByLabelText('Out of stock: 1')).toBeInTheDocument();
    expect(within(overview).getByLabelText('Low: 1')).toBeInTheDocument();
    expect(within(overview).getByLabelText('Expiring soon: 1')).toBeInTheDocument();
    expect(within(overview).getByLabelText('Expired: 1')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Vegetables & Fruits',
      'Grains, Flour & Pulses',
      'Dairy & Refrigerated',
    ]);
    expect(
      within(row('Tomato')).getByText('Not counted', { selector: 'span.rounded-full' }),
    ).toBeInTheDocument();
    expect(within(row('Rice')).getByText('Low')).toBeInTheDocument();
    expect(within(row('Rice')).getByText(/0.5 kg/)).toBeInTheDocument();
    expect(
      within(row('Milk')).getByText('Expires in 2 days', { exact: false }),
    ).toBeInTheDocument();
    expect(within(row('Paneer')).getByText('Expired')).toBeInTheDocument();
    expect(screen.queryByText('Old pickle')).not.toBeInTheDocument();
  });

  it('filters by status and searches by name', async () => {
    const user = userEvent.setup();
    renderAt('/stock');
    await screen.findByText('Potato');
    await user.click(screen.getByRole('button', { name: 'Low', pressed: false }));
    expect(screen.getAllByTestId('stock-row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('Rice'),
    ]);
    await user.click(screen.getByRole('button', { name: 'All' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search stock' }), 'pot');
    expect(screen.getAllByTestId('stock-row')).toHaveLength(1);
    await user.clear(screen.getByRole('searchbox', { name: 'Search stock' }));
    await user.click(screen.getByRole('button', { name: 'Archived' }));
    expect(screen.getByText('Old pickle')).toBeInTheDocument();
  });

  it('consumes in grams from a kg item, previewing the result', async () => {
    const user = userEvent.setup();
    renderAt('/stock');
    await screen.findByText('Potato');
    await user.click(screen.getByRole('button', { name: 'Consume Potato' }));
    const dialog = screen.getByRole('dialog', { name: 'Potato' });
    await user.type(within(dialog).getByLabelText('Quantity'), '500');
    await user.selectOptions(within(dialog).getByLabelText('Unit'), 'g');
    expect(within(dialog).getByTestId('stock-preview')).toHaveTextContent(
      '2 kg1.5 kg(500 g = 0.5 kg)',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Consume' }));
    expect(stockApi.recordStockTransaction).toHaveBeenCalledWith({
      itemId: 'potato',
      type: 'consume',
      quantity: 500,
      unitId: 'g',
      note: null,
      expiryDate: null,
    });
  });

  it('refuses to go below the recorded amount and offers Adjust', async () => {
    const user = userEvent.setup();
    renderAt('/stock');
    await screen.findByText('Potato');
    await user.click(screen.getByRole('button', { name: 'Consume Potato' }));
    const dialog = screen.getByRole('dialog', { name: 'Potato' });
    await user.type(within(dialog).getByLabelText('Quantity'), '3');
    expect(within(dialog).getByText(/Only 2 kg recorded/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Consume' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Adjust stock' }));
    await user.type(within(dialog).getByLabelText('Amount you have'), '0.5');
    await user.click(within(dialog).getByRole('button', { name: 'Save amount' }));
    expect(stockApi.recordStockTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'potato', type: 'adjust', quantity: 0.5, unitId: 'kg' }),
    );
  });

  it('shows the server refusal (another phone used it first) with the Adjust shortcut', async () => {
    const user = userEvent.setup();
    stockApi.recordStockTransaction.mockRejectedValueOnce({
      code: 'MMNEG',
      message: 'Only 0.25 kg recorded. Adjust the stock if the real amount is different.',
    });
    renderAt('/stock');
    await screen.findByText('Potato');
    await user.click(screen.getByRole('button', { name: 'Consume Potato' }));
    const dialog = screen.getByRole('dialog', { name: 'Potato' });
    await user.type(within(dialog).getByLabelText('Quantity'), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Consume' }));
    expect(await within(dialog).findByText(/Only 0.25 kg recorded/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Adjust stock' })).toBeInTheDocument();
  });

  it('a Not-counted item opens on Adjust (consume is not possible yet)', async () => {
    const user = userEvent.setup();
    renderAt('/stock');
    await screen.findByText('Tomato');
    await user.click(screen.getByRole('button', { name: 'Consume Tomato' }));
    const dialog = screen.getByRole('dialog', { name: 'Tomato' });
    expect(within(dialog).getByRole('radio', { name: 'Adjust' })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: 'Consume' }));
    expect(within(dialog).getByText("This item hasn't been counted yet")).toBeInTheDocument();
  });

  it('packets need a conversion; adding sets the expiry date', async () => {
    const user = userEvent.setup();
    renderAt('/stock');
    await screen.findByText('Rice');
    await user.click(screen.getByRole('button', { name: 'Add Rice' }));
    const dialog = screen.getByRole('dialog', { name: 'Rice' });
    const options = within(within(dialog).getByLabelText('Unit')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['kg', 'g']);
    await user.type(within(dialog).getByLabelText('Quantity'), '5');
    await user.type(within(dialog).getByLabelText('Expiry date (optional)'), '2027-03-01');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(stockApi.recordStockTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'add', quantity: 5, unitId: 'kg', expiryDate: '2027-03-01' }),
    );
  });

  it('is read-only when members may not change stock', async () => {
    stockApi.fetchCanManageStock.mockResolvedValue(false);
    renderAt('/stock', 'member');
    await screen.findByText('Potato');
    expect(await screen.findByText(/turned off stock changes for members/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Consume Potato' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument();
  });

  it('shows an item with its recent history', async () => {
    const user = userEvent.setup();
    stockApi.fetchItemHistory.mockResolvedValue([
      {
        id: 't1',
        type: 'consume',
        reason: 'manual',
        quantityEntered: 500,
        unitEnteredId: 'g',
        quantityDelta: -0.5,
        quantityBefore: 2.5,
        quantityAfter: 2,
        stockUnitId: 'kg',
        expiryDateSet: null,
        note: 'Aloo sabzi',
        createdBy: 'u1',
        createdAt: '2026-12-09T06:30:00Z',
      },
    ]);
    renderAt('/stock');
    await user.click(await screen.findByRole('button', { name: /^Potato/ }));
    const dialog = screen.getByRole('dialog', { name: 'Potato' });
    const history = await within(dialog).findByTestId('stock-history');
    expect(history).toHaveTextContent('Used 500 g');
    expect(history).toHaveTextContent('2.5 kg → 2 kg');
    expect(history).toHaveTextContent('Asha');
    expect(history).toHaveTextContent('“Aloo sabzi”');
    expect(within(dialog).getByTestId('detail-quantity')).toHaveTextContent('2 kg');
  });

  it('new items start Not counted (no quantity is sent)', async () => {
    const user = userEvent.setup();
    stockApi.createStockItem.mockResolvedValue('new');
    renderAt('/stock');
    await screen.findByText('Potato');
    await user.click(screen.getByRole('button', { name: 'New item' }));
    const dialog = screen.getByRole('dialog', { name: 'New stock item' });
    await user.type(within(dialog).getByLabelText('Name'), 'Saffron');
    await user.selectOptions(within(dialog).getByLabelText('Stock unit'), 'g');
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(stockApi.createStockItem).toHaveBeenCalledWith(expect.any(String), {
      name: 'Saffron',
      categoryId: 'veg',
      stockUnitId: 'g',
      minThreshold: null,
      reorderQuantity: null,
      expiryDate: null,
      expiryWarningDays: null,
      storageLocationId: null,
      notes: null,
    });
  });
});

describe('Shopping List page', () => {
  it('suggests only counted low/out items, reviewed and editable before adding', async () => {
    const user = userEvent.setup();
    renderAt('/shopping');
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    const dialog = screen.getByRole('dialog', { name: 'Low-stock suggestions' });
    const rows = within(dialog).getByTestId('review-rows');
    // Rice (low) and Toor Dal (out); never Tomato (Not counted) or Potato (in stock).
    expect(within(rows).getAllByRole('checkbox')).toHaveLength(2);
    expect(rows).toHaveTextContent('Rice');
    expect(rows).toHaveTextContent('Toor Dal');
    expect(rows).not.toHaveTextContent('Tomato');
    const riceQty = within(dialog).getByLabelText('Quantity of Rice');
    expect(riceQty).toHaveValue('5');
    await user.clear(riceQty);
    await user.type(riceQty, '10');
    await user.click(within(dialog).getByRole('checkbox', { name: /Toor Dal/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 to list' }));
    expect(shoppingApi.addShoppingItems).toHaveBeenCalledWith(
      'list1',
      [{ inventory_item_id: 'rice', quantity: 10, unit_id: 'kg' }],
      'low_stock',
      undefined,
    );
  });

  it('adds manual entries, linking to a stock item when the name matches', async () => {
    const user = userEvent.setup();
    renderAt('/shopping');
    const form = await screen.findByRole('form', { name: 'Add to shopping list' });
    await user.type(within(form).getByLabelText('Item'), 'tomato');
    expect(within(form).getByTestId('add-line-hint')).toHaveTextContent('Linked to the stock item');
    await user.type(within(form).getByLabelText('Qty'), '1');
    await user.selectOptions(within(form).getByLabelText('Unit'), 'kg');
    await user.click(within(form).getByRole('button', { name: 'Add' }));
    expect(shoppingApi.addShoppingItems).toHaveBeenLastCalledWith('list1', [
      { inventory_item_id: 'tomato', quantity: 1, unit_id: 'kg', notes: null },
    ]);
    await user.clear(within(form).getByLabelText('Item'));
    await user.type(within(form).getByLabelText('Item'), 'Candles');
    await user.clear(within(form).getByLabelText('Qty'));
    await user.click(within(form).getByRole('button', { name: 'Add' }));
    expect(shoppingApi.addShoppingItems).toHaveBeenLastCalledWith('list1', [
      { custom_name: 'Candles', quantity: null, unit_id: null, notes: null },
    ]);
  });

  it('confirms a purchase with the received amount, which updates stock', async () => {
    const user = userEvent.setup();
    shoppingApi.fetchShopping.mockResolvedValue(
      seedShopping([
        line('l1', { inventoryItemId: 'rice', quantity: 5, unitId: 'kg', source: 'low_stock' }),
      ]),
    );
    renderAt('/shopping');
    await user.click(await screen.findByRole('button', { name: 'Bought Rice' }));
    const dialog = screen.getByRole('dialog', { name: 'Bought Rice?' });
    const amount = within(dialog).getByLabelText('Amount bought');
    expect(amount).toHaveValue('5');
    await user.clear(amount);
    await user.type(amount, '4.5');
    expect(within(dialog).getByTestId('purchase-preview')).toHaveTextContent('0.5 kg5 kg');
    await user.click(within(dialog).getByTestId('confirm-purchase'));
    expect(shoppingApi.confirmPurchase).toHaveBeenCalledWith({
      lineId: 'l1',
      quantity: 4.5,
      unitId: 'kg',
      linkItemId: null,
      newItem: null,
      updateStock: true,
    });
    // Both the list and the stock are refreshed.
    await vi.waitFor(() => expect(stockApi.fetchStock.mock.calls.length).toBeGreaterThan(1));
  });

  it('a custom line can stay off the stock list, or be linked when bought', async () => {
    const user = userEvent.setup();
    shoppingApi.fetchShopping.mockResolvedValue(
      seedShopping([line('c1', { customName: 'Candles' }), line('c2', { customName: 'Haldi' })]),
    );
    renderAt('/shopping');
    await user.click(await screen.findByRole('button', { name: 'Bought Candles' }));
    let dialog = screen.getByRole('dialog', { name: 'Bought Candles?' });
    expect(within(dialog).getByRole('radio', { name: "Don't track" })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Mark bought' }));
    expect(shoppingApi.confirmPurchase).toHaveBeenLastCalledWith(
      expect.objectContaining({ lineId: 'c1', quantity: null, updateStock: false }),
    );

    await user.click(screen.getByRole('button', { name: 'Bought Haldi' }));
    dialog = screen.getByRole('dialog', { name: 'Bought Haldi?' });
    await user.click(within(dialog).getByRole('radio', { name: 'Stock item' }));
    await user.selectOptions(within(dialog).getByLabelText('Which stock item?'), 'potato');
    await user.type(within(dialog).getByLabelText('Amount bought'), '2');
    await user.click(within(dialog).getByTestId('confirm-purchase'));
    expect(shoppingApi.confirmPurchase).toHaveBeenLastCalledWith(
      expect.objectContaining({
        lineId: 'c2',
        linkItemId: 'potato',
        quantity: 2,
        unitId: 'kg',
        updateStock: true,
      }),
    );
  });

  it('an already-bought line (another phone) is reported and the sheet closes', async () => {
    const user = userEvent.setup();
    shoppingApi.fetchShopping.mockResolvedValue(
      seedShopping([line('l1', { inventoryItemId: 'rice', quantity: 5, unitId: 'kg' })]),
    );
    shoppingApi.confirmPurchase.mockRejectedValueOnce({
      code: 'MMPUR',
      message: 'This item has already been marked as bought',
    });
    renderAt('/shopping');
    await user.click(await screen.findByRole('button', { name: 'Bought Rice' }));
    await user.click(screen.getByTestId('confirm-purchase'));
    expect(
      await screen.findByText('This item has already been marked as bought'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Bought Rice?' })).not.toBeInTheDocument();
  });

  it('the cook role can view but not change the list', async () => {
    shoppingApi.fetchShopping.mockResolvedValue(
      seedShopping([line('c1', { customName: 'Candles' })]),
    );
    renderAt('/shopping', 'cook');
    await screen.findByText('Candles');
    expect(screen.getByText(/Only admins and members can change it/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bought Candles' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Add to shopping list' })).not.toBeInTheDocument();
  });
});

function renderAlone(ui: React.ReactNode) {
  const router = createMemoryRouter([{ path: '/', element: ui }], { initialEntries: ['/'] });
  render(
    <TestProviders>
      <RouterProvider router={router} />
    </TestProviders>,
  );
}

describe('Dashboard stock summary', () => {
  it('shows the same counts as the stock page and what needs attention', async () => {
    shoppingApi.fetchShopping.mockResolvedValue(
      seedShopping([line('c1', { customName: 'Candles' })]),
    );
    renderAlone(<StockSummaryCard />);
    const card = await screen.findByTestId('stock-summary');
    expect(await within(card).findByLabelText('Low: 1')).toBeInTheDocument();
    expect(within(card).getByText('1 on the shopping list')).toBeInTheDocument();
    expect(within(card).getByText('Toor Dal')).toBeInTheDocument();
    expect(within(card).queryByText('Tomato')).not.toBeInTheDocument();
  });
});

describe('Planner ingredients check', () => {
  const plans = [
    {
      id: 'p1',
      plan_date: addDays(today, 1),
      slot: 'lunch' as const,
      status: 'planned' as const,
      approval: 'approved' as const,
      source: 'manual',
      notes: null,
      updated_at: '',
      items: [
        { dish_id: 'dal', custom_name: null, role: 'accompaniment' as const },
        { dish_id: 'jamsabzi', custom_name: null, role: 'primary' as const },
      ],
    },
  ];

  it('compares planned dishes with stock and adds only what the person selects', async () => {
    const user = userEvent.setup();
    ingredients.data = [
      { id: 'r1', dishId: 'dal', inventoryItemId: 'toor', quantity: 200, unitId: 'g', notes: null },
      { id: 'r2', dishId: 'dal', inventoryItemId: 'rice', quantity: 300, unitId: 'g', notes: null },
      {
        id: 'r3',
        dishId: 'jamsabzi',
        inventoryItemId: 'tomato',
        quantity: null,
        unitId: null,
        notes: null,
      },
    ];
    renderAlone(
      <IngredientCheckSheet
        open
        from={today}
        to={addDays(today, 6)}
        plans={plans}
        onClose={() => {}}
      />,
    );
    // The sheet first shows a loading state, then the comparison (a new dialog element).
    const rows = await screen.findByTestId('review-rows');
    const dialog = screen.getByRole('dialog', { name: 'Ingredients check' });
    expect(rows).toHaveTextContent('Toor Dal');
    expect(rows).toHaveTextContent('Out of stock · need 0.2 kg · have 0 kg');
    expect(rows).toHaveTextContent('Rice');
    expect(rows).toHaveTextContent('Enough · need 0.3 kg · have 0.5 kg');
    expect(rows).toHaveTextContent('Not counted · quantity not set on the dish · have not counted');
    expect(within(dialog).getByRole('checkbox', { name: /Toor Dal/ })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: /Rice/ })).not.toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: /Tomato/ })).not.toBeChecked();
    expect(within(dialog).getByLabelText('Quantity of Toor Dal')).toHaveValue('0.2');
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 to list' }));
    expect(shoppingApi.addShoppingItems).toHaveBeenCalledWith(
      'list1',
      [{ inventory_item_id: 'toor', quantity: 0.2, unit_id: 'kg' }],
      'meal_plan',
      { from: today, to: addDays(today, 6) },
    );
    // Checking and adding never touch stock.
    expect(stockApi.recordStockTransaction).not.toHaveBeenCalled();
  });

  it('compares approved meals by default; drafts are listed and only included on request', async () => {
    const user = userEvent.setup();
    ingredients.data = [
      { id: 'r1', dishId: 'dal', inventoryItemId: 'toor', quantity: 200, unitId: 'g', notes: null },
      {
        id: 'r2',
        dishId: 'kadhi',
        inventoryItemId: 'rice',
        quantity: 600,
        unitId: 'g',
        notes: null,
      },
    ];
    const draft = {
      ...plans[0]!,
      id: 'p2',
      plan_date: addDays(today, 2),
      approval: 'draft' as const,
      items: [{ dish_id: 'kadhi', custom_name: null, role: 'primary' as const }],
    };
    renderAlone(
      <IngredientCheckSheet
        open
        from={today}
        to={addDays(today, 6)}
        plans={[...plans, draft]}
        dishName={(id) => (id === 'kadhi' ? 'Kadhi' : undefined)}
        onClose={() => {}}
      />,
    );
    await screen.findByTestId('review-rows');
    const drafts = screen.getByTestId('draft-meals');
    expect(drafts).toHaveTextContent('1 draft meal (not approved yet)');
    expect(drafts).toHaveTextContent('Kadhi');
    // Rice is needed only by the draft: not compared yet.
    expect(screen.getByTestId('review-rows')).not.toHaveTextContent('Rice');

    await user.click(screen.getByRole('checkbox', { name: /Include draft meals/ }));
    const rows = screen.getByTestId('review-rows');
    expect(rows).toHaveTextContent('Rice');
    expect(rows).toHaveTextContent('needed only by draft meals');
    const rice = screen.getByRole('checkbox', { name: /Rice/ });
    expect(rice).not.toBeChecked();
    expect(screen.getByLabelText('Quantity of Rice')).toHaveValue('');
    // Approved needs stay pre-selected.
    expect(screen.getByRole('checkbox', { name: /Toor Dal/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Include draft meals/ })).toHaveFocus();

    await user.click(rice);
    await user.type(screen.getByLabelText('Quantity of Rice'), '0.5');
    await user.click(screen.getByRole('button', { name: 'Add 2 to list' }));
    expect(shoppingApi.addShoppingItems).toHaveBeenCalledWith(
      'list1',
      [
        { inventory_item_id: 'toor', quantity: 0.2, unit_id: 'kg' },
        { inventory_item_id: 'rice', quantity: 0.5, unit_id: 'kg' },
      ],
      'meal_plan',
      { from: today, to: addDays(today, 6) },
    );
  });
});
