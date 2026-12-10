import { Link } from 'react-router';
import { UtensilsCrossed } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { InstallHint } from '@/components/pwa/InstallApp';
import { Badge, Card, CardBody, CardHeader } from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { SLOT_LABEL, STATUS_INFO, summariseItems } from '@/domain/meals';
import { CalendarSummaryCard } from '@/features/calendar/CalendarSummaryCard';
import { ConfirmationCard } from '@/features/history/ConfirmationCard';
import { useCatalogue } from '@/features/inventory/hooks';
import { StockSummaryCard } from '@/features/stock/StockSummaryCard';
import { useDishIndex, usePlans } from '@/features/planner/hooks';
import { formatLongDate, localDateIn, weekdayOf, type IsoDate } from '@/lib/dates';
import { useCurrentHousehold } from '@/features/household/household-context';

export default function DashboardPage() {
  const { household } = useCurrentHousehold();
  // "Today" is the household's local date, not the device's or UTC.
  const today = localDateIn(household.timezone);
  const isCookHoliday = household.cook_holiday_weekdays.includes(weekdayOf(today));

  return (
    <>
      <PageHeader title={formatLongDate(today)} description={SECTIONS.dashboard.description} />
      {isCookHoliday && (
        <div className="mb-4">
          <Badge tone="plum">Cook Holiday</Badge>
        </div>
      )}
      <InstallHint className="mb-4" />
      <div className="grid gap-4 md:grid-cols-2">
        <TodayMenuCard today={today} isCookHoliday={isCookHoliday} />
        <CalendarSummaryCard today={today} />
        <ConfirmationCard today={today} className="md:col-span-2" />
        <StockSummaryCard className="md:col-span-2" />
      </div>
    </>
  );
}

function TodayMenuCard({ today, isCookHoliday }: { today: IsoDate; isCookHoliday: boolean }) {
  const plans = usePlans(today, today);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  return (
    <Card>
      <CardHeader
        icon={<UtensilsCrossed className="size-5" aria-hidden />}
        title="Today's menu"
        action={
          <Link to="/planner" className="text-sm font-medium text-sage-700 hover:text-sage-800">
            Planner
          </Link>
        }
      />
      <CardBody>
        {plans.isPending || catalogue.isPending ? (
          <p className="text-sm text-ink-subtle">Loading…</p>
        ) : (
          <dl className="space-y-2 text-sm" data-testid="today-menu">
            {(['lunch', 'dinner'] as const).map((slot) => {
              const plan = plans.data?.find((p) => p.slot === slot);
              const text = plan
                ? plan.items.length > 0
                  ? summariseItems(plan.items, index.nameOf)
                  : STATUS_INFO[plan.status].label
                : isCookHoliday
                  ? 'Cook holiday'
                  : 'Not planned';
              return (
                <div key={slot} className="flex gap-3">
                  <dt className="w-14 shrink-0 font-medium text-ink-muted">{SLOT_LABEL[slot]}</dt>
                  <dd className={plan ? 'text-ink' : 'text-ink-subtle'}>
                    {text}
                    {plan?.approval === 'draft' && (
                      <Badge tone="amber" className="ml-2">
                        Draft
                      </Badge>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </CardBody>
    </Card>
  );
}
