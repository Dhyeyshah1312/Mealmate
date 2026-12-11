import { useState } from 'react';
import { Bookmark, Trash2, X } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Field,
  SelectInput,
  Sheet,
  TextArea,
  TextInput,
  useToast,
} from '@/components/ui';
import {
  defaultStatus,
  EMPTY_LUNCH,
  isCookHoliday,
  lunchItems,
  lunchSelectionFromItems,
  SLOT_LABEL,
  STATUS_INFO,
  statusOptions,
  summariseItems,
  validateMeal,
  type LunchSelection,
  type MealSlot,
  type MealStatus,
  type PlanApproval,
  type PlanItem,
} from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import type { Catalogue } from '@/features/inventory/catalogue';
import { formatLongDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import {
  clearMealPlan,
  deleteCombination,
  saveCombination,
  saveMealPlan,
  type Combination,
  type MealPlan,
} from './api';
import {
  useCanPlan,
  useCombinations,
  useDishIndex,
  useInvalidatePlanner,
  type DishIndex,
} from './hooks';
import { FoodImage } from '@/components/media/FoodImage';
import { DinnerPicker, LunchPicker } from './MealPickers';
import { mealLabel, mealPhoto } from './media';

export interface MealTarget {
  date: IsoDate;
  slot: MealSlot;
  plan: MealPlan | null;
}

export function MealEditorSheet({
  target,
  onClose,
  catalogue,
}: {
  target: MealTarget | null;
  onClose: () => void;
  catalogue: Catalogue;
}) {
  const title = target ? `${SLOT_LABEL[target.slot]} · ${formatLongDate(target.date)}` : '';
  return (
    <Sheet open={target !== null} onClose={onClose} title={title} className="sm:max-w-2xl">
      {target && (
        <MealEditor
          key={`${target.date}-${target.slot}-${target.plan?.updated_at ?? 'new'}`}
          target={target}
          catalogue={catalogue}
          onDone={onClose}
        />
      )}
    </Sheet>
  );
}

type Conflict = 'overwrite' | 'stale' | null;

function MealEditor({
  target,
  catalogue,
  onDone,
}: {
  target: MealTarget;
  catalogue: Catalogue;
  onDone: () => void;
}) {
  const { household } = useCurrentHousehold();
  const canPlan = useCanPlan();
  const index = useDishIndex(catalogue);
  const invalidate = useInvalidatePlanner();
  const toast = useToast();
  const { date, slot, plan } = target;
  const holidays = household.cook_holiday_weekdays;

  const [status, setStatus] = useState<MealStatus>(plan?.status ?? defaultStatus(date, holidays));
  const [lunch, setLunch] = useState<LunchSelection>(() =>
    plan && slot === 'lunch' ? lunchSelectionFromItems(plan.items, index.categoryOf) : EMPTY_LUNCH,
  );
  const [dinner, setDinner] = useState<PlanItem[]>(() =>
    plan && slot === 'dinner' ? plan.items : [],
  );
  const [notes, setNotes] = useState(plan?.notes ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [conflict, setConflict] = useState<Conflict>(null);
  const [busy, setBusy] = useState<'save' | 'draft' | 'clear' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const hasDishes = STATUS_INFO[status].hasDishes;
  const items = !hasDishes ? [] : slot === 'lunch' ? lunchItems(lunch) : dinner;

  if (!canPlan) {
    return <ReadOnlyMeal plan={plan} index={index} date={date} holidays={holidays} />;
  }

  async function save(approval: PlanApproval, confirmOverwrite = false) {
    const found = validateMeal({ slot, status, approval, items }, date, holidays, index.roleOf);
    setProblems(found);
    if (found.length > 0) return;
    setBusy(approval === 'draft' ? 'draft' : 'save');
    setError(undefined);
    try {
      await saveMealPlan(household.id, {
        date,
        slot,
        status,
        items,
        notes: notes.trim() || null,
        approval,
        expectedUpdatedAt: plan?.updated_at ?? null,
        confirmOverwrite,
      });
      await invalidate();
      toast.show({
        title:
          approval === 'draft' ? `${SLOT_LABEL[slot]} saved as draft` : `${SLOT_LABEL[slot]} saved`,
        tone: 'success',
      });
      onDone();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'MMOVR') setConflict('overwrite');
      else if (code === 'MMSTL') setConflict('stale');
      else setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function clear() {
    if (!plan) return;
    setBusy('clear');
    try {
      await clearMealPlan(plan.id);
      await invalidate();
      toast.show({ title: `${SLOT_LABEL[slot]} cleared`, tone: 'success' });
      onDone();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {isCookHoliday(date, holidays) && (
        <Alert tone="info" title="Cook holiday">
          The cook is off on this day. You can still record a special meal or eating out.
        </Alert>
      )}
      {plan?.approval === 'draft' && <Badge tone="amber">Draft</Badge>}

      {hasDishes && <MealPreview slot={slot} items={items} index={index} />}

      <Field label="What's happening?" hint={STATUS_INFO[status].hint || undefined}>
        {(p) => (
          <SelectInput
            {...p}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as MealStatus);
              setProblems([]);
            }}
          >
            {statusOptions(date, holidays).map((s) => (
              <option key={s} value={s}>
                {STATUS_INFO[s].label}
              </option>
            ))}
          </SelectInput>
        )}
      </Field>

      {hasDishes && (
        <>
          {slot === 'lunch' ? (
            <LunchPicker catalogue={catalogue} index={index} value={lunch} onChange={setLunch} />
          ) : (
            <DinnerPicker catalogue={catalogue} index={index} value={dinner} onChange={setDinner} />
          )}
          <Combinations
            slot={slot}
            items={items}
            index={index}
            onApply={(combo) => {
              const usable = combo.items.filter((i) => !i.dish_id || index.dish.has(i.dish_id));
              if (slot === 'lunch') {
                const fromCombo = lunchSelectionFromItems(usable, index.categoryOf);
                setLunch(
                  fromCombo.primaryId
                    ? fromCombo
                    : { ...lunch, accompanimentIds: fromCombo.accompanimentIds },
                );
              } else {
                setDinner(usable);
              }
              setProblems([]);
            }}
          />
        </>
      )}

      <Field label="Notes (optional)">
        {(p) => (
          <TextArea
            {...p}
            rows={2}
            maxLength={500}
            value={notes}
            placeholder="e.g. Less spicy, guests coming"
            onChange={(e) => setNotes(e.target.value)}
          />
        )}
      </Field>

      {problems.length > 0 && (
        <Alert title="Can't save yet">
          <ul className="list-disc pl-4">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}

      {conflict === 'overwrite' && (
        <div className="space-y-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-700" role="alert">
          <p>Someone else has already planned this {slot}. Replace their plan with yours?</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void save('approved', true)} loading={busy === 'save'}>
              Replace it
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                void invalidate();
                onDone();
              }}
            >
              Keep theirs
            </Button>
          </div>
        </div>
      )}
      {conflict === 'stale' && (
        <div className="space-y-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-700" role="alert">
          <p>This meal was changed by someone else while you were editing.</p>
          <Button
            variant="secondary"
            onClick={() => {
              void invalidate();
              onDone();
            }}
          >
            Reload the latest version
          </Button>
        </div>
      )}

      {confirmClear ? (
        <div className="space-y-3 rounded-2xl bg-danger-50 p-4">
          <p className="text-sm text-danger-700">
            Clear this {slot}? The day will show as not planned.
          </p>
          <div className="flex gap-2">
            <Button variant="danger" loading={busy === 'clear'} onClick={() => void clear()}>
              Clear {slot}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        conflict === null && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => void save('approved')}
              loading={busy === 'save'}
              disabled={busy !== null}
            >
              Save {slot}
            </Button>
            {hasDishes && (
              <Button
                variant="secondary"
                onClick={() => void save('draft')}
                loading={busy === 'draft'}
                disabled={busy !== null}
              >
                Save as draft
              </Button>
            )}
            {plan && (
              <Button
                variant="ghost"
                className="ml-auto text-danger-700"
                disabled={busy !== null}
                icon={<Trash2 className="size-4" aria-hidden />}
                onClick={() => setConfirmClear(true)}
              >
                Clear
              </Button>
            )}
          </div>
        )
      )}
    </div>
  );
}

function ReadOnlyMeal({
  plan,
  index,
  date,
  holidays,
}: {
  plan: MealPlan | null;
  index: DishIndex;
  date: IsoDate;
  holidays: readonly number[];
}) {
  if (!plan) {
    return (
      <p className="text-sm text-ink-muted">
        {isCookHoliday(date, holidays) ? 'Cook holiday.' : 'Not planned yet.'}
      </p>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      {plan.items.length > 0 && (
        <FoodImage
          mediaKey={mealPhoto(plan.items, index)}
          label={mealLabel(plan.items, index)}
          sizes="(min-width: 640px) 600px, 100vw"
          className="mb-3 aspect-[16/9] w-full rounded-3xl"
        />
      )}
      <p className="font-medium">{STATUS_INFO[plan.status].label}</p>
      {plan.items.length > 0 && <p>{summariseItems(plan.items, index.nameOf)}</p>}
      {plan.notes && <p className="text-ink-muted">{plan.notes}</p>}
      <p className="text-xs text-ink-muted">Only admins and members can change the plan.</p>
    </div>
  );
}

function Combinations({
  slot,
  items,
  index,
  onApply,
}: {
  slot: MealSlot;
  items: PlanItem[];
  index: DishIndex;
  onApply: (combo: Combination) => void;
}) {
  const { household } = useCurrentHousehold();
  const combos = useCombinations();
  const invalidate = useInvalidatePlanner();
  const toast = useToast();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = (combos.data ?? []).filter((c) => c.slot === slot);

  async function saveCurrent() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Give the combination a name');
      return;
    }
    if (list.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setNameError('A combination with this name already exists');
      return;
    }
    setBusy(true);
    try {
      await saveCombination(household.id, trimmed, slot, items);
      await invalidate();
      toast.show({ title: `Saved “${trimmed}”`, tone: 'success' });
      setNaming(false);
      setName('');
      setNameError(undefined);
    } catch (e) {
      setNameError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteCombination(id);
      await invalidate();
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setConfirmDelete(null);
    }
  }

  return (
    <section
      aria-label="Saved combinations"
      className="space-y-3 rounded-3xl bg-peach-100 p-4 ring-1 ring-peach-200"
    >
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <Bookmark className="size-4 text-brand-600" aria-hidden /> Saved combinations
      </h3>
      {list.length === 0 ? (
        <p className="text-sm text-ink-muted">None saved for {slot} yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {list.map((c) => (
            <li
              key={c.id}
              className="inline-flex items-center rounded-full bg-white shadow-[var(--shadow-card)] ring-1 ring-peach-200"
            >
              {confirmDelete === c.id ? (
                <span className="flex items-center gap-1 px-2 text-sm">
                  Delete “{c.name}”?
                  <Button size="sm" variant="danger" onClick={() => void remove(c.id)}>
                    Delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    className="h-10 pr-1 pl-4 text-sm font-semibold hover:text-brand-700"
                    title={summariseItems(c.items, index.nameOf)}
                    aria-label={`Use ${c.name}`}
                    onClick={() => onApply(c)}
                  >
                    {c.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    className="grid size-10 place-items-center rounded-full text-ink-subtle hover:text-danger-700"
                    onClick={() => setConfirmDelete(c.id)}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {naming ? (
        <div className="flex items-start gap-2 pt-1">
          <Field label="Combination name" error={nameError} className="min-w-0 flex-1">
            {(p) => (
              <TextInput
                {...p}
                autoFocus
                maxLength={80}
                value={name}
                placeholder={summariseItems(items, index.nameOf) || 'e.g. Kobi + Roti + Rice'}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Button className="mt-7" loading={busy} onClick={() => void saveCurrent()}>
            Save
          </Button>
          <Button className="mt-7" variant="ghost" onClick={() => setNaming(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          disabled={items.length === 0}
          onClick={() => {
            setNaming(true);
            setName(
              summariseItems(items, index.nameOf).replace(' · ', ' + ').replace(/, /g, ' + '),
            );
          }}
        >
          Save this {slot} as a combination
        </Button>
      )}
    </section>
  );
}

/** Live summary of what is being planned, led by the main dish photo. */
function MealPreview({
  slot,
  items,
  index,
}: {
  slot: MealSlot;
  items: PlanItem[];
  index: DishIndex;
}) {
  if (items.length === 0) return null;
  return (
    <div
      className="flex animate-[rise_420ms_var(--ease-out-expo)_both] items-center gap-3 rounded-3xl bg-ink-900 p-2.5 pr-4 text-cream-50 shadow-[var(--shadow-lift)]"
      data-testid="meal-preview"
    >
      <FoodImage
        mediaKey={mealPhoto(items, index)}
        label={mealLabel(items, index)}
        sizes="96px"
        className="size-16 shrink-0 rounded-2xl text-[10px]"
      />
      <div className="min-w-0">
        <p className="text-[10px] font-bold tracking-[0.16em] text-lime-300 uppercase">
          Your {SLOT_LABEL[slot].toLowerCase()}
        </p>
        <p className="mt-0.5 line-clamp-2 text-sm font-semibold">
          {summariseItems(items, index.nameOf)}
        </p>
      </div>
    </div>
  );
}
