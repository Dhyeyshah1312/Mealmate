import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  Archive,
  Check,
  ListPlus,
  Pencil,
  Plus,
  ShoppingBasket,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  SelectInput,
  Sheet,
  Spinner,
  TextInput,
  useToast,
} from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { lowStockSuggestions } from '@/domain/stock/shopping';
import { itemStatus, STOCK_STATUS_INFO } from '@/domain/stock/status';
import { formatAmount, parseQuantity, quantityError, unitLabel } from '@/domain/stock/units';
import { fetchMembers } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import type { StockData } from '@/features/stock/api';
import {
  useCanManageStock,
  useExpiryWarningDays,
  useHouseholdToday,
  useStock,
} from '@/features/stock/hooks';
import { formatShortDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useQuery } from '@tanstack/react-query';
import {
  addShoppingItems,
  archiveShoppingList,
  createShoppingList,
  removeShoppingLine,
  updateShoppingLine,
  type ShoppingData,
  type ShoppingLine,
} from './api';
import { useCanEditShopping, useInvalidateShopping, useShopping } from './hooks';
import { PurchaseSheet } from './PurchaseSheet';
import { ReviewAddSheet, type ReviewRow } from './ReviewAddSheet';

export default function ShoppingPage() {
  const shopping = useShopping();
  const stock = useStock();
  const section = SECTIONS.shopping;
  const failure = shopping.error ?? stock.error;
  return (
    <>
      <PageHeader title={section.label} description={section.description} />
      {shopping.isPending || stock.isPending ? (
        <Spinner label="Loading the shopping list" />
      ) : failure ? (
        <Alert title="Couldn't load the shopping list">{toUserMessage(failure)}</Alert>
      ) : (
        <ShoppingView shopping={shopping.data!} stock={stock.data!} />
      )}
    </>
  );
}

function ShoppingView({ shopping, stock }: { shopping: ShoppingData; stock: StockData }) {
  const { household } = useCurrentHousehold();
  const canEdit = useCanEditShopping();
  const canManageStock = useCanManageStock();
  const today = useHouseholdToday();
  const warningDays = useExpiryWarningDays();
  const toast = useToast();
  const invalidate = useInvalidateShopping();
  const members = useQuery({
    queryKey: householdKeys.members(household.id),
    queryFn: () => fetchMembers(household.id),
  });

  const openLists = shopping.lists.filter((l) => !l.archivedAt);
  const [listId, setListId] = useState(openLists[0]?.id ?? '');
  const list = openLists.find((l) => l.id === listId) ?? openLists[0];
  const itemById = useMemo(() => new Map(stock.items.map((i) => [i.id, i])), [stock.items]);
  const unitById = useMemo(() => new Map(stock.units.map((u) => [u.id, u])), [stock.units]);
  const nameOf = (l: ShoppingLine) =>
    (l.inventoryItemId ? itemById.get(l.inventoryItemId)?.name : l.customName) ?? 'Item';

  const pending = shopping.lines.filter((l) => l.status === 'pending' && l.listId === list?.id);
  const purchased = shopping.lines.filter((l) => l.status === 'purchased' && l.listId === list?.id);
  const pendingIds = new Set(
    pending.flatMap((l) => (l.inventoryItemId ? [l.inventoryItemId] : [])),
  );
  const suggestions = lowStockSuggestions(stock.items, pendingIds);

  const [buying, setBuying] = useState<ShoppingLine | null>(null);
  const [editing, setEditing] = useState<ShoppingLine | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [newList, setNewList] = useState(false);

  const reviewRows: ReviewRow[] = suggestions.flatMap(({ item, quantity }) => {
    const unit = unitById.get(item.stockUnitId);
    if (!unit) return [];
    const st = itemStatus(item, today, warningDays);
    return [
      {
        itemId: item.id,
        name: item.name,
        quantity,
        unit,
        preselect: true,
        detail: `${STOCK_STATUS_INFO[st.level].label}: ${formatAmount(item.quantity!, unit)}${
          item.minThreshold !== null ? ` (low at ${formatAmount(item.minThreshold, unit)})` : ''
        }${quantity === null ? ' · no usual amount set' : ''}`,
      },
    ];
  });

  async function remove(line: ShoppingLine) {
    try {
      await removeShoppingLine(line.id);
      await invalidate();
      toast.show({ title: `Removed ${nameOf(line)}`, tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
      void invalidate();
    }
  }

  async function archive() {
    if (!list || list.isDefault) return;
    try {
      await archiveShoppingList(list.id);
      setListId('');
      await invalidate();
      toast.show({ title: `Archived ${list.name}`, tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    }
  }

  const who = (id: string | null) =>
    members.data?.find((m) => m.user_id === id)?.display_name ?? 'Someone';

  if (!list) return <Alert>No shopping list found.</Alert>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {openLists.length > 1 ? (
          <SelectInput
            aria-label="Shopping list"
            className="w-auto min-w-44"
            value={list.id}
            onChange={(e) => setListId(e.target.value)}
          >
            {openLists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </SelectInput>
        ) : (
          <h2 className="text-base font-semibold">{list.name}</h2>
        )}
        <Badge tone="neutral">{pending.length} to buy</Badge>
        {canEdit && (
          <div className="ml-auto flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              icon={<ListPlus className="size-4" aria-hidden />}
              onClick={() => setNewList(true)}
            >
              New list
            </Button>
            {!list.isDefault && (
              <Button
                size="sm"
                variant="ghost"
                icon={<Archive className="size-4" aria-hidden />}
                onClick={() => void archive()}
              >
                Archive list
              </Button>
            )}
          </div>
        )}
      </div>

      {!canEdit && (
        <Alert tone="info">
          You can view the shopping list. Only admins and members can change it.
        </Alert>
      )}

      {canEdit && <AddLineForm listId={list.id} stock={stock} />}

      {canEdit && suggestions.length > 0 && (
        <Card>
          <CardHeader
            icon={<Sparkles className="size-5" aria-hidden />}
            title={`${suggestions.length} low or out of stock`}
            subtitle="Review before adding. Items that haven't been counted are never suggested."
            action={
              <Button size="sm" onClick={() => setReviewing(true)}>
                Review
              </Button>
            }
          />
          <CardBody>
            <p className="text-sm text-ink-muted">
              {suggestions
                .slice(0, 6)
                .map((s) => s.item.name)
                .join(', ')}
              {suggestions.length > 6 && ` and ${suggestions.length - 6} more`}
            </p>
          </CardBody>
        </Card>
      )}

      {pending.length === 0 ? (
        <EmptyState
          icon={<ShoppingBasket className="size-6" aria-hidden />}
          title="Nothing to buy"
          description="Add items above, or from low-stock suggestions and the planner's ingredient check."
        />
      ) : (
        <Card>
          <ul className="divide-y divide-cream-200" data-testid="pending-lines">
            {pending.map((line) => {
              const item = line.inventoryItemId ? itemById.get(line.inventoryItemId) : undefined;
              const unit = line.unitId ? unitById.get(line.unitId) : undefined;
              const stockUnit = item ? unitById.get(item.stockUnitId) : undefined;
              return (
                <li
                  key={line.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                  data-testid="pending-line"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{nameOf(line)}</span>
                      {line.quantity !== null && unit && (
                        <span className="text-sm text-ink">
                          {formatAmount(line.quantity, unit)}
                        </span>
                      )}
                      {line.source === 'low_stock' && <Badge tone="amber">Low stock</Badge>}
                      {line.source === 'meal_plan' && (
                        <Badge tone="info">
                          Meal plan
                          {line.requirementFrom &&
                            ` ${formatShortDate(line.requirementFrom)}${
                              line.requirementTo && line.requirementTo !== line.requirementFrom
                                ? `–${formatShortDate(line.requirementTo)}`
                                : ''
                            }`}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {item && stockUnit
                        ? `In stock: ${item.quantity === null ? 'Not counted' : formatAmount(item.quantity, stockUnit)}`
                        : 'Not a stock item'}
                      {line.notes && ` · ${line.notes}`}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        icon={<Check className="size-4" aria-hidden />}
                        onClick={() => setBuying(line)}
                        aria-label={`Bought ${nameOf(line)}`}
                      >
                        Bought
                      </Button>
                      <button
                        type="button"
                        aria-label={`Edit ${nameOf(line)}`}
                        onClick={() => setEditing(line)}
                        className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-cream-200"
                      >
                        <Pencil className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${nameOf(line)}`}
                        onClick={() => void remove(line)}
                        className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-cream-200"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {purchased.length > 0 && (
        <section aria-labelledby="bought-heading">
          <h2 id="bought-heading" className="mb-2 text-base font-semibold">
            Recently bought
          </h2>
          <Card>
            <ul className="divide-y divide-cream-200 text-sm" data-testid="purchased-lines">
              {purchased.map((line) => {
                const unit = line.purchasedUnitId ? unitById.get(line.purchasedUnitId) : undefined;
                return (
                  <li key={line.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5">
                    <span className="font-medium text-ink-muted line-through decoration-ink-subtle">
                      {nameOf(line)}
                    </span>
                    {line.purchasedQuantity !== null && unit && (
                      <span>{formatAmount(line.purchasedQuantity, unit)}</span>
                    )}
                    <span className="text-xs text-ink-subtle">
                      {who(line.purchasedBy)}
                      {line.purchasedAt &&
                        ` · ${new Date(line.purchasedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      )}

      <p className="text-xs text-ink-subtle">
        Bought items are added to{' '}
        <Link to="/stock" className="underline">
          Kitchen Stock
        </Link>{' '}
        only when you confirm them. Nothing is bought or deducted automatically.
      </p>

      <PurchaseSheet
        line={buying}
        stock={stock}
        canManageStock={canManageStock}
        nameOf={nameOf}
        onClose={() => setBuying(null)}
      />
      <EditLineSheet
        line={editing}
        stock={stock}
        name={editing ? nameOf(editing) : ''}
        onClose={() => setEditing(null)}
      />
      <ReviewAddSheet
        open={reviewing}
        title="Low-stock suggestions"
        description="Quantities come from each item's usual amount. Edit or untick anything before adding."
        rows={reviewRows}
        lists={shopping.lists}
        source="low_stock"
        emptyText="Nothing is low or out of stock"
        onClose={() => setReviewing(false)}
      />
      <NewListSheet
        open={newList}
        onClose={() => setNewList(false)}
        onCreated={(id) => setListId(id)}
      />
    </div>
  );
}

function AddLineForm({ listId, stock }: { listId: string; stock: StockData }) {
  const toast = useToast();
  const invalidate = useInvalidateShopping();
  const [name, setName] = useState('');
  const [raw, setRaw] = useState('');
  const [unitId, setUnitId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const active = stock.items.filter((i) => !i.isArchived);
  const match = active.find((i) => i.name.toLowerCase() === name.trim().toLowerCase());

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError('Enter what to buy (up to 80 characters)');
      return;
    }
    let quantity: number | null = null;
    if (raw.trim() !== '') {
      quantity = parseQuantity(raw);
      const err = quantityError(quantity);
      if (err) {
        setError(err);
        return;
      }
      if (!unitId) {
        setError('Choose a unit for the quantity');
        return;
      }
    }
    setError(undefined);
    setBusy(true);
    try {
      const result = await addShoppingItems(listId, [
        {
          ...(match ? { inventory_item_id: match.id } : { custom_name: trimmed }),
          quantity,
          unit_id: quantity === null ? null : unitId,
          notes: notes.trim() || null,
        },
      ]);
      await invalidate();
      if (result.skipped.length > 0) {
        toast.show({ title: `${result.skipped[0]!.name} is already on the list`, tone: 'info' });
      } else {
        setName('');
        setRaw('');
        setNotes('');
      }
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form
        onSubmit={submit}
        className="space-y-3 p-4"
        noValidate
        aria-label="Add to shopping list"
      >
        <div className="flex flex-wrap gap-2">
          <Field label="Item" error={error} className="min-w-48 flex-[2]">
            {(props) => (
              <TextInput
                {...props}
                list="stock-item-names"
                maxLength={80}
                placeholder="e.g. Tomato or Birthday candles"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field label="Qty" className="w-24">
            {(props) => (
              <TextInput
                {...props}
                inputMode="decimal"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
            )}
          </Field>
          <Field label="Unit" className="w-32">
            {(props) => (
              <SelectInput {...props} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">—</option>
                {stock.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {unitLabel(u)}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        </div>
        <datalist id="stock-item-names">
          {active.map((i) => (
            <option key={i.id} value={i.name} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Notes (optional)" className="min-w-48 flex-1">
            {(props) => (
              <TextInput
                {...props}
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" loading={busy} icon={<Plus className="size-4" aria-hidden />}>
            Add
          </Button>
        </div>
        {name.trim() !== '' && (
          <p className="text-xs text-ink-muted" data-testid="add-line-hint">
            {match
              ? `Linked to the stock item ${match.name}.`
              : 'Not a stock item yet — you can link or create one when you buy it.'}
          </p>
        )}
      </form>
    </Card>
  );
}

function EditLineSheet({
  line,
  stock,
  name,
  onClose,
}: {
  line: ShoppingLine | null;
  stock: StockData;
  name: string;
  onClose: () => void;
}) {
  if (!line) return null;
  return <EditLine key={line.id} line={line} stock={stock} name={name} onClose={onClose} />;
}

function EditLine({
  line,
  stock,
  name,
  onClose,
}: {
  line: ShoppingLine;
  stock: StockData;
  name: string;
  onClose: () => void;
}) {
  const invalidate = useInvalidateShopping();
  const [customName, setCustomName] = useState(line.customName ?? '');
  const [raw, setRaw] = useState(line.quantity === null ? '' : String(line.quantity));
  const [unitId, setUnitId] = useState(line.unitId ?? '');
  const [notes, setNotes] = useState(line.notes ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    let quantity: number | null = null;
    if (raw.trim() !== '') {
      quantity = parseQuantity(raw);
      const err = quantityError(quantity);
      if (err) return setError(err);
      if (!unitId) return setError('Choose a unit for the quantity');
    }
    if (
      line.customName !== null &&
      (customName.trim().length < 1 || customName.trim().length > 80)
    ) {
      return setError('Enter a name (up to 80 characters)');
    }
    setBusy(true);
    setError(undefined);
    try {
      await updateShoppingLine(line.id, {
        quantity,
        unitId: quantity === null ? null : unitId,
        notes: notes.trim() || null,
        ...(line.customName !== null ? { customName: customName.trim() } : {}),
      });
      await invalidate();
      onClose();
    } catch (e) {
      setError(toUserMessage(e));
      void invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={`Edit ${name}`}>
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        {line.customName !== null && (
          <Field label="Name">
            {(props) => (
              <TextInput
                {...props}
                maxLength={80}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            )}
          </Field>
        )}
        <div className="flex gap-2">
          <Field label="Quantity" error={error} className="flex-1">
            {(props) => (
              <TextInput
                {...props}
                inputMode="decimal"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
            )}
          </Field>
          <Field label="Unit" className="w-36">
            {(props) => (
              <SelectInput {...props} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">—</option>
                {stock.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {unitLabel(u)}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        </div>
        <Field label="Notes">
          {(props) => (
            <TextInput
              {...props}
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function NewListSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { household } = useCurrentHousehold();
  const invalidate = useInvalidateShopping();
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) return setError('Use 1–40 characters');
    setBusy(true);
    setError(undefined);
    try {
      const id = await createShoppingList(household.id, trimmed);
      await invalidate();
      onCreated(id);
      setName('');
      onClose();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New shopping list"
      description="For example Diwali or Guests on Sunday."
    >
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        <Field label="List name" error={error}>
          {(props) => (
            <TextInput
              {...props}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Create list
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
