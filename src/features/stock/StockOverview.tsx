import { STOCK_STATUS_INFO, type StatusCounts, type StockStatus } from '@/domain/stock/status';
import { cn } from '@/lib/cn';

export type StockFilter = 'all' | StockStatus | 'archived';

const OVERVIEW: StockStatus[] = ['in_stock', 'low', 'out', 'expiring', 'expired', 'not_counted'];

export function StockOverview({
  counts,
  filter,
  onFilter,
}: {
  counts: StatusCounts;
  filter?: StockFilter;
  onFilter?: (f: StockFilter) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" data-testid="stock-overview">
      {OVERVIEW.map((s) => {
        const info = STOCK_STATUS_INFO[s];
        const content = (
          <>
            <span className="block text-xl font-semibold tabular-nums">{counts[s]}</span>
            <span className="block text-xs text-ink-muted">{info.label}</span>
          </>
        );
        const cls = cn(
          'rounded-2xl bg-white px-3 py-2.5 text-left shadow-[var(--shadow-card)]',
          (s === 'low' || s === 'out' || s === 'expired') &&
            counts[s] > 0 &&
            'ring-1 ring-amber-200',
          filter === s && 'ring-2 ring-sage-500',
        );
        return onFilter ? (
          <button
            key={s}
            type="button"
            className={cls}
            aria-pressed={filter === s}
            aria-label={`${info.label}: ${counts[s]}`}
            onClick={() => onFilter(filter === s ? 'all' : s)}
          >
            {content}
          </button>
        ) : (
          <div key={s} className={cls} aria-label={`${info.label}: ${counts[s]}`}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
