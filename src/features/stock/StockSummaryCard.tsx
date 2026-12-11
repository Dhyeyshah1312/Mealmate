import { useMemo } from 'react';
import { Link } from 'react-router';
import { Archive, ArrowUpRight } from 'lucide-react';
import { Card, CardBody, CardHeader, Skeleton } from '@/components/ui';
import { countStatuses, expiryText, itemStatus } from '@/domain/stock/status';
import { formatAmount } from '@/domain/stock/units';
import { useShopping } from '@/features/shopping/hooks';
import { toUserMessage } from '@/lib/errors';
import { useExpiryWarningDays, useHouseholdToday, useStock } from './hooks';
import { StockOverview } from './StockOverview';
import { StatusBadge, StockThumb } from './visual';

/** Dashboard summary. Uses the same status rules as the Kitchen Stock page. */
export function StockSummaryCard({ className }: { className?: string }) {
  const stock = useStock();
  const shopping = useShopping();
  const today = useHouseholdToday();
  const warningDays = useExpiryWarningDays();

  const summary = useMemo(() => {
    if (!stock.data) return null;
    const active = stock.data.items.filter((i) => !i.isArchived);
    const unitById = new Map(stock.data.units.map((u) => [u.id, u]));
    const categoryById = new Map(stock.data.categories.map((c) => [c.id, c.name]));
    const attention = active
      .map((item) => ({ item, status: itemStatus(item, today, warningDays) }))
      .filter(({ status }) => ['out', 'expired', 'expiring', 'low'].includes(status.primary))
      .sort(
        (a, b) =>
          ['out', 'expired', 'expiring', 'low'].indexOf(a.status.primary) -
            ['out', 'expired', 'expiring', 'low'].indexOf(b.status.primary) ||
          a.item.name.localeCompare(b.item.name),
      );
    return {
      counts: countStatuses(active, today, warningDays),
      attention,
      unitById,
      categoryById,
    };
  }, [stock.data, today, warningDays]);

  const toBuy = shopping.data?.lines.filter((l) => l.status === 'pending').length;

  return (
    <Card className={className} data-testid="stock-summary">
      <CardHeader
        icon={<Archive className="size-5" aria-hidden />}
        title="Kitchen stock"
        subtitle={toBuy !== undefined ? `${toBuy} on the shopping list` : undefined}
        action={
          <div className="flex shrink-0 gap-1.5 text-sm font-semibold">
            <Link
              to="/stock"
              className="inline-flex h-9 items-center gap-1 rounded-full bg-ink-900 px-3.5 text-cream-50 hover:bg-ink-700"
            >
              Stock
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        }
      />
      <CardBody className="space-y-3">
        {stock.isPending ? (
          <div role="status" aria-label="Loading kitchen stock" className="space-y-3">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
            <Skeleton className="h-14" />
          </div>
        ) : stock.error || !summary ? (
          <p className="text-sm text-danger-700">{toUserMessage(stock.error)}</p>
        ) : (
          <>
            <StockOverview counts={summary.counts} compact />
            {summary.attention.length === 0 ? (
              <p className="text-sm text-ink-subtle">
                {summary.counts.not_counted === summary.counts.total
                  ? 'Nothing counted yet. Record amounts on the Kitchen Stock page.'
                  : 'Nothing low, out or expiring.'}
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 lg:grid-cols-1">
                {summary.attention.slice(0, 6).map(({ item, status }) => {
                  const unit = summary.unitById.get(item.stockUnitId);
                  return (
                    <li
                      key={item.id}
                      className="flex min-w-0 items-center gap-3 rounded-2xl bg-cream-50 p-2 ring-1 ring-cream-300/60"
                    >
                      <StockThumb
                        name={item.name}
                        categoryName={summary.categoryById.get(item.categoryId)}
                        className="size-11 rounded-xl"
                        sizes="44px"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{item.name}</span>
                        <span className="block truncate text-xs text-ink-muted">
                          {item.quantity !== null && unit
                            ? formatAmount(item.quantity, unit)
                            : 'Not counted'}
                          {status.daysLeft !== null &&
                            (status.primary === 'expired' || status.primary === 'expiring') &&
                            ` · ${expiryText(status.daysLeft)}`}
                        </span>
                      </span>
                      <StatusBadge status={status.primary} />
                    </li>
                  );
                })}
                {summary.attention.length > 6 && (
                  <li className="self-center px-2 text-ink-muted">
                    and {summary.attention.length - 6} more
                  </li>
                )}
              </ul>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
