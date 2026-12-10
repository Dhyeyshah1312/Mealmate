import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCheck, ChevronLeft, ChevronRight, ClipboardList, Copy, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, Badge, Button, Card, Spinner, useToast } from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import {
  isCookHoliday,
  SLOT_LABEL,
  STATUS_INFO,
  summariseItems,
  type MealSlot,
} from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import { useCatalogue } from '@/features/inventory/hooks';
import { IngredientCheckSheet } from '@/features/stock/IngredientCheckSheet';
import { approvePlans, SKIP_TEXT } from '@/features/suggestions/api';
import { cn } from '@/lib/cn';
import {
  addDays,
  formatLongDate,
  formatRange,
  formatShortDate,
  isIsoDate,
  localDateIn,
  startOfWeek,
  weekDates,
  type IsoDate,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import type { MealPlan } from './api';
import { CopySheet, type CopyRequest } from './CopySheet';
import { useCanPlan, useDishIndex, useInvalidatePlanner, usePlans, type DishIndex } from './hooks';
import { MealEditorSheet, type MealTarget } from './MealEditorSheet';

const SLOTS: MealSlot[] = ['lunch', 'dinner'];

export default function PlannerPage() {
  const { household } = useCurrentHousehold();
  const today = localDateIn(household.timezone);
  const thisWeek = startOfWeek(today, household.week_starts_on);
  // Opened from the Calendar as /planner?date=YYYY-MM-DD: start on the week containing that date.
  const [params] = useSearchParams();
  const requested = params.get('date');
  const [weekStart, setWeekStart] = useState<IsoDate>(() =>
    requested && isIsoDate(requested) ? startOfWeek(requested, household.week_starts_on) : thisWeek,
  );
  const weekEnd = addDays(weekStart, 6);
  const plans = usePlans(weekStart, weekEnd);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  const canPlan = useCanPlan();
  const [editing, setEditing] = useState<MealTarget | null>(null);
  const [copying, setCopying] = useState<CopyRequest | null>(null);
  const [checkingIngredients, setCheckingIngredients] = useState(false);
  const [approving, setApproving] = useState(false);
  const invalidate = useInvalidatePlanner();
  const toast = useToast();
  const drafts = (plans.data ?? []).filter((p) => p.approval === 'draft');

  /** Explicit approval of this week's drafts (e.g. saved from Smart Suggestions). */
  async function approveWeek() {
    setApproving(true);
    try {
      const r = await approvePlans(
        household.id,
        drafts.map((p) => ({ id: p.id, expected_updated_at: p.updated_at })),
      );
      await invalidate();
      const reasons = [...new Set(r.skipped.map((x) => SKIP_TEXT[x.reason]))];
      toast.show({
        title: `${r.approved.length} approved${
          r.skipped.length ? `, ${r.skipped.length} not approved (${reasons.join(', ')})` : ''
        }`,
        tone: r.skipped.length ? 'error' : 'success',
      });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setApproving(false);
    }
  }

  const byKey = useMemo(() => {
    const map = new Map<string, MealPlan>();
    for (const p of plans.data ?? []) map.set(`${p.plan_date}/${p.slot}`, p);
    return map;
  }, [plans.data]);

  const section = SECTIONS.planner;
  const loading = plans.isPending || catalogue.isPending;
  const failure = plans.error ?? catalogue.error;

  return (
    <>
      <PageHeader title={section.label} description={section.description} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            aria-label="Previous week"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Next week"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        <h2 className="text-base font-semibold" aria-live="polite" data-testid="week-range">
          {formatRange(weekStart, weekEnd)}
        </h2>
        {weekStart !== thisWeek && (
          <Button variant="ghost" size="sm" onClick={() => setWeekStart(thisWeek)}>
            This week
          </Button>
        )}
        {canPlan && (
          // Own row on phones, right-aligned on wider screens.
          <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto sm:justify-end">
            <Button
              variant="secondary"
              size="sm"
              icon={<Copy className="size-4" aria-hidden />}
              onClick={() => setCopying({ mode: 'week', from: weekStart })}
            >
              Copy week
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<ClipboardList className="size-4" aria-hidden />}
              onClick={() => setCheckingIngredients(true)}
            >
              Ingredients
            </Button>
            {drafts.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                icon={<CheckCheck className="size-4" aria-hidden />}
                loading={approving}
                onClick={() => void approveWeek()}
              >
                Approve {drafts.length} draft{drafts.length === 1 ? '' : 's'}
              </Button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <Spinner label="Loading the week" />
      ) : failure ? (
        <Alert title="Couldn't load the plan">{toUserMessage(failure)}</Alert>
      ) : (
        <ol className="space-y-3">
          {weekDates(weekStart).map((date) => (
            <DayCard
              key={date}
              date={date}
              isToday={date === today}
              holiday={isCookHoliday(date, household.cook_holiday_weekdays)}
              plans={byKey}
              index={index}
              canPlan={canPlan}
              onOpen={(slot) =>
                setEditing({ date, slot, plan: byKey.get(`${date}/${slot}`) ?? null })
              }
              onCopy={() => setCopying({ mode: 'day', from: date })}
            />
          ))}
        </ol>
      )}

      {catalogue.data && (
        <MealEditorSheet
          target={editing}
          onClose={() => setEditing(null)}
          catalogue={catalogue.data}
        />
      )}
      <CopySheet request={copying} onClose={() => setCopying(null)} />
      <IngredientCheckSheet
        open={checkingIngredients}
        // This week: only the days still ahead. Other weeks: the whole week.
        from={today > weekStart && today <= weekEnd ? today : weekStart}
        to={weekEnd}
        plans={plans.data ?? []}
        dishName={index.nameOf}
        onClose={() => setCheckingIngredients(false)}
      />
    </>
  );
}

function DayCard({
  date,
  isToday,
  holiday,
  plans,
  index,
  canPlan,
  onOpen,
  onCopy,
}: {
  date: IsoDate;
  isToday: boolean;
  holiday: boolean;
  plans: Map<string, MealPlan>;
  index: DishIndex;
  canPlan: boolean;
  onOpen: (slot: MealSlot) => void;
  onCopy: () => void;
}) {
  const hasAny = SLOTS.some((s) => plans.has(`${date}/${s}`));
  return (
    <li>
      <Card
        data-testid={`day-${date}`}
        className={cn(holiday && 'bg-plum-50/60', isToday && 'ring-2 ring-sage-300')}
      >
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3 sm:px-5">
          <h3 className="font-semibold" aria-label={formatLongDate(date)}>
            {formatShortDate(date)}
          </h3>
          {isToday && <Badge tone="sage">Today</Badge>}
          {holiday && <Badge tone="plum">Cook Holiday</Badge>}
          {canPlan && hasAny && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              aria-label={`Copy ${formatLongDate(date)}`}
              icon={<Copy className="size-4" aria-hidden />}
              onClick={onCopy}
            >
              <span className="hidden sm:inline">Copy day</span>
            </Button>
          )}
        </div>
        <div className="grid gap-2 p-3 sm:grid-cols-2 sm:px-4">
          {SLOTS.map((slot) => (
            <SlotButton
              key={slot}
              slot={slot}
              date={date}
              plan={plans.get(`${date}/${slot}`) ?? null}
              holiday={holiday}
              index={index}
              onClick={() => onOpen(slot)}
            />
          ))}
        </div>
      </Card>
    </li>
  );
}

function SlotButton({
  slot,
  date,
  plan,
  holiday,
  index,
  onClick,
}: {
  slot: MealSlot;
  date: IsoDate;
  plan: MealPlan | null;
  holiday: boolean;
  index: DishIndex;
  onClick: () => void;
}) {
  const summary = plan?.items.length ? summariseItems(plan.items, index.nameOf) : null;
  const statusText = plan
    ? plan.status === 'planned' && !summary
      ? 'Nothing chosen yet'
      : plan.status === 'planned'
        ? null
        : STATUS_INFO[plan.status].label
    : holiday
      ? 'Cook holiday'
      : 'Not planned';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${SLOT_LABEL[slot]} on ${formatLongDate(date)}`}
      className={cn(
        'flex min-h-14 w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
        plan
          ? 'border-cream-200 bg-white hover:border-sage-300'
          : 'border-dashed border-cream-300 bg-transparent hover:border-sage-300 hover:bg-white',
      )}
    >
      <span className="w-14 shrink-0 pt-0.5 text-xs font-semibold tracking-wide text-ink-subtle uppercase">
        {SLOT_LABEL[slot]}
      </span>
      <span className="min-w-0 flex-1">
        {summary && <span className="block text-sm font-medium text-ink">{summary}</span>}
        {statusText && (
          <span
            className={cn(
              'block text-sm',
              !plan && holiday ? 'text-plum-700' : summary ? 'text-ink-muted' : 'text-ink-muted',
            )}
          >
            {statusText}
          </span>
        )}
        {(plan?.approval === 'draft' || plan?.notes) && (
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            {plan?.approval === 'draft' && <Badge tone="amber">Draft</Badge>}
            {plan &&
              (plan.source === 'quick_suggestion' ||
                plan.source === 'fill_week' ||
                plan.source === 'random') && <Badge tone="info">Suggested</Badge>}
            {plan?.notes && <span className="truncate text-xs text-ink-muted">{plan.notes}</span>}
          </span>
        )}
      </span>
      {!plan && <Plus className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />}
    </button>
  );
}
