import { useMemo, useState, type ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, SegmentedControl } from '@/components/ui';
import {
  ANALYTICS_WINDOWS,
  computeAnalytics,
  type AnalyticsWindow,
  type DishCount,
} from '@/domain/analytics';
import { OUTCOME_INFO, OUTCOMES } from '@/domain/history';
import { useCatalogue } from '@/features/inventory/hooks';
import { addDays, formatShortDate, type IsoDate } from '@/lib/dates';
import { useHistory } from './hooks';

/** 7 / 15 / 30-day analytics from confirmed history only. */
export function AnalyticsView({ today }: { today: IsoDate }) {
  const [days, setDays] = useState<AnalyticsWindow>(30);
  const history = useHistory(addDays(today, -29), today);
  const catalogue = useCatalogue();

  const mainDishes = useMemo(() => {
    const c = catalogue.data;
    if (!c) return [];
    const roles = new Map(c.categories.map((x) => [x.id, x]));
    return c.dishes
      .filter((d) => {
        const cat = roles.get(d.category_id);
        return (
          !d.is_archived &&
          cat &&
          !cat.is_archived &&
          (cat.role === 'lunch_primary' || cat.role === 'dinner')
        );
      })
      .map((d) => ({ id: d.id, name: d.name }));
  }, [catalogue.data]);

  const a = useMemo(
    () => computeAnalytics(history.data ?? [], { today, days, mainDishes }),
    [history.data, today, days, mainDishes],
  );

  return (
    <div className="space-y-4" data-testid="analytics">
      <SegmentedControl
        label="Period"
        options={ANALYTICS_WINDOWS.map((w) => ({ value: String(w), label: `${w} days` }))}
        value={String(days)}
        onChange={(v) => setDays(Number(v) as AnalyticsWindow)}
      />
      <p className="text-sm text-ink-muted">
        {formatShortDate(a.from)} – {formatShortDate(a.to)}. Only meals someone confirmed are
        counted; planned meals that were never confirmed are left out.
      </p>
      {history.isPending ? (
        <p className="text-sm text-ink-subtle">Loading…</p>
      ) : a.confirmedMeals === 0 ? (
        <EmptyState
          icon={<BarChart3 className="size-6" aria-hidden />}
          title="No confirmed meals in this period"
          description="Confirm what was cooked from the dashboard and the numbers appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="Overview" />
            <CardBody>
              <dl className="grid grid-cols-2 gap-3 text-sm" data-testid="analytics-overview">
                <Stat label="Meals cooked" value={a.cookedMeals} />
                <Stat
                  label="Followed the plan"
                  value={a.followedPlan === null ? '–' : `${Math.round(a.followedPlan * 100)}%`}
                />
                {OUTCOMES.map((o) => (
                  <Stat key={o} label={OUTCOME_INFO[o].label} value={a.outcomes[o]} />
                ))}
              </dl>
            </CardBody>
          </Card>
          <CountList title="Most cooked" items={a.mostCooked} testId="most-cooked" />
          <CountList title="Popular dinners" items={a.popularDinners} testId="popular-dinners" />
          <CountList title="Least cooked" items={a.leastCooked} testId="least-cooked" />
          <Card>
            <CardHeader
              title="Repeats"
              subtitle="Dishes cooked more than once, closest repeats first"
            />
            <CardBody>
              {a.repeats.length === 0 ? (
                <p className="text-sm text-ink-muted">No dish was cooked twice in this period.</p>
              ) : (
                <ul className="space-y-1 text-sm" data-testid="repeats">
                  {a.repeats.map((r) => (
                    <li key={r.key} className="flex justify-between gap-3">
                      <span>{r.name}</span>
                      <span className="text-ink-muted">
                        {r.count}× ·{' '}
                        {r.shortestGap === 0 ? 'same day' : `${r.shortestGap} days apart`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Lunch categories" />
            <CardBody>
              {a.lunchCategories.length === 0 ? (
                <p className="text-sm text-ink-muted">No lunch mains confirmed.</p>
              ) : (
                <ul className="space-y-2 text-sm" data-testid="lunch-categories">
                  {a.lunchCategories.map((c) => (
                    <Bar
                      key={c.name}
                      label={c.name}
                      count={c.count}
                      max={a.lunchCategories[0]!.count}
                    />
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card className="md:col-span-2">
            <CardHeader
              title="Not cooked in this period"
              subtitle="Active lunch mains and dinner dishes"
            />
            <CardBody>
              {a.notCooked.length === 0 ? (
                <p className="text-sm text-ink-muted">Every dish was cooked at least once.</p>
              ) : (
                <p className="text-sm" data-testid="not-cooked">
                  {a.notCooked.map((d) => d.name).join(', ')}
                </p>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
    </div>
  );
}

function CountList({
  title,
  items,
  testId,
}: {
  title: string;
  items: DishCount[];
  testId: string;
}) {
  const max = items.reduce((m, i) => Math.max(m, i.count), 0);
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        {items.length === 0 ? (
          <p className="text-sm text-ink-muted">Nothing yet.</p>
        ) : (
          <ul className="space-y-2 text-sm" data-testid={testId}>
            {items.map((i) => (
              <Bar key={i.key} label={i.name} count={i.count} max={max} />
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function Bar({ label, count, max }: { label: string; count: number; max: number }) {
  return (
    <li>
      <div className="flex justify-between gap-3">
        <span>{label}</span>
        <span className="text-ink-muted">{count}×</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-cream-200" aria-hidden>
        <div
          className="h-1.5 rounded-full bg-brand-500"
          style={{ width: `${max ? Math.max(6, (count / max) * 100) : 0}%` }}
        />
      </div>
    </li>
  );
}
