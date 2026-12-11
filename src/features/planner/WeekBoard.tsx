import { useState, type DragEvent, type MouseEvent } from 'react';
import {
  Bike,
  CircleSlash,
  Copy,
  GripVertical,
  Moon,
  Plus,
  Trash2,
  TreePalm,
  type LucideIcon,
} from 'lucide-react';
import { m } from 'motion/react';
import { FoodImage } from '@/components/media/FoodImage';
import type { MediaKey } from '@/lib/media/manifest';
import { Badge } from '@/components/ui';
import {
  SLOT_LABEL,
  STATUS_INFO,
  summariseItems,
  type MealSlot,
  type MealStatus,
} from '@/domain/meals';
import { cn } from '@/lib/cn';
import { formatLongDate, weekdayOf, type IsoDate } from '@/lib/dates';
import { SPRING } from '@/lib/motion/spring';
import type { MealPlan } from './api';
import type { DishIndex } from './hooks';
import { mealLabel, mealPhoto, mealPhotos } from './media';

const SLOTS: MealSlot[] = ['lunch', 'dinner'];

const DAY_MIME = 'application/x-mealmate-day';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function dateParts(date: IsoDate) {
  const [, month, day] = date.split('-').map(Number) as [number, number, number];
  return { weekday: WEEKDAY_SHORT[weekdayOf(date)]!, day, month: MONTH_SHORT[month - 1]! };
}

/** Statuses without dishes get an icon tile instead of a photo. */
const STATUS_TILE: Partial<Record<MealStatus, { icon: LucideIcon; tone: string }>> = {
  outside_food: { icon: Bike, tone: 'bg-peach-200 text-peach-700' },
  skipped: { icon: CircleSlash, tone: 'bg-cream-200 text-ink-muted' },
  fasting: { icon: Moon, tone: 'bg-ink-900 text-lime-300' },
  cook_holiday: { icon: TreePalm, tone: 'bg-plum-50 text-plum-700' },
};

export interface DragState {
  from: IsoDate | null;
  over: IsoDate | null;
}

/**
 * Seven-day board: one card per day with lunch and dinner. Desktop ≥1280px shows the whole week
 * as seven columns; tablets two columns; phones a single column with the two meals side by side.
 */
export function WeekBoard({
  dates,
  today,
  isHoliday,
  plans,
  index,
  canPlan,
  onOpen,
  onClear,
  onCopy,
  onDropDay,
}: {
  dates: IsoDate[];
  today: IsoDate;
  isHoliday: (date: IsoDate) => boolean;
  plans: Map<string, MealPlan>;
  index: DishIndex;
  canPlan: boolean;
  onOpen: (date: IsoDate, slot: MealSlot) => void;
  onClear: (planId: string, slot: MealSlot) => void;
  onCopy: (date: IsoDate) => void;
  /** Drag-and-drop shortcut: opens the (validated) copy flow with this target preset. */
  onDropDay: (from: IsoDate, to: IsoDate) => void;
}) {
  const [drag, setDrag] = useState<DragState>({ from: null, over: null });
  return (
    <ol
      data-testid="week-board"
      className="stagger grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-7 xl:gap-2.5"
    >
      {dates.map((date) => (
        <DayCard
          key={date}
          date={date}
          isToday={date === today}
          isPast={date < today}
          holiday={isHoliday(date)}
          plans={plans}
          index={index}
          canPlan={canPlan}
          drag={drag}
          setDrag={setDrag}
          onOpen={(slot) => onOpen(date, slot)}
          onClear={onClear}
          onCopy={() => onCopy(date)}
          onDropDay={onDropDay}
        />
      ))}
    </ol>
  );
}

function DayCard({
  date,
  isToday,
  isPast,
  holiday,
  plans,
  index,
  canPlan,
  drag,
  setDrag,
  onOpen,
  onClear,
  onCopy,
  onDropDay,
}: {
  date: IsoDate;
  isToday: boolean;
  isPast: boolean;
  holiday: boolean;
  plans: Map<string, MealPlan>;
  index: DishIndex;
  canPlan: boolean;
  drag: DragState;
  setDrag: (next: DragState) => void;
  onOpen: (slot: MealSlot) => void;
  onClear: (planId: string, slot: MealSlot) => void;
  onCopy: () => void;
  onDropDay: (from: IsoDate, to: IsoDate) => void;
}) {
  const hasAny = SLOTS.some((s) => plans.has(`${date}/${s}`));
  const { weekday, day, month } = dateParts(date);
  const canDrag = canPlan && hasAny;
  const isDropTarget = canPlan && drag.from !== null && drag.from !== date;
  const isOver = isDropTarget && drag.over === date;

  function onDragStart(e: DragEvent<HTMLDivElement>) {
    e.dataTransfer.setData(DAY_MIME, date);
    e.dataTransfer.effectAllowed = 'copy';
    setDrag({ from: date, over: null });
  }

  const dropHandlers = isDropTarget
    ? {
        onDragOver: (e: DragEvent<HTMLLIElement>) => {
          if (!e.dataTransfer.types.includes(DAY_MIME)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (drag.over !== date) setDrag({ ...drag, over: date });
        },
        onDragLeave: (e: DragEvent<HTMLLIElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDrag({ ...drag, over: null });
          }
        },
        onDrop: (e: DragEvent<HTMLLIElement>) => {
          e.preventDefault();
          const from = e.dataTransfer.getData(DAY_MIME);
          setDrag({ from: null, over: null });
          if (from && from !== date) onDropDay(from, date);
        },
      }
    : {};

  return (
    <li id={`plan-${date}`} className="scroll-mt-24 xl:min-w-0" {...dropHandlers}>
      <div
        data-testid={`day-${date}`}
        className={cn(
          'relative flex h-full flex-col rounded-[1.6rem] p-2.5 transition-[box-shadow,background-color,transform] duration-300 sm:p-3 xl:p-2',
          holiday
            ? 'bg-plum-50 ring-1 ring-plum-500/15'
            : 'bg-white shadow-[var(--shadow-card)] ring-1 ring-ink-900/[0.04]',
          isToday && 'ring-2 ring-ink-900',
          isPast && !isToday && 'opacity-[0.88]',
          isDropTarget && 'outline-2 outline-offset-2 outline-dashed outline-lime-400',
          isOver && 'scale-[1.015] bg-lime-100 outline-solid',
        )}
      >
        <div className="flex items-start gap-2 px-1.5 pt-1 pb-2.5 xl:px-1">
          <h3
            className="flex items-baseline gap-1.5 xl:flex-col xl:gap-0"
            aria-label={formatLongDate(date)}
          >
            <span
              className={cn(
                'text-[11px] font-bold tracking-[0.14em] uppercase',
                holiday ? 'text-plum-700' : 'text-ink-subtle',
              )}
            >
              {weekday}
            </span>
            <span className="font-display text-[1.65rem] leading-none font-extrabold tracking-tight text-ink">
              {day}
            </span>
            <span className="text-xs font-semibold text-ink-muted xl:hidden 2xl:inline">
              {month}
            </span>
          </h3>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 xl:flex-col xl:items-end">
            {isToday && <Badge tone="sage">Today</Badge>}
            {holiday && <Badge tone="plum">Cook Holiday</Badge>}
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-2 xl:grid-cols-1 xl:content-start">
          {SLOTS.map((slot) => (
            <SlotCard
              key={slot}
              slot={slot}
              date={date}
              plan={plans.get(`${date}/${slot}`) ?? null}
              holiday={holiday}
              index={index}
              canPlan={canPlan}
              onClick={() => onOpen(slot)}
              onClear={onClear}
            />
          ))}
        </div>

        {canPlan && hasAny && (
          <div className="mt-2 flex items-center gap-1 px-0.5">
            {canDrag && (
              <div
                draggable
                onDragStart={onDragStart}
                onDragEnd={() => setDrag({ from: null, over: null })}
                title="Drag onto another day to copy it"
                className="hidden h-9 cursor-grab items-center gap-1 rounded-full px-2 text-xs font-semibold text-ink-subtle hover:bg-cream-200/70 hover:text-ink active:cursor-grabbing [@media(pointer:fine)]:flex"
              >
                <GripVertical className="size-4" aria-hidden />
                <span className="xl:sr-only">Drag to copy</span>
              </div>
            )}
            <button
              type="button"
              aria-label={`Copy ${formatLongDate(date)}`}
              onClick={onCopy}
              className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-muted transition-colors hover:bg-cream-200/80 hover:text-ink xl:h-9 xl:px-2.5"
            >
              <Copy className="size-4" aria-hidden />
              <span className="hidden sm:inline xl:hidden 2xl:inline">Copy day</span>
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

function SlotCard({
  slot,
  date,
  plan,
  holiday,
  index,
  canPlan,
  onClick,
  onClear,
}: {
  slot: MealSlot;
  date: IsoDate;
  plan: MealPlan | null;
  holiday: boolean;
  index: DishIndex;
  canPlan: boolean;
  onClick: () => void;
  onClear: (planId: string, slot: MealSlot) => void;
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
  const label = `${SLOT_LABEL[slot]} on ${formatLongDate(date)}`;
  const isDraft = plan?.approval === 'draft';
  const isSuggested =
    !!plan &&
    (plan.source === 'quick_suggestion' || plan.source === 'fill_week' || plan.source === 'random');
  const showMeta = isDraft || !!plan?.notes;

  const meta = showMeta && (
    <span className="mt-1.5 flex flex-wrap items-center gap-1">
      {isDraft && <Badge tone="amber">Draft</Badge>}
      {isSuggested && <Badge tone="info">Suggested</Badge>}
      {plan?.notes && (
        <span className="block w-full truncate text-[11px] text-ink-muted italic">
          {plan.notes}
        </span>
      )}
    </span>
  );

  // Not planned yet: an inviting empty tile.
  if (!plan) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
          'group flex min-h-[7.5rem] w-full flex-col items-start justify-between gap-3 rounded-2xl border-[1.5px] border-dashed p-3 text-left transition-all duration-300',
          'hover:-translate-y-0.5 hover:border-solid hover:shadow-[var(--shadow-card)] active:scale-[0.98]',
          holiday
            ? 'border-plum-500/30 bg-white/50 hover:border-plum-500/50 hover:bg-white'
            : 'border-cream-300 bg-cream-50 hover:border-ink-900 hover:bg-white',
        )}
      >
        <SlotLabel slot={slot} />
        <span className="flex w-full items-end justify-between gap-2">
          <span className={cn('text-sm font-medium', holiday ? 'text-plum-700' : 'text-ink-muted')}>
            {statusText}
          </span>
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-full transition-all duration-300 group-hover:rotate-90',
              holiday
                ? 'bg-plum-500/10 text-plum-700'
                : 'bg-ink-900 text-lime-300 group-hover:bg-lime-300 group-hover:text-ink-950',
            )}
            aria-hidden
          >
            <Plus className="size-4" />
          </span>
        </span>
      </button>
    );
  }

  // A meal without dishes (eating out, skipped, fasting, cook holiday, unplanned).
  if (!summary) {
    const tile = STATUS_TILE[plan.status];
    const Icon = tile?.icon;
    return (
      <div className="group relative flex min-h-[7.5rem] w-full flex-col justify-between gap-3 rounded-2xl bg-cream-100 p-3 text-left ring-1 ring-cream-300/70 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]">
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          className="flex flex-1 flex-col justify-between gap-3 active:scale-[0.98]"
        >
          <span className="flex items-center justify-between gap-2">
            <SlotLabel slot={slot} />
            {Icon && (
              <span
                className={cn('grid size-8 place-items-center rounded-full', tile.tone)}
                aria-hidden
              >
                <Icon className="size-4" />
              </span>
            )}
          </span>
          <span>
            <span className="block text-sm font-semibold text-ink">{statusText}</span>
            {meta}
          </span>
        </button>
        {canPlan && (
          <ClearSlotButton planId={plan.id} slot={slot} onClear={onClear} />
        )}
      </div>
    );
  }

  // A planned meal: photo-led card.
  const photos = mealPhotos(plan.items, index);
  return (
    <div
      className={cn(
        'group relative flex w-full flex-col overflow-hidden rounded-2xl bg-white text-left ring-1 transition-all duration-300',
        'hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]',
        isDraft ? 'ring-2 ring-amber-700/45' : 'ring-ink-900/[0.06]',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className="flex w-full flex-col active:scale-[0.98]"
      >
        <span className="relative block w-full">
          {photos.length > 1 ? (
            <MealPhotoGrid photos={photos} />
          ) : (
            <FoodImage
              mediaKey={mealPhoto(plan.items, index)}
              label={mealLabel(plan.items, index)}
              zoom
              sizes="(min-width: 1280px) 150px, (min-width: 768px) 200px, 50vw"
              className="aspect-[4/3] w-full"
            />
          )}
          <span
            className="absolute inset-0 bg-gradient-to-b from-ink-950/35 via-transparent to-transparent"
            aria-hidden
          />
          <span className="absolute top-2 left-2">
            <SlotLabel slot={slot} onPhoto />
          </span>
          {isDraft && (
            <m.span
              className="absolute top-2 right-2 size-2.5 rounded-full bg-amber-50 ring-2 ring-amber-700"
              animate={{ scale: [1, 1.25, 1] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              aria-hidden
            />
          )}
        </span>
        <span className="block p-2.5">
          <span className="line-clamp-3 block text-[13px] leading-snug font-semibold text-ink">
            {summary}
          </span>
          {statusText && <span className="mt-0.5 block text-xs text-ink-muted">{statusText}</span>}
          {meta}
        </span>
      </button>
      {canPlan && (
        <ClearSlotButton planId={plan.id} slot={slot} onClear={onClear} />
      )}
    </div>
  );
}

function MealPhotoGrid({ photos }: { photos: { key: MediaKey; label: string }[] }) {
  const show = photos.slice(0, 4);
  const count = show.length;
  return (
    <span
      className={cn(
        'grid aspect-[4/3] w-full',
        count === 2 && 'grid-cols-2',
        count === 3 && 'grid-cols-2 grid-rows-2',
        count >= 4 && 'grid-cols-2 grid-rows-2',
      )}
    >
      {show.map((p, i) => (
        <FoodImage
          key={p.key}
          mediaKey={p.key}
          label={p.label}
          sizes="(min-width: 1280px) 80px, (min-width: 768px) 100px, 25vw"
          className={cn(
            'w-full',
            count === 2 && 'h-full',
            count === 3 && i === 0 && 'row-span-2 h-full',
            count === 3 && i > 0 && 'h-full',
          )}
        />
      ))}
    </span>
  );
}

function ClearSlotButton({
  planId,
  slot,
  onClear,
}: {
  planId: string;
  slot: MealSlot;
  onClear: (planId: string, slot: MealSlot) => void;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <span className="flex items-center justify-end gap-1 px-2 pb-1.5">
        <span className="mr-auto text-[11px] font-medium text-danger-700">Clear?</span>
        <button
          type="button"
          className="rounded-lg bg-danger-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-danger-700"
          onClick={(e: MouseEvent) => {
            e.stopPropagation();
            onClear(planId, slot);
          }}
        >
          Yes
        </button>
        <button
          type="button"
          className="rounded-lg bg-cream-200 px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-cream-300"
          onClick={(e: MouseEvent) => {
            e.stopPropagation();
            setConfirming(false);
          }}
        >
          No
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={`Clear ${SLOT_LABEL[slot].toLowerCase()}`}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        setConfirming(true);
      }}
      className="absolute top-2 right-2 z-10 grid size-7 place-items-center rounded-full bg-ink-900/60 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-danger-600 group-hover:opacity-100"
    >
      <Trash2 className="size-3.5" aria-hidden />
    </button>
  );
}

function SlotLabel({ slot, onPhoto = false }: { slot: MealSlot; onPhoto?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full px-2.5 text-[10px] font-bold tracking-[0.14em] uppercase',
        onPhoto ? 'glass text-white' : 'bg-white/80 text-ink-muted ring-1 ring-cream-300/70',
      )}
    >
      {SLOT_LABEL[slot]}
    </span>
  );
}

/**
 * Compact week overview for phones/tablets: tap a day to jump to it. Each day shows two dots
 * (lunch, dinner): filled = planned, ring = draft, faint = empty.
 */
export function WeekStrip({
  dates,
  today,
  isHoliday,
  plans,
}: {
  dates: IsoDate[];
  today: IsoDate;
  isHoliday: (date: IsoDate) => boolean;
  plans: Map<string, MealPlan>;
}) {
  function jump(date: IsoDate) {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById(`plan-${date}`)
      ?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  return (
    <nav
      aria-label="Jump to a day"
      className="no-scrollbar -mx-4 mb-4 overflow-x-auto px-4 xl:hidden"
    >
      <ul className="flex min-w-max gap-2">
        {dates.map((date) => {
          const { weekday, day } = dateParts(date);
          const isToday = date === today;
          const holiday = isHoliday(date);
          return (
            <li key={date}>
              <button
                type="button"
                onClick={() => jump(date)}
                aria-label={`Jump to ${formatLongDate(date)}`}
                className={cn(
                  'relative flex h-[4.5rem] w-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-center transition-transform active:scale-95',
                  isToday
                    ? 'text-ink-950'
                    : holiday
                      ? 'bg-plum-50 text-plum-700'
                      : 'bg-white text-ink ring-1 ring-cream-300/70',
                )}
              >
                {isToday && (
                  <m.span
                    layoutId="week-strip-today"
                    className="absolute inset-0 rounded-2xl bg-lime-300"
                    transition={SPRING.snappy}
                    aria-hidden
                  />
                )}
                <span className="relative text-[10px] font-bold tracking-[0.12em] uppercase opacity-75">
                  {weekday}
                </span>
                <span className="relative font-display text-lg leading-none font-extrabold">
                  {day}
                </span>
                <span className="relative mt-1 flex gap-1" aria-hidden>
                  {SLOTS.map((slot) => {
                    const plan = plans.get(`${date}/${slot}`);
                    return (
                      <span
                        key={slot}
                        className={cn(
                          'size-1.5 rounded-full',
                          !plan
                            ? 'bg-current opacity-20'
                            : plan.approval === 'draft'
                              ? 'ring-1 ring-current'
                              : 'bg-current',
                        )}
                      />
                    );
                  })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
