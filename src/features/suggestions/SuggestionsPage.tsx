import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CheckCheck, ChevronLeft, ChevronRight, RefreshCw, Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  SegmentedControl,
  SelectInput,
  TextInput,
  useToast,
} from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { dishImage, heroImage } from '@/lib/media/resolve';
import { FoodImage } from '@/components/media/FoodImage';
import { SLOT_LABEL, STATUS_INFO, summariseItems, type MealSlot } from '@/domain/meals';
import {
  fillWeek,
  fillWeekTargets,
  isSuggestion,
  newSeed,
  quickSuggestions,
  randomSuggestion,
  UNFILLED_TEXT,
  type Suggestion,
  type SuggestionResult,
} from '@/domain/suggestions';
import { useCurrentHousehold } from '@/features/household/household-context';
import type { MealPlan } from '@/features/planner/api';
import { useCanPlan, useDishIndex, useInvalidatePlanner, usePlans } from '@/features/planner/hooks';
import {
  addDays,
  formatRange,
  formatShortDate,
  localDateIn,
  startOfWeek,
  weekDates,
  weekdayOf,
  type IsoDate,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import {
  approvePlans,
  saveSuggestedPlans,
  SKIP_TEXT,
  type SuggestedPlanInput,
  type SuggestionSource,
} from './api';
import { useEngineInput } from './hooks';

type Mode = 'quick' | 'week' | 'random';

const MODE_SOURCE: Record<Mode, SuggestionSource> = {
  quick: 'quick_suggestion',
  week: 'fill_week',
  random: 'random',
};

/** Next date (from tomorrow) that is not a cook holiday. */
function nextCookingDay(today: IsoDate, holidays: readonly number[]): IsoDate {
  let d = addDays(today, 1);
  for (let i = 0; i < 7 && holidays.includes(weekdayOf(d)); i++) d = addDays(d, 1);
  return d;
}

export default function SuggestionsPage() {
  const { household } = useCurrentHousehold();
  const canPlan = useCanPlan();
  const [mode, setMode] = useState<Mode>('week');
  const [date, setDate] = useState<IsoDate | null>(null);
  const [slot, setSlot] = useState<MealSlot>('dinner');
  const [weekOffset, setWeekOffset] = useState(1);
  const [slots, setSlots] = useState<MealSlot[]>(['lunch', 'dinner']);
  const [seed, setSeed] = useState<number | null>(null);

  // The engine works on whole weeks: the chosen week (Fill) or the week of the chosen date.
  const engineToday = localDateIn(household.timezone);
  const chosenDate = date ?? nextCookingDay(engineToday, household.cook_holiday_weekdays);
  const weekStart =
    mode === 'week'
      ? addDays(startOfWeek(engineToday, household.week_starts_on), 7 * weekOffset)
      : startOfWeek(chosenDate, household.week_starts_on);
  const weekEnd = addDays(weekStart, 6);
  const { input, today, plans, catalogue, error } = useEngineInput(weekStart, weekEnd);
  const index = useDishIndex(catalogue);

  const weekPlans = useMemo(
    () => (plans ?? []).filter((p) => p.plan_date >= weekStart && p.plan_date <= weekEnd),
    [plans, weekStart, weekEnd],
  );

  const fill = useMemo(
    () =>
      fillWeekTargets(
        weekDates(weekStart),
        slots,
        weekPlans.map((p) => ({ date: p.plan_date, slot: p.slot })),
        household.cook_holiday_weekdays,
        today,
      ),
    [weekStart, slots, weekPlans, household.cook_holiday_weekdays, today],
  );

  const results = useMemo<SuggestionResult[] | null>(() => {
    if (!input || seed === null) return null;
    if (mode === 'week') return fillWeek(input, fill.targets, seed);
    const target = { date: chosenDate, slot };
    return mode === 'quick'
      ? quickSuggestions(input, target, seed, 3)
      : [randomSuggestion(input, target, seed)];
  }, [input, seed, mode, fill.targets, chosenDate, slot]);

  const reset = () => setSeed(null);

  if (!canPlan) {
    return (
      <>
        <PageHeader
          title={SECTIONS.suggestions.label}
          description={SECTIONS.suggestions.description}
        />
        <Alert tone="info" title="Only admins and members can use suggestions" />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={SECTIONS.suggestions.label}
        description={SECTIONS.suggestions.description}
        eyebrow="Fresh ideas"
        media={heroImage('hero-spices')}
      />
      <div className="space-y-4">
        <Card>
          <CardBody className="space-y-4">
            <SegmentedControl
              label="Suggestion type"
              options={[
                { value: 'week', label: 'Fill my week' },
                { value: 'quick', label: 'Quick' },
                { value: 'random', label: 'Random' },
              ]}
              value={mode}
              onChange={(m) => {
                setMode(m);
                reset();
              }}
            />
            {mode === 'week' ? (
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <p className="text-sm font-medium">Week</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label="Previous week"
                      disabled={weekOffset <= 0}
                      onClick={() => {
                        setWeekOffset(weekOffset - 1);
                        reset();
                      }}
                    >
                      <ChevronLeft className="size-4" aria-hidden />
                    </Button>
                    <span className="min-w-40 text-center text-sm" data-testid="suggest-week">
                      {formatRange(weekStart, weekEnd)}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label="Next week"
                      disabled={weekOffset >= 4}
                      onClick={() => {
                        setWeekOffset(weekOffset + 1);
                        reset();
                      }}
                    >
                      <ChevronRight className="size-4" aria-hidden />
                    </Button>
                  </div>
                </div>
                <fieldset className="flex gap-4 text-sm">
                  <legend className="sr-only">Meals to fill</legend>
                  {(['lunch', 'dinner'] as MealSlot[]).map((s) => (
                    <label key={s} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-5 accent-brand-600"
                        checked={slots.includes(s)}
                        onChange={(e) => {
                          setSlots(
                            e.target.checked
                              ? (['lunch', 'dinner'] as MealSlot[]).filter(
                                  (x) => x === s || slots.includes(x),
                                )
                              : slots.filter((x) => x !== s),
                          );
                          reset();
                        }}
                      />
                      {SLOT_LABEL[s]}
                    </label>
                  ))}
                </fieldset>
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Date" className="w-44">
                  {(p) => (
                    <TextInput
                      {...p}
                      type="date"
                      min={today}
                      value={chosenDate}
                      onChange={(e) => {
                        if (e.target.value) setDate(e.target.value);
                        reset();
                      }}
                    />
                  )}
                </Field>
                <Field label="Meal" className="w-32">
                  {(p) => (
                    <SelectInput
                      {...p}
                      value={slot}
                      onChange={(e) => {
                        setSlot(e.target.value as MealSlot);
                        reset();
                      }}
                    >
                      <option value="lunch">Lunch</option>
                      <option value="dinner">Dinner</option>
                    </SelectInput>
                  )}
                </Field>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => setSeed(newSeed())}
                disabled={!input || (mode === 'week' && slots.length === 0)}
              >
                <Sparkles className="size-4" aria-hidden />
                Suggest
              </Button>
              {seed !== null && (
                <Button variant="secondary" onClick={() => setSeed(newSeed())}>
                  <RefreshCw className="size-4" aria-hidden />
                  Regenerate
                </Button>
              )}
            </div>
            <p className="text-sm text-ink-muted">
              Suggestions never use a cook holiday, skip dishes cooked recently (confirmed meals
              only), follow your meal rules, and are saved as <strong>drafts</strong> for you to
              approve.
            </p>
            {error ? <Alert title={toUserMessage(error)} /> : null}
          </CardBody>
        </Card>

        {mode === 'week' && seed !== null && fill.skipped.length > 0 && (
          <p className="text-sm text-ink-muted" data-testid="suggest-skipped">
            Not filled:{' '}
            {fill.skipped
              .map(
                (s) =>
                  `${formatShortDate(s.date)} ${SLOT_LABEL[s.slot].toLowerCase()} (${
                    s.reason === 'cook_holiday'
                      ? 'cook holiday'
                      : s.reason === 'past'
                        ? 'past'
                        : 'already planned'
                  })`,
              )
              .join(' · ')}
          </p>
        )}

        {results && (
          <Results
            key={`${mode}-${seed}`}
            mode={mode}
            results={results}
            existing={weekPlans}
            nameOf={index.nameOf}
            onSaved={reset}
          />
        )}

        <DraftApprovals today={today} nameOf={index.nameOf} />
      </div>
    </>
  );
}

function describe(s: Suggestion, nameOf: (id: string) => string | undefined): string {
  return s.items.length ? summariseItems(s.items, nameOf) : STATUS_INFO[s.status].label;
}

function suggestionPhoto(r: Suggestion, nameOf: (id: string) => string | undefined) {
  const lead = r.items.find((i) => i.role === 'primary' || i.role === 'dinner_dish') ?? r.items[0];
  const name = lead ? (lead.dish_id ? nameOf(lead.dish_id) : lead.custom_name) : undefined;
  return name ? dishImage({ name }) : null;
}

function Results({
  mode,
  results,
  existing,
  nameOf,
  onSaved,
}: {
  mode: Mode;
  results: SuggestionResult[];
  existing: MealPlan[];
  nameOf: (id: string) => string | undefined;
  onSaved: () => void;
}) {
  const { household } = useCurrentHousehold();
  const invalidate = useInvalidatePlanner();
  const toast = useToast();
  const suggestions = results.filter(isSuggestion);
  const [included, setIncluded] = useState<Set<number>>(
    () => new Set(suggestions.map((_, i) => i)),
  );
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState<number | 'all' | null>(null);
  const [error, setError] = useState<string>();

  const single = mode !== 'week';
  const target = single ? results[0] : undefined;
  const current = target
    ? (existing.find((p) => p.plan_date === target.date && p.slot === target.slot) ?? null)
    : null;

  async function save(picked: Suggestion[], which: number | 'all') {
    setBusy(which);
    setError(undefined);
    try {
      const plans: SuggestedPlanInput[] = picked.map((s) => {
        const there = existing.find((p) => p.plan_date === s.date && p.slot === s.slot);
        return {
          date: s.date,
          slot: s.slot,
          status: s.status,
          items: s.items,
          ...(there && replace ? { replace: true, expected_updated_at: there.updated_at } : {}),
        };
      });
      const r = await saveSuggestedPlans(household.id, MODE_SOURCE[mode], plans);
      await invalidate();
      if (r.skipped.length > 0) {
        setError(
          `Not saved: ${r.skipped
            .map(
              (s) =>
                `${formatShortDate(s.date)} ${SLOT_LABEL[s.slot].toLowerCase()} (${SKIP_TEXT[s.reason]})`,
            )
            .join(', ')}`,
        );
      }
      if (r.saved.length > 0) {
        toast.show({
          title: `${r.saved.length} draft${r.saved.length === 1 ? '' : 's'} saved. Approve below or in the planner.`,
          tone: 'success',
        });
        if (r.skipped.length === 0) onSaved();
      }
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader title="Suggestions" subtitle="Nothing is saved until you choose to." />
      <CardBody className="space-y-4">
        <ul className="stagger space-y-3" data-testid="suggestions">
          {results.map((r, i) => {
            const idx = suggestions.indexOf(r as Suggestion);
            return (
              <li
                key={`${r.date}-${r.slot}-${i}`}
                className="flex flex-wrap items-center gap-3 rounded-[var(--radius-tile)] bg-cream-100/70 p-3 ring-1 ring-cream-300/60"
              >
                {!single && isSuggestion(r) && (
                  <input
                    type="checkbox"
                    className="mt-1 size-5 accent-brand-600"
                    aria-label={`Include ${SLOT_LABEL[r.slot].toLowerCase()} ${r.date}`}
                    checked={included.has(idx)}
                    onChange={(e) => {
                      const next = new Set(included);
                      if (e.target.checked) next.add(idx);
                      else next.delete(idx);
                      setIncluded(next);
                    }}
                  />
                )}
                <FoodImage
                  mediaKey={isSuggestion(r) ? suggestionPhoto(r, nameOf) : null}
                  label={SLOT_LABEL[r.slot]}
                  sizes="80px"
                  className="size-16 shrink-0 rounded-2xl text-[10px] sm:size-20"
                />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-bold">
                    {formatShortDate(r.date)} · {SLOT_LABEL[r.slot]}
                  </p>
                  {isSuggestion(r) ? (
                    <>
                      <p data-testid="suggestion-text" className="text-[15px] font-semibold">
                        {describe(r, nameOf)}
                      </p>
                      <p className="text-ink-subtle">{r.reasons.join(' · ')}</p>
                    </>
                  ) : (
                    <p className="text-ink-muted">{UNFILLED_TEXT[r.reason]}</p>
                  )}
                </div>
                {single && isSuggestion(r) && (
                  <Button
                    size="sm"
                    variant={idx === 0 ? 'primary' : 'secondary'}
                    loading={busy === idx}
                    disabled={busy !== null || (current !== null && !replace)}
                    onClick={() => void save([r], idx)}
                  >
                    Save as draft
                  </Button>
                )}
              </li>
            );
          })}
        </ul>

        {single && current && (
          <label
            className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm"
            data-testid="replace-existing"
          >
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-brand-600"
              checked={replace}
              onChange={(e) => setReplace(e.target.checked)}
            />
            <span>
              {current.approval === 'approved' ? 'An approved meal' : 'A draft'} is already planned
              here:{' '}
              <strong>
                {current.items.length
                  ? summariseItems(current.items, nameOf)
                  : STATUS_INFO[current.status].label}
              </strong>
              . Replace it with the suggestion? It becomes a draft until approved.
            </span>
          </label>
        )}

        {error && <Alert title={error} />}

        {!single && suggestions.length > 0 && (
          <Button
            onClick={() =>
              void save(
                suggestions.filter((_, i) => included.has(i)),
                'all',
              )
            }
            loading={busy === 'all'}
            disabled={included.size === 0}
          >
            Save {included.size} as draft{included.size === 1 ? '' : 's'}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}

/** Drafts from today on, waiting for someone to approve them. */
function DraftApprovals({
  today,
  nameOf,
}: {
  today: IsoDate;
  nameOf: (id: string) => string | undefined;
}) {
  const { household } = useCurrentHousehold();
  const plans = usePlans(today, addDays(today, 34));
  const invalidate = useInvalidatePlanner();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const drafts = (plans.data ?? [])
    .filter((p) => p.approval === 'draft')
    .sort((a, b) =>
      a.plan_date === b.plan_date
        ? a.slot === 'lunch'
          ? -1
          : 1
        : a.plan_date < b.plan_date
          ? -1
          : 1,
    );

  async function approve(list: MealPlan[], key: string) {
    setBusy(key);
    setError(undefined);
    try {
      const r = await approvePlans(
        household.id,
        list.map((p) => ({ id: p.id, expected_updated_at: p.updated_at })),
      );
      await invalidate();
      if (r.approved.length) {
        toast.show({ title: `${r.approved.length} approved`, tone: 'success' });
      }
      if (r.skipped.length) {
        const byId = new Map(list.map((p) => [p.id, p]));
        setError(
          `Not approved: ${r.skipped
            .map((s) => {
              const p = byId.get(s.id);
              return `${p ? `${formatShortDate(p.plan_date)} ${SLOT_LABEL[p.slot].toLowerCase()}` : 'a meal'} (${SKIP_TEXT[s.reason]})`;
            })
            .join(', ')}`,
        );
      }
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<CheckCheck className="size-5" aria-hidden />}
        title="Drafts waiting for approval"
        subtitle="Drafts don't count as the plan until approved. Edit any of them in the planner."
        action={
          <Link to="/planner" className="text-sm font-medium text-brand-700 hover:text-brand-800">
            Planner
          </Link>
        }
      />
      <CardBody className="space-y-3">
        {plans.isPending ? (
          <p className="text-sm text-ink-subtle">Loading…</p>
        ) : drafts.length === 0 ? (
          <p className="text-sm text-ink-muted" data-testid="no-drafts">
            No drafts waiting.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-cream-200" data-testid="drafts">
              {drafts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-28 shrink-0 font-medium">
                    {formatShortDate(p.plan_date)} · {SLOT_LABEL[p.slot]}
                  </span>
                  <span className="min-w-0 flex-1">
                    {p.items.length ? summariseItems(p.items, nameOf) : STATUS_INFO[p.status].label}
                    {p.source !== 'manual' && p.source !== 'duplicated' && (
                      <Badge tone="info" className="ml-2">
                        Suggested
                      </Badge>
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === p.id}
                    disabled={busy !== null}
                    onClick={() => void approve([p], p.id)}
                    aria-label={`Approve ${SLOT_LABEL[p.slot].toLowerCase()} ${p.plan_date}`}
                  >
                    Approve
                  </Button>
                </li>
              ))}
            </ul>
            {drafts.length > 1 && (
              <Button
                onClick={() => void approve(drafts, 'all')}
                loading={busy === 'all'}
                disabled={busy !== null}
              >
                Approve all {drafts.length}
              </Button>
            )}
          </>
        )}
        {error && <Alert title={error} />}
      </CardBody>
    </Card>
  );
}
