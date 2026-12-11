import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  BadgeCheck,
  CalendarClock,
  ExternalLink,
  Plus,
  Sunrise,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import {
  Alert,
  Badge,
  Button,
  Field,
  SelectInput,
  Skeleton,
  TextInput,
  useToast,
} from '@/components/ui';
import {
  ADJUSTMENT_TEXT,
  PARVA_LABEL,
  PARVAS,
  REVIEW_TEXT,
  type Parva,
} from '@/domain/calendar/conventions';
import { HOLIDAY_TYPE_INFO, REGION_LABEL } from '@/domain/calendar/holidays';
import { parvaName, SOURCE_LABEL, type DisplayParva } from '@/domain/calendar/provider';
import { PAKSHA_LABEL, tithiLabel, type Paksha } from '@/domain/calendar/tithi';
import { SLOT_LABEL } from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import { useCatalogue } from '@/features/inventory/hooks';
import { useDishIndex, usePlans } from '@/features/planner/hooks';
import { cn } from '@/lib/cn';
import { formatLongDate, formatShortDate, isIsoDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import {
  addManualDate,
  addObservance,
  moveProtectedDate,
  removeObservance,
  removeProtectedDate,
  verifyCalculatedDate,
} from './api';
import { HolidayTypeBadge, StatusBadge, UnverifiedBadge } from './badges';
import { useInvalidateCalendar, type CalendarDay, type CalendarSettings } from './hooks';
import { describeMeal } from './useRangeMeals';

function formatTime(instant: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(instant);
}

function formatMoment(instant: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(instant);
}

export function DayDetail({ day, settings }: { day: CalendarDay; settings: CalendarSettings }) {
  const { household } = useCurrentHousehold();
  const tz = household.timezone;
  const noMarks =
    day.parvas.length === 0 && day.holidays.length === 0 && day.observances.length === 0;

  return (
    <div className="space-y-6" data-testid="day-detail">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-ink-subtle uppercase">
          Selected day
        </p>
        <h2 className="text-2xl leading-tight font-extrabold tracking-tight">
          {formatLongDate(day.date)}
        </h2>
        {(day.isToday || day.cookHoliday) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {day.isToday && <Badge tone="sage">Today</Badge>}
            {day.cookHoliday && <Badge tone="plum">Cook Holiday</Badge>}
          </div>
        )}
      </div>

      <section aria-labelledby="jain-heading" className="space-y-3">
        <h3
          id="jain-heading"
          className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-ink-subtle uppercase"
        >
          Jain calendar
        </h3>
        {!settings.location ? (
          <Alert tone="info">
            Set the household's latitude and longitude in Household &amp; Settings to calculate
            tithis.
          </Alert>
        ) : day.jain ? (
          <div className="space-y-1.5 rounded-2xl bg-cream-100 p-4 text-sm">
            <p>
              <span className="font-semibold">Tithi at sunrise:</span> {day.jain.label}
              {day.jain.vriddhiSecond && (
                <span className="text-ink-muted"> (second day — vriddhi)</span>
              )}
            </p>
            {day.jain.kshaya.length > 0 && (
              <p className="text-ink-muted">
                Kshaya today: {day.jain.kshaya.map((t) => tithiLabel(t)).join(', ')} (no sunrise of
                its own)
              </p>
            )}
            {day.jain.sunrise && (
              <p className="flex items-center gap-1.5 text-ink-muted">
                <Sunrise className="size-4" aria-hidden /> Sunrise{' '}
                {formatTime(day.jain.sunrise, tz)} ·{' '}
                {settings.locationName ??
                  `${settings.location.latitude}, ${settings.location.longitude}`}
              </p>
            )}
            {day.jain.note && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-700 ring-1 ring-amber-700/15">
                Review: {day.jain.note} How this affects Chovdas depends on the Ek-tithi / Be-tithi
                convention, which isn't set yet.
              </p>
            )}
          </div>
        ) : null}

        {day.parvas.map((p) => (
          <ParvaCard key={`${p.paksha}-${p.parva}`} parva={p} settings={settings} />
        ))}

        {day.superseded.map((s) => (
          <div
            key={`${s.paksha}-${s.parva}`}
            className="space-y-1 rounded-2xl border border-dashed border-ink-200 bg-cream-50 px-4 py-3 text-sm text-ink-muted"
            data-testid={`superseded-${s.paksha}-${s.parva}`}
          >
            <p>
              <span className="font-medium text-ink">Calculated {parvaName(s)}</span> — superseded,
              for reference only
            </p>
            <p>
              The calculation places {parvaName(s)} on this day, but your protected date is{' '}
              <span className="font-medium text-ink">{formatShortDate(s.protectedDate)}</span> (
              {SOURCE_LABEL[s.protectedSource].toLowerCase()}), and that date is the one observed.
            </p>
          </div>
        ))}

        {day.observances.map((o) => (
          <ObservanceRow key={o.id} id={o.id} name={o.name} notes={o.notes} source={o.source} />
        ))}

        <AdminAddJain date={day.date} />
      </section>

      <section aria-labelledby="holiday-heading" className="space-y-2">
        <h3
          id="holiday-heading"
          className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-ink-subtle uppercase"
        >
          Holidays &amp; festivals
        </h3>
        {day.holidays.length === 0 ? (
          <p className="text-sm text-ink-muted">None in the lists you show.</p>
        ) : (
          <ul className="space-y-2">
            {day.holidays.map((g) => (
              <li
                key={g.name}
                className="rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-cream-300/70"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold">{g.name}</span>
                  {[...new Set(g.entries.map((e) => e.type))].map((t) => (
                    <HolidayTypeBadge key={t} type={t} verified={g.verified} />
                  ))}
                  {!g.verified && <UnverifiedBadge />}
                </div>
                <ul className="mt-1 space-y-1 text-xs text-ink-muted">
                  {g.entries.map((e) => (
                    <li key={e.id}>
                      {HOLIDAY_TYPE_INFO[e.type].label} · {REGION_LABEL[e.region]}
                      {!e.verified && ' · unverified'}
                      {e.description && <> — {e.description}</>}
                      {e.source && (
                        <>
                          {' '}
                          · Source:{' '}
                          {e.source.url ? (
                            <a
                              href={e.source.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-brand-700 underline-offset-2 hover:underline"
                            >
                              {e.source.publisher}
                              <ExternalLink className="size-3" aria-hidden />
                            </a>
                          ) : (
                            e.source.publisher
                          )}
                          {!e.source.official && ' (not official)'}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DayMeals date={day.date} />

      {noMarks && day.cookHoliday && (
        <p className="text-sm text-plum-700">
          The cook is off today. You can still plan a special meal.
        </p>
      )}
    </div>
  );
}

function ParvaCard({ parva, settings }: { parva: DisplayParva; settings: CalendarSettings }) {
  const { household, isAdmin } = useCurrentHousehold();
  const invalidate = useInvalidateCalendar();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [moving, setMoving] = useState(false);
  const [moveTo, setMoveTo] = useState<IsoDate>(parva.date);
  const tz = household.timezone;
  const c = parva.computed;

  async function run(key: string, fn: () => Promise<void>, done: string) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      await invalidate();
      toast.show({ title: done, tone: 'success' });
      setMoving(false);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="space-y-2 rounded-2xl border border-saffron-200 bg-saffron-50 px-4 py-3.5 text-sm shadow-[0_6px_20px_-12px_rgb(217_138_28/0.6)]"
      data-testid={`parva-${parva.paksha}-${parva.parva}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-display text-base font-extrabold text-saffron-800">
          {parvaName(parva)}
        </span>
        <StatusBadge status={parva.status} />
      </div>
      <p className="text-ink-muted">
        {SOURCE_LABEL[parva.source]}
        {parva.status === 'verified'
          ? '. Recalculation never changes this date.'
          : ` for ${settings.locationName ?? 'your location'}; not yet verified against your printed Jain calendar.`}
      </p>
      {c && ADJUSTMENT_TEXT[c.adjustment] && <p>{ADJUSTMENT_TEXT[c.adjustment]}</p>}
      {c && parva.status !== 'verified' && c.tithiStart && c.tithiEnd && (
        <p className="text-ink-muted">
          {PARVA_LABEL[parva.parva]} runs {formatMoment(c.tithiStart, tz)} –{' '}
          {formatMoment(c.tithiEnd, tz)}
        </p>
      )}
      {parva.status !== 'verified' &&
        c?.review.map((r) => (
          <p key={r} className="rounded-lg bg-danger-50 px-2.5 py-1.5 text-danger-700">
            {REVIEW_TEXT[r]}
          </p>
        ))}
      {parva.calculatedDate && (
        <p className="rounded-lg bg-info-50 px-2.5 py-1.5 text-info-700">
          The calculation gives {formatShortDate(parva.calculatedDate)} (shown there for reference).
          This verified date is the one observed.
        </p>
      )}
      {parva.stored?.notes && <p className="text-ink-muted">Note: {parva.stored.notes}</p>}
      {error && <Alert>{error}</Alert>}

      {isAdmin && (
        <div className="flex flex-wrap gap-2 pt-1">
          {parva.stored === null ? (
            settings.location && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'verify'}
                icon={<BadgeCheck className="size-4" aria-hidden />}
                onClick={() =>
                  void run(
                    'verify',
                    () =>
                      verifyCalculatedDate(
                        household.id,
                        parva,
                        settings.conventionCode,
                        settings.location!,
                      ),
                    `${parvaName(parva)} marked verified`,
                  )
                }
              >
                Matches printed calendar
              </Button>
            )
          ) : (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<CalendarClock className="size-4" aria-hidden />}
                onClick={() => setMoving((m) => !m)}
              >
                Move date
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'remove'}
                icon={<Trash2 className="size-4" aria-hidden />}
                onClick={() =>
                  void run(
                    'remove',
                    () => removeProtectedDate(parva.stored!.id),
                    'Verified date removed; the calculation applies again',
                  )
                }
              >
                Remove verification
              </Button>
            </>
          )}
        </div>
      )}
      {moving && parva.stored && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isIsoDate(moveTo)) return;
            void run('move', () => moveProtectedDate(parva.stored!.id, moveTo), 'Date moved');
          }}
        >
          <Field label="New date" className="min-w-40 flex-1">
            {(p) => (
              <TextInput
                {...p}
                type="date"
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" size="sm" loading={busy === 'move'}>
            Save
          </Button>
        </form>
      )}
    </div>
  );
}

function ObservanceRow({
  id,
  name,
  notes,
  source,
}: {
  id: string;
  name: string;
  notes: string | null;
  source: string;
}) {
  const { isAdmin } = useCurrentHousehold();
  const invalidate = useInvalidateCalendar();
  const [error, setError] = useState<string>();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-saffron-200 bg-white px-4 py-3 text-sm">
      <span className="font-medium">{name}</span>
      <Badge tone="sage">
        <BadgeCheck className="size-3.5" aria-hidden />
        {source === 'imported' ? 'From printed calendar' : 'Entered by admin'}
      </Badge>
      {notes && <span className="text-ink-muted">{notes}</span>}
      {isAdmin && (
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          aria-label={`Remove ${name}`}
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={async () => {
            try {
              await removeObservance(id);
              await invalidate();
            } catch (e) {
              setError(toUserMessage(e));
            }
          }}
        />
      )}
      {error && <Alert className="w-full">{error}</Alert>}
    </div>
  );
}

/** Admin: enter a parva date or observance from the printed calendar for this day. */
function AdminAddJain({ date }: { date: IsoDate }) {
  const { household, isAdmin } = useCurrentHousehold();
  const invalidate = useInvalidateCalendar();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'parva' | 'observance'>('parva');
  const [paksha, setPaksha] = useState<Paksha>('sud');
  const [parva, setParva] = useState<Parva>('atham');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!isAdmin) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (kind === 'observance' && !name.trim()) {
      setError('Give the observance a name');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (kind === 'parva') {
        await addManualDate(household.id, { date, paksha, parva, notes: notes.trim() || null });
      } else {
        await addObservance(household.id, { date, name: name.trim(), notes: notes.trim() || null });
      }
      await invalidate();
      toast.show({ title: 'Saved from the printed calendar', tone: 'success' });
      setOpen(false);
      setName('');
      setNotes('');
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button
        size="sm"
        variant="ghost"
        icon={<Plus className="size-4" aria-hidden />}
        onClick={() => setOpen(true)}
      >
        Add from printed calendar
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-cream-300">
      <p className="text-xs text-ink-muted">
        Enter only what your printed Jain calendar says for {formatShortDate(date)}.
      </p>
      <Field label="Type">
        {(p) => (
          <SelectInput {...p} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="parva">Parva date (Pacham / Atham / Chovdas)</option>
            <option value="observance">Observance (e.g. Paryushan, Samvatsari)</option>
          </SelectInput>
        )}
      </Field>
      {kind === 'parva' ? (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Paksha">
            {(p) => (
              <SelectInput
                {...p}
                value={paksha}
                onChange={(e) => setPaksha(e.target.value as Paksha)}
              >
                <option value="sud">{PAKSHA_LABEL.sud}</option>
                <option value="vad">{PAKSHA_LABEL.vad}</option>
              </SelectInput>
            )}
          </Field>
          <Field label="Parva">
            {(p) => (
              <SelectInput {...p} value={parva} onChange={(e) => setParva(e.target.value as Parva)}>
                {PARVAS.map((x) => (
                  <option key={x} value={x}>
                    {PARVA_LABEL[x]}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        </div>
      ) : (
        <Field label="Observance name">
          {(p) => (
            <TextInput
              {...p}
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
      )}
      <Field label="Notes (optional)">
        {(p) => (
          <TextInput
            {...p}
            value={notes}
            maxLength={500}
            onChange={(e) => setNotes(e.target.value)}
          />
        )}
      </Field>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={busy}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DayMeals({ date }: { date: IsoDate }) {
  const plans = usePlans(date, date);
  const catalogue = useCatalogue();
  const index = useDishIndex(catalogue.data);
  return (
    <section aria-labelledby="meals-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <h3
          id="meals-heading"
          className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-ink-subtle uppercase"
        >
          Meals
        </h3>
        <Link
          to={`/planner?date=${date}`}
          className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-800"
        >
          <UtensilsCrossed className="size-4" aria-hidden /> Open in planner
        </Link>
      </div>
      {plans.isPending ? (
        <div className="grid gap-2" role="status" aria-label="Loading meals">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : (
        <dl className="grid gap-2 text-sm">
          {(['lunch', 'dinner'] as const).map((slot) => {
            const plan = plans.data?.find((p) => p.slot === slot);
            const meal = plan ? describeMeal(plan, index) : null;
            return (
              <div
                key={slot}
                className={cn(
                  'flex items-center gap-3 rounded-2xl p-2 pr-3',
                  meal ? 'bg-cream-100' : 'border border-dashed border-cream-300',
                )}
              >
                {meal ? (
                  <FoodImage
                    mediaKey={meal.hasDishes ? meal.mediaKey : null}
                    label={meal.label}
                    sizes="64px"
                    className="size-14 shrink-0 rounded-xl text-[11px]"
                  />
                ) : (
                  <span
                    className="grid size-14 shrink-0 place-items-center rounded-xl bg-cream-100 text-ink-subtle"
                    aria-hidden
                  >
                    <UtensilsCrossed className="size-5" />
                  </span>
                )}
                <div className="min-w-0">
                  <dt className="text-[10px] font-semibold tracking-[0.16em] text-ink-subtle uppercase">
                    {SLOT_LABEL[slot]}
                  </dt>
                  <dd
                    className={cn(
                      'font-semibold',
                      meal ? 'text-ink' : 'font-medium text-ink-muted',
                    )}
                  >
                    {meal ? meal.text : 'Not planned'}
                  </dd>
                </div>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}
