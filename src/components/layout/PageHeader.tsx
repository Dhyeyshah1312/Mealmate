import type { ReactNode } from 'react';
import { FoodImage } from '@/components/media/FoodImage';
import type { MediaKey } from '@/lib/media/manifest';
import { cn } from '@/lib/cn';

/** Renders the title with its last word as an editorial serif accent (accessible name unchanged). */
export function EditorialTitle({ title, accentClass }: { title: string; accentClass?: string }) {
  const words = title.trim().split(/\s+/);
  if (words.length < 2) return <>{title}</>;
  const last = words.pop()!;
  return (
    <>
      {words.join(' ')}{' '}
      <span className={cn('editorial font-normal', accentClass ?? 'text-brand-600')}>{last}</span>
    </>
  );
}

/**
 * Page header. Plain: an editorial heading block. With `media`: an immersive photo band
 * (ink scrim keeps text AA-legible over any photo).
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  media,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  media?: MediaKey | null;
  /** Extra content under the description (e.g. stats) — only in the photo band. */
  children?: ReactNode;
  className?: string;
}) {
  if (media !== undefined) {
    return (
      <header
        className={cn(
          'relative mb-6 overflow-hidden rounded-[2rem] bg-ink-900 text-cream-50 shadow-[var(--shadow-lift)] sm:mb-8',
          className,
        )}
      >
        <FoodImage
          mediaKey={media}
          label={title}
          priority
          kenBurns
          sizes="(min-width: 1024px) 70vw, 100vw"
          className="absolute inset-0"
        />
        <div className="scrim-l absolute inset-0" aria-hidden />
        <div className="relative flex min-h-[13.5rem] flex-col justify-end gap-4 p-6 sm:min-h-[15rem] sm:p-8 lg:p-10">
          <div className="max-w-xl">
            {eyebrow && (
              <p className="mb-2 text-[11px] font-semibold tracking-[0.2em] text-lime-300 uppercase">
                {eyebrow}
              </p>
            )}
            <h1 className="text-[2.1rem] leading-[1.02] font-extrabold tracking-tight sm:text-5xl">
              <EditorialTitle title={title} accentClass="text-peach-300" />
            </h1>
            {description && (
              <p className="mt-3 max-w-md text-sm text-cream-100/85 sm:text-[15px]">
                {description}
              </p>
            )}
            {children}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </header>
    );
  }
  return (
    <div className={cn('mb-6 flex flex-wrap items-end gap-4 sm:mb-8', className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <p className="mb-2 text-[11px] font-semibold tracking-[0.2em] text-ink-subtle uppercase">
            {eyebrow}
          </p>
        )}
        <h1 className="text-[2rem] leading-[1.05] font-extrabold tracking-tight text-ink sm:text-[2.75rem]">
          <EditorialTitle title={title} />
        </h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-[15px]">{description}</p>
        )}
      </div>
      {actions}
    </div>
  );
}
