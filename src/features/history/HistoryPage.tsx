import { useMemo, useState, type FormEvent } from 'react';
import { History, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Field,
  SegmentedControl,
  SelectInput,
  TextInput,
} from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { heroImage } from '@/lib/media/resolve';
import {
  entrySummary,
  hasDishes,
  isCounted,
  OUTCOME_INFO,
  type HistoryEntry,
} from '@/domain/history';
import { SLOT_LABEL, STATUS_INFO, summariseItems, type MealSlot } from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import { useCatalogue } from '@/features/inventory/hooks';
import type { MealPlan } from '@/features/planner/api';
import { useDishIndex, usePlans } from '@/features/planner/hooks';
import { addDays, formatLongDate, localDateIn, type IsoDate } from '@/lib/dates';
import { AnalyticsView } from './AnalyticsView';
import { ConfirmSheet, type ConfirmTarget } from './ConfirmSheet';
import { useCanConfirm, useHistory } from './hooks';
import { useDeductionOffer } from './useDeductionOffer';

type Tab = 'history' | 'analytics';

export default function HistoryPage() {
  const { household } = useCurrentHousehold();
  const today = localDateIn(household.timezone);
  const [tab, setTab] = useState<Tab>('history');
  return (
    <>
      <PageHeader
        title={SECTIONS.history.label}
        description={SECTIONS.history.description}
        eyebrow="From the kitchen"
        media={heroImage('hero-tadka')}
      />
      <SegmentedControl
        label="View"
        className="mb-4"
        options={[
          { value: 'history', label: 'History' },
          { value: 'analytics', label: 'Analytics' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'history' ? <HistoryList today={today} /> : <AnalyticsView today={today} />}
    </>
  );
}

function HistoryList({ today }: { today: IsoDate }) {
  const [days, setDays] = useState(30);
  const from = addDays(today, -(days - 1));
  const history = useHistory(from, today);
  const plans = usePlans(from, today);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  const canConfirm = useCanConfirm();
  const [target, setTarget] = useState<ConfirmTarget | null>(null);
  const deduction = useDeductionOffer();

  const rows = useMemo(() => {
    const entries = new Map((history.data ?? []).map((e) => [`${e.date}|${e.slot}`, e]));
    const planMap = new Map((plans.data ?? []).map((p) => [`${p.plan_date}|${p.slot}`, p]));
    const dates = new Set<IsoDate>();
    for (const e of history.data ?? []) dates.add(e.date);
    for (const p of plans.data ?? []) if (hasDishes(p)) dates.add(p.plan_date);
    return [...dates]
      .sort((a, b) => (a < b ? 1 : -1))
      .map((date) => ({
        date,
        meals: (['lunch', 'dinner'] as MealSlot[]).map((slot) => ({
          slot,
          entry: entries.get(`${date}|${slot}`) ?? null,
          plan: planMap.get(`${date}|${slot}`) ?? null,
        })),
      }));
  }, [history.data, plans.data]);

  const open = (date: IsoDate, slot: MealSlot, entry: HistoryEntry | null, plan: MealPlan | null) =>
    setTarget({ date, slot, entry, plan });

  return (
    <div className="space-y-4">
      {canConfirm && (
        <RecordMealForm
          today={today}
          from={from}
          onOpen={(date, slot) => {
            const entry = history.data?.find((e) => e.date === date && e.slot === slot) ?? null;
            const plan = plans.data?.find((p) => p.plan_date === date && p.slot === slot) ?? null;
            open(date, slot, entry, plan);
          }}
        />
      )}
      {history.isPending || plans.isPending ? (
        <p className="text-sm text-ink-subtle">Loading…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<History className="size-6" aria-hidden />}
          title="No meals yet"
          description="Confirm what was cooked from the dashboard, or record a meal above."
        />
      ) : (
        <ol className="space-y-3" data-testid="history-list">
          {rows.map(({ date, meals }) => (
            <li key={date}>
              <Card>
                <CardBody className="space-y-2">
                  <p className="text-sm font-semibold">{formatLongDate(date)}</p>
                  {meals.map(({ slot, entry, plan }) => (
                    <div
                      key={slot}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
                      data-testid={`history-${date}-${slot}`}
                    >
                      <span className="w-14 shrink-0 font-medium text-ink-muted">
                        {SLOT_LABEL[slot]}
                      </span>
                      {entry ? (
                        <>
                          <Badge tone={OUTCOME_INFO[entry.status].tone}>
                            {OUTCOME_INFO[entry.status].label}
                          </Badge>
                          {entry.stock_deducted_at && (
                            <Badge tone="info" data-testid="stock-deducted">
                              Stock deducted
                            </Badge>
                          )}
                          <span className="min-w-0 flex-1">
                            {entry.items.length > 0 ? entrySummary(entry) : ''}
                            {entry.notes && (
                              <span className="block text-ink-subtle">{entry.notes}</span>
                            )}
                          </span>
                        </>
                      ) : plan ? (
                        <>
                          <Badge tone="neutral">Not confirmed</Badge>
                          <span className="min-w-0 flex-1 text-ink-muted">
                            Planned:{' '}
                            {plan.items.length
                              ? summariseItems(plan.items, index.nameOf)
                              : STATUS_INFO[plan.status].label}
                          </span>
                        </>
                      ) : (
                        <span className="min-w-0 flex-1 text-ink-subtle">Nothing recorded</span>
                      )}
                      {entry &&
                        isCounted(entry) &&
                        !entry.stock_deducted_at &&
                        canConfirm &&
                        deduction.canDeduct && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => deduction.open({ historyId: entry.id, date, slot })}
                            aria-label={`Deduct ingredients for ${SLOT_LABEL[slot].toLowerCase()} ${date}`}
                          >
                            Deduct ingredients
                          </Button>
                        )}
                      {canConfirm && (
                        <Button
                          size="sm"
                          variant={entry ? 'ghost' : 'secondary'}
                          onClick={() => open(date, slot, entry, plan)}
                          aria-label={`${entry ? 'Change' : 'Confirm'} ${SLOT_LABEL[slot].toLowerCase()} ${date}`}
                        >
                          {entry ? 'Change' : 'Confirm'}
                        </Button>
                      )}
                    </div>
                  ))}
                </CardBody>
              </Card>
            </li>
          ))}
        </ol>
      )}
      {days < 365 && !history.isPending && (
        <Button variant="secondary" onClick={() => setDays(days + 30)}>
          Show earlier
        </Button>
      )}
      <ConfirmSheet
        target={target}
        onClose={() => setTarget(null)}
        catalogue={catalogue.data}
        onConfirmed={deduction.offer}
      />
      {deduction.sheet}
    </div>
  );
}

/** Record or correct any past meal, including one that was never planned. */
function RecordMealForm({
  today,
  from,
  onOpen,
}: {
  today: IsoDate;
  /** Earliest loaded date: older meals need "Show earlier" first, so corrections see them. */
  from: IsoDate;
  onOpen: (date: IsoDate, slot: MealSlot) => void;
}) {
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState<MealSlot>('lunch');
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
      setError('Choose today or an earlier date');
      return;
    }
    if (date < from) {
      setError('Use "Show earlier" below to go further back');
      return;
    }
    setError(undefined);
    onOpen(date, slot);
  }

  return (
    <Card>
      <CardBody>
        <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
          <Field label="Date" error={error} className="w-44">
            {(p) => (
              <TextInput
                {...p}
                type="date"
                min={from}
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            )}
          </Field>
          <Field label="Meal" className="w-32">
            {(p) => (
              <SelectInput
                {...p}
                value={slot}
                onChange={(e) => setSlot(e.target.value as MealSlot)}
              >
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
              </SelectInput>
            )}
          </Field>
          <Button type="submit" variant="secondary">
            <Plus className="size-4" aria-hidden />
            Record a meal
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
