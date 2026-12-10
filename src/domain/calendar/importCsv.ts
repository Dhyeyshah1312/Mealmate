/**
 * Parses the household's printed Jain calendar typed into a CSV:
 *
 *   date,paksha,parva,observance,notes
 *   2027-01-15,sud,atham,,Posh Sud 8
 *   2027-09-04,,,Samvatsari,
 *
 * - date: YYYY-MM-DD or DD/MM/YYYY (DD-MM-YYYY also accepted)
 * - paksha: sud | vad (shukla / krishna also accepted)
 * - parva: pacham | atham | chovdas (5 / 8 / 14, panchami / ashtami / chaudas also accepted)
 * - observance: a name (Paryushan, Samvatsari, …) instead of a parva
 * Nothing is inferred: every row must state exactly what the printed calendar says.
 */
import { daysBetween, isIsoDate, type IsoDate } from '@/lib/dates';
import type { Parva } from './conventions';
import type { Paksha } from './tithi';

export type ImportRow =
  | { kind: 'parva'; date: IsoDate; paksha: Paksha; parva: Parva; notes: string | null }
  | { kind: 'observance'; date: IsoDate; name: string; notes: string | null };

export interface ImportParseResult {
  rows: ImportRow[];
  errors: { line: number; message: string }[];
}

/** Header-only template: nothing in it can be imported by accident. */
export const IMPORT_TEMPLATE = 'date,paksha,parva,observance,notes\n';

/** Format illustration only — these are NOT real calendar dates. */
export const IMPORT_EXAMPLE = `date,paksha,parva,observance,notes
DD/MM/YYYY,sud,atham,,a parva row
YYYY-MM-DD,vad,chovdas,,
YYYY-MM-DD,,,Name of observance,an observance row`;

const PAKSHA: Record<string, Paksha> = {
  sud: 'sud',
  shukla: 'sud',
  sukla: 'sud',
  vad: 'vad',
  krishna: 'vad',
  krsna: 'vad',
};
const PARVA: Record<string, Parva> = {
  pacham: 'pacham',
  '5': 'pacham',
  panchami: 'pacham',
  atham: 'atham',
  '8': 'atham',
  ashtami: 'atham',
  chovdas: 'chovdas',
  chaudas: 'chovdas',
  chaudash: 'chovdas',
  '14': 'chovdas',
  chaturdashi: 'chovdas',
};

/** Minimal RFC-4180-style line splitter (quotes, escaped quotes). */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      cells.push(cur);
      cur = '';
    } else cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

function parseDate(value: string): IsoDate | null {
  if (isIsoDate(value)) return value;
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

export function parseJainCsv(text: string): ImportParseResult {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const errors: ImportParseResult['errors'] = [];
  const rows: ImportRow[] = [];
  const headerIndex = lines.findIndex((l) => l.trim() !== '');
  if (headerIndex < 0) return { rows, errors: [{ line: 1, message: 'The file is empty' }] };
  const header = splitCsvLine(lines[headerIndex]!).map((h) => h.toLowerCase());
  const col = (name: string) => header.indexOf(name);
  if (col('date') < 0) {
    return {
      rows,
      errors: [
        { line: headerIndex + 1, message: 'The first line must be a header with a "date" column' },
      ],
    };
  }
  if (col('parva') < 0 && col('observance') < 0) {
    return {
      rows,
      errors: [{ line: headerIndex + 1, message: 'Add a "parva" or "observance" column' }],
    };
  }

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const raw = lines[i]!;
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    const cells = splitCsvLine(raw);
    const get = (name: string) => (col(name) >= 0 ? (cells[col(name)] ?? '') : '');
    const line = i + 1;
    const date = parseDate(get('date'));
    const notes = get('notes') || null;
    if (!date) {
      errors.push({ line, message: `"${get('date')}" is not a valid date` });
      continue;
    }
    if (notes && notes.length > 500) {
      errors.push({ line, message: 'Notes must be under 500 characters' });
      continue;
    }
    const observance = get('observance');
    const parvaText = get('parva').toLowerCase();
    if (observance && parvaText) {
      errors.push({ line, message: 'Use either a parva or an observance on a line, not both' });
      continue;
    }
    if (observance) {
      if (observance.length > 120) {
        errors.push({ line, message: 'Observance names must be under 120 characters' });
        continue;
      }
      rows.push({ kind: 'observance', date, name: observance, notes });
      continue;
    }
    const parva = PARVA[parvaText];
    const paksha = PAKSHA[get('paksha').toLowerCase()];
    if (!parva) {
      errors.push({
        line,
        message: parvaText
          ? `"${get('parva')}" is not Pacham, Atham or Chovdas`
          : 'Give a parva (Pacham, Atham or Chovdas) or an observance name',
      });
      continue;
    }
    if (!paksha) {
      errors.push({ line, message: 'Paksha must be Sud or Vad' });
      continue;
    }
    const twin = rows.find(
      (r) =>
        r.kind === 'parva' &&
        r.paksha === paksha &&
        r.parva === parva &&
        Math.abs(daysBetween(r.date, date)) <= 3,
    );
    if (twin) {
      errors.push({
        line,
        message: `${paksha} ${parva} is already listed on ${twin.date} (one per fortnight)`,
      });
      continue;
    }
    rows.push({ kind: 'parva', date, paksha, parva, notes });
  }
  if (rows.length === 0 && errors.length === 0) {
    errors.push({ line: headerIndex + 1, message: 'No dates found below the header' });
  }
  return { rows, errors };
}
