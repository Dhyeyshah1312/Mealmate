import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** Shimmering placeholder block. Decorative: pair with an accessible status elsewhere. */
export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn('skeleton rounded-2xl', className)} {...rest} />;
}
