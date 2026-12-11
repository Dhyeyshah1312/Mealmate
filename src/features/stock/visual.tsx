import { FoodImage } from '@/components/media/FoodImage';
import { Badge } from '@/components/ui';
import { STOCK_STATUS_INFO, type StockLevel, type StockStatus } from '@/domain/stock/status';
import { cn } from '@/lib/cn';
import { stockImage } from '@/lib/media/resolve';
import { STATUS_VISUAL } from './visual-config';

/** Status badge with its icon. The visible text is exactly the status label. */
export function StatusBadge({ status, className }: { status: StockStatus; className?: string }) {
  const info = STOCK_STATUS_INFO[status];
  const Icon = STATUS_VISUAL[status].icon;
  return (
    <Badge tone={info.tone} className={className}>
      <Icon className="size-3.5" aria-hidden />
      {info.label}
    </Badge>
  );
}

/**
 * Quantity bar relative to the household's own "low at" mark (the tick). Only drawn when the
 * item is counted and has a minimum, so no threshold is ever invented. Decorative: the same
 * facts are printed as text beside it.
 */
export function LevelMeter({
  quantity,
  minThreshold,
  level,
  className,
}: {
  quantity: number | null;
  minThreshold: number | null;
  level: StockLevel;
  className?: string;
}) {
  if (quantity === null || minThreshold === null || minThreshold <= 0) return null;
  // Scale: the low mark sits at 40% of the track; above 2.5× the minimum the bar is full.
  const scale = minThreshold * 2.5;
  const fill = Math.max(0, Math.min(1, quantity / scale));
  const bar =
    level === 'out'
      ? STATUS_VISUAL.out.bar
      : level === 'low'
        ? STATUS_VISUAL.low.bar
        : STATUS_VISUAL.in_stock.bar;
  return (
    <div aria-hidden className={cn('relative h-2 w-full rounded-full bg-cream-200', className)}>
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-expo)]',
          bar,
        )}
        style={{ width: `${Math.max(fill * 100, level === 'out' ? 0 : 4)}%` }}
      />
      <span className="absolute top-1/2 left-[40%] h-3.5 w-0.5 -translate-y-1/2 rounded-full bg-ink-900/60" />
    </div>
  );
}

/** Product photo for a stock item (by name, then category); monogram tile when none fits. */
export function StockThumb({
  name,
  categoryName,
  className,
  sizes = '96px',
}: {
  name: string;
  categoryName?: string | null;
  className?: string;
  sizes?: string;
}) {
  return (
    <FoodImage
      mediaKey={stockImage({ name, categoryName })}
      label={name}
      sizes={sizes}
      zoom
      className={cn('shrink-0 rounded-2xl', className)}
    />
  );
}
