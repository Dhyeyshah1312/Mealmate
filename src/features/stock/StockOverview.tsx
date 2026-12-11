import { STOCK_STATUS_INFO, type StatusCounts, type StockStatus } from '@/domain/stock/status';
import { cn } from '@/lib/cn';
import { STATUS_VISUAL } from './visual-config';

export type StockFilter = 'all' | StockStatus | 'archived';

const OVERVIEW: StockStatus[] = ['in_stock', 'low', 'out', 'expiring', 'expired', 'not_counted'];
const ATTENTION: StockStatus[] = ['low', 'out', 'expiring', 'expired'];

export function StockOverview({
  counts,
  filter,
  onFilter,
  compact = false,
}: {
  counts: StatusCounts;
  filter?: StockFilter;
  onFilter?: (f: StockFilter) => void;
  /** Tighter tiles (dashboard card). */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'stagger grid grid-cols-3 gap-2',
        compact ? 'sm:grid-cols-6 lg:grid-cols-3' : 'gap-2.5 sm:grid-cols-3 lg:grid-cols-6',
      )}
      data-testid="stock-overview"
    >
      {OVERVIEW.map((s) => {
        const info = STOCK_STATUS_INFO[s];
        const visual = STATUS_VISUAL[s];
        const Icon = visual.icon;
        const urgent = ATTENTION.includes(s) && counts[s] > 0;
        const selected = filter === s;
        const content = (
          <>
            <span
              className={cn(
                'grid shrink-0 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110',
                compact ? 'size-7' : 'size-9',
                urgent || s === 'in_stock' ? visual.iconWrap : 'bg-cream-200 text-ink-muted',
              )}
            >
              <Icon className={compact ? 'size-3.5' : 'size-4'} aria-hidden />
            </span>
            <span className="min-w-0">
              <span
                className={cn(
                  'block leading-none font-extrabold tabular-nums',
                  compact ? 'mt-2 text-lg' : 'mt-3 text-2xl',
                )}
              >
                {counts[s]}
              </span>
              <span className="mt-1 block truncate text-xs font-medium text-ink-muted">
                {info.label}
              </span>
            </span>
          </>
        );
        const cls = cn(
          'group flex flex-col items-start rounded-[var(--radius-tile)] text-left ring-1 transition-all duration-200',
          compact ? 'p-2.5' : 'p-3.5',
          urgent ? cn(visual.tile, 'ring-transparent') : 'bg-white ring-cream-300/60',
          selected && 'bg-ink-900 text-cream-50 ring-ink-900 [&_span]:text-cream-50',
        );
        return onFilter ? (
          <button
            key={s}
            type="button"
            className={cn(cls, 'min-h-11 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]')}
            aria-pressed={selected}
            aria-label={`${info.label}: ${counts[s]}`}
            onClick={() => onFilter(selected ? 'all' : s)}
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
