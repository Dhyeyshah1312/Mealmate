import { Link } from 'react-router';
import { CalendarDays } from 'lucide-react';
import { Alert, Card, CardBody, CardHeader, Spinner } from '@/components/ui';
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
        title="Calendar"
        action={
          <Link to="/calendar" className="text-sm font-medium text-sage-700 hover:text-sage-800">
            Open
          </Link>
        }
      />
      <CardBody>
        {error ? (
          <Alert>{toUserMessage(error)}</Alert>
        ) : loading || !todayInfo ? (
          <Spinner label="Loading calendar" />
        ) : (
          <div className="space-y-3 text-sm" data-testid="calendar-summary">
            <div className="space-y-1.5">
              {todayInfo.jain ? (
                <p>
                  <span className="text-ink-muted">Tithi today:</span> {todayInfo.jain.label}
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
              <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-ink-subtle uppercase">
                Next two weeks
              </h3>
              {upcoming.length === 0 ? (
                <p className="text-ink-subtle">No parva dates or holidays.</p>
              ) : (
                <ul className="space-y-1.5">
                  {upcoming.map((u) => (
                    <li key={u.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="w-24 shrink-0 whitespace-nowrap text-ink-muted">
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
