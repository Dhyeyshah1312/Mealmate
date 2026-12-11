import type { ComponentType, SVGProps } from 'react';
import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  Hourglass,
  TrendingDown,
  TriangleAlert,
} from 'lucide-react';
import type { StockStatus } from '@/domain/stock/status';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * Visual language for stock statuses: every status has an icon *and* its text label, so meaning
 * never depends on colour alone. Labels/tones come from the one status definition (domain).
 */
export const STATUS_VISUAL: Record<
  StockStatus,
  { icon: Icon; tile: string; iconWrap: string; bar: string }
> = {
  in_stock: {
    icon: CircleCheck,
    tile: 'bg-white',
    iconWrap: 'bg-lime-300 text-ink-950',
    bar: 'bg-lime-400',
  },
  low: {
    icon: TrendingDown,
    tile: 'bg-amber-50',
    iconWrap: 'bg-amber-700 text-white',
    bar: 'bg-saffron-500',
  },
  out: {
    icon: CircleSlash,
    tile: 'bg-danger-50',
    iconWrap: 'bg-danger-500 text-white',
    bar: 'bg-danger-500',
  },
  expiring: {
    icon: Hourglass,
    tile: 'bg-saffron-50',
    iconWrap: 'bg-saffron-700 text-white',
    bar: 'bg-saffron-500',
  },
  expired: {
    icon: TriangleAlert,
    tile: 'bg-danger-50',
    iconWrap: 'bg-danger-700 text-white',
    bar: 'bg-danger-500',
  },
  not_counted: {
    icon: CircleDashed,
    tile: 'bg-cream-50',
    iconWrap: 'bg-cream-300 text-ink',
    bar: 'bg-cream-300',
  },
};
