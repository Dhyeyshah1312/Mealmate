import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone =
  'neutral' | 'sage' | 'saffron' | 'terracotta' | 'plum' | 'amber' | 'danger' | 'info';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-cream-200 text-ink-muted',
  sage: 'bg-sage-100 text-sage-700',
  saffron: 'bg-saffron-50 text-saffron-700',
  terracotta: 'bg-terracotta-50 text-terracotta-700',
  plum: 'bg-plum-50 text-plum-700',
  amber: 'bg-amber-50 text-amber-700',
  danger: 'bg-danger-50 text-danger-700',
  info: 'bg-info-50 text-info-700',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}
