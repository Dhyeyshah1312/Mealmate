import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarCheck2, ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, Button, Card, SegmentedControl, Skeleton } from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { HOLIDAY_TYPE_INFO, REGION_LABEL, type CoverageNotice } from '@/domain/calendar/holidays';
import { useCurrentHousehold } from '@/features/household/household-context';
import { cn } from '@/lib/cn';
import {
  addDays,
  addMonths,
  formatRange,
  isIsoDate,
  localDateIn,
  startOfWeek,
  type IsoDate,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { heroImage } from '@/lib/media/resolve';
import { Legend, MonthGrid, WeekList } from './CalendarViews';
import { DayDetail } from './DayDetail';
import { useCalendarRange } from './hooks';
import { ImportJainSheet } from './ImportJainSheet';
import { useRangeMeals } from './useRangeMeals';

type View = 'month' | 'week';

function firstOfMonth(date: IsoDate): IsoDate {
  return `${date.slice(0, 8)}01`;
}

function monthTitle(date: IsoDate) {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export default function CalendarPage() {
  const { household, isAdmin } = useCurrentHousehold();
  const today = localDateIn(household.timezone);
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'week' ? 'week' : 'month';
  const paramDate = params.get('date');
  const selected: IsoDate = paramDate && isIsoDate(paramDate) ? paramDate : today;
  const [importing, setImporting] = useState(false);

  function go(next: { date?: IsoDate; view?: View }) {
    const p = new URLSearchParams(params);
    if (next.date) p.set('date', next.date);
    if (next.view) p.set('view', next.view);
    setParams(p, { replace: true });
  }

  const weekStartsOn = household.week_starts_on;
  const [from, to] = useMemo<[IsoDate, IsoDate]>(() => {
    if (view === 'week') {
      const s = startOfWeek(selected, weekStartsOn);
      return [s, addDays(s, 6)];
    }
    const first = firstOfMonth(selected);
    const last = addDays(addMonths(first, 1), -1);
    return [startOfWeek(first, weekStartsOn), addDays(startOfWeek(last, weekStartsOn), 6)];
  }, [view, selected, weekStartsOn]);

  const { settings, days, notices, loading, error } = useCalendarRange(from, to);
  const selectedDay = days.find((d) => d.date === selected);
  const section = SECTIONS.calendar;
  const month = selected.slice(0, 7);

  const step = (dir: 1 | -1) =>
    go({ date: view === 'week' ? addDays(selected, 7 * dir) : addMonths(selected, dir) });

  const meals = useRangeMeals(from, to);
  // Counts for the visible period only (the month itself, or the week) — real data, no padding days.
  const visible = view === 'week' ? days : days.filter((d) => d.date.slice(0, 7) === month);
  const stats = {
    parva: visible.filter((d) => d.parvas.length > 0).length,
    holidays: visible.filter((d) => d.holidays.length > 0).length,
    cookHolidays: visible.filter((d) => d.cookHoliday).length,
  };
  const todayInfo = days.find((d) => d.isToday);

  return (
    <>
      <PageHeader
        title={section.label}
        eyebrow="Tithis · Parva · Festivals"
        description={section.description}
        media={heroImage('hero-spices', Number(month.slice(5)))}
        actions={
          isAdmin && (
            <Button
              variant="glass"
              size="sm"
              icon={<Upload className="size-4" aria-hidden />}
              onClick={() => setImporting(true)}
            >
              Import Jain calendar
            </Button>
          )
        }
      >
        {!loading && (
          <ul className="mt-5 flex flex-wrap gap-2 text-xs font-semibold" aria-label="This period">
            <HeroStat
              value={stats.parva}
              label={stats.parva === 1 ? 'parva day' : 'parva days'}
              dot="bg-saffron-500"
            />
            <HeroStat
              value={stats.holidays}
              label={stats.holidays === 1 ? 'holiday' : 'holidays'}
              dot="bg-terracotta-500"
            />
            <HeroStat
              value={stats.cookHolidays}
              label={stats.cookHolidays === 1 ? 'cook holiday' : 'cook holidays'}
              dot="bg-plum-500"
            />
            {todayInfo?.jain && (
              <li className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5">
                <CalendarCheck2 className="size-3.5 text-lime-300" aria-hidden />
                Today · {todayInfo.jain.label}
              </li>
            )}
          </ul>
        )}
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-3">
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            className="size-11 px-0"
            aria-label={view === 'week' ? 'Previous week' : 'Previous month'}
            onClick={() => step(-1)}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="size-11 px-0"
            aria-label={view === 'week' ? 'Next week' : 'Next month'}
            onClick={() => step(1)}
          >
            <ChevronRight className="size-5" aria-hidden />
          </Button>
        </div>
        <h2
          className="min-w-0 font-display text-xl font-extrabold tracking-tight sm:text-2xl"
          aria-live="polite"
          data-testid="calendar-title"
        >
          {view === 'week' ? formatRange(from, to) : monthTitle(selected)}
        </h2>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => go({ date: today })}
          disabled={selected === today}
        >
          Today
        </Button>
        <SegmentedControl<View>
          label="Calendar view"
          className="sm:ml-auto"
          options={[
            { value: 'month', label: 'Month' },
            { value: 'week', label: 'Week' },
          ]}
          value={view}
          onChange={(v) => go({ view: v })}
        />
      </div>

      {error ? <Alert className="mb-4">{toUserMessage(error)}</Alert> : null}
      {settings && !settings.location && (
        <Alert tone="info" className="mb-4">
          Tithis and parva dates need the household's location.{' '}
          {isAdmin ? (
            <Link to="/settings" className="font-medium underline">
              Set latitude and longitude in Household &amp; Settings.
            </Link>
          ) : (
            'Ask a household admin to set it in Household & Settings.'
          )}
        </Alert>
      )}
      {settings && settings.location && !settings.conventionImplemented && (
        <Alert tone="info" className="mb-4">
          The selected Jain convention is not implemented yet, so no parva dates are calculated.
          Only verified, imported or manually entered dates are shown.
        </Alert>
      )}
      <CoverageNotices notices={notices} />

      {loading ? (
        <CalendarSkeleton view={view} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0">
            {view === 'month' ? (
              <MonthGrid
                days={days}
                month={month}
                selected={selected}
                meals={meals.byDate}
                onSelect={(d) => go({ date: d })}
              />
            ) : (
              <WeekList
                days={days}
                selected={selected}
                meals={meals.byDate}
                onSelect={(d) => go({ date: d })}
              />
            )}
            <Legend />
          </div>
          {selectedDay && settings && (
            <Card className="overflow-hidden lg:sticky lg:top-6">
              <div key={selectedDay.date} className="page-enter p-5 sm:p-6">
                <DayDetail day={selectedDay} settings={settings} />
              </div>
            </Card>
          )}
        </div>
      )}

      {isAdmin && <ImportJainSheet open={importing} onClose={() => setImporting(false)} />}
    </>
  );
}

function HeroStat({ value, label, dot }: { value: number; label: string; dot: string }) {
  return (
    <li className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5">
      <span className={cn('size-2 rounded-full', dot)} aria-hidden />
      <span className="text-white">{value}</span> {label}
    </li>
  );
}

function CalendarSkeleton({ view }: { view: View }) {
  return (
    <div role="status" aria-label="Loading calendar">
      {view === 'month' ? (
        <Skeleton className="h-[26rem] w-full rounded-[var(--radius-card)] sm:h-[40rem]" />
      ) : (
        <div className="space-y-2.5">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-[1.75rem]" />
          ))}
        </div>
      )}
      <span className="sr-only">Loading calendar</span>
    </div>
  );
}

function CoverageNotices({ notices }: { notices: CoverageNotice[] }) {
  // Missing or unverified lists are shown per year. Partial lists (Gujarat festivals; central
  // optional holidays without Ahmedabad's local picks) are the same caveat every year, so they are
  // combined into one notice, one line per list.
  const serious = notices.filter((n) => n.missing.length > 0 || n.unverified.length > 0);
  const partial = new Map<string, { label: string; notes: string | null; years: number[] }>();
  for (const n of notices) {
    for (const c of n.partial) {
      const key = `${c.region}/${c.type}`;
      const entry = partial.get(key) ?? {
        label: `${HOLIDAY_TYPE_INFO[c.type].label} (${REGION_LABEL[c.region]})`,
        notes: c.notes,
        years: [],
      };
      entry.years.push(n.year);
      partial.set(key, entry);
    }
  }
  if (serious.length === 0 && partial.size === 0) return null;
  return (
    <div className="mb-4 space-y-2" data-testid="coverage-notices">
      {serious.map((n) => (
        <Alert key={n.year} tone="info">
          {n.missing.length > 0 && (
            <span className="block">
              <strong>{n.year}:</strong> holiday data not loaded yet for{' '}
              {n.missing
                .map((m) => `${HOLIDAY_TYPE_INFO[m.type].label} (${REGION_LABEL[m.region]})`)
                .join(', ')}
              . Holidays for {n.year} may be missing — this is not a complete list.
            </span>
          )}
          {n.unverified.length > 0 && (
            <span className="block">
              <strong>{n.year}:</strong> some lists are not yet verified against the official
              notification (
              {n.unverified
                .map((c) => `${HOLIDAY_TYPE_INFO[c.type].label}, ${REGION_LABEL[c.region]}`)
                .join('; ')}
              ).
            </span>
          )}
        </Alert>
      ))}
      {partial.size > 0 && (
        <Alert tone="info">
          <span className="block font-medium">Some holiday lists are incomplete:</span>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {[...partial.values()].map((p) => (
              <li key={p.label}>
                Partial list only for {p.years.join(', ')}: {p.label}
                {p.notes ? ` — ${p.notes}` : ''}
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </div>
  );
}
