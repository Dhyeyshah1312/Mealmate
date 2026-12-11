import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  Alert,
  Button,
  Field,
  SegmentedControl,
  SelectInput,
  Sheet,
  TextInput,
  useToast,
} from '@/components/ui';
import {
  formatAmount,
  parseQuantity,
  quantityError,
  round3,
  toStockUnit,
  unitLabel,
  usableUnits,
} from '@/domain/stock/units';
import type { StockData } from '@/features/stock/api';
import { toUserMessage } from '@/lib/errors';
import { confirmPurchase, type ShoppingLine } from './api';
import { useInvalidateShopping } from './hooks';

type Mode = 'link' | 'create' | 'none';

export function PurchaseSheet({
  line,
  stock,
  canManageStock,
  nameOf,
  onClose,
}: {
  line: ShoppingLine | null;
  stock: StockData;
  canManageStock: boolean;
  nameOf: (line: ShoppingLine) => string;
  onClose: () => void;
}) {
  if (!line) return null;
  return (
    <PurchaseForm
      key={line.id}
      line={line}
      stock={stock}
      canManageStock={canManageStock}
      name={nameOf(line)}
      onClose={onClose}
    />
  );
}

function PurchaseForm({
  line,
  stock,
  canManageStock,
  name,
  onClose,
}: {
  line: ShoppingLine;
  stock: StockData;
  canManageStock: boolean;
  name: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const invalidate = useInvalidateShopping();
  const activeItems = stock.items.filter((i) => !i.isArchived);
  const isCustom = line.inventoryItemId === null;
  // A custom name that matches a stock item is offered as the link target.
  const match = isCustom
    ? activeItems.find((i) => i.name.toLowerCase() === (line.customName ?? '').toLowerCase())
    : undefined;

  const [mode, setMode] = useState<Mode>(
    !isCustom ? 'link' : !canManageStock ? 'none' : match ? 'link' : 'none',
  );
  const [linkId, setLinkId] = useState(line.inventoryItemId ?? match?.id ?? '');
  const [newName, setNewName] = useState(line.customName ?? '');
  const [newCategory, setNewCategory] = useState(
    stock.categories.find((c) => c.name === 'Other Kitchen Essentials')?.id ??
      stock.categories[0]?.id ??
      '',
  );
  const [newUnit, setNewUnit] = useState(
    line.unitId ?? stock.units.find((u) => u.code === 'piece')?.id ?? stock.units[0]?.id ?? '',
  );

  const item = mode === 'link' ? stock.items.find((i) => i.id === linkId) : undefined;
  const stockUnit =
    mode === 'link'
      ? stock.units.find((u) => u.id === item?.stockUnitId)
      : mode === 'create'
        ? stock.units.find((u) => u.id === newUnit)
        : undefined;
  const units = useMemo(() => {
    if (mode === 'none') return stock.units;
    if (!stockUnit) return [];
    return usableUnits(stockUnit, item?.conversions ?? [], stock.units);
  }, [mode, stock.units, stockUnit, item]);

  const [raw, setRaw] = useState(line.quantity === null ? '' : String(line.quantity));
  const [unitId, setUnitId] = useState(line.unitId ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const unit =
    units.find((u) => u.id === unitId) ?? (mode === 'none' ? undefined : (stockUnit ?? units[0]));
  const quantity = raw.trim() === '' ? null : parseQuantity(raw);
  const updatesStock = mode !== 'none';
  const inStock =
    updatesStock && quantity !== null && unit && stockUnit
      ? toStockUnit(quantity, unit, stockUnit, item?.conversions ?? [])
      : null;
  const before = mode === 'link' ? (item?.quantity ?? null) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (updatesStock || raw.trim() !== '') {
      const err = quantityError(quantity);
      if (err) {
        setError(updatesStock ? `${err} — this is added to stock` : err);
        return;
      }
    }
    if (mode === 'link' && !item) {
      setError('Choose the stock item');
      return;
    }
    if (mode === 'create' && (newName.trim().length < 1 || newName.trim().length > 60)) {
      setError('Give the new stock item a name (up to 60 characters)');
      return;
    }
    if (updatesStock && !unit) {
      setError('Choose a unit');
      return;
    }
    if (updatesStock && inStock === null) {
      setError(
        `Can't convert ${unit ? unitLabel(unit) : 'that unit'} to ${stockUnit ? unitLabel(stockUnit) : 'the stock unit'}. Add a conversion for this item first.`,
      );
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const result = await confirmPurchase({
        lineId: line.id,
        quantity,
        unitId: quantity === null ? null : (unit?.id ?? null),
        linkItemId: isCustom && mode === 'link' ? linkId : null,
        newItem:
          isCustom && mode === 'create'
            ? { name: newName.trim(), category_id: newCategory, unit_id: newUnit }
            : null,
        updateStock: updatesStock,
      });
      await invalidate(updatesStock);
      toast.show({
        title:
          result.quantity_after !== null && stockUnit
            ? `Bought ${name}. Stock: ${formatAmount(Number(result.quantity_after), stockUnit)}`
            : `Bought ${name}`,
        tone: 'success',
      });
      onClose();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'MMPUR') {
        // Someone else bought it already: refresh, nothing was changed twice.
        toast.show({ title: toUserMessage(e), tone: 'info' });
        void invalidate(true);
        onClose();
        return;
      }
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const modeOptions = [
    { value: 'link' as const, label: 'Stock item' },
    ...(canManageStock ? [{ value: 'create' as const, label: 'New item' }] : []),
    { value: 'none' as const, label: "Don't track" },
  ];

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Bought ${name}?`}
      description={
        updatesStock
          ? 'Check the amount you actually got. It is added to the kitchen stock.'
          : 'Marks it as bought. Kitchen stock is not changed.'
      }
    >
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        {isCustom && (
          <SegmentedControl
            label="Kitchen stock"
            options={modeOptions}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setUnitId('');
              setError(undefined);
            }}
            className="w-full"
          />
        )}
        {!isCustom && !canManageStock && (
          <Alert>
            Buying a stock item updates the kitchen stock, and stock changes are turned off for
            members. Ask an admin.
          </Alert>
        )}

        {isCustom && mode === 'link' && (
          <Field label="Which stock item?">
            {(props) => (
              <SelectInput {...props} value={linkId} onChange={(e) => setLinkId(e.target.value)}>
                <option value="">Choose…</option>
                {activeItems.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        )}
        {isCustom && mode === 'create' && (
          <div className="space-y-3 rounded-2xl bg-cream-100 p-4">
            <Field label="Stock item name">
              {(props) => (
                <TextInput
                  {...props}
                  maxLength={60}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category">
                {(props) => (
                  <SelectInput
                    {...props}
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                  >
                    {stock.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SelectInput>
                )}
              </Field>
              <Field label="Stock unit">
                {(props) => (
                  <SelectInput
                    {...props}
                    value={newUnit}
                    onChange={(e) => {
                      setNewUnit(e.target.value);
                      setUnitId('');
                    }}
                  >
                    {stock.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </SelectInput>
                )}
              </Field>
            </div>
          </div>
        )}

        {mode === 'link' && item && stockUnit && (
          <p className="text-sm text-ink-muted">
            In stock now:{' '}
            <span className="font-medium text-ink">
              {item.quantity === null ? 'Not counted' : formatAmount(item.quantity, stockUnit)}
            </span>
          </p>
        )}

        <div className="flex gap-2">
          <Field
            label={updatesStock ? 'Amount bought' : 'Amount bought (optional)'}
            error={error}
            className="flex-1"
          >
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
              <SelectInput
                {...props}
                value={unit?.id ?? ''}
                onChange={(e) => setUnitId(e.target.value)}
              >
                {mode === 'none' && <option value="">—</option>}
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {unitLabel(u)}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        </div>

        {updatesStock && quantity !== null && inStock !== null && stockUnit && (
          <p
            className="flex flex-wrap items-center gap-2.5 rounded-2xl bg-ink-900 px-4 py-3 text-sm text-ink-300"
            data-testid="purchase-preview"
          >
            <span>{before === null ? 'Not counted' : formatAmount(before, stockUnit)}</span>
            <ArrowRight className="size-4 text-brand-400" aria-hidden />
            <span
              key={inStock}
              className="animate-rise rounded-full bg-lime-300 px-2.5 py-0.5 text-base font-extrabold text-ink-950 tabular-nums"
            >
              {formatAmount(round3((before ?? 0) + inStock), stockUnit)}
            </span>
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={busy}
            disabled={!isCustom && !canManageStock}
            data-testid="confirm-purchase"
          >
            {updatesStock ? 'Bought — add to stock' : 'Mark bought'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
