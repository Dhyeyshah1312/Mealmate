// Turns curation picks (key → candidate index, optional crop/position) plus the search
// candidates into scripts/media/sources.json, which build.mjs consumes.
// Usage: MEDIA_RAW=<dir> node scripts/media/pick.mjs <picks.json>
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUBJECTS } from './subjects.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = process.env.MEDIA_RAW;
const candidates = JSON.parse(await readFile(join(RAW, 'candidates.json'), 'utf8'));
const picks = JSON.parse(await readFile(process.argv[2], 'utf8'));
const sourcesPath = join(ROOT, 'scripts', 'media', 'sources.json');
let existing = {};
try {
  existing = JSON.parse(await readFile(sourcesPath, 'utf8'));
} catch {
  /* first run */
}

const kindOf = Object.fromEntries(SUBJECTS.map((s) => [s.key, s.kind]));
const out = { ...existing };
for (const [key, p] of Object.entries(picks)) {
  const c = candidates[key]?.[p.i];
  if (!c) throw new Error(`no candidate ${key}#${p.i}`);
  if (!p.alt) throw new Error(`missing alt for ${key}`);
  out[key] = {
    kind: kindOf[key],
    title: c.title,
    pageUrl: c.pageUrl,
    author: c.author || 'Unknown author (see source page)',
    license: c.license,
    licenseUrl:
      c.licenseUrl ||
      (/public domain|^PD|CC0/i.test(c.license)
        ? 'https://creativecommons.org/publicdomain/zero/1.0/'
        : ''),
    width: c.width,
    height: c.height,
    alt: p.alt,
    ...(p.crop ? { crop: p.crop } : {}),
    ...(p.position ? { position: p.position } : {}),
    ...(p.note ? { note: p.note } : {}),
  };
}
// Stable order: subjects order.
const ordered = Object.fromEntries(
  SUBJECTS.filter((s) => out[s.key]).map((s) => [s.key, out[s.key]]),
);
await writeFile(sourcesPath, JSON.stringify(ordered, null, 2) + '\n');
console.log(`sources.json: ${Object.keys(ordered).length} entries`);
