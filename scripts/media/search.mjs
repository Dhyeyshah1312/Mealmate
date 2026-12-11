// Curation helper: search Wikimedia Commons for candidate photos per subject, download small
// review thumbnails and build labelled contact sheets. Output goes to MEDIA_RAW (outside the repo).
// Usage: SHARP_DIR=<path to sharp> MEDIA_RAW=<dir> node scripts/media/search.mjs [key-filter-regex]
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
import { SUBJECTS } from './subjects.mjs';

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_DIR ?? 'sharp');
const RAW = process.env.MEDIA_RAW;
if (!RAW) throw new Error('MEDIA_RAW not set');
const UA = 'MealMateDesign/1.0 (image curation script)';
const API = 'https://commons.wikimedia.org/w/api.php';
const PER = Number(process.env.PER ?? 8);
const filter = process.argv[2] ? new RegExp(process.argv[2]) : null;

export const LICENSE_OK = (l) =>
  !!l &&
  !/NC|ND/i.test(l) &&
  /^(CC0|CC BY(-SA)? ?\d|CC BY(-SA)?$|Public domain|PD)/i.test(l.trim());

const strip = (s) =>
  (s ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

async function search(q) {
  const u = new URL(API);
  Object.entries({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${q} filetype:bitmap`,
    gsrlimit: '14',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '400',
    maxlag: '5',
  }).forEach(([k, v]) => u.searchParams.set(k, v));
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const { stdout } = await run(
        'curl',
        ['-s', '-m', '30', '-A', UA, '-w', '\n%{http_code}', u.toString()],
        { maxBuffer: 1 << 26 },
      );
      const code = stdout.slice(stdout.lastIndexOf('\n') + 1);
      if (code === '200') {
        const d = JSON.parse(stdout.slice(0, stdout.lastIndexOf('\n')));
        if (!d.error) {
          await sleep(250);
          return Object.values(d.query?.pages ?? {}).sort((a, b) => a.index - b.index);
        }
      }
    } catch {
      /* retry */
    }
    await sleep(3000 * (attempt + 1));
  }
  return [];
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchBuf(url) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const { stdout } = await run(
        'curl',
        ['-s', '-L', '-m', '60', '-A', UA, '-w', '%{http_code}', '-o', '-', url],
        { encoding: 'buffer', maxBuffer: 1 << 28 },
      );
      const code = stdout.subarray(stdout.length - 3).toString();
      if (code === '200') return stdout.subarray(0, stdout.length - 3);
    } catch {
      /* retry */
    }
    await sleep(3000 * (attempt + 1));
  }
  throw new Error(`download failed ${url}`);
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

const candidatesPath = join(RAW, 'candidates.json');
const all = (await exists(candidatesPath))
  ? JSON.parse(await readFile(candidatesPath, 'utf8'))
  : {};
const subjects = SUBJECTS.filter((s) => !filter || filter.test(s.key));

await pool(subjects, Number(process.env.CONC ?? 2), async (s) => {
  if (all[s.key] && !process.env.REFRESH) return;
  const seen = new Set();
  const out = [];
  const perQuery = [];
  for (const q of s.q) perQuery.push(await search(q));
  // Interleave results of the phrasings so each phrasing contributes its best hits.
  for (let rank = 0; rank < 14 && out.length < PER; rank++) {
    for (const res of perQuery) {
      const p = res[rank];
      if (!p || seen.has(p.title) || out.length >= PER) continue;
      seen.add(p.title);
      const ii = p.imageinfo?.[0];
      if (!ii || !/jpeg|png|webp/.test(ii.mime)) continue;
      const m = ii.extmetadata ?? {};
      const license = strip(m.LicenseShortName?.value);
      if (!LICENSE_OK(license)) continue;
      if (Math.min(ii.width, ii.height) < 700) continue;
      out.push({
        title: p.title,
        pageUrl: ii.descriptionurl,
        thumb: ii.thumburl,
        url: ii.url,
        width: ii.width,
        height: ii.height,
        license,
        licenseUrl: strip(m.LicenseUrl?.value),
        author: strip(m.Artist?.value).slice(0, 120),
      });
    }
  }
  all[s.key] = out;
  await writeFile(candidatesPath, JSON.stringify(all, null, 1));
  console.log(s.key, out.length);
});
await writeFile(candidatesPath, JSON.stringify(all, null, 1));

// Thumbs
const jobs = [];
for (const s of subjects)
  (all[s.key] ?? []).forEach((c, i) =>
    jobs.push({ c, file: join(RAW, 'thumbs', `${s.key}--${i}.jpg`) }),
  );
await mkdir(join(RAW, 'thumbs'), { recursive: true });
await pool(jobs, 3, async ({ c, file }) => {
  if (await exists(file)) return;
  try {
    await writeFile(file, await fetchBuf(c.thumb));
  } catch (e) {
    console.warn(String(e));
  }
});

// Contact sheets: 4 subjects per sheet, one row of PER tiles each.
const TW = 240,
  TH = 180,
  LH = 22;
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const sheetSubjects = subjects.filter((s) => (all[s.key] ?? []).length);
await mkdir(join(RAW, 'sheets'), { recursive: true });
for (let i = 0; i < sheetSubjects.length; i += 4) {
  const group = sheetSubjects.slice(i, i + 4);
  const W = TW * PER,
    H = group.length * (TH + LH);
  const comps = [];
  for (const [r, s] of group.entries()) {
    const y = r * (TH + LH);
    comps.push({
      input: Buffer.from(
        `<svg width="${W}" height="${LH}"><rect width="100%" height="100%" fill="#111"/><text x="6" y="16" font-family="DejaVu Sans" font-size="15" fill="#ff0">${esc(s.key)} (${s.kind})</text></svg>`,
      ),
      left: 0,
      top: y,
    });
    for (const [j] of (all[s.key] ?? []).entries()) {
      const f = join(RAW, 'thumbs', `${s.key}--${j}.jpg`);
      if (!(await exists(f))) continue;
      try {
        const tile = await sharp(f)
          .resize(TW - 4, TH - 4, { fit: 'cover' })
          .jpeg()
          .toBuffer();
        comps.push({ input: tile, left: j * TW + 2, top: y + LH + 2 });
        comps.push({
          input: Buffer.from(
            `<svg width="26" height="20"><rect width="26" height="20" fill="#000" opacity=".75"/><text x="7" y="15" font-family="DejaVu Sans" font-size="14" fill="#fff">${j}</text></svg>`,
          ),
          left: j * TW + 2,
          top: y + LH + 2,
        });
      } catch {
        /* unreadable */
      }
    }
  }
  const name = `sheet-${String(i / 4).padStart(2, '0')}.jpg`;
  await sharp({ create: { width: W, height: H, channels: 3, background: '#222' } })
    .composite(comps)
    .jpeg({ quality: 80 })
    .toFile(join(RAW, 'sheets', name));
  console.log(name, group.map((s) => s.key).join(' '));
}
