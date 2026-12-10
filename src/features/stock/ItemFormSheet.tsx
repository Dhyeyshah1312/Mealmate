import { useState, type FormEvent } from 'react';
import { Button, Field, SelectInput, Sheet, TextArea, TextInput, useToast } from '@/components/ui';
import { parseQuantity, unitLabel } from '@/domain/stock/units';
import { useCurrentHousehold } from '@/features/household/household-context';
import { isIsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import {
  createCustomUnit,
  createStockCategory,
  createStockItem,
  updateStockItem,
  type ItemDetailsInput,
  type StockData,
  type StockItem,
} from './api';
import { useInvalidateStock } from './hooks';

/** `item: null` = new item (optionally pre-selecting a category). */
export interface ItemFormTarget {
  item: StockItem | null;
  categoryId?: string;
}

const NEW = '__new__';

export function ItemFormSheet({
  target,
  data,
  onClose,
  onSaved,
}: {
  target: ItemFormTarget | null;
  data: StockData;
  onClose: () => void;
  onSaved?: (itemId: string) => void;
}) {
  if (!target) return null;
  return (
    <ItemForm
      key={target.item?.id ?? 'new'}
      target={target}
      data={data}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function optionalNumber(raw: string): number | null | 'invalid' {
  if (raw.trim() === '') return null;
  const n = parseQuantity(raw);
  return n === null || n > 1_000_000 ? 'invalid' : n;
}

function ItemForm({
  target,
  data,
  onClose,
  onSaved,
}: {
  target: ItemFormTarget;
  data: StockData;
  onClose: () => void;
  onSaved?: (itemId: string) => void;
}) {
  const { household } = useCurrentHousehold();
  const toast = useToast();
  const invalidate = useInvalidateStock();
  const item = target.item;
  const str = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

  const [name, setName] = useState(item?.name ?? '');
  const [categoryId, setCategoryId] = useState(
    item?.categoryId ?? target.categoryId ?? data.categories[0]?.id ?? NEW,
  );
  const [newCategory, setNewCategory] = useState('');
  const [unitId, setUnitId] = useState(
    item?.stockUnitId ?? data.units.find((u) => u.code === 'kg')?.id ?? '',
  );
  const [newUnit, setNewUnit] = useState('');
  const [min, setMin] = useState(str(item?.minThreshold));
  const [reorder, setReorder] = useState(str(item?.reorderQuantity));
  const [expiry, setExpiry] = useState(item?.expiryDate ?? '');
  const [warning, setWarning] = useState(str(item?.expiryWarningDays));
  const [locationId, setLocationId] = useState(item?.storageLocationId ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const unit = data.units.find((u) => u.id === unitId);
  const unitText = unit ? unitLabel(unit) : '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) next.name = 'Use 1–60 characters';
    if (categoryId === NEW && newCategory.trim().length < 1)
      next.category = 'Name the new category';
    if (!item && unitId === NEW && newUnit.trim().length < 1) next.unit = 'Name the new unit';
    const minN = optionalNumber(min);
    const reorderN = optionalNumber(reorder);
    if (minN === 'invalid') next.min = 'Enter a number, or leave empty';
    if (reorderN === 'invalid' || reorderN === 0)
      next.reorder = 'Enter a number above 0, or leave empty';
    if (expiry && !isIsoDate(expiry)) next.expiry = 'Enter a valid date';
    const warningN = warning.trim() === '' ? null : Number(warning);
    if (warningN !== null && !(Number.isInteger(warningN) && warningN >= 0 && warningN <= 60)) {
      next.warning = 'Use 0–60 days, or leave empty for the household default';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    setFormError(undefined);
    try {
      let catId = categoryId;
      if (catId === NEW) {
        const maxSort = Math.max(0, ...data.categories.map((c) => c.sortOrder));
        catId = await createStockCategory(household.id, newCategory.trim(), maxSort + 10);
        setCategoryId(catId);
      }
      const details: ItemDetailsInput = {
        name: trimmed,
        categoryId: catId,
        minThreshold: minN as number | null,
        reorderQuantity: reorderN as number | null,
        expiryDate: expiry || null,
        expiryWarningDays: warningN,
        storageLocationId: locationId || null,
        notes: notes.trim() || null,
      };
      let id: string;
      if (item) {
        await updateStockItem(item.id, details);
        id = item.id;
      } else {
        let uId = unitId;
        if (uId === NEW) {
          uId = await createCustomUnit(household.id, newUnit.trim());
          setUnitId(uId);
        }
        id = await createStockItem(household.id, { ...details, stockUnitId: uId });
      }
      await invalidate();
      toast.show({ title: item ? 'Saved' : `${trimmed} added — Not counted yet`, tone: 'success' });
      onSaved?.(id);
      onClose();
    } catch (e) {
      setFormError(toUserMessage(e));
      void invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? `Edit ${item.name}` : 'New stock item'}
      description={
        item ? undefined : 'New items start as Not counted. Record the amount afterwards.'
      }
    >
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        <Field label="Name" error={errors.name}>
          {(props) => (
            <TextInput
              {...props}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>

        <Field label="Category" error={errors.category}>
          {(props) => (
            <SelectInput
              {...props}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={NEW}>+ New category…</option>
            </SelectInput>
          )}
        </Field>
        {categoryId === NEW && (
          <Field label="New category name">
            {(props) => (
              <TextInput
                {...props}
                maxLength={40}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              />
            )}
          </Field>
        )}

        {item ? (
          <p className="text-sm text-ink-muted">
            Stock unit: <span className="font-medium text-ink">{unitText}</span>. Change it from the
            item's details.
          </p>
        ) : (
          <>
            <Field
              label="Stock unit"
              error={errors.unit}
              hint="Amounts are recorded in this unit. kg↔g and L↔ml convert automatically."
            >
              {(props) => (
                <SelectInput {...props} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  {data.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                  <option value={NEW}>+ Custom unit…</option>
                </SelectInput>
              )}
            </Field>
            {unitId === NEW && (
              <Field
                label="Custom unit name"
                hint="For example Bunch or Jar. Counted, not converted."
              >
                {(props) => (
                  <TextInput
                    {...props}
                    maxLength={30}
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                  />
                )}
              </Field>
            )}
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Low when at or below"
            error={errors.min}
            hint={unitText ? `In ${unitText}. Optional.` : 'Optional.'}
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="decimal"
                value={min}
                onChange={(e) => setMin(e.target.value)}
              />
            )}
          </Field>
          <Field label="Usually buy" error={errors.reorder} hint="Pre-fills shopping suggestions.">
            {(props) => (
              <TextInput
                {...props}
                inputMode="decimal"
                value={reorder}
                onChange={(e) => setReorder(e.target.value)}
              />
            )}
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Expiry date" error={errors.expiry} hint="Optional.">
            {(props) => (
              <TextInput
                {...props}
                type="date"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            )}
          </Field>
          <Field label="Warn days before" error={errors.warning} hint="Empty = household default.">
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={warning}
                onChange={(e) => setWarning(e.target.value)}
              />
            )}
          </Field>
        </div>

        <Field label="Stored in">
          {(props) => (
            <SelectInput
              {...props}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">—</option>
              {data.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>

        <Field label="Notes">
          {(props) => (
            <TextArea
              {...props}
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}
        </Field>

        {formError && <p className="text-sm font-medium text-danger-700">{formError}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {item ? 'Save' : 'Add item'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
