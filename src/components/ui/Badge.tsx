import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** `sage` is the historic name for the positive tone (stored as a tag colour); it renders lime. */
export type BadgeTone =
  | 'neutral'
  | 'sage'
  | 'saffron'
  | 'terracotta'
  | 'plum'
  | 'amber'
  | 'danger'
  | 'info'
  | 'brand'
  | 'ink'
  | 'glass';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-cream-200 text-ink-muted',
  sage: 'bg-lime-200 text-lime-800',
  saffron: 'bg-saffron-50 text-saffron-800 ring-1 ring-saffron-200 ring-inset',
  terracotta: 'bg-terracotta-50 text-terracotta-700',
  plum: 'bg-plum-50 text-plum-700',
  amber: 'bg-amber-50 text-amber-700',
  danger: 'bg-danger-50 text-danger-700',
  info: 'bg-info-50 text-info-700',
  brand: 'bg-brand-50 text-brand-700',
  ink: 'bg-ink-900 text-cream-50',
  glass: 'glass text-white',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}
