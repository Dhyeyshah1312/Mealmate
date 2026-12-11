import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import {
  CalendarRange,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, Button, Skeleton, useToast } from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { isCookHoliday, SLOT_LABEL } from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import { useCatalogue } from '@/features/inventory/hooks';
import { IngredientCheckSheet } from '@/features/stock/IngredientCheckSheet';
import { approvePlans, SKIP_TEXT } from '@/features/suggestions/api';
import type { MealSlot } from '@/domain/meals';
import { heroImage } from '@/lib/media/resolve';
import {
  addDays,
  formatRange,
  isIsoDate,
  localDateIn,
  startOfWeek,
  weekDates,
  type IsoDate,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { clearMealPlan, type MealPlan } from './api';
import { CopySheet, type CopyRequest } from './CopySheet';
import { useCanPlan, useDishIndex, useInvalidatePlanner, usePlans } from './hooks';
import { MealEditorSheet, type MealTarget } from './MealEditorSheet';
import { WeekBoard, WeekStrip } from './WeekBoard';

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

  async function handleClear(planId: string, slot: MealSlot) {
    try {
      await clearMealPlan(planId);
      await invalidate();
      toast.show({ title: `${SLOT_LABEL[slot]} cleared`, tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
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
  const dates = weekDates(weekStart);
  const isHoliday = (date: IsoDate) => isCookHoliday(date, household.cook_holiday_weekdays);
  const planned = (plans.data ?? []).filter((p) => p.items.length > 0 || p.status !== 'planned');
  const cookDays = dates.filter((d) => !isHoliday(d)).length;

  return (
    <>
      <PageHeader
        title={section.label}
        eyebrow="This week's table"
        description={section.description}
        media={heroImage('hero-thali')}
      >
        {!loading && !failure && (
          <dl className="mt-5 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap" data-testid="week-stats">
            <Stat label="Meals planned">
              {planned.length}
              <span className="text-sm font-semibold text-cream-100/70"> / {dates.length * 2}</span>
            </Stat>
            <Stat label="Awaiting approval">{drafts.length}</Stat>
            <Stat label="Cooking days">{cookDays}</Stat>
          </dl>
        )}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2 sm:mb-5">
        <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-[var(--shadow-card)] ring-1 ring-ink-900/[0.04]">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
            className="grid size-10 place-items-center rounded-full text-ink transition-colors hover:bg-cream-200 active:scale-95"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <h2
            className="px-2 font-display text-[15px] font-extrabold tracking-tight whitespace-nowrap"
            aria-live="polite"
            data-testid="week-range"
          >
            {formatRange(weekStart, weekEnd)}
          </h2>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
            className="grid size-10 place-items-center rounded-full text-ink transition-colors hover:bg-cream-200 active:scale-95"
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
        {weekStart !== thisWeek && (
          <Button
            variant="lime"
            size="sm"
            icon={<CalendarRange className="size-4" aria-hidden />}
            onClick={() => setWeekStart(thisWeek)}
          >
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
                variant="primary"
                size="sm"
                icon={<CheckCheck className="size-4 text-lime-300" aria-hidden />}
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
        <div role="status" aria-label="Loading the week">
          <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-7 xl:gap-2.5">
            {dates.map((d) => (
              <Skeleton key={d} className="h-56 rounded-[1.6rem] xl:h-80" />
            ))}
          </div>
        </div>
      ) : failure ? (
        <Alert title="Couldn't load the plan">{toUserMessage(failure)}</Alert>
      ) : (
        <>
          <WeekStrip dates={dates} today={today} isHoliday={isHoliday} plans={byKey} />
          <WeekBoard
            key={weekStart}
            dates={dates}
            today={today}
            isHoliday={isHoliday}
            plans={byKey}
            index={index}
            canPlan={canPlan}
            onOpen={(date, slot) =>
              setEditing({ date, slot, plan: byKey.get(`${date}/${slot}`) ?? null })
            }
            onClear={(planId, slot) => void handleClear(planId, slot)}
            onCopy={(date) => setCopying({ mode: 'day', from: date })}
            onDropDay={(from, to) => setCopying({ mode: 'day', from, to })}
          />
        </>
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

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="glass min-w-0 rounded-2xl px-3 py-2 sm:px-3.5">
      <dt className="text-[9.5px] leading-tight font-semibold tracking-[0.12em] text-cream-100/75 uppercase sm:text-[10px] sm:tracking-[0.16em]">
        {label}
      </dt>
      <dd className="font-display text-xl font-extrabold">{children}</dd>
    </div>
  );
}
