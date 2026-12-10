import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, Button, Card, SegmentedControl, Spinner } from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { PARVA_LABEL } from '@/domain/calendar/conventions';
import { HOLIDAY_TYPE_INFO, REGION_LABEL, type CoverageNotice } from '@/domain/calendar/holidays';
import { parvaName, STATUS_LABEL } from '@/domain/calendar/provider';
import { PAKSHA_LABEL, splitTithi } from '@/domain/calendar/tithi';
import { useCurrentHousehold } from '@/features/household/household-context';
import { cn } from '@/lib/cn';
import {
  addDays,
  addMonths,
  formatLongDate,
  formatRange,
  formatShortDate,
  isIsoDate,
  localDateIn,
  startOfWeek,
  type IsoDate,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { HolidayTypeBadge, ParvaBadge, StatusBadge } from './badges';
import { DayDetail } from './DayDetail';
import { useCalendarRange, type CalendarDay } from './hooks';
import { ImportJainSheet } from './ImportJainSheet';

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

function weekdayShort(date: IsoDate) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

function shortTithi(tithi: number) {
  const { paksha, number } = splitTithi(tithi);
  return tithi === 30 ? 'Amas' : tithi === 15 ? 'Poonam' : `${PAKSHA_LABEL[paksha]} ${number}`;
}

/** Spoken summary of a day cell, so screen readers get what the colours show. */
function cellLabel(day: CalendarDay) {
  const parts = [formatLongDate(day.date)];
  if (day.isToday) parts.push('today');
  if (day.jain) parts.push(`tithi ${shortTithi(day.jain.tithi)}`);
  for (const p of day.parvas) parts.push(`${parvaName(p)}, ${STATUS_LABEL[p.status]}`);
  for (const c of day.superseded) {
    parts.push(
      `calculated ${parvaName(c)} superseded by the protected date on ${formatLongDate(c.protectedDate)}`,
    );
  }
  for (const o of day.observances) parts.push(o.name);
  for (const h of day.holidays) parts.push(`${h.name}${h.verified ? '' : ', unverified'}`);
  if (day.cookHoliday) parts.push('Cook Holiday');
  return parts.join('; ');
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

  return (
    <>
      <PageHeader
        title={section.label}
        description={section.description}
        actions={
          isAdmin && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Upload className="size-4" aria-hidden />}
              onClick={() => setImporting(true)}
            >
              Import Jain calendar
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            aria-label={view === 'week' ? 'Previous week' : 'Previous month'}
            onClick={() => step(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={view === 'week' ? 'Next week' : 'Next month'}
            onClick={() => step(1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        <h2 className="text-base font-semibold" aria-live="polite" data-testid="calendar-title">
          {view === 'week' ? formatRange(from, to) : monthTitle(selected)}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => go({ date: today })}
          disabled={selected === today}
        >
          Today
        </Button>
        <SegmentedControl<View>
          label="Calendar view"
          className="ml-auto"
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
        <div className="flex justify-center py-16">
          <Spinner label="Loading calendar" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
          <div>
            {view === 'month' ? (
              <MonthGrid
                days={days}
                month={month}
                selected={selected}
                onSelect={(d) => go({ date: d })}
              />
            ) : (
              <WeekList days={days} selected={selected} onSelect={(d) => go({ date: d })} />
            )}
            <Legend />
          </div>
          {selectedDay && settings && (
            <Card className="lg:sticky lg:top-4">
              <div className="p-4">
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

function MonthGrid({
  days,
  month,
  selected,
  onSelect,
}: {
  days: CalendarDay[];
  month: string;
  selected: IsoDate;
  onSelect: (d: IsoDate) => void;
}) {
  const header = days.slice(0, 7);
  return (
    <div
      role="grid"
      aria-label="Month"
      className="overflow-hidden rounded-2xl border border-cream-300 bg-white"
      data-testid="month-grid"
    >
      <div role="row" className="grid grid-cols-7 border-b border-cream-200 bg-cream-100">
        {header.map((d) => (
          <div
            key={d.date}
            role="columnheader"
            className="py-1.5 text-center text-xs font-medium text-ink-muted"
          >
            {weekdayShort(d.date)}
          </div>
        ))}
      </div>
      {Array.from({ length: days.length / 7 }, (_, w) => (
        <div role="row" key={w} className="grid grid-cols-7">
          {days.slice(w * 7, w * 7 + 7).map((day) => (
            <DayCell
              key={day.date}
              day={day}
              outside={day.date.slice(0, 7) !== month}
              selected={day.date === selected}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function DayCell({
  day,
  outside,
  selected,
  onSelect,
}: {
  day: CalendarDay;
  outside: boolean;
  selected: boolean;
  onSelect: (d: IsoDate) => void;
}) {
  const hasParva = day.parvas.length > 0;
  // `strong` is only ever true for verified public holidays (groupHolidays).
  const strongHoliday = day.holidays.some((h) => h.strong);
  const verifiedHolidays = day.holidays.filter((h) => h.verified);
  const unverifiedHolidays = day.holidays.filter((h) => !h.verified);
  return (
    <div
      role="gridcell"
      aria-selected={selected}
      className="border-r border-b border-cream-200 last:border-r-0"
    >
      <button
        type="button"
        onClick={() => onSelect(day.date)}
        aria-label={cellLabel(day)}
        aria-current={day.isToday ? 'date' : undefined}
        data-testid={`day-${day.date}`}
        className={cn(
          'flex h-full min-h-16 w-full flex-col items-stretch gap-0.5 p-1 text-left transition-colors sm:min-h-24 sm:p-1.5',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sage-600',
          outside && 'opacity-45',
          day.cookHoliday && 'bg-plum-50/60',
          hasParva && 'bg-saffron-50',
          selected ? 'ring-2 ring-sage-600 ring-inset' : 'hover:bg-cream-100',
        )}
      >
        <span className="flex items-center gap-1">
          <span
            className={cn(
              'inline-flex size-6 items-center justify-center rounded-full text-sm',
              day.isToday && 'bg-sage-700 font-semibold text-white',
              !day.isToday && strongHoliday && 'font-semibold text-terracotta-700',
            )}
          >
            {Number(day.date.slice(8))}
          </span>
          {day.jain && (
            <span className="hidden truncate text-[0.68rem] text-ink-subtle sm:inline">
              {shortTithi(day.jain.tithi)}
            </span>
          )}
        </span>
        {/* Phone: compact markers. Wider screens: short labels. */}
        <span className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
          {hasParva && <span className="h-1.5 w-3 rounded-full bg-saffron-500" />}
          {day.superseded.length > 0 && (
            <span
              className="h-1.5 w-3 rounded-full border border-ink-subtle"
              data-marker="superseded"
            />
          )}
          {day.observances.length > 0 && <span className="size-1.5 rounded-full bg-saffron-700" />}
          {verifiedHolidays.length > 0 && (
            <span
              className={cn(
                'size-1.5 rounded-full',
                strongHoliday ? 'bg-terracotta-500' : 'bg-ink-subtle',
              )}
              data-marker="holiday"
            />
          )}
          {unverifiedHolidays.length > 0 && (
            <span
              className="size-2 rounded-full border-[1.5px] border-danger-500"
              data-marker="unverified-holiday"
            />
          )}
        </span>
        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex" aria-hidden>
          {day.parvas.map((p) => (
            <span
              key={`${p.paksha}${p.parva}`}
              className={cn(
                'rounded px-1 text-[0.7rem] leading-4 font-semibold break-words',
                p.status === 'verified'
                  ? 'bg-saffron-200 text-saffron-800'
                  : 'border border-dashed border-saffron-500 text-saffron-800',
              )}
            >
              {PAKSHA_LABEL[p.paksha]} {PARVA_LABEL[p.parva]}
              {p.status === 'needs_review' && ' ⚠'}
            </span>
          ))}
          {day.superseded.map((c) => (
            <span
              key={`sup-${c.paksha}${c.parva}`}
              className="truncate text-[0.7rem] leading-4 text-ink-subtle line-through"
            >
              {PAKSHA_LABEL[c.paksha]} {PARVA_LABEL[c.parva]} (calc.)
            </span>
          ))}
          {day.observances.map((o) => (
            <span
              key={o.id}
              className="truncate text-[0.7rem] leading-4 font-medium text-saffron-800"
            >
              {o.name}
            </span>
          ))}
          {day.holidays.slice(0, 2).map((h) => (
            <span
              key={h.name}
              className={cn(
                'truncate text-[0.7rem] leading-4',
                !h.verified
                  ? 'text-danger-700 underline decoration-dashed underline-offset-2'
                  : h.strong
                    ? 'text-terracotta-700'
                    : 'text-ink-muted',
              )}
              data-marker={h.verified ? undefined : 'unverified-holiday'}
            >
              {h.name}
              {!h.verified && ' (unverified)'}
            </span>
          ))}
          {day.holidays.length > 2 && (
            <span className="text-[0.7rem] leading-4 text-ink-subtle">
              +{day.holidays.length - 2} more
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

function WeekList({
  days,
  selected,
  onSelect,
}: {
  days: CalendarDay[];
  selected: IsoDate;
  onSelect: (d: IsoDate) => void;
}) {
  return (
    <ul className="space-y-2" data-testid="week-list">
      {days.map((day) => (
        <li key={day.date}>
          <button
            type="button"
            onClick={() => onSelect(day.date)}
            aria-label={cellLabel(day)}
            aria-current={day.isToday ? 'date' : undefined}
            aria-pressed={day.date === selected}
            data-testid={`day-${day.date}`}
            className={cn(
              'flex w-full flex-wrap items-start gap-x-3 gap-y-1.5 rounded-2xl border bg-white p-3 text-left',
              day.date === selected
                ? 'border-sage-600 ring-1 ring-sage-600'
                : 'border-cream-300 hover:bg-cream-50',
              day.parvas.length > 0 && 'bg-saffron-50',
              day.cookHoliday && day.parvas.length === 0 && 'bg-plum-50/60',
            )}
          >
            <span className="w-14 shrink-0">
              <span className="block text-xs text-ink-muted">{weekdayShort(day.date)}</span>
              <span
                className={cn(
                  'inline-flex size-8 items-center justify-center rounded-full text-lg font-semibold',
                  day.isToday && 'bg-sage-700 text-white',
                )}
              >
                {Number(day.date.slice(8))}
              </span>
            </span>
            <span className="min-w-0 flex-1 space-y-1 text-sm" aria-hidden>
              {day.jain && <span className="block text-ink-muted">{day.jain.label}</span>}
              {day.parvas.length > 0 && (
                <span className="flex flex-wrap gap-1.5">
                  {day.parvas.map((p) => (
                    <ParvaBadge key={`${p.paksha}${p.parva}`} parva={p} />
                  ))}
                </span>
              )}
              {day.superseded.map((c) => (
                <span key={`sup-${c.paksha}${c.parva}`} className="block text-xs text-ink-subtle">
                  Calculated {parvaName(c)} — superseded by your date on{' '}
                  {formatShortDate(c.protectedDate)}
                </span>
              ))}
              {day.observances.map((o) => (
                <span key={o.id} className="block font-medium text-saffron-800">
                  {o.name}
                </span>
              ))}
              {day.holidays.map((h) => (
                <span key={h.name} className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={
                      !h.verified
                        ? 'text-danger-700 underline decoration-dashed underline-offset-2'
                        : h.strong
                          ? 'font-medium text-terracotta-700'
                          : 'text-ink'
                    }
                  >
                    {h.name}
                  </span>
                  {[...new Set(h.entries.map((e) => e.type))].map((t) => (
                    <HolidayTypeBadge key={t} type={t} verified={h.verified} />
                  ))}
                  {!h.verified && <StatusText />}
                </span>
              ))}
              {day.cookHoliday && <span className="block text-plum-700">Cook Holiday</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function StatusText() {
  return <span className="text-xs font-semibold text-danger-700">Unverified</span>;
}

function Legend() {
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-muted"
      data-testid="legend"
    >
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded border border-dashed border-saffron-500 bg-saffron-50" />{' '}
        Parva (calculated)
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded bg-saffron-200" /> Parva (verified)
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded border border-ink-subtle" /> Calculation superseded by your
        date
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-terracotta-500" /> Public holiday
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full border-[1.5px] border-danger-500" /> Unverified holiday
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded bg-plum-50" /> Cook Holiday
      </span>
      <span className="inline-flex items-center gap-1.5">
        <StatusBadge status="provisional" /> until checked against the printed calendar
      </span>
      <span className="inline-flex items-center gap-1.5">
        <StatusBadge status="needs_review" /> check this one carefully
      </span>
    </div>
  );
}
