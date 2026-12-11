import { Link } from 'react-router';
import {
  ArrowUpRight,
  CalendarDays,
  ChefHat,
  Moon,
  ShoppingBasket,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { InstallHint } from '@/components/pwa/InstallApp';
import { Badge } from '@/components/ui';
import { STATUS_INFO, SLOT_LABEL, summariseItems, type MealSlot } from '@/domain/meals';
import { CalendarSummaryCard } from '@/features/calendar/CalendarSummaryCard';
import { ConfirmationCard } from '@/features/history/ConfirmationCard';
import { useCatalogue } from '@/features/inventory/hooks';
import type { MealPlan } from '@/features/planner/api';
import { useDishIndex, usePlans, type DishIndex } from '@/features/planner/hooks';
import { StockSummaryCard } from '@/features/stock/StockSummaryCard';
import { useCurrentHousehold } from '@/features/household/household-context';
import { heroImage } from '@/lib/media/resolve';
import {
  addDays,
  daysBetween,
  formatLongDate,
  localDateIn,
  weekdayOf,
  type IsoDate,
} from '@/lib/dates';
import { cn } from '@/lib/cn';
import { ActivityCard } from './ActivityCard';
import { ShoppingGlanceCard } from './ShoppingGlanceCard';
import { planPhoto } from './plan-media';

function greeting(timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone }).format(
      new Date(),
    ),
  );
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const QUICK_ACTIONS = [
  { to: '/planner', label: 'Plan the week', icon: UtensilsCrossed },
  { to: '/suggestions', label: 'Get ideas', icon: Sparkles },
  { to: '/shopping', label: 'Shopping list', icon: ShoppingBasket },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
] as const;

export default function DashboardPage() {
  const { household } = useCurrentHousehold();
  // "Today" is the household's local date, not the device's or UTC.
  const today = localDateIn(household.timezone);
  const isCookHoliday = household.cook_holiday_weekdays.includes(weekdayOf(today));
  const weekEnd = addDays(today, 6);
  const plans = usePlans(today, weekEnd);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  const loading = plans.isPending || catalogue.isPending;
  const dayOfYear = daysBetween(`${today.slice(0, 4)}-01-01` as IsoDate, today);

  return (
    <>
      {/* Hero: greeting, date, quick actions over rotating food photography. */}
      <header className="relative mb-6 overflow-hidden rounded-[2rem] bg-ink-900 text-cream-50 shadow-[var(--shadow-lift)] sm:mb-8">
        <FoodImage
          mediaKey={heroImage(undefined, dayOfYear)}
          label="MealMate"
          priority
          kenBurns
          sizes="(min-width: 1024px) 75vw, 100vw"
          className="absolute inset-0"
        />
        <div className="scrim-l absolute inset-0" aria-hidden />
        <div className="relative flex min-h-[16rem] flex-col justify-between gap-8 p-6 sm:min-h-[19rem] sm:p-8 lg:p-10">
          <div className="flex flex-wrap items-center gap-2">
            {isCookHoliday && <Badge tone="plum">Cook Holiday</Badge>}
          </div>
          <div>
            <h1 className="max-w-2xl text-[2.25rem] leading-[1] font-extrabold tracking-tight sm:text-6xl">
              <span className="mb-3 block font-sans text-[11px] leading-normal font-semibold tracking-[0.2em] text-lime-300 uppercase">
                {formatLongDate(today)}
              </span>
              {greeting(household.timezone)},{' '}
              <span className="editorial font-normal text-peach-300">{household.name}</span>
            </h1>
            <p className="mt-3 max-w-md text-sm text-cream-100/85 sm:text-[15px]">
              {isCookHoliday
                ? "It's the cook's day off — here's what's planned for the week ahead."
                : 'What are we eating today, and is anything important on the calendar?'}
            </p>
            <nav aria-label="Quick actions" className="mt-6 flex flex-wrap gap-2">
              {QUICK_ACTIONS.map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className="glass inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white transition-all duration-200 hover:bg-white/20 active:scale-[0.97]"
                >
                  <Icon className="size-4 text-lime-300" aria-hidden />
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </header>

      <InstallHint className="mb-6" />

      {/* Today's lunch and dinner. */}
      <section aria-labelledby="today-heading" className="mb-8">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h2 id="today-heading" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Today&rsquo;s <span className="editorial font-normal text-brand-600">menu</span>
          </h2>
          <Link
            to="/planner"
            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
          >
            Planner <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="stagger grid gap-4 md:grid-cols-2" data-testid="today-menu">
          {(['lunch', 'dinner'] as const).map((slot) => (
            <TodayMealCard
              key={slot}
              slot={slot}
              plan={plans.data?.find((p) => p.plan_date === today && p.slot === slot)}
              index={index}
              loading={loading}
              isCookHoliday={isCookHoliday}
            />
          ))}
        </div>
      </section>

      {/* Upcoming week. */}
      <UpcomingRail
        today={today}
        plans={plans.data ?? []}
        index={index}
        loading={loading}
        cookHolidays={household.cook_holiday_weekdays}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-4 lg:col-span-3">
          <ConfirmationCard today={today} />
          <ActivityCard today={today} />
        </div>
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <CalendarSummaryCard today={today} />
          <StockSummaryCard />
          <ShoppingGlanceCard />
        </div>
      </div>
    </>
  );
}

function TodayMealCard({
  slot,
  plan,
  index,
  loading,
  isCookHoliday,
}: {
  slot: MealSlot;
  plan: MealPlan | undefined;
  index: DishIndex;
  loading: boolean;
  isCookHoliday: boolean;
}) {
  const SlotIcon = slot === 'lunch' ? Sun : Moon;
  if (loading) {
    return <div className="skeleton h-64 rounded-[var(--radius-card)] sm:h-72" aria-hidden />;
  }
  const hasDishes = !!plan && plan.items.length > 0;
  const text = plan
    ? hasDishes
      ? summariseItems(plan.items, index.nameOf)
      : STATUS_INFO[plan.status].label
    : isCookHoliday
      ? 'Cook holiday'
      : 'Not planned';
  const photo = hasDishes ? planPhoto(plan.items, index) : null;

  return (
    <Link
      to="/planner"
      className={cn(
        'group relative isolate flex h-64 flex-col justify-end overflow-hidden rounded-[var(--radius-card)] p-5 shadow-[var(--shadow-card)] transition-shadow duration-300 hover:shadow-[var(--shadow-lift)] sm:h-72 sm:p-6',
        hasDishes ? 'bg-ink-900 text-cream-50' : isCookHoliday ? 'bg-plum-50' : 'bg-white',
      )}
    >
      {hasDishes && (
        <>
          <FoodImage
            mediaKey={photo}
            label={text}
            zoom
            sizes="(min-width: 768px) 40vw, 100vw"
            className="absolute inset-0 -z-10"
          />
          <div className="scrim-b absolute inset-0 -z-10" aria-hidden />
        </>
      )}
      <div className="absolute top-4 left-4 flex items-center gap-2 sm:top-5 sm:left-5">
        <span
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold',
            hasDishes ? 'glass text-white' : 'bg-cream-100 text-ink',
          )}
        >
          <SlotIcon className="size-3.5" aria-hidden />
          {SLOT_LABEL[slot]}
        </span>
        {plan?.approval === 'draft' && <Badge tone="amber">Draft</Badge>}
      </div>
      {!hasDishes && (
        <div className="absolute top-4 right-4 grid size-12 place-items-center rounded-2xl bg-ink-900 text-lime-300 sm:top-5 sm:right-5">
          <ChefHat className="size-6" aria-hidden />
        </div>
      )}
      <p className="sr-only">{SLOT_LABEL[slot]}: </p>
      <p
        className={cn(
          'text-2xl leading-tight font-extrabold tracking-tight sm:text-[1.75rem]',
          !hasDishes && (plan || isCookHoliday ? 'text-ink' : 'text-ink-muted'),
        )}
      >
        {text}
      </p>
      <p
        className={cn(
          'mt-1.5 inline-flex items-center gap-1 text-sm font-medium',
          hasDishes ? 'text-cream-100/80' : 'text-ink-muted',
        )}
      >
        {hasDishes ? 'Open in planner' : plan ? STATUS_INFO[plan.status].hint : 'Tap to plan it'}
        <ArrowUpRight
          className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          aria-hidden
        />
      </p>
    </Link>
  );
}

function UpcomingRail({
  today,
  plans,
  index,
  loading,
  cookHolidays,
}: {
  today: IsoDate;
  plans: MealPlan[];
  index: DishIndex;
  loading: boolean;
  cookHolidays: readonly number[];
}) {
  const days = Array.from({ length: 6 }, (_, i) => addDays(today, i + 1));
  return (
    <section aria-labelledby="upcoming-heading" className="mb-8">
      <div className="mb-4 flex items-end justify-between gap-3">
        <h2 id="upcoming-heading" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Coming <span className="editorial font-normal text-brand-600">up</span>
        </h2>
        <p className="text-sm text-ink-muted">Next six days</p>
      </div>
      <ol className="no-scrollbar stagger -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-6 lg:overflow-visible lg:px-0">
        {days.map((date) => {
          const dayPlans = plans.filter((p) => p.plan_date === date);
          const holiday = cookHolidays.includes(weekdayOf(date));
          const lead = dayPlans.find((p) => p.items.length > 0);
          const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(
            new Date(`${date}T12:00:00`),
          );
          return (
            <li key={date} className="w-[10.5rem] shrink-0 snap-start lg:w-auto">
              <Link
                to="/planner"
                className="group block overflow-hidden rounded-[var(--radius-tile)] bg-white shadow-[var(--shadow-card)] ring-1 ring-ink-900/[0.04] transition-transform duration-300 hover:-translate-y-1"
              >
                <div className="relative aspect-[4/3]">
                  {loading ? (
                    <div className="skeleton absolute inset-0" aria-hidden />
                  ) : (
                    <FoodImage
                      mediaKey={lead ? planPhoto(lead.items, index) : null}
                      label={lead ? summariseItems(lead.items, index.nameOf) : weekday}
                      zoom
                      sizes="(min-width: 1024px) 14vw, 170px"
                      className={cn('absolute inset-0', !lead && 'opacity-60 grayscale')}
                    />
                  )}
                  <span className="glass absolute top-2 left-2 rounded-full px-2.5 py-1 text-[11px] font-bold text-white">
                    {weekday} {Number(date.slice(8))}
                  </span>
                  {holiday && (
                    <span className="absolute top-2 right-2 rounded-full bg-plum-50 px-2 py-0.5 text-[10px] font-bold text-plum-700">
                      Cook off
                    </span>
                  )}
                </div>
                <dl className="space-y-1 p-3 text-xs">
                  {(['lunch', 'dinner'] as const).map((slot) => {
                    const plan = dayPlans.find((p) => p.slot === slot);
                    return (
                      <div key={slot} className="flex gap-1.5">
                        <dt className="w-11 shrink-0 font-semibold text-ink-subtle">
                          {SLOT_LABEL[slot]}
                        </dt>
                        <dd
                          className={cn(
                            'min-w-0 truncate font-semibold',
                            plan ? 'text-ink' : 'text-ink-subtle',
                          )}
                        >
                          {plan
                            ? plan.items.length > 0
                              ? summariseItems(plan.items, index.nameOf)
                              : STATUS_INFO[plan.status].label
                            : holiday
                              ? 'Cook holiday'
                              : '—'}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
