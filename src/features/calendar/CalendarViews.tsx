import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { Sparkles, UtensilsCrossed } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { PARVA_LABEL } from '@/domain/calendar/conventions';
import { parvaName } from '@/domain/calendar/provider';
import { PAKSHA_LABEL } from '@/domain/calendar/tithi';
import { cn } from '@/lib/cn';
import { formatShortDate, type IsoDate } from '@/lib/dates';
import { SPRING } from '@/lib/motion/spring';
import { HolidayTypeBadge, ParvaBadge, StatusBadge } from './badges';
import type { CalendarDay } from './hooks';
import { cellLabel, COOK_HOLIDAY_BG, shortTithi, weekdayShort } from './calendar-format';
import type { DayMeal, DayMeals } from './useRangeMeals';

function SelectedRing({ id, className }: { id: string; className?: string }) {
  return (
    <m.span
      layoutId={id}
      transition={SPRING.snappy}
      aria-hidden
      className={cn(
        'pointer-events-none absolute rounded-2xl ring-2 ring-ink-900 ring-inset',
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Month                                                                                       */
/* ------------------------------------------------------------------------------------------ */

export function MonthGrid({
  days,
  month,
  selected,
  meals,
  onSelect,
}: {
  days: CalendarDay[];
  month: string;
  selected: IsoDate;
  meals: Map<IsoDate, DayMeals>;
  onSelect: (d: IsoDate) => void;
}) {
  const header = days.slice(0, 7);
  return (
    <div
      role="grid"
      aria-label="Month"
      className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)] ring-1 ring-ink-900/[0.05]"
      data-testid="month-grid"
    >
      <div role="row" className="grid grid-cols-7 bg-ink-900">
        {header.map((d) => (
          <div
            key={d.date}
            role="columnheader"
            className={cn(
              'py-2.5 text-center text-[11px] font-semibold tracking-[0.14em] uppercase',
              d.cookHoliday ? 'text-peach-300' : 'text-ink-300',
            )}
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
              meals={meals.get(day.date)}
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

function MealDots({ meals }: { meals: DayMeals | undefined }) {
  const list = (['lunch', 'dinner'] as const)
    .map((slot) => meals?.[slot])
    .filter((x): x is DayMeal => !!x);
  if (list.length === 0) return null;
  return (
    <>
      {/* Phone: a single lime pip says "meals planned". */}
      <span className="mt-auto flex gap-0.5 sm:hidden" aria-hidden>
        {list.map((meal) => (
          <span
            key={meal.slot}
            className={cn(
              'h-1 w-2.5 rounded-full',
              meal.approval === 'draft' ? 'bg-amber-700/50' : 'bg-lime-600',
            )}
          />
        ))}
      </span>
      {/* Wider screens: overlapping photo stack of lunch and dinner. */}
      <span className="mt-auto hidden items-center pt-1 sm:flex" aria-hidden>
        {list.map((meal, i) => (
          <FoodImage
            key={meal.slot}
            mediaKey={meal.hasDishes ? meal.mediaKey : null}
            label={meal.label}
            sizes="32px"
            className={cn(
              'size-6 rounded-full text-[8px] ring-2 lg:size-7',
              meal.approval === 'draft'
                ? 'ring-amber-50 outline-1 outline-dashed outline-amber-700'
                : 'ring-white',
              i > 0 && '-ml-2',
            )}
          />
        ))}
      </span>
    </>
  );
}

function DayCell({
  day,
  meals,
  outside,
  selected,
  onSelect,
}: {
  day: CalendarDay;
  meals: DayMeals | undefined;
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
        aria-label={cellLabel(day, meals)}
        aria-current={day.isToday ? 'date' : undefined}
        data-testid={`day-${day.date}`}
        className={cn(
          'relative flex h-full min-h-[4.25rem] w-full flex-col items-stretch gap-1 p-1 text-left transition-colors duration-200 sm:min-h-[6.75rem] sm:p-2 lg:min-h-[7.5rem]',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600',
          outside && 'opacity-50',
          day.cookHoliday && COOK_HOLIDAY_BG,
          hasParva && 'bg-saffron-50',
          !selected && 'hover:bg-cream-100',
        )}
      >
        {selected && <SelectedRing id="calendar-selected" className="inset-0.5 sm:inset-1" />}
        <span className="flex items-center gap-1">
          <span
            className={cn(
              'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
              day.isToday && 'bg-ink-900 font-bold text-lime-300 shadow-[var(--shadow-glow-lime)]',
              !day.isToday && strongHoliday && 'font-bold text-terracotta-700',
            )}
          >
            {Number(day.date.slice(8))}
          </span>
          {day.jain && (
            <span className="hidden truncate text-[0.68rem] font-medium text-ink-subtle sm:inline">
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
                'rounded-md px-1.5 text-[0.7rem] leading-[1.15rem] font-semibold break-words',
                p.status === 'verified'
                  ? 'bg-saffron-200 text-saffron-800'
                  : 'border border-dashed border-saffron-500 bg-white/60 text-saffron-800',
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
              className="truncate text-[0.7rem] leading-4 font-semibold text-saffron-800"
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
                    ? 'font-semibold text-terracotta-700'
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
          {day.cookHoliday && (
            <span className="text-[0.68rem] leading-4 font-semibold text-plum-700">Cook off</span>
          )}
        </span>
        <MealDots meals={meals} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Week                                                                                        */
/* ------------------------------------------------------------------------------------------ */

function WeekMeal({ meal, slot }: { meal: DayMeal | undefined; slot: 'lunch' | 'dinner' }) {
  return (
    <span
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-2xl p-1.5 pr-3',
        meal ? 'bg-cream-100' : 'border border-dashed border-cream-300',
      )}
    >
      {meal ? (
        <FoodImage
          mediaKey={meal.hasDishes ? meal.mediaKey : null}
          label={meal.label}
          sizes="56px"
          className="size-11 shrink-0 rounded-xl text-[10px] sm:size-12"
        />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream-100 text-ink-subtle sm:size-12">
          <UtensilsCrossed className="size-4" />
        </span>
      )}
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-ink-subtle uppercase">
          {slot === 'lunch' ? 'Lunch' : 'Dinner'}
          {meal?.approval === 'draft' && (
            <span className="rounded-full bg-amber-50 px-1.5 tracking-normal text-amber-700 normal-case">
              Draft
            </span>
          )}
        </span>
        <span
          className={cn(
            'block truncate text-sm font-semibold',
            meal ? 'text-ink' : 'font-medium text-ink-subtle',
          )}
        >
          {meal ? meal.text : 'Not planned'}
        </span>
      </span>
    </span>
  );
}

export function WeekList({
  days,
  selected,
  meals,
  onSelect,
}: {
  days: CalendarDay[];
  selected: IsoDate;
  meals: Map<IsoDate, DayMeals>;
  onSelect: (d: IsoDate) => void;
}) {
  return (
    <ul className="stagger space-y-2.5" data-testid="week-list">
      {days.map((day) => {
        const isSelected = day.date === selected;
        const strongHoliday = day.holidays.some((h) => h.strong);
        const dayMeals = meals.get(day.date);
        return (
          <li key={day.date}>
            <button
              type="button"
              onClick={() => onSelect(day.date)}
              aria-label={cellLabel(day, dayMeals)}
              aria-current={day.isToday ? 'date' : undefined}
              aria-pressed={isSelected}
              data-testid={`day-${day.date}`}
              className={cn(
                'group relative flex w-full flex-wrap items-stretch gap-3 rounded-[1.75rem] p-3 text-left ring-1 transition-[box-shadow,background-color] duration-200 sm:flex-nowrap sm:gap-4 sm:p-3.5',
                'ring-ink-900/[0.06] hover:shadow-[var(--shadow-card)]',
                day.parvas.length > 0
                  ? 'bg-saffron-50'
                  : day.cookHoliday
                    ? COOK_HOLIDAY_BG
                    : 'bg-white',
              )}
            >
              {isSelected && (
                <SelectedRing id="calendar-week-selected" className="inset-0 rounded-[1.75rem]" />
              )}
              <span
                className={cn(
                  'flex w-16 shrink-0 flex-col items-center justify-center rounded-2xl py-2',
                  day.isToday ? 'bg-ink-900 text-cream-50' : 'bg-white/70 ring-1 ring-cream-300/70',
                )}
                aria-hidden
              >
                <span
                  className={cn(
                    'text-[10px] font-semibold tracking-[0.16em] uppercase',
                    day.isToday ? 'text-ink-300' : 'text-ink-subtle',
                  )}
                >
                  {weekdayShort(day.date)}
                </span>
                <span
                  className={cn(
                    'font-display text-[1.75rem] leading-none font-extrabold',
                    day.isToday
                      ? 'text-lime-300'
                      : strongHoliday
                        ? 'text-terracotta-700'
                        : 'text-ink',
                  )}
                >
                  {Number(day.date.slice(8))}
                </span>
              </span>
              <span className="min-w-0 flex-1 space-y-1.5 self-center text-sm" aria-hidden>
                {day.jain && (
                  <span className="flex items-center gap-1.5 text-ink-muted">
                    <Sparkles className="size-3.5 text-saffron-700" />
                    {day.jain.label}
                  </span>
                )}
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
                  <span key={o.id} className="block font-semibold text-saffron-800">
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
                            ? 'font-semibold text-terracotta-700'
                            : 'text-ink'
                      }
                    >
                      {h.name}
                    </span>
                    {[...new Set(h.entries.map((e) => e.type))].map((t) => (
                      <HolidayTypeBadge key={t} type={t} verified={h.verified} />
                    ))}
                    {!h.verified && (
                      <span className="text-xs font-semibold text-danger-700">Unverified</span>
                    )}
                  </span>
                ))}
                {day.cookHoliday && (
                  <span className="inline-flex rounded-full bg-plum-50 px-2.5 py-0.5 text-xs font-semibold text-plum-700 ring-1 ring-plum-500/20">
                    Cook Holiday
                  </span>
                )}
                {!day.jain &&
                  day.parvas.length === 0 &&
                  day.holidays.length === 0 &&
                  day.observances.length === 0 &&
                  !day.cookHoliday && (
                    <span className="block text-ink-subtle">No special marks</span>
                  )}
              </span>
              <span
                className="grid w-full shrink-0 grid-cols-2 gap-2 sm:w-[19rem] lg:w-[17rem] xl:w-[21rem]"
                aria-hidden
              >
                <WeekMeal slot="lunch" meal={dayMeals?.lunch} />
                <WeekMeal slot="dinner" meal={dayMeals?.dinner} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Legend — colour is always paired with a swatch shape and words.                             */
/* ------------------------------------------------------------------------------------------ */

function LegendItem({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-cream-300/70">
      {swatch}
      <span>{children}</span>
    </li>
  );
}

export function Legend() {
  return (
    <div className="mt-4" data-testid="legend">
      <h3 className="sr-only">Legend</h3>
      <ul className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-muted">
        <LegendItem
          swatch={
            <span className="h-3 w-5 rounded border border-dashed border-saffron-500 bg-saffron-50" />
          }
        >
          Parva (calculated)
        </LegendItem>
        <LegendItem swatch={<span className="h-3 w-5 rounded bg-saffron-200" />}>
          Parva (verified)
        </LegendItem>
        <LegendItem swatch={<span className="h-3 w-5 rounded border border-ink-subtle" />}>
          Calculation superseded by your date
        </LegendItem>
        <LegendItem swatch={<span className="size-2.5 rounded-full bg-terracotta-500" />}>
          Public holiday
        </LegendItem>
        <LegendItem
          swatch={<span className="size-2.5 rounded-full border-[1.5px] border-danger-500" />}
        >
          Unverified holiday
        </LegendItem>
        <LegendItem swatch={<span className={cn('h-3 w-5 rounded', COOK_HOLIDAY_BG)} />}>
          Cook Holiday
        </LegendItem>
        <LegendItem swatch={<span className="h-1.5 w-3 rounded-full bg-lime-600" />}>
          Meals planned
        </LegendItem>
        <LegendItem swatch={<StatusBadge status="provisional" />}>
          until checked against the printed calendar
        </LegendItem>
        <LegendItem swatch={<StatusBadge status="needs_review" />}>
          check this one carefully
        </LegendItem>
      </ul>
    </div>
  );
}
