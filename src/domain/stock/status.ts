/**
 * Stock status. One definition, used by the Kitchen Stock list, the dashboard, low-stock
 * shopping suggestions and the planner's ingredient check, so they always agree.
 *
 * Two independent facts are derived from an item:
 *  - its level:  Not counted (quantity unknown) · Out (0) · Low (≤ minimum) · In stock
 *  - its expiry: none (no date) · fresh · Expiring soon (within the warning period) · Expired
 *
 * "Low or out" is exactly `public.mm_is_low_or_out` in the database (which guards low-stock
 * suggestions): a counted quantity that is 0, or at or below a minimum the household set.
 * A Not-counted item is never treated as out of stock, and an item without an expiry date is
 * never expiring or expired.
 */
import type { BadgeTone } from '@/components/ui';
import type { IsoDate } from '@/lib/dates';

export type StockLevel = 'not_counted' | 'out' | 'low' | 'in_stock';
export type ExpiryState = 'none' | 'fresh' | 'expiring' | 'expired';
export type StockStatus = 'not_counted' | 'out' | 'expired' | 'expiring' | 'low' | 'in_stock';

export const DEFAULT_EXPIRY_WARNING_DAYS = 7;

export const STATUS_ORDER: StockStatus[] = [
  'not_counted',
  'out',
  'expired',
  'expiring',
  'low',
  'in_stock',
];

export const STOCK_STATUS_INFO: Record<StockStatus, { label: string; tone: BadgeTone }> = {
  in_stock: { label: 'In stock', tone: 'sage' },
  low: { label: 'Low', tone: 'amber' },
  out: { label: 'Out of stock', tone: 'danger' },
  expiring: { label: 'Expiring soon', tone: 'saffron' },
  expired: { label: 'Expired', tone: 'danger' },
  not_counted: { label: 'Not counted', tone: 'neutral' },
};

export interface StatusInput {
  quantity: number | null;
  minThreshold: number | null;
  expiryDate: IsoDate | null;
  /** The item's own warning period; null → the household default. */
  expiryWarningDays: number | null;
}

export function stockLevel(quantity: number | null, minThreshold: number | null): StockLevel {
  if (quantity === null) return 'not_counted';
  if (quantity === 0) return 'out';
  if (minThreshold !== null && quantity <= minThreshold) return 'low';
  return 'in_stock';
}

/** Same rule as the database's `mm_is_low_or_out`. */
export function isLowOrOut(quantity: number | null, minThreshold: number | null): boolean {
  const level = stockLevel(quantity, minThreshold);
  return level === 'out' || level === 'low';
}

/** Whole days from `from` to `to` (both calendar dates; timezone-independent). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  const ms = (d: IsoDate) => {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

/**
 * `today` must be the household's local date (`localDateIn(household.timezone)`), so an item
 * expires at the household's midnight, not the phone's or UTC's.
 */
export function expiryState(
  expiryDate: IsoDate | null,
  today: IsoDate,
  warningDays: number,
): ExpiryState {
  if (!expiryDate) return 'none';
  const left = daysBetween(today, expiryDate);
  if (left < 0) return 'expired';
  return left <= warningDays ? 'expiring' : 'fresh';
}

export interface ItemStatus {
  level: StockLevel;
  expiry: ExpiryState;
  /** The single most important status, for one badge. */
  primary: StockStatus;
  /** Every status that applies (an item can be Low and Expiring soon). Filters and counts use this. */
  flags: StockStatus[];
  /** Days until expiry (negative once expired); null without a date. */
  daysLeft: number | null;
}

export function itemStatus(
  item: StatusInput,
  today: IsoDate,
  defaultWarningDays: number = DEFAULT_EXPIRY_WARNING_DAYS,
): ItemStatus {
  const level = stockLevel(item.quantity, item.minThreshold);
  const expiry = expiryState(item.expiryDate, today, item.expiryWarningDays ?? defaultWarningDays);
  const flags = new Set<StockStatus>([level]);
  if (expiry === 'expired' || expiry === 'expiring') flags.add(expiry);
  const primary = STATUS_ORDER.find((s) => flags.has(s))!;
  return {
    level,
    expiry,
    primary,
    flags: STATUS_ORDER.filter((s) => flags.has(s)),
    daysLeft: item.expiryDate ? daysBetween(today, item.expiryDate) : null,
  };
}

export type StatusCounts = Record<StockStatus, number> & { total: number };

/** Count items per status. An item is counted under every status that applies to it. */
export function countStatuses(
  items: readonly StatusInput[],
  today: IsoDate,
  defaultWarningDays: number = DEFAULT_EXPIRY_WARNING_DAYS,
): StatusCounts {
  const counts: StatusCounts = {
    total: items.length,
    in_stock: 0,
    low: 0,
    out: 0,
    expiring: 0,
    expired: 0,
    not_counted: 0,
  };
  for (const item of items) {
    for (const flag of itemStatus(item, today, defaultWarningDays).flags) counts[flag] += 1;
  }
  return counts;
}

/** "Expires today", "Expires in 3 days", "Expired 2 days ago". */
export function expiryText(daysLeft: number): string {
  if (daysLeft === 0) return 'Expires today';
  if (daysLeft === 1) return 'Expires tomorrow';
  if (daysLeft > 1) return `Expires in ${daysLeft} days`;
  if (daysLeft === -1) return 'Expired yesterday';
  return `Expired ${-daysLeft} days ago`;
}
