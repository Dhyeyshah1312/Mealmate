/** Shared spring presets so every interaction moves the same way. */
export const SPRING = {
  snappy: { type: 'spring', stiffness: 520, damping: 38 },
  soft: { type: 'spring', stiffness: 260, damping: 30 },
  bouncy: { type: 'spring', stiffness: 420, damping: 22 },
} as const;
