import { Link } from 'react-router';
import { CalendarDays } from 'lucide-react';
import { Alert, Card, CardBody, CardHeader, Skeleton } from '@/components/ui';
import { addDays, formatShortDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { HolidayTypeBadge, ParvaBadge, UnverifiedBadge } from './badges';
import { useCalendarRange } from './hooks';

const UPCOMING_DAYS = 14;
const MAX_UPCOMING = 6;

/** Dashboard: today's tithi and marks, plus the next two weeks' parvas and holidays. */
export function CalendarSummaryCard({ today }: { today: IsoDate }) {
  const { settings, days, notices, loading, error } = useCalendarRange(
    today,
    addDays(today, UPCOMING_DAYS),
  );
  const todayInfo = days[0];
  const upcoming = days
    .slice(1)
    .flatMap((d) => [
      ...d.parvas.map((p) => ({
        key: `p-${d.date}-${p.paksha}-${p.parva}`,
        date: d.date,
        parva: p,
      })),
      ...d.observances.map((o) => ({ key: `o-${o.id}`, date: d.date, observance: o.name })),
      ...d.holidays.map((h) => ({ key: `h-${d.date}-${h.name}`, date: d.date, holiday: h })),
    ])
    .slice(0, MAX_UPCOMING);

  return (
    <Card>
      <CardHeader
        icon={<CalendarDays className="size-5" aria-hidden />}
        eyebrow="Jain calendar & holidays"
        title="Calendar"
        action={
          <Link
            to="/calendar"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-800"
          >
            Open
          </Link>
        }
      />
      <CardBody>
        {error ? (
          <Alert>{toUserMessage(error)}</Alert>
        ) : loading || !todayInfo ? (
          <div className="space-y-2" role="status" aria-label="Loading calendar">
            <Skeleton className="h-20" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : (
          <div className="space-y-4 text-sm" data-testid="calendar-summary">
            <div className="space-y-2 rounded-2xl bg-saffron-50 p-4 ring-1 ring-saffron-200/70">
              {todayInfo.jain ? (
                <p className="text-[15px]">
                  <span className="text-ink-muted">Tithi today:</span>{' '}
                  <span className="font-display font-extrabold text-saffron-800">
                    {todayInfo.jain.label}
                  </span>
                </p>
              ) : (
                settings &&
                !settings.location && (
                  <p className="text-ink-muted">Set the household location to see tithis.</p>
                )
              )}
              {todayInfo.parvas.map((p) => (
                <ParvaBadge key={`${p.paksha}-${p.parva}`} parva={p} />
              ))}
              {todayInfo.observances.map((o) => (
                <p key={o.id} className="font-medium text-saffron-800">
                  {o.name}
                </p>
              ))}
              {todayInfo.holidays.map((h) => (
                <p key={h.name} className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{h.name}</span>
                  {[...new Set(h.entries.map((e) => e.type))].map((t) => (
                    <HolidayTypeBadge key={t} type={t} verified={h.verified} />
                  ))}
                  {!h.verified && <UnverifiedBadge />}
                </p>
              ))}
            </div>
            <div>
              <h3 className="mb-2 text-[11px] font-semibold tracking-[0.18em] text-ink-subtle uppercase">
                Next two weeks
              </h3>
              {upcoming.length === 0 ? (
                <p className="text-ink-subtle">No parva dates or holidays.</p>
              ) : (
                <ul className="space-y-1.5 border-l-2 border-cream-300 pl-3">
                  {upcoming.map((u) => (
                    <li
                      key={u.key}
                      className="relative flex flex-wrap items-center gap-x-2 gap-y-1 before:absolute before:top-1.5 before:-left-[17px] before:size-2 before:rounded-full before:bg-ink-900 before:ring-2 before:ring-white"
                    >
                      <span className="w-24 shrink-0 font-medium whitespace-nowrap text-ink-muted">
                        {formatShortDate(u.date)}
                      </span>
                      {'parva' in u && u.parva && <ParvaBadge parva={u.parva} />}
                      {'observance' in u && (
                        <span className="font-medium text-saffron-800">{u.observance}</span>
                      )}
                      {'holiday' in u && u.holiday && (
                        <>
                          <span>{u.holiday.name}</span>
                          {!u.holiday.verified && <UnverifiedBadge />}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {notices.some((n) => n.missing.length > 0) && (
              <p className="text-xs text-info-700">
                Holiday data for{' '}
                {notices
                  .filter((n) => n.missing.length > 0)
                  .map((n) => n.year)
                  .join(', ')}{' '}
                is not loaded yet.
              </p>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
