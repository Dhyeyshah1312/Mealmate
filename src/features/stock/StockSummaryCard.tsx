import { useMemo } from 'react';
import { Link } from 'react-router';
import { Archive } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader } from '@/components/ui';
import { countStatuses, itemStatus, STOCK_STATUS_INFO } from '@/domain/stock/status';
import { formatAmount } from '@/domain/stock/units';
import { useShopping } from '@/features/shopping/hooks';
import { toUserMessage } from '@/lib/errors';
import { useExpiryWarningDays, useHouseholdToday, useStock } from './hooks';
import { StockOverview } from './StockOverview';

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
    const attention = active
      .map((item) => ({ item, status: itemStatus(item, today, warningDays) }))
      .filter(({ status }) => ['out', 'expired', 'expiring', 'low'].includes(status.primary))
      .sort(
        (a, b) =>
          ['out', 'expired', 'expiring', 'low'].indexOf(a.status.primary) -
            ['out', 'expired', 'expiring', 'low'].indexOf(b.status.primary) ||
          a.item.name.localeCompare(b.item.name),
      );
    return { counts: countStatuses(active, today, warningDays), attention, unitById };
  }, [stock.data, today, warningDays]);

  const toBuy = shopping.data?.lines.filter((l) => l.status === 'pending').length;

  return (
    <Card className={className} data-testid="stock-summary">
      <CardHeader
        icon={<Archive className="size-5" aria-hidden />}
        title="Kitchen stock"
        subtitle={toBuy !== undefined ? `${toBuy} on the shopping list` : undefined}
        action={
          <div className="flex gap-3 text-sm font-medium">
            <Link to="/shopping" className="text-sage-700 hover:text-sage-800">
              Shopping
            </Link>
            <Link to="/stock" className="text-sage-700 hover:text-sage-800">
              Stock
            </Link>
          </div>
        }
      />
      <CardBody className="space-y-3">
        {stock.isPending ? (
          <p className="text-sm text-ink-subtle">Loading…</p>
        ) : stock.error || !summary ? (
          <p className="text-sm text-danger-700">{toUserMessage(stock.error)}</p>
        ) : (
          <>
            <StockOverview counts={summary.counts} />
            {summary.attention.length === 0 ? (
              <p className="text-sm text-ink-subtle">
                {summary.counts.not_counted === summary.counts.total
                  ? 'Nothing counted yet. Record amounts on the Kitchen Stock page.'
                  : 'Nothing low, out or expiring.'}
              </p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {summary.attention.slice(0, 5).map(({ item, status }) => {
                  const unit = summary.unitById.get(item.stockUnitId);
                  const info = STOCK_STATUS_INFO[status.primary];
                  return (
                    <li key={item.id} className="flex items-center gap-2">
                      <Badge tone={info.tone}>{info.label}</Badge>
                      <span className="font-medium">{item.name}</span>
                      {item.quantity !== null && unit && (
                        <span className="text-ink-muted">{formatAmount(item.quantity, unit)}</span>
                      )}
                    </li>
                  );
                })}
                {summary.attention.length > 5 && (
                  <li className="text-ink-muted">and {summary.attention.length - 5} more</li>
                )}
              </ul>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
