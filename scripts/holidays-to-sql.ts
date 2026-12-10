/**
 * Turns source-cited holiday JSON files (supabase/seed/holidays/*.json) into a data migration.
 *
 *   node --experimental-strip-types scripts/holidays-to-sql.ts <migration-name> <file.json>...
 *
 * The generated SQL is idempotent (safe to re-run): sources, holidays and coverage are upserted,
 * and holidays that a source no longer lists are removed for that source only. No service-role
 * key is needed: the migration is applied with `supabase db push` like any other.
 *
 * Never add an entry to the JSON that isn't in the cited source. Rows from secondary sources
 * must have "verified": false.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

type HolidayType =
  'national' | 'central_gazetted' | 'state_public' | 'optional' | 'festival' | 'bank';

interface SeedFile {
  year: number;
  sources: {
    code: string;
    title: string;
    publisher: string;
    reference?: string | null;
    issued_on?: string | null;
    url?: string | null;
    official: boolean;
    retrieved_on?: string | null;
    notes?: string | null;
  }[];
  coverage: {
    region: 'IN' | 'IN-GJ';
    types: HolidayType[];
    source: string;
    verified: boolean;
    complete: boolean;
    notes?: string | null;
  }[];
  holidays: {
    date: string;
    name: string;
    type: HolidayType;
    region: 'IN' | 'IN-GJ';
    source: string;
    verified: boolean;
    description?: string | null;
  }[];
}

const TYPES = new Set([
  'national',
  'central_gazetted',
  'state_public',
  'optional',
  'festival',
  'bank',
]);
const REGIONS = new Set(['IN', 'IN-GJ']);

const lit = (v: string | null | undefined) =>
  v === null || v === undefined ? 'null' : `'${v.replaceAll("'", "''")}'`;
const bool = (v: boolean) => (v ? 'true' : 'false');

function validate(file: SeedFile, path: string) {
  const fail = (msg: string) => {
    throw new Error(`${path}: ${msg}`);
  };
  const codes = new Set(file.sources.map((s) => s.code));
  const seen = new Set<string>();
  for (const s of file.sources) {
    if (s.url && !s.url.startsWith('https://')) fail(`source ${s.code}: url must be https`);
  }
  for (const h of file.holidays) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date) || Number.isNaN(Date.parse(h.date)))
      fail(`bad date ${h.date}`);
    if (!h.date.startsWith(String(file.year))) fail(`${h.date} is outside ${file.year}`);
    if (!TYPES.has(h.type)) fail(`bad type ${h.type}`);
    if (!REGIONS.has(h.region)) fail(`bad region ${h.region}`);
    if (!codes.has(h.source)) fail(`unknown source ${h.source}`);
    const official = file.sources.find((s) => s.code === h.source)!.official;
    if (h.verified && !official) fail(`${h.date} ${h.name}: verified rows need an official source`);
    const key = `${h.date}|${h.region}|${h.type}|${h.name.toLowerCase()}`;
    if (seen.has(key)) fail(`duplicate ${key}`);
    seen.add(key);
  }
  for (const c of file.coverage) {
    if (!codes.has(c.source)) fail(`coverage: unknown source ${c.source}`);
    if (c.verified && !file.sources.find((s) => s.code === c.source)!.official) {
      fail('coverage: verified coverage needs an official source');
    }
  }
}

function toSql(file: SeedFile): string {
  const out: string[] = [];
  for (const s of file.sources) {
    out.push(
      `insert into public.holiday_sources (code, title, publisher, reference, issued_on, url, is_official, retrieved_on, notes)
values (${lit(s.code)}, ${lit(s.title)}, ${lit(s.publisher)}, ${lit(s.reference)}, ${lit(s.issued_on)}, ${lit(s.url)}, ${bool(s.official)}, ${lit(s.retrieved_on)}, ${lit(s.notes)})
on conflict (code) do update set title = excluded.title, publisher = excluded.publisher,
  reference = excluded.reference, issued_on = excluded.issued_on, url = excluded.url,
  is_official = excluded.is_official, retrieved_on = excluded.retrieved_on, notes = excluded.notes;`,
    );
  }
  out.push(
    `create temporary table _holidays (holiday_date date, name text, type public.holiday_type, region_code text, description text, source_code text, is_verified boolean);`,
  );
  const rows = file.holidays.map(
    (h) =>
      `  (${lit(h.date)}, ${lit(h.name)}, ${lit(h.type)}, ${lit(h.region)}, ${lit(h.description)}, ${lit(h.source)}, ${bool(h.verified)})`,
  );
  if (rows.length > 0) out.push(`insert into _holidays values\n${rows.join(',\n')};`);
  const codes = file.sources.map((s) => lit(s.code)).join(', ');
  out.push(
    `-- Remove holidays these sources no longer list for ${file.year} (e.g. a corrected date).
delete from public.public_holidays p
using public.holiday_sources s
where p.source_id = s.id and s.code in (${codes})
  and extract(year from p.holiday_date) = ${file.year}
  and not exists (
    select 1 from _holidays t
    where t.holiday_date = p.holiday_date and t.region_code = p.region_code
      and t.type = p.type and lower(t.name) = lower(p.name) and t.source_code = s.code);

insert into public.public_holidays (holiday_date, name, type, region_code, description, source_id, is_verified)
select t.holiday_date, t.name, t.type, t.region_code, t.description, s.id, t.is_verified
from _holidays t join public.holiday_sources s on s.code = t.source_code
on conflict (holiday_date, region_code, type, lower(name)) do update
  set description = excluded.description, source_id = excluded.source_id,
      is_verified = excluded.is_verified;

drop table _holidays;`,
  );
  for (const c of file.coverage) {
    for (const t of c.types) {
      out.push(
        `insert into public.holiday_coverage (year, region_code, type, source_id, is_verified, is_complete, notes)
select ${file.year}, ${lit(c.region)}, ${lit(t)}, id, ${bool(c.verified)}, ${bool(c.complete)}, ${lit(c.notes)}
from public.holiday_sources where code = ${lit(c.source)}
on conflict (year, region_code, type) do update set source_id = excluded.source_id,
  is_verified = excluded.is_verified, is_complete = excluded.is_complete, notes = excluded.notes;`,
      );
    }
  }
  return out.join('\n\n');
}

const [name, ...files] = process.argv.slice(2);
if (!name || files.length === 0) {
  console.error('usage: holidays-to-sql.ts <migration-name> <file.json>...');
  process.exit(1);
}
const parts = files.map((path) => {
  const file = JSON.parse(readFileSync(path, 'utf8')) as SeedFile;
  validate(file, path);
  return `-- ---- ${basename(path)} (${file.year}) ----\n${toSql(file)}`;
});
const header = `-- Holiday data generated by scripts/holidays-to-sql.ts from ${files.map((f) => basename(f)).join(', ')}.
-- Do not edit by hand: change the JSON and generate a new migration. Safe to re-run.\n`;
writeFileSync(name, `${header}\n${parts.join('\n\n')}\n`);
console.log(`wrote ${name}`);
