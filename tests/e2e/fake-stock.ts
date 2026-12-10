/**
 * M7 endpoints for the E2E fake: kitchen stock, ledger, shopping lists, purchases and dish
 * ingredient links. Mirrors the database rules the UI depends on (no negative stock, kg↔g and
 * L↔ml only, Not-counted never suggested, no duplicate pending lines, purchase = stock + line in
 * one step, purchased lines can't be bought twice). The real rules are tested in tests/db.
 */
import type { Route } from '@playwright/test';
import type { FakeRealtime, SyncArea } from './fake-sharing';

interface Host {
  json: (route: Route, body: unknown, status?: number) => Promise<void>;
  currentHousehold: () => { id: string } | undefined;
  currentRole: () => 'admin' | 'member' | 'cook' | undefined;
  prefs: () => Record<string, unknown>;
  selfUserId: string;
  realtime: FakeRealtime;
}

export interface FakeUnit {
  id: string;
  household_id: string | null;
  code: string | null;
  name: string;
  dimension: 'mass' | 'volume' | 'count';
  to_base_factor: number | null;
  sort_order: number;
}
export interface FakeStockItem {
  id: string;
  household_id: string;
  category_id: string;
  name: string;
  quantity: number | null;
  stock_unit_id: string;
  min_threshold: number | null;
  reorder_quantity: number | null;
  expiry_date: string | null;
  expiry_warning_days: number | null;
  storage_location_id: string | null;
  notes: string | null;
  is_archived: boolean;
  last_counted_at: string | null;
  quantity_updated_at: string | null;
}
interface FakeTxn {
  id: string;
  inventory_item_id: string;
  type: string;
  reason: string;
  quantity_entered: number | null;
  unit_entered_id: string | null;
  quantity_delta: number;
  quantity_before: number | null;
  quantity_after: number;
  stock_unit_id: string;
  expiry_date_set: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  /** M9: set on consume/cooking rows. */
  cooking_history_id?: string | null;
}
export interface FakeLine {
  id: string;
  household_id: string;
  list_id: string;
  inventory_item_id: string | null;
  custom_name: string | null;
  quantity: number | null;
  unit_id: string | null;
  notes: string | null;
  status: 'pending' | 'purchased';
  source: string;
  requirement_from: string | null;
  requirement_to: string | null;
  added_by: string;
  created_at: string;
  purchased_by: string | null;
  purchased_at: string | null;
  purchased_quantity: number | null;
  purchased_unit_id: string | null;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const eq = (url: URL, name: string) => url.searchParams.get(name)?.replace(/^eq\./, '');

export const UNITS: FakeUnit[] = [
  ['kg', 'kg', 'mass', 1000],
  ['g', 'g', 'mass', 1],
  ['l', 'L', 'volume', 1000],
  ['ml', 'ml', 'volume', 1],
  ['piece', 'Pieces', 'count', null],
  ['packet', 'Packets', 'count', null],
  ['container', 'Containers', 'count', null],
].map(([code, name, dimension, f], i) => ({
  id: `unit-${code}`,
  household_id: null,
  code: code as string,
  name: name as string,
  dimension: dimension as FakeUnit['dimension'],
  to_base_factor: f as number | null,
  sort_order: (i + 1) * 10,
}));

const CATEGORIES = [
  'Vegetables & Fruits',
  'Grains, Flour & Pulses',
  'Masalas & Spices',
  'Oils & Cooking Essentials',
  'Dairy & Refrigerated',
  'Other Kitchen Essentials',
];

/** A trimmed copy of the real seed: everything starts Not counted. */
const ITEMS: [string, number, string][] = [
  ['Potato', 0, 'kg'],
  ['Onion', 0, 'kg'],
  ['Tomato', 0, 'kg'],
  ['Jamrukh', 0, 'kg'],
  ['Kacha Kela', 0, 'piece'],
  ['Pakka Kela', 0, 'piece'],
  ['Rice', 1, 'kg'],
  ['Atta', 1, 'kg'],
  ['Toor Dal', 1, 'kg'],
  ['Besan', 1, 'kg'],
  ['Turmeric', 2, 'g'],
  ['Hing', 2, 'g'],
  ['Cooking Oil', 3, 'l'],
  ['Ghee', 3, 'kg'],
  ['Milk', 4, 'l'],
  ['Paneer', 4, 'g'],
  ['Butter', 4, 'g'],
  ['Salt', 5, 'kg'],
  ['Papad', 5, 'packet'],
];

export class FakeStock {
  units: FakeUnit[] = UNITS.map((u) => ({ ...u }));
  categories: { id: string; household_id: string; name: string; sort_order: number }[] = [];
  locations: { id: string; household_id: string; name: string; sort_order: number }[] = [];
  items: FakeStockItem[] = [];
  conversions: {
    id: string;
    household_id: string;
    inventory_item_id: string;
    unit_id: string;
    factor_to_stock_unit: number;
  }[] = [];
  transactions: FakeTxn[] = [];
  lists: {
    id: string;
    household_id: string;
    name: string;
    is_default: boolean;
    archived_at: string | null;
  }[] = [];
  lines: FakeLine[] = [];
  requirements: {
    id: string;
    household_id: string;
    dish_id: string;
    inventory_item_id: string;
    quantity: number | null;
    unit_id: string | null;
    notes: string | null;
  }[] = [];
  /** Every stock-changing RPC received, for assertions (e.g. planning must cause none). */
  calls: { fn: string; body: Record<string, unknown> }[] = [];
  private seeded = new Set<string>();
  private n = 0;

  constructor(private host: Host) {}

  private id(prefix: string) {
    this.n += 1;
    return `${prefix}-${this.n}`;
  }

  /** What create_household / the backfill seeds for a household. */
  seed(hid: string) {
    if (this.seeded.has(hid)) return;
    this.seeded.add(hid);
    CATEGORIES.forEach((name, i) =>
      this.categories.push({
        id: `cat-${hid}-${i}`,
        household_id: hid,
        name,
        sort_order: (i + 1) * 10,
      }),
    );
    ['Pantry', 'Fridge', 'Freezer'].forEach((name, i) =>
      this.locations.push({ id: `loc-${hid}-${i}`, household_id: hid, name, sort_order: i * 10 }),
    );
    for (const [name, cat, unit] of ITEMS) {
      this.items.push({
        id: `item-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
        household_id: hid,
        category_id: `cat-${hid}-${cat}`,
        name,
        quantity: null,
        stock_unit_id: `unit-${unit}`,
        min_threshold: null,
        reorder_quantity: null,
        expiry_date: null,
        expiry_warning_days: null,
        storage_location_id: null,
        notes: null,
        is_archived: false,
        last_counted_at: null,
        quantity_updated_at: null,
      });
    }
    this.lists.push({
      id: `list-${hid}`,
      household_id: hid,
      name: 'Shopping list',
      is_default: true,
      archived_at: null,
    });
    for (const [dish, item] of [
      ['dish-fruit-sabzi-jamrukh-sabzi', 'item-jamrukh'],
      ['dish-fruit-sabzi-kacha-kela-sabzi', 'item-kacha-kela'],
      ['dish-fruit-sabzi-pakka-kela-sabzi', 'item-pakka-kela'],
    ] as const) {
      this.requirements.push({
        id: this.id('req'),
        household_id: hid,
        dish_id: dish,
        inventory_item_id: item,
        quantity: null,
        unit_id: null,
        notes: null,
      });
    }
  }

  item(name: string) {
    return this.items.find((i) => i.name === name)!;
  }

  /** Test helper: set an item's counted state directly (as if recorded earlier). */
  set(name: string, patch: Partial<FakeStockItem>) {
    Object.assign(this.item(name), patch);
  }

  private bump(area: SyncArea) {
    const h = this.host.currentHousehold();
    if (h) this.host.realtime.bump(h.id, area);
  }

  /** Public for the M9 deduction endpoint (fake-history). */
  canManageStock() {
    return this.canManage();
  }

  /**
   * deduct_cooking_ingredients' stock part: every line must be linked to a cooked dish; all
   * lines go through the same apply() path; one failure rolls everything back.
   */
  deductForCooking(
    hid: string,
    historyId: string,
    cookedDishIds: string[],
    lines: { inventory_item_id?: string; quantity?: number | null; unit_id?: string | null }[],
    note: string,
  ): number | [string, string] {
    const snapshot = this.items.map((i) => ({ i, q: i.quantity }));
    const txnCount = this.transactions.length;
    const rollback = (e: [string, string]) => {
      for (const { i, q } of snapshot) i.quantity = q;
      this.transactions.length = txnCount;
      return e;
    };
    const seen = new Set<string>();
    for (const line of lines) {
      if (line.quantity == null || !line.unit_id) {
        return rollback(['23514', 'Enter a quantity and unit for every ingredient you deduct']);
      }
      if (seen.has(line.inventory_item_id!)) {
        return rollback(['23514', 'Each ingredient can appear only once']);
      }
      seen.add(line.inventory_item_id!);
      const linked = this.requirements.some(
        (r) =>
          r.household_id === hid &&
          r.inventory_item_id === line.inventory_item_id &&
          cookedDishIds.includes(r.dish_id),
      );
      const item = this.items.find(
        (i) => i.id === line.inventory_item_id && i.household_id === hid,
      );
      if (!linked || !item) {
        return rollback([
          '23514',
          'That ingredient is not linked to a dish that was cooked for this meal',
        ]);
      }
      const r = this.apply(item, 'consume', line.quantity, line.unit_id, note, 'cooking', null);
      if (Array.isArray(r)) return rollback(r);
      r.cooking_history_id = historyId;
    }
    this.bump('stock');
    return lines.length;
  }

  private canManage() {
    const role = this.host.currentRole();
    return (
      role === 'admin' || (role === 'member' && this.host.prefs().members_can_edit_stock !== false)
    );
  }

  private canShop() {
    const role = this.host.currentRole();
    return role === 'admin' || role === 'member';
  }

  private err(route: Route, code: string, message: string, status = 400) {
    return this.host.json(route, { code, message, details: null, hint: null }, status);
  }

  private toStock(item: FakeStockItem, qty: number, unitId: string): number | null {
    if (unitId === item.stock_unit_id) return qty;
    const a = this.units.find((u) => u.id === unitId)!;
    const b = this.units.find((u) => u.id === item.stock_unit_id)!;
    if (a.to_base_factor && b.to_base_factor && a.dimension === b.dimension) {
      return round3((qty * a.to_base_factor) / b.to_base_factor);
    }
    const c = this.conversions.find((x) => x.inventory_item_id === item.id && x.unit_id === unitId);
    return c ? round3(qty * c.factor_to_stock_unit) : null;
  }

  /** mm_apply_stock_change. Returns an error tuple or the ledger row. */
  private apply(
    item: FakeStockItem,
    type: string,
    qty: number,
    unitId: string,
    note: string | null,
    reason: string,
    expiry: string | null,
  ): FakeTxn | [string, string] {
    if (item.is_archived)
      return ['23514', 'This item is archived. Restore it before changing its stock.'];
    if (qty === null || qty < 0 || qty > 1_000_000 || (type !== 'adjust' && qty === 0)) {
      return ['23514', 'Enter a quantity greater than zero'];
    }
    const inStock = this.toStock(item, qty, unitId);
    const unit = (id: string) => this.units.find((u) => u.id === id)!.name;
    if (inStock === null) {
      return [
        'MMUNT',
        `Can't convert ${unit(unitId)} to ${unit(item.stock_unit_id)}. Add a conversion for this item first (for example 1 packet = 500 g).`,
      ];
    }
    const before = item.quantity;
    let after: number;
    if (type === 'add') after = round3((before ?? 0) + inStock);
    else if (type === 'consume') {
      if (before === null) {
        return [
          'MMNEG',
          'This item has not been counted yet. Use Adjust to record how much you have.',
        ];
      }
      after = round3(before - inStock);
      if (after < 0) {
        return [
          'MMNEG',
          `Only ${before} ${unit(item.stock_unit_id)} recorded. Adjust the stock if the real amount is different.`,
        ];
      }
    } else after = inStock;
    const now = new Date().toISOString();
    item.quantity = after;
    item.quantity_updated_at = now;
    if (type === 'adjust') item.last_counted_at = now;
    if (expiry) item.expiry_date = expiry;
    const txn: FakeTxn = {
      id: this.id('txn'),
      inventory_item_id: item.id,
      type,
      reason,
      quantity_entered: qty,
      unit_entered_id: unitId,
      quantity_delta: round3(after - (before ?? 0)),
      quantity_before: before,
      quantity_after: after,
      stock_unit_id: item.stock_unit_id,
      expiry_date_set: expiry,
      note,
      created_by: this.host.selfUserId,
      created_at: now,
    };
    this.transactions.push(txn);
    return txn;
  }

  handle(route: Route, path: string, method: string, url: URL): Promise<void> | undefined {
    const json = (b: unknown, s?: number) => this.host.json(route, b, s);
    const req = route.request();
    const body = () => (req.postData() ? (req.postDataJSON() as Record<string, unknown>) : {});
    const hid = this.host.currentHousehold()?.id;
    if (hid) this.seed(hid);
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const one = (row: unknown) => json(single ? row : [row], 201);
    const mine = <T extends { household_id: string | null }>(rows: T[]) =>
      rows.filter((r) => r.household_id === hid || r.household_id === null);

    // ---- stock ----
    if (path === '/rest/v1/rpc/can_manage_stock') return json(this.canManage());
    if (path === '/rest/v1/units' && method === 'GET') return json(mine(this.units));
    if (path === '/rest/v1/units' && method === 'POST') {
      if (!this.canManage())
        return this.err(route, '42501', 'new row violates row-level security policy', 403);
      const b = body();
      const u: FakeUnit = {
        id: this.id('unit'),
        household_id: hid!,
        code: null,
        name: b.name as string,
        dimension: 'count',
        to_base_factor: null,
        sort_order: 1000,
      };
      this.units.push(u);
      this.bump('stock');
      return one({ id: u.id });
    }
    if (path === '/rest/v1/inventory_categories' && method === 'GET') {
      return json(this.categories.filter((c) => c.household_id === hid));
    }
    if (path === '/rest/v1/inventory_categories' && method === 'POST') {
      if (!this.canManage())
        return this.err(route, '42501', 'new row violates row-level security policy', 403);
      const b = body();
      const c = {
        id: this.id('cat'),
        household_id: hid!,
        name: b.name as string,
        sort_order: b.sort_order as number,
      };
      this.categories.push(c);
      this.bump('stock');
      return one({ id: c.id });
    }
    if (path === '/rest/v1/storage_locations' && method === 'GET') {
      return json(this.locations.filter((c) => c.household_id === hid));
    }
    if (path === '/rest/v1/inventory_items' && method === 'GET') {
      return json(this.items.filter((i) => i.household_id === hid));
    }
    if (path === '/rest/v1/inventory_items' && method === 'POST') {
      if (!this.canManage())
        return this.err(route, '42501', 'new row violates row-level security policy', 403);
      const b = body();
      if ('quantity' in b)
        return this.err(route, '42501', 'permission denied for table inventory_items', 403);
      if (
        this.items.some(
          (i) => i.household_id === hid && i.name.toLowerCase() === String(b.name).toLowerCase(),
        )
      ) {
        return this.err(
          route,
          '23505',
          'duplicate key value violates unique constraint "inventory_items_name_key"',
          409,
        );
      }
      const item: FakeStockItem = {
        id: this.id('item'),
        household_id: hid!,
        quantity: null,
        is_archived: false,
        last_counted_at: null,
        quantity_updated_at: null,
        min_threshold: null,
        reorder_quantity: null,
        expiry_date: null,
        expiry_warning_days: null,
        storage_location_id: null,
        notes: null,
        ...(b as Partial<FakeStockItem>),
      } as FakeStockItem;
      this.items.push(item);
      this.bump('stock');
      return one({ id: item.id });
    }
    if (path === '/rest/v1/inventory_items' && method === 'PATCH') {
      const item = this.items.find((i) => i.id === eq(url, 'id') && i.household_id === hid);
      if (!item || !this.canManage()) return json([]);
      const b = body();
      if ('quantity' in b || 'stock_unit_id' in b) {
        return this.err(route, '42501', 'permission denied for table inventory_items', 403);
      }
      Object.assign(item, b);
      this.bump('stock');
      return json([{ id: item.id }]);
    }
    if (path === '/rest/v1/item_unit_conversions') {
      if (method === 'GET') return json(this.conversions.filter((c) => c.household_id === hid));
      if (!this.canManage()) return json([]);
      const itemId = eq(url, 'inventory_item_id');
      const unitId = eq(url, 'unit_id');
      if (method === 'PATCH') {
        const c = this.conversions.find(
          (x) => x.inventory_item_id === itemId && x.unit_id === unitId,
        );
        if (!c) return json([]);
        c.factor_to_stock_unit = body().factor_to_stock_unit as number;
        this.bump('stock');
        return json([{ id: c.id }]);
      }
      if (method === 'POST') {
        const b = body();
        this.conversions.push({
          id: this.id('conv'),
          ...(b as Omit<FakeStock['conversions'][number], 'id'>),
        });
        this.bump('stock');
        return route.fulfill({ status: 201 });
      }
      if (method === 'DELETE') {
        const before = this.conversions.length;
        this.conversions = this.conversions.filter(
          (x) => !(x.inventory_item_id === itemId && x.unit_id === unitId),
        );
        this.bump('stock');
        return json(before === this.conversions.length ? [] : [{ id: 'x' }]);
      }
    }
    if (path === '/rest/v1/stock_transactions' && method === 'GET') {
      const itemId = eq(url, 'inventory_item_id');
      return json(
        this.transactions
          .filter((t) => t.inventory_item_id === itemId)
          .slice()
          .reverse()
          .slice(0, Number(url.searchParams.get('limit') ?? 30)),
      );
    }
    if (path === '/rest/v1/rpc/record_stock_transaction' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'record_stock_transaction', body: b });
      if (!this.canManage()) {
        return this.err(
          route,
          '42501',
          "You don't have permission to change this household's stock",
          403,
        );
      }
      const item = this.items.find((i) => i.id === b.p_item && i.household_id === hid);
      if (!item) return this.err(route, '42501', 'Stock item not found', 403);
      if (b.p_expiry_date && b.p_type !== 'add') {
        return this.err(route, '23514', 'An expiry date can only be set when adding stock');
      }
      const r = this.apply(
        item,
        b.p_type as string,
        b.p_quantity as number,
        b.p_unit as string,
        (b.p_note as string) ?? null,
        'manual',
        (b.p_expiry_date as string) ?? null,
      );
      if (Array.isArray(r)) return this.err(route, r[0], r[1]);
      this.bump('stock');
      return json({
        transaction_id: r.id,
        quantity_before: r.quantity_before,
        quantity_after: r.quantity_after,
      });
    }
    if (path === '/rest/v1/rpc/change_stock_unit' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'change_stock_unit', body: b });
      const item = this.items.find((i) => i.id === b.p_item);
      if (!item || !this.canManage()) return this.err(route, '42501', 'permission denied', 403);
      const factor = this.toStock(
        { ...item, stock_unit_id: b.p_unit as string },
        1,
        item.stock_unit_id,
      );
      const auto =
        factor !== null && !this.conversions.some((c) => c.inventory_item_id === item.id);
      if (auto) {
        const scale = (n: number | null) => (n === null ? null : round3(n * factor!));
        item.quantity = scale(item.quantity);
        item.min_threshold = scale(item.min_threshold);
        item.reorder_quantity = scale(item.reorder_quantity);
      } else {
        if (item.quantity !== null && b.p_new_quantity === undefined) {
          return this.err(
            route,
            '23514',
            "These units don't convert automatically. Enter the current amount.",
          );
        }
        item.quantity = (b.p_new_quantity as number | undefined) ?? item.quantity;
        item.min_threshold = null;
        item.reorder_quantity = null;
      }
      item.stock_unit_id = b.p_unit as string;
      this.bump('stock');
      return json(null);
    }

    // ---- shopping ----
    if (path === '/rest/v1/shopping_lists') {
      if (method === 'GET') return json(this.lists.filter((l) => l.household_id === hid));
      if (!this.canShop())
        return this.err(route, '42501', 'new row violates row-level security policy', 403);
      if (method === 'POST') {
        const l = {
          id: this.id('list'),
          household_id: hid!,
          name: body().name as string,
          is_default: false,
          archived_at: null,
        };
        this.lists.push(l);
        this.bump('shopping');
        return one({ id: l.id });
      }
      if (method === 'PATCH') {
        const l = this.lists.find((x) => x.id === eq(url, 'id'));
        if (!l || l.is_default)
          return this.err(route, '23514', 'new row violates check constraint');
        Object.assign(l, body());
        this.bump('shopping');
        return json([{ id: l.id }]);
      }
    }
    if (path === '/rest/v1/shopping_list_items') {
      if (method === 'GET') {
        const status = eq(url, 'status');
        let rows = this.lines.filter(
          (l) => l.household_id === hid && (!status || l.status === status),
        );
        if (status === 'purchased') {
          rows = rows
            .slice()
            .sort((a, b) => (b.purchased_at ?? '').localeCompare(a.purchased_at ?? ''));
        }
        return json(rows);
      }
      const line = this.lines.find((l) => l.id === eq(url, 'id') && l.household_id === hid);
      if (!line || line.status !== 'pending' || !this.canShop()) return json([]);
      if (method === 'PATCH') {
        Object.assign(line, body());
        this.bump('shopping');
        return json([{ id: line.id }]);
      }
      if (method === 'DELETE') {
        this.lines = this.lines.filter((l) => l !== line);
        this.bump('shopping');
        return json([{ id: line.id }]);
      }
    }
    if (path === '/rest/v1/rpc/add_shopping_items' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'add_shopping_items', body: b });
      const list = this.lists.find((l) => l.id === b.p_list && l.household_id === hid);
      if (!list || !this.canShop()) {
        return this.err(
          route,
          '42501',
          "You don't have permission to change this shopping list",
          403,
        );
      }
      const added: { id: string; name: string }[] = [];
      const skipped: { name: string; reason: string }[] = [];
      for (const e of b.p_items as Record<string, unknown>[]) {
        const item = e.inventory_item_id
          ? this.items.find((i) => i.id === e.inventory_item_id)
          : undefined;
        if (e.inventory_item_id && !item)
          return this.err(route, '42501', 'Stock item not found', 403);
        const name = item?.name ?? String(e.custom_name).trim();
        if (b.p_source === 'low_stock') {
          const low =
            item &&
            item.quantity !== null &&
            (item.quantity === 0 ||
              (item.min_threshold !== null && item.quantity <= item.min_threshold));
          if (!low) {
            return this.err(
              route,
              '23514',
              `${name} is not low or out of stock (Not-counted items are never suggested)`,
            );
          }
        }
        const dup = this.lines.some(
          (l) =>
            l.list_id === list.id &&
            l.status === 'pending' &&
            (item
              ? l.inventory_item_id === item.id
              : l.custom_name?.toLowerCase() === name.toLowerCase()),
        );
        if (dup) {
          skipped.push({ name, reason: 'already_on_list' });
          continue;
        }
        const line: FakeLine = {
          id: this.id('line'),
          household_id: hid!,
          list_id: list.id,
          inventory_item_id: item?.id ?? null,
          custom_name: item ? null : name,
          quantity: (e.quantity as number) ?? null,
          unit_id: (e.unit_id as string) ?? null,
          notes: (e.notes as string) ?? null,
          status: 'pending',
          source: (b.p_source as string) ?? 'manual',
          requirement_from: b.p_source === 'meal_plan' ? ((b.p_from as string) ?? null) : null,
          requirement_to: b.p_source === 'meal_plan' ? ((b.p_to as string) ?? null) : null,
          added_by: this.host.selfUserId,
          created_at: new Date().toISOString(),
          purchased_by: null,
          purchased_at: null,
          purchased_quantity: null,
          purchased_unit_id: null,
        };
        this.lines.push(line);
        added.push({ id: line.id, name });
      }
      if (added.length > 0) this.bump('shopping');
      return json({ added, skipped });
    }
    if (path === '/rest/v1/rpc/confirm_purchase' && method === 'POST') {
      const b = body();
      this.calls.push({ fn: 'confirm_purchase', body: b });
      const line = this.lines.find((l) => l.id === b.p_line && l.household_id === hid);
      if (!line || !this.canShop()) {
        return this.err(
          route,
          '42501',
          "You don't have permission to change this shopping list",
          403,
        );
      }
      if (line.status !== 'pending') {
        return this.err(route, 'MMPUR', 'This item has already been marked as bought');
      }
      let itemId = line.inventory_item_id ?? (b.p_link_item as string | undefined) ?? null;
      const newItem = b.p_new_item as
        { name: string; category_id: string; unit_id: string } | undefined;
      let created: FakeStockItem | null = null;
      if (!itemId && newItem) {
        if (!this.canManage())
          return this.err(
            route,
            '42501',
            "You don't have permission to change this household's stock",
            403,
          );
        created = {
          ...this.item('Potato'),
          id: this.id('item'),
          name: newItem.name,
          category_id: newItem.category_id,
          stock_unit_id: newItem.unit_id,
          quantity: null,
          min_threshold: null,
          reorder_quantity: null,
          expiry_date: null,
        };
        itemId = created.id;
      }
      let txn: FakeTxn | null = null;
      const update = b.p_update_stock !== false;
      if (itemId && update) {
        if (!this.canManage())
          return this.err(
            route,
            '42501',
            "You don't have permission to change this household's stock",
            403,
          );
        const target = created ?? this.items.find((i) => i.id === itemId)!;
        // Validate on a copy first: all or nothing.
        const probe = { ...target };
        const check = this.apply(
          probe,
          'add',
          b.p_quantity as number,
          b.p_unit as string,
          null,
          'purchase',
          null,
        );
        if (Array.isArray(check)) return this.err(route, check[0], check[1]);
        this.transactions.pop();
        if (created) this.items.push(created);
        txn = this.apply(
          target,
          'add',
          b.p_quantity as number,
          b.p_unit as string,
          null,
          'purchase',
          null,
        ) as FakeTxn;
      } else if (itemId) {
        return this.err(route, '23514', "A stock item's purchase always updates its stock");
      }
      Object.assign(line, {
        status: 'purchased',
        inventory_item_id: itemId,
        custom_name: itemId ? null : line.custom_name,
        purchased_by: this.host.selfUserId,
        purchased_at: new Date().toISOString(),
        purchased_quantity: (b.p_quantity as number) ?? null,
        purchased_unit_id: b.p_quantity !== undefined ? ((b.p_unit as string) ?? null) : null,
      });
      this.bump('shopping');
      if (txn) this.bump('stock');
      return json({
        line_id: line.id,
        inventory_item_id: itemId,
        transaction_id: txn?.id ?? null,
        quantity_after: txn?.quantity_after ?? null,
      });
    }

    // ---- dish ingredients (catalogue permission) ----
    if (path === '/rest/v1/dish_ingredient_requirements') {
      if (method === 'GET') return json(this.requirements.filter((r) => r.household_id === hid));
      const role = this.host.currentRole();
      const canEdit =
        role === 'admin' ||
        (role === 'member' && this.host.prefs().members_can_edit_inventory === true);
      if (!canEdit) {
        return method === 'POST'
          ? this.err(route, '42501', 'new row violates row-level security policy', 403)
          : json([]);
      }
      if (method === 'POST') {
        this.requirements.push({
          id: this.id('req'),
          ...(body() as Omit<FakeStock['requirements'][number], 'id'>),
        });
        this.host.realtime.bump(hid!, 'catalogue');
        return route.fulfill({ status: 201 });
      }
      const r = this.requirements.find((x) => x.id === eq(url, 'id'));
      if (!r) return json([]);
      if (method === 'PATCH') Object.assign(r, body());
      if (method === 'DELETE') this.requirements = this.requirements.filter((x) => x !== r);
      this.host.realtime.bump(hid!, 'catalogue');
      return json([{ id: r.id }]);
    }
    return undefined;
  }
}
