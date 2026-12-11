import { MEDIA, type MediaEntry, type MediaKey } from './manifest';

/**
 * Picks a photo for real household data. Dishes and stock items have no image column, so the
 * photo is chosen from the curated library by the item's *name* (word match, most specific
 * first), then by its category. Nothing is invented: an unknown dish shows its category photo,
 * and if even that is missing the UI shows a designed monogram tile instead.
 */

type Rule = readonly [pattern: string, key: string];

const DISH_RULES: Rule[] = [
  ['palak paneer', 'palak-paneer'],
  ['paneer paratha', 'paneer-paratha'],
  ['paneer', 'paneer-sabzi'],
  ['dal makhani', 'dal-makhani'],
  ['dal tadka', 'dal-tadka'],
  ['jeera rice', 'jeera-rice'],
  ['dal fry', 'dal-fry'],
  ['chana dal', 'chana-dal'],
  ['sev tameta', 'sev-tameta'],
  ['pav bhaji', 'pav-bhaji'],
  ['fried rice', 'fried-rice'],
  ['kacha kela', 'kacha-kela'],
  ['raw banana', 'kacha-kela'],
  ['pakka kela', 'pakka-kela'],
  ['bread pakoda', 'bread-pakoda'],
  ['rasam vada', 'rasam-vada'],
  ['bhindi', 'bhindi'],
  ['okra', 'bhindi'],
  ['kobi', 'kobi'],
  ['cabbage', 'kobi'],
  ['capsicum', 'capsicum'],
  ['shimla mirch', 'capsicum'],
  ['palak', 'palak'],
  ['spinach', 'palak'],
  ['tindora', 'tindora'],
  ['tendli', 'tindora'],
  ['cauliflower', 'flower'],
  ['flower', 'flower'],
  ['gobi', 'flower'],
  ['dudhi', 'dudhi'],
  ['lauki', 'dudhi'],
  ['tameta', 'tomato-sabzi'],
  ['tomato', 'tomato-sabzi'],
  ['choli', 'choli'],
  ['chawli', 'choli'],
  ['lobia', 'choli'],
  ['moong', 'mag'],
  ['mag', 'mag'],
  ['chole', 'chole'],
  ['chana', 'chana'],
  ['rajma', 'rajma'],
  ['vatana', 'vatana'],
  ['peas', 'vatana'],
  ['jamrukh', 'jamrukh'],
  ['guava', 'jamrukh'],
  ['kela', 'pakka-kela'],
  ['banana', 'pakka-kela'],
  ['roti', 'roti'],
  ['chapati', 'roti'],
  ['phulka', 'roti'],
  ['paratha', 'paratha'],
  ['bhakri', 'bhakri'],
  ['pulao', 'pulao'],
  ['biryani', 'pulao'],
  ['khichdi', 'khichdi'],
  ['rice', 'rice'],
  ['manchurian', 'manchurian'],
  ['noodles', 'noodles'],
  ['hakka', 'noodles'],
  ['pasta', 'pasta'],
  ['thepla', 'thepla'],
  ['poha', 'poha'],
  ['gathiya', 'gathiya'],
  ['gathia', 'gathiya'],
  ['vada', 'rasam-vada'],
  ['rasam', 'rasam-vada'],
  ['pakoda', 'bread-pakoda'],
  ['pakora', 'bread-pakoda'],
  ['samosa', 'samosa'],
  ['puri', 'puri-bhaji'],
  ['dhokla', 'dhokla'],
  ['undhiyu', 'undhiyu'],
  ['kadhi', 'kadhi'],
  ['idli', 'idli'],
  ['dosa', 'dosa'],
  ['thali', 'thali'],
  ['dal', 'dal-fry'],
];

const CATEGORY_SLUG: Record<string, string> = {
  'regular-sabzi': 'cat-regular-sabzi',
  kathol: 'cat-kathol',
  'fruit-sabzi': 'cat-fruit-sabzi',
  'main-accompaniments': 'cat-accompaniments',
  dal: 'cat-dal',
  'dinner-options': 'cat-dinner',
};

const ROLE_FALLBACK: Record<string, string> = {
  lunch_primary: 'cat-regular-sabzi',
  accompaniment: 'cat-accompaniments',
  dinner: 'cat-dinner',
  general: 'cat-general',
};

const STOCK_RULES: Rule[] = [
  ['moong dal', 'stock-moong-dal'],
  ['toor dal', 'stock-toor-dal'],
  ['tuver dal', 'stock-toor-dal'],
  ['chana dal', 'stock-toor-dal'],
  ['masoor', 'stock-masoor-dal'],
  ['urad', 'stock-urad-dal'],
  ['kacha kela', 'stock-raw-banana'],
  ['raw banana', 'stock-raw-banana'],
  ['pakka kela', 'stock-banana'],
  ['coconut oil', 'stock-coconut-oil'],
  ['bottle gourd', 'stock-bottle-gourd'],
  ['ivy gourd', 'stock-ivy-gourd'],
  ['red chilli', 'stock-chilli-powder'],
  ['chilli', 'stock-chilli-powder'],
  ['garam masala', 'stock-garam-masala'],
  ['dhaniya', 'stock-cumin'],
  ['dry fruits', 'stock-dry-fruits'],
  ['potato', 'stock-potato'],
  ['tomato', 'stock-tomato'],
  ['onion', 'stock-onion'],
  ['capsicum', 'stock-capsicum-raw'],
  ['cabbage', 'stock-cabbage'],
  ['spinach', 'stock-spinach'],
  ['palak', 'stock-spinach'],
  ['cauliflower', 'stock-cauliflower'],
  ['bhindi', 'stock-okra'],
  ['okra', 'stock-okra'],
  ['dudhi', 'stock-bottle-gourd'],
  ['lauki', 'stock-bottle-gourd'],
  ['tindora', 'stock-ivy-gourd'],
  ['lemon', 'stock-lemon'],
  ['nimbu', 'stock-lemon'],
  ['banana', 'stock-banana'],
  ['jamrukh', 'stock-guava'],
  ['guava', 'stock-guava'],
  ['poha', 'stock-poha-raw'],
  ['rice', 'stock-rice-grain'],
  ['atta', 'stock-atta'],
  ['wheat', 'stock-atta'],
  ['maida', 'stock-atta'],
  ['besan', 'stock-besan'],
  ['suji', 'stock-semolina'],
  ['rava', 'stock-semolina'],
  ['semolina', 'stock-semolina'],
  ['chole', 'stock-chickpeas'],
  ['chana', 'stock-chickpeas'],
  ['rajma', 'stock-kidney-beans'],
  ['vatana', 'stock-green-peas'],
  ['peas', 'stock-green-peas'],
  ['moong', 'stock-mung-beans'],
  ['mag', 'stock-mung-beans'],
  ['turmeric', 'stock-turmeric'],
  ['haldi', 'stock-turmeric'],
  ['cumin', 'stock-cumin'],
  ['jeera', 'stock-cumin'],
  ['mustard', 'stock-mustard-seeds'],
  ['rai', 'stock-mustard-seeds'],
  ['hing', 'stock-asafoetida'],
  ['asafoetida', 'stock-asafoetida'],
  ['ajwain', 'stock-ajwain'],
  ['ghee', 'stock-ghee'],
  ['oil', 'stock-cooking-oil'],
  ['milk', 'stock-milk'],
  ['curd', 'stock-curd'],
  ['dahi', 'stock-curd'],
  ['yogurt', 'stock-curd'],
  ['paneer', 'stock-paneer-raw'],
  ['cheese', 'stock-cheese'],
  ['butter', 'stock-butter'],
  ['cream', 'stock-cream'],
  ['malai', 'stock-cream'],
  ['salt', 'stock-salt'],
  ['sugar', 'stock-sugar'],
  ['jaggery', 'stock-jaggery'],
  ['gud', 'stock-jaggery'],
  ['tea', 'stock-tea'],
  ['chai', 'stock-tea'],
  ['coffee', 'stock-coffee'],
  ['papad', 'stock-papad'],
  ['pickle', 'stock-pickle'],
  ['achar', 'stock-pickle'],
  ['almond', 'stock-dry-fruits'],
  ['cashew', 'stock-dry-fruits'],
  ['kaju', 'stock-dry-fruits'],
  ['badam', 'stock-dry-fruits'],
  ['vinegar', 'stock-vinegar'],
];

const STOCK_CATEGORY_RULES: Rule[] = [
  ['vegetables', 'stock-cat-vegetables'],
  ['fruits', 'stock-cat-vegetables'],
  ['grains', 'stock-cat-grains'],
  ['flour', 'stock-cat-grains'],
  ['pulses', 'stock-cat-grains'],
  ['masalas', 'stock-cat-spices'],
  ['spices', 'stock-cat-spices'],
  ['oils', 'stock-cat-oils'],
  ['dairy', 'stock-cat-dairy'],
  ['refrigerated', 'stock-cat-dairy'],
  ['essentials', 'stock-cat-essentials'],
];

export const HERO_KEYS = [
  'hero-thali',
  'hero-spices',
  'hero-produce',
  'hero-tadka',
  'hero-rotis',
  'hero-kitchen',
] as const;
export type HeroKey = (typeof HERO_KEYS)[number];

function normalise(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

export function hasMedia(key: string | null | undefined): key is MediaKey {
  return !!key && Object.prototype.hasOwnProperty.call(MEDIA, key);
}

function match(rules: Rule[], text: string): MediaKey | null {
  const hay = normalise(text);
  for (const [pattern, key] of rules) {
    if (hay.includes(` ${pattern} `) && hasMedia(key)) return key;
  }
  return null;
}

function known(key: string | undefined): MediaKey | null {
  return hasMedia(key) ? key : null;
}

export function dishImage(dish: {
  name: string;
  categorySlug?: string | null;
  categoryRole?: string | null;
}): MediaKey | null {
  return (
    match(DISH_RULES, dish.name) ??
    known(CATEGORY_SLUG[dish.categorySlug ?? '']) ??
    known(ROLE_FALLBACK[dish.categoryRole ?? ''])
  );
}

export function categoryImage(category: { slug: string; role?: string | null }): MediaKey | null {
  return known(CATEGORY_SLUG[category.slug]) ?? known(ROLE_FALLBACK[category.role ?? '']);
}

export function stockCategoryImage(categoryName: string): MediaKey | null {
  return match(STOCK_CATEGORY_RULES, categoryName) ?? known('stock-cat-essentials');
}

export function stockImage(item: { name: string; categoryName?: string | null }): MediaKey | null {
  return (
    match(STOCK_RULES, item.name) ??
    (item.categoryName ? stockCategoryImage(item.categoryName) : null)
  );
}

/** A hero photo; `seed` (e.g. the day of the year) rotates the set so it isn't the same daily. */
export function heroImage(preferred?: HeroKey, seed = 0): MediaKey | null {
  if (preferred && hasMedia(preferred)) return preferred;
  const available = HERO_KEYS.filter((k) => hasMedia(k)) as MediaKey[];
  return available.length ? available[Math.abs(seed) % available.length]! : null;
}

export function mediaEntry(key: MediaKey): MediaEntry {
  return MEDIA[key];
}

const FOLDER = { food: 'food', hero: 'hero', stock: 'stock' } as const;

export function mediaSrc(key: MediaKey): { src: string; srcSet: string } {
  const entry: MediaEntry = MEDIA[key];
  const folder = FOLDER[entry.kind];
  const widths = [...entry.widths];
  const fallback = widths[Math.min(1, widths.length - 1)]!;
  return {
    src: `/media/${folder}/${key}-${fallback}.webp`,
    srcSet: widths.map((w) => `/media/${folder}/${key}-${w}.webp ${w}w`).join(', '),
  };
}
