/** Shared button classes (also used to style links as buttons). */
export type ButtonVariant =
  'primary' | 'accent' | 'lime' | 'secondary' | 'ghost' | 'danger' | 'glass';
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * Pill buttons. `primary` is ink (the strongest, most legible call to action); `accent` is the
 * coral brand (ink text, AA 5.1:1) for one hero action per view; `lime` marks fresh/confirm
 * actions; `glass` sits on photography.
 */
export const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-ink-900 text-cream-50 shadow-[0_6px_16px_-6px_rgb(33_27_39/0.5)] hover:bg-ink-700 active:bg-ink-950',
  accent:
    'bg-brand-500 text-ink-950 shadow-[0_8px_20px_-8px_rgb(241_91_69/0.7)] hover:bg-brand-400 active:bg-brand-500',
  lime: 'bg-lime-300 text-ink-950 hover:bg-lime-200 active:bg-lime-400',
  secondary:
    'bg-white text-ink ring-1 ring-cream-300 ring-inset hover:bg-cream-50 hover:ring-ink-200 active:bg-cream-200',
  ghost: 'text-ink-muted hover:bg-cream-200/80 hover:text-ink',
  danger: 'bg-danger-500 text-white hover:bg-danger-700',
  glass: 'glass text-white hover:bg-white/20',
};

export const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5',
  md: 'h-11 px-5 text-sm gap-2',
  lg: 'h-13 px-6 text-[15px] gap-2',
};

export const buttonBase =
  'inline-flex items-center justify-center rounded-full font-semibold select-none whitespace-nowrap ' +
  'transition-[background-color,box-shadow,transform,color] duration-200 ease-[var(--ease-out-expo)] ' +
  'active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100';
