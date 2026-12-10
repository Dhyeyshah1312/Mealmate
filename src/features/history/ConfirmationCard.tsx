import { useState } from 'react';
import { Link } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, useToast } from '@/components/ui';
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
        icon={<ClipboardCheck className="size-5" aria-hidden />}
        title="Was it cooked?"
        subtitle="Only confirmed meals count in history, analytics and suggestions."
        action={
          <Link to="/history" className="text-sm font-medium text-sage-700 hover:text-sage-800">
            History
          </Link>
        }
      />
      <CardBody>
        {loading ? (
          <p className="text-sm text-ink-subtle">Loading…</p>
        ) : pending.length === 0 ? (
          <p className="text-sm text-ink-muted" data-testid="confirm-none">
            All caught up. Nothing planned in the last {lookback} {lookback === 1 ? 'day' : 'days'}{' '}
            is waiting for confirmation.
          </p>
        ) : (
          <ul className="divide-y divide-cream-200" data-testid="confirm-pending">
            {pending.map((plan) => (
              <li key={plan.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <p className="text-sm">
                  <span className="font-medium">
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
                  <div className="flex flex-wrap gap-2">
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
