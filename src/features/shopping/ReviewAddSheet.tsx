import { useState, type ReactNode } from 'react';
import { Button, EmptyState, SelectInput, Sheet, TextInput, useToast } from '@/components/ui';
import { parseQuantity, quantityError, unitLabel, type Unit } from '@/domain/stock/units';
import type { IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { CheckCheck } from 'lucide-react';
import { addShoppingItems, type LineSource, type ShoppingList } from './api';
import { useInvalidateShopping } from './hooks';
import { StockThumb } from '@/features/stock/visual';

export interface ReviewRow {
  itemId: string;
  name: string;
  /** Pre-filled quantity in `unit`; null = left empty for the person to decide. */
  quantity: number | null;
  unit: Unit;
  preselect: boolean;
  detail?: ReactNode;
}

/**
 * Review before adding: every suggested line can be ticked off and its quantity edited.
 * Nothing is added until the person confirms; nothing is ever bought automatically.
 */
export function ReviewAddSheet({
  open,
  title,
  description,
  rows,
  lists,
  source,
  range,
  emptyText,
  intro,
  selectionKey,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  rows: ReviewRow[];
  lists: ShoppingList[];
  source: LineSource;
  range?: { from: IsoDate; to: IsoDate };
  emptyText: string;
  intro?: ReactNode;
  /** Changing it starts a fresh selection (e.g. when the compared meals change). */
  selectionKey?: string;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <Sheet open onClose={onClose} title={title} description={description}>
      {intro}
      <Review
        key={selectionKey}
        rows={rows}
        lists={lists}
        source={source}
        range={range}
        emptyText={emptyText}
        onClose={onClose}
      />
    </Sheet>
  );
}

function Review({
  rows,
  lists,
  source,
  range,
  emptyText,
  onClose,
}: {
  rows: ReviewRow[];
  lists: ShoppingList[];
  source: LineSource;
  range?: { from: IsoDate; to: IsoDate };
  emptyText: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const invalidate = useInvalidateShopping();
  const openLists = lists.filter((l) => !l.archivedAt);
  const [listId, setListId] = useState(
    openLists.find((l) => l.isDefault)?.id ?? openLists[0]?.id ?? '',
  );
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.preselect).map((r) => r.itemId)),
  );
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.itemId, r.quantity === null ? '' : String(r.quantity)])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();

  function toggle(id: string, on: boolean) {
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function submit() {
    const chosen = rows.filter((r) => selected.has(r.itemId));
    const nextErrors: Record<string, string> = {};
    const lines = chosen.map((r) => {
      const raw = amounts[r.itemId]?.trim() ?? '';
      if (raw === '') return { inventory_item_id: r.itemId };
      const q = parseQuantity(raw);
      const err = quantityError(q);
      if (err) nextErrors[r.itemId] = err;
      return { inventory_item_id: r.itemId, quantity: q, unit_id: r.unit.id };
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || lines.length === 0) return;
    setBusy(true);
    setFormError(undefined);
    try {
      const result = await addShoppingItems(listId, lines, source, range);
      await invalidate();
      const skipped = result.skipped.length;
      toast.show({
        title: `Added ${result.added.length} to the shopping list`,
        description: skipped > 0 ? `${skipped} already on the list (not duplicated).` : undefined,
        tone: 'success',
      });
      onClose();
    } catch (e) {
      setFormError(toUserMessage(e));
      void invalidate(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {rows.length === 0 ? (
        <EmptyState icon={<CheckCheck className="size-6" aria-hidden />} title={emptyText} />
      ) : (
        <div className="space-y-4 pb-2">
          {openLists.length > 1 && (
            <label className="block text-sm">
              <span className="font-medium">Add to</span>
              <SelectInput
                className="mt-1"
                value={listId}
                onChange={(e) => setListId(e.target.value)}
              >
                {openLists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </SelectInput>
            </label>
          )}
          <ul className="space-y-2" data-testid="review-rows">
            {rows.map((r) => {
              const on = selected.has(r.itemId);
              return (
                <li
                  key={r.itemId}
                  className={`flex flex-wrap items-center gap-3 rounded-2xl p-2.5 ring-1 transition-colors duration-200 ${
                    on ? 'bg-white ring-ink-900/10' : 'bg-cream-100 ring-transparent'
                  }`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-ink-900"
                      checked={on}
                      onChange={(e) => toggle(r.itemId, e.target.checked)}
                    />
                    <StockThumb name={r.name} className="size-11 rounded-xl" sizes="44px" />
                    <span className="min-w-0">
                      <span className="font-bold">{r.name}</span>
                      {r.detail && <span className="block text-xs text-ink-muted">{r.detail}</span>}
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <TextInput
                      aria-label={`Quantity of ${r.name}`}
                      inputMode="decimal"
                      placeholder="Qty"
                      className="h-11 w-20"
                      disabled={!on}
                      aria-invalid={errors[r.itemId] ? true : undefined}
                      value={amounts[r.itemId] ?? ''}
                      onChange={(e) => setAmounts((a) => ({ ...a, [r.itemId]: e.target.value }))}
                    />
                    <span className="w-16 text-sm text-ink-muted">{unitLabel(r.unit)}</span>
                  </div>
                  {errors[r.itemId] && (
                    <p className="w-full text-xs font-medium text-danger-700">{errors[r.itemId]}</p>
                  )}
                </li>
              );
            })}
          </ul>
          {formError && <p className="text-sm font-medium text-danger-700">{formError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              loading={busy}
              disabled={selected.size === 0 || !listId}
              onClick={() => void submit()}
            >
              Add {selected.size} to list
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
