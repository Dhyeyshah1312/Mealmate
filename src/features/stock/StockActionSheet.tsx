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
import { isIsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { recordStockTransaction, type StockData, type StockItem, type StockOperation } from './api';
import { useInvalidateStock } from './hooks';

export interface StockActionTarget {
  item: StockItem;
  type: StockOperation;
}

const OPERATION_INFO: Record<StockOperation, { label: string; verb: string; hint: string }> = {
  add: { label: 'Add', verb: 'Add', hint: 'Bought or received more.' },
  consume: { label: 'Consume', verb: 'Use', hint: 'Used in cooking or otherwise used up.' },
  adjust: {
    label: 'Adjust',
    verb: 'Set',
    hint: 'Set the amount you actually have right now (after counting).',
  },
};

const OPERATION_OPTIONS = (['add', 'consume', 'adjust'] as const).map((value) => ({
  value,
  label: OPERATION_INFO[value].label,
}));

/** Rendered with `key` per target so each opening starts from a clean form. */
export function StockActionSheet({
  target,
  data,
  onClose,
}: {
  target: StockActionTarget | null;
  data: StockData;
  onClose: () => void;
}) {
  if (!target) return null;
  return <ActionForm key={target.item.id} initial={target} data={data} onClose={onClose} />;
}

function ActionForm({
  initial,
  data,
  onClose,
}: {
  initial: StockActionTarget;
  data: StockData;
  onClose: () => void;
}) {
  const toast = useToast();
  const invalidate = useInvalidateStock();
  // The latest version of the item (it may change on another phone while this is open).
  const item = data.items.find((i) => i.id === initial.item.id) ?? initial.item;
  const stockUnit = data.units.find((u) => u.id === item.stockUnitId);
  const units = useMemo(
    () => (stockUnit ? usableUnits(stockUnit, item.conversions, data.units) : []),
    [stockUnit, item.conversions, data.units],
  );

  const [type, setType] = useState<StockOperation>(
    initial.type === 'consume' && item.quantity === null ? 'adjust' : initial.type,
  );
  const [raw, setRaw] = useState('');
  const [unitId, setUnitId] = useState(item.stockUnitId);
  const [note, setNote] = useState('');
  const [expiry, setExpiry] = useState('');
  const [error, setError] = useState<string>();
  const [serverNegative, setServerNegative] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!stockUnit) return null;
  const unit = units.find((u) => u.id === unitId) ?? stockUnit;
  const quantity = parseQuantity(raw);
  const inStock =
    quantity === null ? null : toStockUnit(quantity, unit, stockUnit, item.conversions);
  const before = item.quantity;
  const after =
    inStock === null
      ? null
      : type === 'add'
        ? round3((before ?? 0) + inStock)
        : type === 'consume'
          ? before === null
            ? null
            : round3(before - inStock)
          : inStock;
  const notCountedConsume = type === 'consume' && before === null;
  const wouldGoNegative = type === 'consume' && after !== null && after < 0;
  const tooSmall = quantity !== null && quantity > 0 && inStock === 0 && type !== 'adjust';

  function switchToAdjust() {
    setType('adjust');
    setRaw('');
    setUnitId(item.stockUnitId);
    setError(undefined);
    setServerNegative(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const qErr = quantityError(quantity, { allowZero: type === 'adjust' });
    if (qErr) {
      setError(qErr);
      return;
    }
    if (expiry && !isIsoDate(expiry)) {
      setError('Enter a valid expiry date');
      return;
    }
    setError(undefined);
    setServerNegative(undefined);
    setBusy(true);
    try {
      const result = await recordStockTransaction({
        itemId: item.id,
        type,
        quantity: quantity!,
        unitId: unit.id,
        note: note.trim() || null,
        expiryDate: type === 'add' && expiry ? expiry : null,
      });
      await invalidate();
      toast.show({
        title: `${item.name}: ${formatAmount(result.quantity_after, stockUnit!)}`,
        tone: 'success',
      });
      onClose();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'MMNEG') setServerNegative(toUserMessage(e));
      else setError(toUserMessage(e));
      // Someone else may have changed it; show the latest amount.
      void invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={item.name} description={OPERATION_INFO[type].hint}>
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        <SegmentedControl
          label="Stock change"
          options={OPERATION_OPTIONS}
          value={type}
          onChange={(t) => {
            setType(t);
            setError(undefined);
            setServerNegative(undefined);
          }}
          className="w-full"
        />

        <p className="text-sm text-ink-muted" data-testid="current-amount">
          Recorded now:{' '}
          <span className="font-medium text-ink">
            {before === null ? 'Not counted' : formatAmount(before, stockUnit)}
          </span>
        </p>

        {notCountedConsume ? (
          <Alert tone="info" title="This item hasn't been counted yet">
            <p>Record how much you have with Adjust first.</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={switchToAdjust}>
              Adjust instead
            </Button>
          </Alert>
        ) : (
          <>
            <div className="flex gap-2">
              <Field
                label={type === 'adjust' ? 'Amount you have' : 'Quantity'}
                error={error}
                className="flex-1"
              >
                {(props) => (
                  <TextInput
                    {...props}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={type === 'adjust' && before !== null ? String(before) : 'e.g. 1.5'}
                    value={raw}
                    onChange={(e) => setRaw(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Unit" className="w-36">
                {(props) => (
                  <SelectInput
                    {...props}
                    value={unit.id}
                    onChange={(e) => setUnitId(e.target.value)}
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {unitLabel(u)}
                      </option>
                    ))}
                  </SelectInput>
                )}
              </Field>
            </div>
            {units.length === 1 && stockUnit.dimension === 'count' && (
              <p className="text-xs text-ink-muted">
                To enter other units (for example packets), add a conversion in the item's details.
              </p>
            )}

            {quantity !== null && after !== null && !wouldGoNegative && (
              <p
                className="flex flex-wrap items-center gap-2.5 rounded-2xl bg-ink-900 px-4 py-3 text-sm text-ink-300"
                data-testid="stock-preview"
              >
                <span>{before === null ? 'Not counted' : formatAmount(before, stockUnit)}</span>
                <ArrowRight className="size-4 text-brand-400" aria-hidden />
                <span
                  key={after}
                  className="animate-rise rounded-full bg-lime-300 px-2.5 py-0.5 text-base font-extrabold text-ink-950 tabular-nums"
                >
                  {formatAmount(after, stockUnit)}
                </span>
                {unit.id !== stockUnit.id && inStock !== null && (
                  <span className="text-ink-300">
                    ({formatAmount(quantity, unit)} = {formatAmount(inStock, stockUnit)})
                  </span>
                )}
              </p>
            )}
            {tooSmall && (
              <p className="text-xs text-danger-700">
                That amount is too small to record in {unitLabel(stockUnit)}.
              </p>
            )}

            {(wouldGoNegative || serverNegative) && (
              <Alert title="That's more than is recorded">
                <p>
                  {serverNegative ??
                    `Only ${formatAmount(before!, stockUnit)} recorded. Adjust the stock if the real amount is different.`}
                </p>
                <Button size="sm" variant="secondary" className="mt-2" onClick={switchToAdjust}>
                  Adjust stock
                </Button>
              </Alert>
            )}

            {type === 'add' && (
              <Field label="Expiry date (optional)" hint="Sets the item's expiry date.">
                {(props) => (
                  <TextInput
                    {...props}
                    type="date"
                    value={expiry}
                    onChange={(e) => setExpiry(e.target.value)}
                  />
                )}
              </Field>
            )}

            <Field label="Note (optional)">
              {(props) => (
                <TextInput
                  {...props}
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              )}
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={wouldGoNegative || tooSmall}>
                {type === 'adjust' ? 'Save amount' : OPERATION_INFO[type].label}
              </Button>
            </div>
          </>
        )}
      </form>
    </Sheet>
  );
}
