import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PackageMinus } from 'lucide-react';
import { Alert, Badge, Button, Sheet, useToast } from '@/components/ui';
import { isCounted } from '@/domain/history';
import { SLOT_LABEL, type MealSlot } from '@/domain/meals';
import {
  buildDeductionLines,
  deductionLineError,
  dishesWithoutLinks,
  FLAG_TEXT,
  type DeductionLine,
  type DeductionPayloadLine,
} from '@/domain/stock/deduction';
import { formatAmount, parseQuantity, usableUnits, unitLabel } from '@/domain/stock/units';
import { useCurrentHousehold } from '@/features/household/household-context';
import type { StockData } from '@/features/stock/api';
import { useInvalidateStock, useStock, useStockIndex } from '@/features/stock/hooks';
import { useIngredients, type DishIngredient } from '@/features/stock/ingredients';
import { formatLongDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { deductCookingIngredients, fetchHistoryEntry, historyKeys } from './api';
import { useInvalidateHistory } from './hooks';
import type { HistoryEntry } from '@/domain/history';

export interface DeductTarget {
  historyId: string;
  date: IsoDate;
  slot: MealSlot;
}

/**
 * "Deduct ingredients from stock?" — offered after a meal is confirmed as cooked (M9).
 * Lists only the stock items linked to dishes the confirmation records as cooked. Nothing
 * changes until the person presses Deduct; Skip closes without writing anything.
 */
export function DeductSheet({
  target,
  onClose,
}: {
  target: DeductTarget | null;
  onClose: () => void;
}) {
  const title = target ? `${SLOT_LABEL[target.slot]} · ${formatLongDate(target.date)}` : '';
  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      title="Deduct ingredients from stock?"
      description={
        target
          ? `${title}. Only dishes recorded as cooked are listed. Nothing changes until you press Deduct.`
          : undefined
      }
      className="sm:max-w-2xl"
    >
      {target && <DeductLoader target={target} onDone={onClose} />}
    </Sheet>
  );
}

function DeductLoader({ target, onDone }: { target: DeductTarget; onDone: () => void }) {
  const { household } = useCurrentHousehold();
  const entry = useQuery({
    queryKey: historyKeys.entry(household.id, target.historyId),
    queryFn: () => fetchHistoryEntry(target.historyId),
  });
  const stock = useStock();
  const ingredients = useIngredients();

  if (entry.isPending || stock.isPending || ingredients.isPending) {
    return <p className="text-sm text-ink-subtle">Loading…</p>;
  }
  if (entry.isError || stock.isError || ingredients.isError) {
    return <Alert title={toUserMessage(entry.error ?? stock.error ?? ingredients.error)} />;
  }
  if (!entry.data) {
    return (
      <div className="space-y-4">
        <Alert tone="info" title="This confirmation no longer exists" />
        <Button variant="secondary" onClick={onDone}>
          Close
        </Button>
      </div>
    );
  }
  return (
    <DeductForm
      key={`${entry.data.id}-${entry.data.updated_at}`}
      entry={entry.data}
      stock={stock.data}
      ingredients={ingredients.data}
      onDone={onDone}
    />
  );
}

interface LineState {
  checked: boolean;
  quantityText: string;
  unitId: string;
}

function DeductForm({
  entry,
  stock,
  ingredients,
  onDone,
}: {
  entry: HistoryEntry;
  stock: StockData;
  ingredients: DishIngredient[];
  onDone: () => void;
}) {
  const index = useStockIndex(stock);
  const invalidateStock = useInvalidateStock();
  const invalidateHistory = useInvalidateHistory();
  const toast = useToast();

  const cooked = useMemo(
    () =>
      entry.items
        .filter((i): i is typeof i & { dish_id: string } => i.dish_id !== null)
        .map((i) => ({ id: i.dish_id, name: i.name })),
    [entry.items],
  );
  const lines = useMemo(
    () =>
      buildDeductionLines({
        cookedDishes: cooked,
        requirements: ingredients,
        items: index.item,
        units: index.unit,
      }),
    [cooked, ingredients, index],
  );
  const unlinked = useMemo(
    () =>
      dishesWithoutLinks(
        entry.items.map((i) => ({ dishId: i.dish_id, name: i.name })),
        ingredients,
      ),
    [entry.items, ingredients],
  );

  const [state, setState] = useState<Record<string, LineState>>(() =>
    Object.fromEntries(
      lines.map((l) => [
        l.itemId,
        {
          checked: l.checked,
          quantityText: l.quantity === null ? '' : String(l.quantity),
          unitId: l.unitId,
        },
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [closedReason, setClosedReason] = useState<'deducted' | 'stale' | null>(
    entry.stock_deducted_at ? 'deducted' : null,
  );

  const errorOf = (line: DeductionLine): string | undefined => {
    const s = state[line.itemId]!;
    const item = index.item.get(line.itemId)!;
    const stockUnit = index.unit.get(item.stockUnitId)!;
    return deductionLineError(
      parseQuantity(s.quantityText),
      index.unit.get(s.unitId),
      item,
      stockUnit,
    );
  };
  const ticked = lines.filter((l) => state[l.itemId]?.checked);
  const invalid = ticked.some((l) => errorOf(l) !== undefined);

  const update = (itemId: string, patch: Partial<LineState>) =>
    setState((s) => ({ ...s, [itemId]: { ...s[itemId]!, ...patch } }));

  async function deduct() {
    if (ticked.length === 0 || invalid) return;
    const payload: DeductionPayloadLine[] = ticked.map((l) => ({
      inventory_item_id: l.itemId,
      quantity: parseQuantity(state[l.itemId]!.quantityText)!,
      unit_id: state[l.itemId]!.unitId,
    }));
    setBusy(true);
    setError(undefined);
    try {
      const r = await deductCookingIngredients(entry.id, payload, entry.updated_at);
      await Promise.all([invalidateStock(), invalidateHistory()]);
      toast.show({
        title: `Deducted ${r.transactions} ${r.transactions === 1 ? 'ingredient' : 'ingredients'} from stock`,
        tone: 'success',
      });
      onDone();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'MMDED') {
        setClosedReason('deducted');
        await Promise.all([invalidateStock(), invalidateHistory()]);
      } else if (code === 'MMSTL') {
        setClosedReason('stale');
        await invalidateHistory();
      } else {
        setError(toUserMessage(e));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!isCounted(entry)) {
    return (
      <div className="space-y-4">
        <Alert
          tone="info"
          title="Nothing was cooked for this meal, so there is nothing to deduct."
        />
        <Button variant="secondary" onClick={onDone}>
          Close
        </Button>
      </div>
    );
  }

  if (closedReason) {
    return (
      <div className="space-y-4" data-testid="deduct-closed">
        <Alert
          tone="info"
          title={
            closedReason === 'deducted'
              ? 'Ingredients for this meal were already deducted from stock'
              : 'This meal’s confirmation was changed by someone else'
          }
        >
          {closedReason === 'deducted'
            ? 'Nothing more was deducted. Adjust stock by hand if something is wrong.'
            : 'Nothing was deducted. Close this and try again from History.'}
        </Alert>
        <Button variant="secondary" onClick={onDone}>
          Close
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {lines.length === 0 ? (
        <Alert tone="info" title="None of the cooked dishes have stock items linked">
          Link ingredients to dishes on the Dishes page to deduct them next time.
        </Alert>
      ) : (
        <ul className="divide-y divide-cream-200" data-testid="deduct-lines">
          {lines.map((line) => {
            const s = state[line.itemId]!;
            const item = index.item.get(line.itemId)!;
            const stockUnit = index.unit.get(item.stockUnitId)!;
            const blocked = line.flag === 'not_counted' || line.flag === 'archived';
            const units = usableUnits(stockUnit, item.conversions, stock.units);
            // Keep a configured unit that has no conversion selectable, so it is visible.
            const options = units.some((u) => u.id === s.unitId)
              ? units
              : [...units, ...stock.units.filter((u) => u.id === s.unitId)];
            const lineError = s.checked ? errorOf(line) : undefined;
            const errorId = `deduct-${line.itemId}-error`;
            return (
              <li
                key={line.itemId}
                className="space-y-2 py-3 first:pt-0 last:pb-0"
                data-testid={`deduct-line-${line.itemName}`}
              >
                <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                  <label className="flex min-w-0 flex-1 items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 accent-brand-600"
                      checked={s.checked}
                      disabled={blocked || busy}
                      onChange={(e) => update(line.itemId, { checked: e.target.checked })}
                    />
                    <span className="min-w-0">
                      <span className="font-medium">{line.itemName}</span>
                      <span className="block text-ink-muted">
                        For {line.dishNames.join(', ')} · In stock:{' '}
                        {item.quantity === null
                          ? 'not counted'
                          : formatAmount(item.quantity, stockUnit)}
                      </span>
                    </span>
                  </label>
                  {line.flag === 'unknown_quantity' && <Badge tone="amber">Quantity not set</Badge>}
                  {line.flag === 'no_conversion' && <Badge tone="amber">Check unit</Badge>}
                  {line.flag === 'not_counted' && <Badge tone="neutral">Not counted</Badge>}
                  {line.flag === 'archived' && <Badge tone="neutral">Archived</Badge>}
                </div>
                {!blocked && (
                  <div className="flex flex-wrap items-center gap-2 pl-8">
                    <input
                      type="text"
                      inputMode="decimal"
                      className="w-28 rounded-lg border border-cream-300 bg-white px-3 py-2 text-sm"
                      aria-label={`Quantity of ${line.itemName}`}
                      aria-invalid={lineError ? true : undefined}
                      aria-describedby={lineError ? errorId : undefined}
                      placeholder={line.quantity === null ? 'Amount' : undefined}
                      value={s.quantityText}
                      disabled={busy}
                      onChange={(e) =>
                        update(line.itemId, {
                          quantityText: e.target.value,
                          // Typing an amount for an unticked line means "deduct this".
                          checked: s.checked || e.target.value.trim() !== '',
                        })
                      }
                    />
                    <select
                      className="rounded-lg border border-cream-300 bg-white px-3 py-2 text-sm"
                      aria-label={`Unit of ${line.itemName}`}
                      value={s.unitId}
                      disabled={busy}
                      onChange={(e) => update(line.itemId, { unitId: e.target.value })}
                    >
                      {options.map((u) => (
                        <option key={u.id} value={u.id}>
                          {unitLabel(u)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {line.flag !== 'ok' && (
                  <p className="pl-8 text-xs text-ink-muted">{FLAG_TEXT[line.flag]}</p>
                )}
                {lineError && (
                  <p id={errorId} className="pl-8 text-xs font-medium text-danger-700">
                    {lineError}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {unlinked.length > 0 && (
        <p className="text-sm text-ink-muted" data-testid="deduct-unlinked">
          No stock items linked: {unlinked.join(', ')}.
        </p>
      )}

      {error && <Alert title={error} />}

      <div className="flex flex-wrap gap-2 border-t border-cream-200 pt-4">
        {lines.length > 0 && (
          <Button
            onClick={() => void deduct()}
            loading={busy}
            disabled={ticked.length === 0 || invalid}
          >
            <PackageMinus className="size-4" aria-hidden />
            {ticked.length === 0
              ? 'Deduct'
              : `Deduct ${ticked.length} ${ticked.length === 1 ? 'item' : 'items'}`}
          </Button>
        )}
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          {lines.length > 0 ? 'Skip' : 'Close'}
        </Button>
      </div>
    </div>
  );
}
