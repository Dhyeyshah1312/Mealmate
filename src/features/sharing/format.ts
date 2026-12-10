/** "16 Dec 2026, 3:05 pm" in the household's timezone. */
export function formatInTimeZone(iso: string, timeZone: string, withTime = true): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(new Date(iso));
}

/** Minutes from now until `iso`, rounded up; 0 if it is in the past. */
export function minutesUntil(iso: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60_000));
}

export const PIN_PATTERN = /^[0-9]{4,8}$/;

/** "" → no PIN; otherwise 4–8 digits. Returns an error message or null. */
export function pinError(pin: string): string | null {
  if (pin === '') return null;
  return PIN_PATTERN.test(pin) ? null : 'Use 4 to 8 digits';
}
