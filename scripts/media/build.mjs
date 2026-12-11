// Re-downloads and re-processes the curated food photos listed in scripts/media/sources.json,
// writes the responsive WebP files under public/media/, and regenerates src/lib/media/manifest.ts.
//
// Usage (sharp is not a project dependency; point SHARP_DIR at any sharp install, e.g. from
// `npx -y sharp-cli --version` / the npx cache):
//   SHARP_DIR=/path/to/node_modules/sharp node scripts/media/build.mjs [key-filter-regex]
// Raw downloads are cached in MEDIA_RAW (default: os tmpdir/mealmate-media-raw), never in the repo.
//
// All photos come from Wikimedia Commons under CC0 / public domain / CC BY / CC BY-SA. Credits
// are kept in sources.json and shown in the app (manifest `credit`).
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, access, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_DIR ?? 'sharp');
const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = process.env.MEDIA_RAW ?? join(tmpdir(), 'mealmate-media-raw');
const UA = 'MealMateDesign/1.0 (image curation script)';
const filter = process.argv[2] ? new RegExp(process.argv[2]) : null;

/** Output geometry per kind: folder, aspect (w/h), widths, quality. */
export const SPEC = {
  food: { folder: 'food', aspect: 4 / 3, widths: [320, 640, 1280], quality: 72 },
  hero: { folder: 'hero', aspect: 16 / 9, widths: [960, 1920], quality: 70 },
  stock: { folder: 'stock', aspect: 1, widths: [192, 384], quality: 72 },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function curl(url, { binary = false } = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const { stdout } = await run(
        'curl',
        ['-s', '-L', '-m', '90', '-A', UA, '-w', '%{http_code}', '-o', '-', url],
        { encoding: 'buffer', maxBuffer: 1 << 28 },
      );
      const code = stdout.subarray(stdout.length - 3).toString();
      if (code === '200') {
        const body = stdout.subarray(0, stdout.length - 3);
        return binary ? body : body.toString('utf8');
      }
    } catch {
      /* retry */
    }
    await sleep(3000 * (attempt + 1));
  }
  throw new Error(`download failed: ${url}`);
}

/** A ≤2000px rendition URL for a Commons file (the original when it is smaller). */
async function downloadUrl(title) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  Object.entries({
    action: 'query',
    format: 'json',
    titles: title,
    prop: 'imageinfo',
    iiprop: 'url|size',
    iiurlwidth: '2000',
    maxlag: '5',
  }).forEach(([k, v]) => u.searchParams.set(k, v));
  const d = JSON.parse(await curl(u.toString()));
  const ii = Object.values(d.query.pages)[0].imageinfo[0];
  return ii.width <= 2000 ? ii.url : ii.thumburl;
}

function hex({ r, g, b }) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

async function processOne(key, src) {
  const spec = SPEC[src.kind];
  const rawFile = join(RAW, 'full', `${key}.img`);
  if (!(await exists(rawFile))) {
    await mkdir(dirname(rawFile), { recursive: true });
    await writeFile(rawFile, await curl(await downloadUrl(src.title), { binary: true }));
    await sleep(400);
  }
  let base = sharp(rawFile).rotate();
  const meta = await sharp(rawFile).rotate().metadata();
  const W = meta.autoOrient?.width ?? meta.width;
  const H = meta.autoOrient?.height ?? meta.height;
  // Optional manual crop, as fractions of the original: { x, y, w, h }.
  if (src.crop) {
    const left = Math.round(src.crop.x * W);
    const top = Math.round(src.crop.y * H);
    const width = Math.min(W - left, Math.round(src.crop.w * W));
    const height = Math.min(H - top, Math.round(src.crop.h * H));
    base = sharp(await base.extract({ left, top, width, height }).toBuffer());
  }
  const buf = await base.toBuffer();
  const m2 = await sharp(buf).metadata();
  // Largest width that keeps the aspect without upscaling more than 1.15x.
  const maxW = Math.floor(Math.min(m2.width, m2.height * spec.aspect) * 1.15);
  const outDir = join(ROOT, 'public', 'media', spec.folder);
  await mkdir(outDir, { recursive: true });
  const widths = [];
  for (const w of spec.widths) {
    const width = Math.min(w, maxW);
    if (widths.length && width <= widths[widths.length - 1]) continue;
    const height = Math.round(width / spec.aspect);
    await sharp(buf)
      .resize(width, height, { fit: 'cover', position: src.position ?? 'attention' })
      .webp({ quality: spec.quality, effort: 5 })
      .toFile(join(outDir, `${key}-${w}.webp`));
    widths.push(w);
  }
  // Remove renditions of a width we no longer produce (e.g. source got smaller).
  for (const w of spec.widths) {
    if (!widths.includes(w)) await rm(join(outDir, `${key}-${w}.webp`), { force: true });
  }
  const { dominant } = await sharp(buf).resize(64, 64, { fit: 'cover' }).stats();
  return { widths, color: hex(dominant) };
}

const sources = JSON.parse(await readFile(join(ROOT, 'scripts', 'media', 'sources.json'), 'utf8'));
const manifestPath = join(ROOT, 'src', 'lib', 'media', 'manifest.ts');
const results = {};
// Keep previously computed values for keys not rebuilt this run.
const cachePath = join(ROOT, 'scripts', 'media', '.build-cache.json');
const cache = (await exists(cachePath)) ? JSON.parse(await readFile(cachePath, 'utf8')) : {};

for (const [key, src] of Object.entries(sources)) {
  if (filter && !filter.test(key) && cache[key]) {
    results[key] = cache[key];
    continue;
  }
  results[key] = await processOne(key, src);
  process.stdout.write(`${key} ${results[key].widths.join('/')} ${results[key].color}\n`);
}
await writeFile(cachePath, JSON.stringify(results, null, 1) + '\n');

const q = (s) => JSON.stringify(s);
const lines = Object.entries(sources).map(([key, s]) => {
  const r = results[key];
  return `  ${q(key)}: {\n    kind: ${q(s.kind)},\n    alt: ${q(s.alt)},\n    color: ${q(r.color)},\n    widths: [${r.widths.join(', ')}],\n    credit: {\n      title: ${q(s.title.replace(/^File:/, ''))},\n      author: ${q(s.author)},\n      license: ${q(s.license)},\n      licenseUrl: ${q(s.licenseUrl)},\n      sourceUrl: ${q(s.pageUrl)},\n    },\n  },`;
});
await mkdir(dirname(manifestPath), { recursive: true });
await writeFile(
  manifestPath,
  `// Generated by scripts/media/build.mjs — do not edit by hand.
export type MediaKind = 'food' | 'hero' | 'stock';
export interface MediaCredit {
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}
export interface MediaEntry {
  kind: MediaKind;
  alt: string;
  color: string;
  widths: readonly number[];
  credit: MediaCredit;
}
export const MEDIA = {
${lines.join('\n')}
} as const satisfies Record<string, MediaEntry>;
export type MediaKey = keyof typeof MEDIA;
`,
);
console.log(`manifest: ${Object.keys(sources).length} entries`);
