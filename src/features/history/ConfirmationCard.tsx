import { useState } from 'react';
import { Link } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { Badge, Button, Card, CardBody, CardHeader, useToast } from '@/components/ui';
import { planPhoto } from '@/features/dashboard/plan-media';
import {
  lookbackStart,
  OUTCOME_INFO,
  pendingConfirmations,
  type CookedStatus,
} from '@/domain/history';
import { SLOT_LABEL, summariseItems } from '@/domain/meals';
import { usePreferences } from '@/features/calendar/hooks';
import { useCurrentHousehold } from '@/features/household/household-context';
import { useCatalogue } from '@/features/inventory/hooks';
import type { MealPlan } from '@/features/planner/api';
import { useDishIndex, usePlans } from '@/features/planner/hooks';
import { formatShortDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { confirmCooking } from './api';
import { ConfirmSheet, type ConfirmTarget } from './ConfirmSheet';
import { useCanConfirm, useHistory, useInvalidateHistory } from './hooks';
import { useDeductionOffer } from './useDeductionOffer';

/**
 * Dashboard prompt: "Was it cooked?" for planned meals from today back over the household's
 * look-back window that nobody has confirmed yet. Four one-tap outcomes per meal.
 */
export function ConfirmationCard({ today, className }: { today: IsoDate; className?: string }) {
  const { household } = useCurrentHousehold();
  const prefs = usePreferences();
  const lookback = prefs.data?.confirmation_lookback_days ?? 3;
  const from = lookbackStart(today, lookback);
  const plans = usePlans(from, today);
  const history = useHistory(from, today);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  const canConfirm = useCanConfirm();
  const invalidate = useInvalidateHistory();
  const toast = useToast();
  const [target, setTarget] = useState<ConfirmTarget | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const deduction = useDeductionOffer();

  const loading = plans.isPending || history.isPending || prefs.isPending;
  const pending = loading
    ? []
    : pendingConfirmations(plans.data ?? [], history.data ?? [], today, lookback);

  async function quick(plan: MealPlan, outcome: CookedStatus) {
    setBusy(`${plan.id}|${outcome}`);
    try {
      const saved = await confirmCooking(household.id, {
        date: plan.plan_date,
        slot: plan.slot,
        outcome,
        planUpdatedAt: plan.updated_at,
      });
      await invalidate();
      toast.show({
        title: `${SLOT_LABEL[plan.slot]} ${formatShortDate(plan.plan_date)}: ${OUTCOME_INFO[outcome].label.toLowerCase()}`,
        tone: 'success',
      });
      deduction.offer({
        id: saved.id,
        date: plan.plan_date,
        slot: plan.slot,
        outcome,
        dishIds: plan.items.flatMap((i) => (i.dish_id ? [i.dish_id] : [])),
      });
    } catch (e) {
      await invalidate();
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className={className}>
      <CardHeader
        eyebrow="Daily check-in"
        icon={<ClipboardCheck className="size-5" aria-hidden />}
        title="Was it cooked?"
        subtitle="Only confirmed meals count in history, analytics and suggestions."
        action={
          <Link to="/history" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
            History
          </Link>
        }
      />
      <CardBody>
        {loading ? (
          <div className="space-y-3">
            <p className="sr-only">Loading…</p>
            <div className="skeleton h-20" aria-hidden />
          </div>
        ) : pending.length === 0 ? (
          <p
            className="rounded-2xl bg-lime-100 p-4 text-sm font-medium text-lime-800"
            data-testid="confirm-none"
          >
            All caught up. Nothing planned in the last {lookback} {lookback === 1 ? 'day' : 'days'}{' '}
            is waiting for confirmation.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="confirm-pending">
            {pending.map((plan) => (
              <li
                key={plan.id}
                className="flex gap-2.5 rounded-[var(--radius-tile)] bg-cream-100/70 p-2.5 ring-1 ring-cream-300/60 sm:gap-4 sm:p-3"
              >
                <FoodImage
                  mediaKey={planPhoto(plan.items, index)}
                  label={summariseItems(plan.items, index.nameOf)}
                  sizes="96px"
                  className="size-11 shrink-0 rounded-xl text-[8px] sm:size-20 sm:rounded-2xl sm:text-[10px]"
                />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="text-sm">
                    <span className="font-bold">
                      {plan.plan_date === today ? 'Today' : formatShortDate(plan.plan_date)} ·{' '}
                      {SLOT_LABEL[plan.slot]}
                    </span>
                    <span className="text-ink-muted">
                      {' '}
                      — {summariseItems(plan.items, index.nameOf)}
                    </span>
                    {plan.approval === 'draft' && (
                      <Badge tone="amber" className="ml-2">
                        Draft
                      </Badge>
                    )}
                  </p>
                  {canConfirm && (
                    <div className="flex flex-wrap gap-1.5 sm:gap-2">
                      <Button
                        size="sm"
                        loading={busy === `${plan.id}|cooked_as_planned`}
                        disabled={busy !== null}
                        onClick={() => void quick(plan, 'cooked_as_planned')}
                        aria-label={`${SLOT_LABEL[plan.slot]} ${plan.plan_date}: cooked as planned`}
                      >
                        Cooked as planned
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() =>
                          setTarget({
                            date: plan.plan_date,
                            slot: plan.slot,
                            plan,
                            entry: null,
                            step: 'partial',
                          })
                        }
                      >
                        Partially
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() =>
                          setTarget({
                            date: plan.plan_date,
                            slot: plan.slot,
                            plan,
                            entry: null,
                            step: 'changed',
                          })
                        }
                      >
                        Menu changed
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busy === `${plan.id}|not_cooked`}
                        disabled={busy !== null}
                        onClick={() => void quick(plan, 'not_cooked')}
                      >
                        Didn&rsquo;t cook
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      <ConfirmSheet
        target={target}
        onClose={() => setTarget(null)}
        catalogue={catalogue.data}
        onConfirmed={deduction.offer}
      />
      {deduction.sheet}
    </Card>
  );
}
