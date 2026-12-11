import { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Field, Sheet, TextArea, useToast } from '@/components/ui';
import {
  hasDishes,
  itemKey,
  OUTCOME_INFO,
  OUTCOMES,
  type CookedStatus,
  type HistoryEntry,
} from '@/domain/history';
import {
  EMPTY_LUNCH,
  lunchItems,
  lunchSelectionFromItems,
  SLOT_LABEL,
  STATUS_INFO,
  summariseItems,
  type LunchSelection,
  type MealSlot,
  type PlanItem,
} from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import type { Catalogue } from '@/features/inventory/catalogue';
import type { MealPlan } from '@/features/planner/api';
import { useDishIndex } from '@/features/planner/hooks';
import { DinnerPicker, LunchPicker } from '@/features/planner/MealPickers';
import { formatLongDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { confirmCooking, deleteConfirmation } from './api';
import { useCanConfirm, useInvalidateHistory } from './hooks';
import type { ConfirmedMeal } from './useDeductionOffer';

export interface ConfirmTarget {
  date: IsoDate;
  slot: MealSlot;
  plan: MealPlan | null;
  entry: HistoryEntry | null;
  /** Open straight at the tick-list or the picker. */
  step?: 'partial' | 'changed';
}

export function ConfirmSheet({
  target,
  onClose,
  catalogue,
  onConfirmed,
}: {
  target: ConfirmTarget | null;
  onClose: () => void;
  catalogue: Catalogue | undefined;
  /** After a successful confirmation (M9: offers the optional stock deduction). */
  onConfirmed?: (meal: ConfirmedMeal) => void;
}) {
  const title = target ? `${SLOT_LABEL[target.slot]} · ${formatLongDate(target.date)}` : '';
  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      title={title}
      description="What was actually cooked? Only confirmed meals count in history and suggestions."
      className="sm:max-w-2xl"
    >
      {target && catalogue && (
        <ConfirmForm
          key={`${target.date}-${target.slot}-${target.entry?.updated_at ?? 'new'}-${target.step ?? ''}`}
          target={target}
          catalogue={catalogue}
          onDone={onClose}
          onConfirmed={onConfirmed}
        />
      )}
    </Sheet>
  );
}

type Step = 'choose' | 'partial' | 'changed';

function ConfirmForm({
  target,
  catalogue,
  onDone,
  onConfirmed,
}: {
  target: ConfirmTarget;
  catalogue: Catalogue;
  onDone: () => void;
  onConfirmed?: (meal: ConfirmedMeal) => void;
}) {
  const { household, isAdmin } = useCurrentHousehold();
  const canConfirm = useCanConfirm();
  const index = useDishIndex(catalogue);
  const invalidate = useInvalidateHistory();
  const toast = useToast();
  const { date, slot, plan, entry } = target;
  const planHasDishes = plan !== null && hasDishes(plan);
  const startFrom: PlanItem[] = entry?.items.length ? entry.items : (plan?.items ?? []);

  const [step, setStep] = useState<Step>(target.step ?? 'choose');
  const [ticked, setTicked] = useState<Set<string>>(
    () =>
      new Set(
        entry?.status === 'partially_cooked'
          ? entry.items.map(itemKey)
          : (plan?.items ?? []).map(itemKey),
      ),
  );
  const [lunch, setLunch] = useState<LunchSelection>(() =>
    slot === 'lunch' ? lunchSelectionFromItems(startFrom, index.categoryOf) : EMPTY_LUNCH,
  );
  const [dinner, setDinner] = useState<PlanItem[]>(() =>
    slot === 'dinner'
      ? startFrom.map(({ dish_id, custom_name, role }) => ({ dish_id, custom_name, role }))
      : [],
  );
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [problem, setProblem] = useState<string>();
  const [error, setError] = useState<string>();
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<CookedStatus | 'delete' | null>(null);

  async function submit(outcome: CookedStatus, items: PlanItem[] = []) {
    setBusy(outcome);
    setError(undefined);
    try {
      const saved = await confirmCooking(household.id, {
        date,
        slot,
        outcome,
        items,
        notes: notes.trim() || null,
        expectedUpdatedAt: entry?.updated_at ?? null,
        planUpdatedAt: outcome === 'menu_changed' ? null : (plan?.updated_at ?? null),
      });
      await invalidate();
      toast.show({
        title: `${SLOT_LABEL[slot]}: ${OUTCOME_INFO[outcome].label.toLowerCase()}`,
        tone: 'success',
      });
      onDone();
      onConfirmed?.({
        id: saved.id,
        date,
        slot,
        outcome,
        dishIds: (outcome === 'cooked_as_planned' ? (plan?.items ?? []) : items).flatMap((i) =>
          i.dish_id ? [i.dish_id] : [],
        ),
        alreadyDeducted: Boolean(entry?.stock_deducted_at),
      });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'MMHST' || code === 'MMSTL') {
        setStale(true);
        await invalidate();
      } else setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!entry) return;
    setBusy('delete');
    try {
      await deleteConfirmation(entry.id);
      await invalidate();
      toast.show({ title: 'Confirmation removed', tone: 'success' });
      onDone();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  function savePartial() {
    const items = (plan?.items ?? []).filter((i) => ticked.has(itemKey(i)));
    if (items.length === 0) {
      setProblem('Tick at least one dish, or choose "Didn\'t cook".');
      return;
    }
    setProblem(undefined);
    void submit('partially_cooked', items);
  }

  function saveChanged() {
    const items = slot === 'lunch' ? lunchItems(lunch) : dinner;
    if (slot === 'lunch' && !lunch.primaryId) {
      setProblem('Choose the main dish that was cooked.');
      return;
    }
    if (items.length === 0) {
      setProblem('Choose at least one dish that was cooked.');
      return;
    }
    setProblem(undefined);
    void submit('menu_changed', items);
  }

  const planned = plan
    ? plan.items.length > 0
      ? summariseItems(plan.items, index.nameOf)
      : STATUS_INFO[plan.status].label
    : 'Nothing was planned';

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-cream-100 p-3 text-sm" data-testid="confirm-planned">
        <p className="font-medium text-ink-muted">Planned</p>
        <p className="mt-0.5">
          {planned}
          {plan?.approval === 'draft' && (
            <Badge tone="amber" className="ml-2">
              Draft
            </Badge>
          )}
        </p>
      </div>

      {entry && (
        <div
          className="rounded-xl border border-cream-300 p-3 text-sm"
          data-testid="confirm-recorded"
        >
          <p className="font-medium text-ink-muted">Recorded</p>
          <p className="mt-0.5">
            <Badge tone={OUTCOME_INFO[entry.status].tone}>{OUTCOME_INFO[entry.status].label}</Badge>
            {entry.items.length > 0 && (
              <span className="ml-2">{entry.items.map((i) => i.name).join(' + ')}</span>
            )}
          </p>
        </div>
      )}

      {entry?.stock_deducted_at && (
        <Alert tone="info" title="Ingredients were already deducted from stock for this meal">
          Changing or removing this confirmation won&rsquo;t change stock again. Adjust stock by
          hand if something is wrong.
        </Alert>
      )}

      {stale && (
        <Alert tone="info" title="Someone else just confirmed or changed this meal">
          Close this and open it again to see the latest version.
        </Alert>
      )}
      {error && <Alert title={error} />}

      {!canConfirm ? (
        <p className="text-sm text-ink-muted">Only admins and members can confirm cooking.</p>
      ) : step === 'choose' ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold">{entry ? 'Correct it' : 'What happened?'}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {OUTCOMES.map((o) => {
              const needsPlan = o === 'cooked_as_planned' || o === 'partially_cooked';
              const disabled = (needsPlan && !planHasDishes) || stale || busy !== null;
              return (
                <Button
                  key={o}
                  variant={o === 'cooked_as_planned' ? 'primary' : 'secondary'}
                  disabled={disabled}
                  loading={busy === o}
                  onClick={() => {
                    if (o === 'partially_cooked') setStep('partial');
                    else if (o === 'menu_changed') setStep('changed');
                    else void submit(o);
                  }}
                >
                  {OUTCOME_INFO[o].action}
                </Button>
              );
            })}
          </div>
          {!planHasDishes && (
            <p className="text-sm text-ink-muted">
              No dishes were planned, so choose &ldquo;Menu changed&rdquo; to record what was
              cooked.
            </p>
          )}
        </div>
      ) : step === 'partial' ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Which planned dishes were cooked?</legend>
          <ul className="space-y-2">
            {(plan?.items ?? []).map((i) => {
              const k = itemKey(i);
              return (
                <li key={k}>
                  <label className="flex items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="size-5 accent-brand-600"
                      checked={ticked.has(k)}
                      onChange={(e) => {
                        const next = new Set(ticked);
                        if (e.target.checked) next.add(k);
                        else next.delete(k);
                        setTicked(next);
                      }}
                    />
                    {i.dish_id ? (index.nameOf(i.dish_id) ?? 'Unknown dish') : i.custom_name}
                    <span className="text-ink-subtle">
                      {i.role === 'primary' ? 'main' : i.role === 'accompaniment' ? 'with' : ''}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : slot === 'lunch' ? (
        <LunchPicker catalogue={catalogue} index={index} value={lunch} onChange={setLunch} />
      ) : (
        <DinnerPicker catalogue={catalogue} index={index} value={dinner} onChange={setDinner} />
      )}

      {canConfirm && step !== 'choose' && (
        <>
          <Field label="Notes (optional)">
            {(p) => (
              <TextArea
                {...p}
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}
          </Field>
          {problem && <Alert title={problem} />}
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={step === 'partial' ? savePartial : saveChanged}
              loading={busy !== null && busy !== 'delete'}
              disabled={stale}
            >
              <Check className="size-4" aria-hidden />
              {step === 'partial' ? 'Save partially cooked' : 'Save what was cooked'}
            </Button>
            <Button variant="ghost" onClick={() => setStep('choose')}>
              Back
            </Button>
          </div>
        </>
      )}

      {entry && isAdmin && step === 'choose' && (
        <div className="border-t border-cream-200 pt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void remove()}
            loading={busy === 'delete'}
          >
            <Trash2 className="size-4" aria-hidden />
            Remove confirmation
          </Button>
        </div>
      )}
    </div>
  );
}
