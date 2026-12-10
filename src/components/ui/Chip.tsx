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
        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors',
        selected
          ? 'border-sage-500 bg-sage-50 text-sage-700'
          : 'border-cream-300 bg-white text-ink-muted hover:border-sage-300 hover:text-ink',
        className,
      )}
      {...rest}
    >
      {selected ? <Check className="size-4" aria-hidden /> : icon}
      {children}
    </button>
  );
}
