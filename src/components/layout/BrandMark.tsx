import { cn } from '@/lib/cn';

/** The MealMate wordmark: a coral plate with a lime "steam" dot, and the name with a serif accent. */
export function BrandMark({
  tone = 'light',
  compact = false,
  className,
}: {
  tone?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-brand-500 shadow-[0_6px_18px_-6px_rgb(241_91_69/0.8)]">
        <span className="size-4 rounded-full border-[2.5px] border-ink-950/85" />
        <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-lime-300 ring-2 ring-ink-900" />
      </span>
      {!compact && (
        <span
          className={cn(
            'font-display text-[1.35rem] leading-none font-extrabold tracking-tight',
            tone === 'dark' ? 'text-cream-50' : 'text-ink',
          )}
        >
          Meal<span className="editorial font-normal text-brand-500">Mate</span>
        </span>
      )}
    </span>
  );
}
