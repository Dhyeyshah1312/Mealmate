import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  CookingPot,
  Minus,
  PackagePlus,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Skeleton,
  Field,
  SelectInput,
  Sheet,
  TextInput,
  useToast,
} from '@/components/ui';
import { expiryText, itemStatus } from '@/domain/stock/status';
import { cn } from '@/lib/cn';
import {
  autoConvertible,
  formatAmount,
  formatQuantity,
  parseQuantity,
  quantityError,
  unitLabel,
  type Unit,
} from '@/domain/stock/units';
import { fetchMembers } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import { toUserMessage } from '@/lib/errors';
import {
  changeStockUnit,
  deleteConversion,
  fetchItemHistory,
  saveConversion,
  setStockItemArchived,
  stockKeys,
  type StockData,
  type StockItem,
  type StockOperation,
  type StockTransaction,
} from './api';
import { useExpiryWarningDays, useHouseholdToday, useInvalidateStock } from './hooks';
import { LevelMeter, StatusBadge, StockThumb } from './visual';

const dateTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export function ItemDetailSheet({
  itemId,
  data,
  canManage,
  onClose,
  onAction,
  onEdit,
}: {
  itemId: string | null;
  data: StockData;
  canManage: boolean;
  onClose: () => void;
  onAction: (item: StockItem, type: StockOperation) => void;
  onEdit: (item: StockItem) => void;
}) {
  const item = itemId ? data.items.find((i) => i.id === itemId) : undefined;
  if (!item) return null;
  return (
    <Detail
      key={item.id}
      item={item}
      data={data}
      canManage={canManage}
      onClose={onClose}
      onAction={onAction}
      onEdit={onEdit}
    />
  );
}

function Detail({
  item,
  data,
  canManage,
  onClose,
  onAction,
  onEdit,
}: {
  item: StockItem;
  data: StockData;
  canManage: boolean;
  onClose: () => void;
  onAction: (item: StockItem, type: StockOperation) => void;
  onEdit: (item: StockItem) => void;
}) {
  const { household } = useCurrentHousehold();
  const today = useHouseholdToday();
  const warningDays = useExpiryWarningDays();
  const toast = useToast();
  const invalidate = useInvalidateStock();
  const unitById = new Map(data.units.map((u) => [u.id, u]));
  const stockUnit = unitById.get(item.stockUnitId);
  const status = itemStatus(item, today, warningDays);
  const category = data.categories.find((c) => c.id === item.categoryId);
  const location = data.locations.find((l) => l.id === item.storageLocationId);
  const [busy, setBusy] = useState(false);

  if (!stockUnit) return null;

  async function toggleArchived() {
    setBusy(true);
    try {
      await setStockItemArchived(item.id, !item.isArchived);
      await invalidate();
      toast.show({ title: item.isArchived ? 'Restored' : 'Archived', tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={item.name} description={category?.name}>
      <div className="space-y-5 pb-2">
        <div className="flex items-center gap-4 rounded-[var(--radius-card)] bg-white p-3 ring-1 ring-cream-300/60">
          <StockThumb
            name={item.name}
            categoryName={category?.name}
            className="size-24 rounded-[1.25rem]"
            sizes="96px"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {status.flags.map((f) => (
                <StatusBadge key={f} status={f} />
              ))}
              {item.isArchived && <Badge>Archived</Badge>}
            </div>
            <LevelMeter
              quantity={item.quantity}
              minThreshold={item.minThreshold}
              level={status.level}
            />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          <Fact label="Recorded" strong>
            <span data-testid="detail-quantity">
              {item.quantity === null ? 'Not counted' : formatAmount(item.quantity, stockUnit)}
            </span>
          </Fact>
          <Fact label="Low at">
            {item.minThreshold === null ? '—' : formatAmount(item.minThreshold, stockUnit)}
          </Fact>
          <Fact label="Usually buy">
            {item.reorderQuantity === null ? '—' : formatAmount(item.reorderQuantity, stockUnit)}
          </Fact>
          <Fact label="Expiry" className="col-span-2 sm:col-span-2">
            {item.expiryDate ? `${item.expiryDate} · ${expiryText(status.daysLeft!)}` : 'No date'}
          </Fact>
          <Fact label="Stored in">{location?.name ?? '—'}</Fact>
          {item.notes && (
            <Fact label="Notes" className="col-span-2 sm:col-span-3">
              <span className="whitespace-pre-line">{item.notes}</span>
            </Fact>
          )}
        </dl>

        {canManage && !item.isArchived && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="lime"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => onAction(item, 'add')}
            >
              Add
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<Minus className="size-4" aria-hidden />}
              onClick={() => onAction(item, 'consume')}
            >
              Consume
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<SlidersHorizontal className="size-4" aria-hidden />}
              onClick={() => onAction(item, 'adjust')}
            >
              Adjust
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Pencil className="size-4" aria-hidden />}
              onClick={() => onEdit(item)}
            >
              Edit details
            </Button>
          </div>
        )}

        <ConversionsSection item={item} data={data} stockUnit={stockUnit} canManage={canManage} />
        {canManage && !item.isArchived && (
          <UnitChangeSection item={item} data={data} stockUnit={stockUnit} />
        )}

        <HistorySection householdId={household.id} item={item} unitById={unitById} />

        {canManage && (
          <div className="border-t border-cream-200 pt-4">
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              icon={
                item.isArchived ? (
                  <ArchiveRestore className="size-4" aria-hidden />
                ) : (
                  <Archive className="size-4" aria-hidden />
                )
              }
              onClick={() => void toggleArchived()}
            >
              {item.isArchived ? 'Restore item' : 'Archive item'}
            </Button>
            <p className="mt-1 text-xs text-ink-muted">
              Archived items are hidden from the list. Their history is kept.
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function ConversionsSection({
  item,
  data,
  stockUnit,
  canManage,
}: {
  item: StockItem;
  data: StockData;
  stockUnit: Unit;
  canManage: boolean;
}) {
  const { household } = useCurrentHousehold();
  const toast = useToast();
  const invalidate = useInvalidateStock();
  // Units that could get a conversion: not the stock unit, and not one that converts automatically.
  const candidates = data.units.filter(
    (u) => u.id !== stockUnit.id && !autoConvertible(u, stockUnit),
  );
  const [unitId, setUnitId] = useState(
    candidates.find((u) => u.code === 'packet')?.id ?? candidates[0]?.id ?? '',
  );
  const [raw, setRaw] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unitById = new Map(data.units.map((u) => [u.id, u]));

  async function add(event: FormEvent) {
    event.preventDefault();
    const factor = parseQuantity(raw);
    const err = quantityError(factor);
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await saveConversion(household.id, item.id, unitId, factor!);
      await invalidate();
      setRaw('');
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteConversion(item.id, id);
      await invalidate();
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    }
  }

  const autoPairs = data.units.filter(
    (u) => u.id !== stockUnit.id && autoConvertible(u, stockUnit),
  );

  return (
    <section aria-labelledby="conv-heading" className="space-y-2">
      <h3 id="conv-heading" className="text-sm font-semibold">
        Units
      </h3>
      <p className="text-xs text-ink-muted">
        Stored in {unitLabel(stockUnit)}
        {autoPairs.length > 0 &&
          `; ${autoPairs.map((u) => unitLabel(u)).join(', ')} convert automatically`}
        . Other units need a conversion you enter for this item.
      </p>
      {item.conversions.length > 0 && (
        <ul className="space-y-1 text-sm">
          {item.conversions.map((c) => {
            const u = unitById.get(c.unitId);
            if (!u) return null;
            return (
              <li key={c.unitId} className="flex items-center gap-2">
                <span>
                  1 {unitLabel(u, 1)} = {formatAmount(c.factor, stockUnit)}
                </span>
                {canManage && (
                  <button
                    type="button"
                    className="ml-auto grid size-10 place-items-center rounded-full text-ink-muted hover:bg-cream-200"
                    aria-label={`Remove ${u.name} conversion`}
                    onClick={() => void remove(c.unitId)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canManage && candidates.length > 0 && !item.isArchived && (
        <form onSubmit={add} className="flex flex-wrap items-end gap-2" noValidate>
          <span className="pb-2.5 text-sm">1</span>
          <Field label="Unit" className="w-32">
            {(props) => (
              <SelectInput {...props} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                {candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {unitLabel(u, 1)}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
          <span className="pb-2.5 text-sm">=</span>
          <Field label={`Amount in ${unitLabel(stockUnit)}`} error={error} className="w-36">
            {(props) => (
              <TextInput
                {...props}
                inputMode="decimal"
                placeholder="e.g. 0.5"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" size="md" variant="secondary" loading={busy}>
            Save conversion
          </Button>
        </form>
      )}
    </section>
  );
}

function UnitChangeSection({
  item,
  data,
  stockUnit,
}: {
  item: StockItem;
  data: StockData;
  stockUnit: Unit;
}) {
  const toast = useToast();
  const invalidate = useInvalidateStock();
  const [open, setOpen] = useState(false);
  const [unitId, setUnitId] = useState('');
  const [raw, setRaw] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const target = data.units.find((u) => u.id === unitId);
  const automatic = target ? autoConvertible(target, stockUnit) : false;
  const needsRecount = target && !automatic && item.quantity !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!target) {
      setError('Choose a unit');
      return;
    }
    let qty: number | undefined;
    if (needsRecount) {
      const n = parseQuantity(raw);
      const err = quantityError(n, { allowZero: true });
      if (err) {
        setError(err);
        return;
      }
      qty = n!;
    }
    setBusy(true);
    setError(undefined);
    try {
      await changeStockUnit(item.id, target.id, qty);
      await invalidate();
      toast.show({ title: `${item.name} is now stored in ${unitLabel(target)}`, tone: 'success' });
      setOpen(false);
      setUnitId('');
      setRaw('');
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Change stock unit…
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-cream-100 p-4" noValidate>
      <Field label="New stock unit" error={!needsRecount ? error : undefined}>
        {(props) => (
          <SelectInput {...props} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">Choose…</option>
            {data.units
              .filter((u) => u.id !== stockUnit.id)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </SelectInput>
        )}
      </Field>
      {target && automatic && (
        <p className="text-xs text-ink-muted">
          {unitLabel(stockUnit)} and {unitLabel(target)} convert automatically: the amount,
          thresholds and conversions are converted for you.
        </p>
      )}
      {target && !automatic && (
        <p className="text-xs text-ink-muted">
          {unitLabel(stockUnit)} and {unitLabel(target)} don't convert automatically. The low and
          usually-buy amounts and this item's conversions will be cleared.
        </p>
      )}
      {needsRecount && (
        <Field label={`Current amount in ${unitLabel(target)}`} error={error}>
          {(props) => (
            <TextInput
              {...props}
              inputMode="decimal"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
          )}
        </Field>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={busy}>
          Change unit
        </Button>
      </div>
    </form>
  );
}

function Fact({
  label,
  children,
  strong = false,
  className,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('rounded-2xl bg-cream-100 px-3.5 py-2.5', className)}>
      <dt className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">{label}</dt>
      <dd
        className={cn('mt-0.5', strong ? 'text-lg font-extrabold tabular-nums' : 'font-semibold')}
      >
        {children}
      </dd>
    </div>
  );
}

function transactionIcon(t: StockTransaction) {
  if (t.reason === 'purchase') return { Icon: PackagePlus, cls: 'bg-lime-300 text-ink-950' };
  if (t.reason === 'cooking') return { Icon: CookingPot, cls: 'bg-brand-500 text-ink-950' };
  if (t.type === 'add') return { Icon: Plus, cls: 'bg-lime-200 text-lime-800' };
  if (t.type === 'consume') return { Icon: Minus, cls: 'bg-peach-200 text-peach-700' };
  return { Icon: SlidersHorizontal, cls: 'bg-cream-300 text-ink' };
}

function describeTransaction(t: StockTransaction, unitById: Map<string, Unit>): string {
  const stock = unitById.get(t.stockUnitId);
  const entered = t.unitEnteredId ? unitById.get(t.unitEnteredId) : undefined;
  const amount =
    t.quantityEntered !== null && entered
      ? formatAmount(t.quantityEntered, entered)
      : stock
        ? formatAmount(Math.abs(t.quantityDelta), stock)
        : formatQuantity(Math.abs(t.quantityDelta));
  if (t.reason === 'unit_change') return 'Stock unit changed';
  if (t.reason === 'purchase') return `Bought ${amount}`;
  if (t.reason === 'cooking') return `Used ${amount} in cooking`;
  if (t.type === 'add') return `Added ${amount}`;
  if (t.type === 'consume') return `Used ${amount}`;
  return `Set to ${amount}`;
}

function HistorySection({
  householdId,
  item,
  unitById,
}: {
  householdId: string;
  item: StockItem;
  unitById: Map<string, Unit>;
}) {
  const history = useQuery({
    queryKey: stockKeys.history(householdId, item.id),
    queryFn: () => fetchItemHistory(item.id),
  });
  const members = useQuery({
    queryKey: householdKeys.members(householdId),
    queryFn: () => fetchMembers(householdId),
  });
  const nameOf = (id: string | null) =>
    members.data?.find((m) => m.user_id === id)?.display_name ?? 'Someone';

  return (
    <section aria-labelledby="history-heading" className="space-y-2">
      <h3 id="history-heading" className="text-base font-bold">
        Recent changes
      </h3>
      {history.isPending ? (
        <div role="status" aria-label="Loading history" className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : history.error ? (
        <Alert>{toUserMessage(history.error)}</Alert>
      ) : history.data.length === 0 ? (
        <p className="text-sm text-ink-subtle">No changes recorded yet.</p>
      ) : (
        <ol className="relative space-y-1 text-sm" data-testid="stock-history">
          <span className="absolute top-3 bottom-3 left-[17px] w-px bg-cream-300" aria-hidden />
          {history.data.map((t) => {
            const stock = unitById.get(t.stockUnitId);
            const { Icon, cls } = transactionIcon(t);
            return (
              <li key={t.id} className="relative flex gap-3 py-2">
                <span
                  className={cn(
                    'relative grid size-9 shrink-0 place-items-center rounded-full ring-4 ring-cream-50',
                    cls,
                  )}
                  aria-hidden
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1 rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-cream-300/60">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-bold">{describeTransaction(t, unitById)}</span>
                    {stock && (
                      <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums">
                        {t.quantityBefore === null
                          ? 'Not counted'
                          : formatAmount(t.quantityBefore, stock)}{' '}
                        <ArrowRight className="size-3" aria-hidden />
                        <span className="sr-only">→</span> {formatAmount(t.quantityAfter, stock)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-muted">
                    {nameOf(t.createdBy)} · {dateTime.format(new Date(t.createdAt))}
                    {t.expiryDateSet && ` · expiry ${t.expiryDateSet}`}
                  </div>
                  {t.note && <p className="mt-1 text-xs text-ink-muted italic">“{t.note}”</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
