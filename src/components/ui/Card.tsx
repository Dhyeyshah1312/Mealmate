import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type CardTone = 'paper' | 'ink' | 'peach' | 'lime' | 'plain';

const tones: Record<CardTone, string> = {
  paper: 'bg-white shadow-[var(--shadow-card)] ring-1 ring-ink-900/[0.04]',
  ink: 'surface-ink shadow-[var(--shadow-lift)]',
  peach: 'bg-peach-200',
  lime: 'bg-lime-300 text-ink-950',
  plain: 'bg-cream-50 ring-1 ring-cream-300/70',
};

export function Card({
  className,
  tone = 'paper',
  ...rest
}: HTMLAttributes<HTMLDivElement> & { tone?: CardTone }) {
  return (
    <div
      data-tone={tone}
      className={cn('group/card relative rounded-[var(--radius-card)]', tones[tone], className)}
      {...rest}
    />
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  /** Small uppercase label above the title. */
  eyebrow?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-5 pt-5 sm:px-6">
      {icon && (
        <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-cream-100 text-ink group-data-[tone=ink]/card:bg-white/10 group-data-[tone=ink]/card:text-lime-300">
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <p className="mb-0.5 text-[11px] font-semibold tracking-[0.14em] text-ink-subtle uppercase group-data-[tone=ink]/card:text-ink-300">
            {eyebrow}
          </p>
        )}
        <h2 className="text-[17px] leading-snug font-bold text-ink group-data-[tone=ink]/card:text-cream-50">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-sm text-ink-muted group-data-[tone=ink]/card:text-ink-300">
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 pt-3 pb-5 sm:px-6 sm:pb-6', className)} {...rest} />;
}
