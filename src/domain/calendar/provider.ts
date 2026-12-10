/**
 * The calendar UI talks only to these interfaces, so the computed engine can be replaced
 * (e.g. by an official dataset or an API) without touching UI code.
 */
import { addDays, daysBetween, type IsoDate } from '@/lib/dates';
import {
  conventionByCode,
  PARVA_LABEL,
  poonamAmasNote,
  resolveProvisionalBasic,
  type Parva,
  type ParvaEntry,
} from './conventions';
import {
  computeUdayaDays,
  tithiLabel,
  COMPUTATION_VERSION,
  PAKSHA_LABEL,
  type CalendarLocation,
  type Paksha,
} from './tithi';

export interface JainDayInfo {
  date: IsoDate;
  sunrise: Date | null;
  /** Udaya tithi 1–30. */
  tithi: number;
  label: string;
  vriddhiSecond: boolean;
  kshaya: number[];
  note: string | null;
}

export interface JainCalendarProvider {
  readonly id: string;
  readonly version: string;
  /** Daily udaya tithi plus parva observance dates for [from, to]. */
  range(from: IsoDate, to: IsoDate): { days: JainDayInfo[]; parvas: ParvaEntry[] };
}

/** Calculates on the device with astronomy-engine. Everything it returns is provisional. */
export function computedProvider(
  loc: CalendarLocation,
  conventionCode: string,
): JainCalendarProvider {
  return {
    id: `computed:${conventionCode}`,
    version: COMPUTATION_VERSION,
    range(from, to) {
      const padded = computeUdayaDays(addDays(from, -4), addDays(to, 4), loc);
      const days = padded
        .filter((d) => d.date >= from && d.date <= to)
        .map((d) => ({
          date: d.date,
          sunrise: d.sunrise,
          tithi: d.tithi,
          label: tithiLabel(d.tithi),
          vriddhiSecond: d.vriddhiSecond,
          kshaya: d.kshaya,
          note: poonamAmasNote(d),
        }));
      // Unimplemented conventions are never used to place dates (owner decision).
      const implemented = conventionByCode(conventionCode)?.implemented ?? false;
      const parvas = implemented ? resolveProvisionalBasic(from, to, loc, padded) : [];
      return { days, parvas };
    },
  };
}

/** A protected date stored in the database (verified, imported from the printed calendar, or manual). */
export interface StoredJainEntry {
  id: string;
  entry_date: IsoDate;
  paksha: Paksha;
  parva: Parva;
  source: 'computed' | 'imported' | 'manual';
  notes: string | null;
  verified_at: string;
}

export type JainStatus = 'verified' | 'provisional' | 'needs_review';

export interface DisplayParva {
  date: IsoDate;
  paksha: Paksha;
  parva: Parva;
  status: JainStatus;
  source: 'computed' | 'imported' | 'manual';
  computed: ParvaEntry | null;
  stored: StoredJainEntry | null;
  /** Set when a protected date differs from today's calculation. */
  calculatedDate: IsoDate | null;
}

/** Days within which two dates of the same parva + paksha are the same occurrence. */
export const OCCURRENCE_WINDOW_DAYS = 3;

/**
 * Protected (stored) dates win over calculated ones for the same occurrence; calculated dates are
 * never shown as verified. Only the household's enabled pakshas are returned.
 */
export function mergeParvas(
  computed: ParvaEntry[],
  stored: StoredJainEntry[],
  pakshas: Paksha[],
): DisplayParva[] {
  const out: DisplayParva[] = [];
  const used = new Set<ParvaEntry>();
  for (const s of stored) {
    if (!pakshas.includes(s.paksha)) continue;
    const match = computed.find(
      (c) =>
        !used.has(c) &&
        c.paksha === s.paksha &&
        c.parva === s.parva &&
        Math.abs(daysBetween(c.date, s.entry_date)) <= OCCURRENCE_WINDOW_DAYS,
    );
    if (match) used.add(match);
    out.push({
      date: s.entry_date,
      paksha: s.paksha,
      parva: s.parva,
      status: 'verified',
      source: s.source,
      computed: match ?? null,
      stored: s,
      calculatedDate: match && match.date !== s.entry_date ? match.date : null,
    });
  }
  for (const c of computed) {
    if (used.has(c) || !pakshas.includes(c.paksha)) continue;
    // A protected date just outside the visible range still supersedes its calculated twin.
    out.push({
      date: c.date,
      paksha: c.paksha,
      parva: c.parva,
      status: c.status,
      source: 'computed',
      computed: c,
      stored: null,
      calculatedDate: null,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.parva.localeCompare(b.parva));
}

/** A calculated date replaced by a protected date of the same occurrence, kept for reference. */
export interface SupersededParva {
  /** Where the calculation puts it. */
  date: IsoDate;
  paksha: Paksha;
  parva: Parva;
  /** The protected date that is authoritative. */
  protectedDate: IsoDate;
  protectedSource: DisplayParva['source'];
}

/** The calculated twins that protected dates replaced, for display on their own day (never highlighted). */
export function supersededParvas(merged: DisplayParva[]): SupersededParva[] {
  return merged.flatMap((p) =>
    p.stored && p.calculatedDate
      ? [
          {
            date: p.calculatedDate,
            paksha: p.paksha,
            parva: p.parva,
            protectedDate: p.date,
            protectedSource: p.source,
          },
        ]
      : [],
  );
}

export const STATUS_LABEL: Record<JainStatus, string> = {
  verified: 'Verified',
  provisional: 'Provisional',
  // Still provisional: flagged dates are calculated and unverified like any other.
  needs_review: 'Provisional · Needs review',
};

export const SOURCE_LABEL: Record<DisplayParva['source'], string> = {
  computed: 'Calculated',
  imported: 'Imported from printed calendar',
  manual: 'Entered by an admin',
};

/** e.g. "Vad Atham". */
export function parvaName(p: { paksha: Paksha; parva: Parva }): string {
  return `${PAKSHA_LABEL[p.paksha]} ${PARVA_LABEL[p.parva]}`;
}
