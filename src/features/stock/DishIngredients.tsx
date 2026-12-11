import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Field, SelectInput, TextInput, useToast } from '@/components/ui';
import {
  formatAmount,
  parseQuantity,
  quantityError,
  unitLabel,
  usableUnits,
} from '@/domain/stock/units';
import { useCurrentHousehold } from '@/features/household/household-context';
import { toUserMessage } from '@/lib/errors';
import type { StockData, StockItem } from './api';
import { useStock } from './hooks';
import {
  addIngredient,
  ingredientKeys,
  removeIngredient,
  updateIngredient,
  useIngredients,
  type DishIngredient,
} from './ingredients';
import { StockThumb } from './visual';

/**
 * The stock items a dish uses, with an optional quantity per serving of the dish.
 * Used only to compare planned meals with stock. Planning never deducts anything.
 */
export function DishIngredients({ dishId, canEdit }: { dishId: string; canEdit: boolean }) {
  const ingredients = useIngredients();
  const stock = useStock();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (ingredients.isPending || stock.isPending) {
    return <p className="text-sm text-ink-subtle">Loading ingredients…</p>;
  }
  if (ingredients.error || stock.error) {
    return (
      <p className="text-sm text-danger-700">{toUserMessage(ingredients.error ?? stock.error)}</p>
    );
  }
  const data = stock.data!;
  const rows = ingredients.data!.filter((r) => r.dishId === dishId);
  const itemById = new Map(data.items.map((i) => [i.id, i]));
  const unitById = new Map(data.units.map((u) => [u.id, u]));
  const linked = new Set(rows.map((r) => r.inventoryItemId));

  return (
    <section
      aria-labelledby={`ingredients-${dishId}`}
      className="mt-5 space-y-2 border-t border-cream-200 pt-4"
      data-testid="dish-ingredients"
    >
      <h3 id={`ingredients-${dishId}`} className="text-base font-bold">
        Ingredients from stock
      </h3>
      <p className="text-xs text-ink-muted">
        Used by the planner's ingredient check. Leave the quantity empty if you don't know it.
        Planning a meal never changes stock.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-subtle">No ingredients linked.</p>
      ) : (
        <ul className="divide-y divide-cream-200 text-sm">
          {rows.map((r) => {
            const item = itemById.get(r.inventoryItemId);
            const unit = r.unitId ? unitById.get(r.unitId) : undefined;
            if (editing === r.id && item) {
              return (
                <li key={r.id} className="py-2">
                  <IngredientForm
                    data={data}
                    dishId={dishId}
                    existing={r}
                    item={item}
                    onDone={() => setEditing(null)}
                  />
                </li>
              );
            }
            return (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <StockThumb name={item?.name ?? ''} className="size-10 rounded-xl" sizes="40px" />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{item?.name ?? 'Removed item'}</span>{' '}
                  <span className="text-ink-muted">
                    {r.quantity !== null && unit
                      ? formatAmount(r.quantity, unit)
                      : '· quantity not set'}
                  </span>
                  {r.notes && <span className="block text-xs text-ink-muted">{r.notes}</span>}
                </span>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      aria-label={`Edit ${item?.name ?? 'ingredient'}`}
                      className="grid size-10 place-items-center rounded-full text-ink-muted hover:bg-cream-200 hover:text-ink"
                      onClick={() => setEditing(r.id)}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </button>
                    <RemoveButton id={r.id} name={item?.name ?? 'ingredient'} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit &&
        (adding ? (
          <IngredientForm
            data={data}
            dishId={dishId}
            exclude={linked}
            onDone={() => setAdding(false)}
          />
        ) : (
          <Button
            size="sm"
            variant="secondary"
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => setAdding(true)}
          >
            Link a stock item
          </Button>
        ))}
    </section>
  );
}

function RemoveButton({ id, name }: { id: string; name: string }) {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const toast = useToast();
  return (
    <button
      type="button"
      aria-label={`Remove ${name}`}
      className="grid size-10 place-items-center rounded-full text-ink-muted hover:bg-cream-200 hover:text-ink"
      onClick={async () => {
        try {
          await removeIngredient(id);
          await queryClient.invalidateQueries({ queryKey: ingredientKeys.all(household.id) });
        } catch (e) {
          toast.show({ title: toUserMessage(e), tone: 'error' });
        }
      }}
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

function IngredientForm({
  data,
  dishId,
  existing,
  item: fixedItem,
  exclude,
  onDone,
}: {
  data: StockData;
  dishId: string;
  existing?: DishIngredient;
  item?: StockItem;
  exclude?: Set<string>;
  onDone: () => void;
}) {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const choices = data.items.filter((i) => !i.isArchived && !exclude?.has(i.id));
  const [itemId, setItemId] = useState(fixedItem?.id ?? '');
  const item = fixedItem ?? data.items.find((i) => i.id === itemId);
  const stockUnit = item ? data.units.find((u) => u.id === item.stockUnitId) : undefined;
  const units = stockUnit && item ? usableUnits(stockUnit, item.conversions, data.units) : [];
  const [raw, setRaw] = useState(
    existing?.quantity === null || !existing ? '' : String(existing.quantity),
  );
  const [unitId, setUnitId] = useState(existing?.unitId ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unit = units.find((u) => u.id === unitId) ?? stockUnit;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!item) return setError('Choose a stock item');
    let quantity: number | null = null;
    if (raw.trim() !== '') {
      quantity = parseQuantity(raw);
      const err = quantityError(quantity);
      if (err) return setError(err);
    }
    setBusy(true);
    setError(undefined);
    const input = {
      quantity,
      unitId: quantity === null ? null : (unit?.id ?? null),
      notes: notes.trim() || null,
    };
    try {
      if (existing) await updateIngredient(existing.id, input);
      else await addIngredient(household.id, dishId, item.id, input);
      await queryClient.invalidateQueries({ queryKey: ingredientKeys.all(household.id) });
      onDone();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-cream-100 p-4" noValidate>
      {!fixedItem && (
        <Field label="Stock item">
          {(props) => (
            <SelectInput
              {...props}
              value={itemId}
              onChange={(e) => {
                setItemId(e.target.value);
                setUnitId('');
              }}
            >
              <option value="">Choose…</option>
              {choices.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
      )}
      <div className="flex gap-2">
        <Field label="Quantity per meal (optional)" error={error} className="flex-1">
          {(props) => (
            <TextInput
              {...props}
              inputMode="decimal"
              placeholder="Unknown"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
          )}
        </Field>
        <Field label="Unit" className="w-28">
          {(props) => (
            <SelectInput
              {...props}
              value={unit?.id ?? ''}
              disabled={!item}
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
      <Field label="Notes (optional)">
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
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" loading={busy}>
          {existing ? 'Save' : 'Link item'}
        </Button>
      </div>
    </form>
  );
}
