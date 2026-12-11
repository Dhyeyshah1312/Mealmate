import { useId, type KeyboardEvent } from 'react';
import { m } from 'motion/react';
import { cn } from '@/lib/cn';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Single-choice control (radio group semantics). Used where exactly one option may be active,
 * e.g. the lunch primary category: Regular Sabzi / Kathol / Fruit Sabzi.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  disabled = false,
}: {
  label: string;
  options: SegmentOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  const id = useId();

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const current = Math.max(
      0,
      options.findIndex((o) => o.value === value),
    );
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const next = options[(current + step + options.length) % options.length];
    if (next) {
      onChange(next.value);
      document.getElementById(`${id}-${next.value}`)?.focus();
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onKeyDown={onKeyDown}
      className={cn('inline-flex rounded-full bg-cream-200/80 p-1', className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            id={`${id}-${option.value}`}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (value === null && option === options[0]) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'disabled:cursor-not-allowed',
              'relative h-9 flex-1 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors',
              checked ? 'text-cream-50' : 'text-ink-muted hover:text-ink',
            )}
          >
            {checked && (
              <m.span
                layoutId={`${id}-thumb`}
                className="absolute inset-0 rounded-full bg-ink-900 shadow-[0_4px_12px_-4px_rgb(33_27_39/0.6)]"
                transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                aria-hidden
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
