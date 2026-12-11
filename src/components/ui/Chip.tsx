import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  icon?: ReactNode;
}

/** A toggleable chip for independent multi-select choices (e.g. lunch accompaniments). */
export function Chip({
  selected,
  onSelectedChange,
  icon,
  className,
  children,
  ...rest
}: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelectedChange(!selected)}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-all duration-200',
        'active:scale-[0.96]',
        selected
          ? 'bg-ink-900 text-cream-50 shadow-[0_4px_12px_-4px_rgb(33_27_39/0.5)]'
          : 'bg-white text-ink-muted ring-1 ring-cream-300 ring-inset hover:text-ink hover:ring-ink-200',
        className,
      )}
      {...rest}
    >
      {selected ? <Check className="size-4 text-lime-300" aria-hidden /> : icon}
      {children}
    </button>
  );
}
