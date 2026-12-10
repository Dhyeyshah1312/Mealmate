import { describe, expect, it } from 'vitest';
import {
  applyCategoryOrder,
  categoryOptionsFor,
  moveCategory,
  orderedCategories,
  countMatches,
  DEFAULT_FILTERS,
  dishFormSchema,
  groupCatalogue,
  isDuplicateDishName,
  type Catalogue,
  type Category,
  type Dish,
} from './catalogue';

const cat = (
  id: string,
  name: string,
  role: Category['role'],
  sort: number,
  archived = false,
): Category => ({
  id,
  name,
  slug: id,
  role,
  sort_order: sort,
  is_archived: archived,
});
const dish = (id: string, category_id: string, name: string, extra: Partial<Dish> = {}): Dish => ({
  id,
  category_id,
  name,
  description: null,
  prep_notes: null,
  is_archived: false,
  tagIds: [],
  ...extra,
});

const catalogue: Catalogue = {
  categories: [
    cat('dinner', 'Dinner Options', 'dinner', 60),
    cat('sabzi', 'Regular Sabzi', 'lunch_primary', 10),
    cat('kathol', 'Kathol', 'lunch_primary', 20),
    cat('acc', 'Main Accompaniments', 'accompaniment', 40),
    cat('old', 'Old', 'general', 70, true),
  ],
  dishes: [
    dish('d1', 'kathol', 'Chana'),
    dish('d2', 'kathol', 'Mag'),
    dish('d3', 'sabzi', 'Bhindi'),
    dish('d4', 'dinner', 'Palak Paneer', { tagIds: ['paneer'] }),
    dish('d5', 'dinner', 'Pasta', { is_archived: true }),
    dish('d6', 'acc', 'Roti'),
    dish('d7', 'old', 'Forgotten'),
    dish('d8', 'dinner', 'Pav Bhaji', { description: 'Mumbai style' }),
  ],
  tags: [{ id: 'paneer', name: 'Paneer', color: 'amber' }],
  favouriteIds: new Set(['d2']),
};

const names = (f = DEFAULT_FILTERS) =>
  groupCatalogue(catalogue, f).flatMap((s) => s.groups.flatMap((g) => g.dishes.map((d) => d.name)));

describe('groupCatalogue', () => {
  it('orders sections lunch mains → accompaniments → dinner → other, categories by sort order', () => {
    const sections = groupCatalogue(catalogue, DEFAULT_FILTERS);
    expect(sections.map((s) => s.role)).toEqual(['lunch_primary', 'accompaniment', 'dinner']);
    expect(sections[0]!.groups.map((g) => g.category.name)).toEqual(['Regular Sabzi', 'Kathol']);
  });

  it('hides archived dishes and categories unless asked', () => {
    expect(names()).not.toContain('Pasta');
    expect(names()).not.toContain('Forgotten');
    const all = names({ ...DEFAULT_FILTERS, showArchived: true });
    expect(all).toEqual(expect.arrayContaining(['Pasta', 'Forgotten']));
  });

  it('searches names, descriptions and tag names, ignoring case and accents', () => {
    expect(names({ ...DEFAULT_FILTERS, query: 'CHANA' })).toEqual(['Chana']);
    expect(names({ ...DEFAULT_FILTERS, query: 'mumbai' })).toEqual(['Pav Bhaji']);
    expect(names({ ...DEFAULT_FILTERS, query: 'paneer' })).toEqual(['Palak Paneer']);
    expect(names({ ...DEFAULT_FILTERS, query: 'café' })).toEqual([]);
  });

  it('filters by role, tag and favourites', () => {
    expect(names({ ...DEFAULT_FILTERS, role: 'accompaniment' })).toEqual(['Roti']);
    expect(names({ ...DEFAULT_FILTERS, tagIds: ['paneer'] })).toEqual(['Palak Paneer']);
    expect(names({ ...DEFAULT_FILTERS, favouritesOnly: true })).toEqual(['Mag']);
  });

  it('keeps empty categories visible when not filtering, hides them when filtering', () => {
    const c: Catalogue = {
      ...catalogue,
      categories: [...catalogue.categories, cat('new', 'New', 'dinner', 80)],
    };
    expect(
      groupCatalogue(c, DEFAULT_FILTERS).flatMap((s) => s.groups.map((g) => g.category.id)),
    ).toContain('new');
    const filtered = groupCatalogue(c, { ...DEFAULT_FILTERS, query: 'chana' });
    expect(filtered.flatMap((s) => s.groups.map((g) => g.category.id))).toEqual(['kathol']);
    expect(countMatches(filtered)).toBe(1);
  });
});

describe('categoryOptionsFor', () => {
  it('a new dish may go in any active category', () => {
    expect(categoryOptionsFor(catalogue.categories, null).map((c) => c.id)).not.toContain('old');
  });
  it('an existing dish may only move within the same type', () => {
    expect(
      categoryOptionsFor(catalogue.categories, { category_id: 'kathol' }).map((c) => c.id),
    ).toEqual(['sabzi', 'kathol']);
  });
});

describe('dish form', () => {
  it('trims and nulls empty optional fields', () => {
    const r = dishFormSchema.parse({
      name: '  Chana ',
      categoryId: 'kathol',
      description: '  ',
      prepNotes: 'Soak overnight',
      tagIds: [],
    });
    expect(r).toEqual({
      name: 'Chana',
      categoryId: 'kathol',
      description: null,
      prepNotes: 'Soak overnight',
      tagIds: [],
    });
  });
  it('requires a name and category', () => {
    expect(
      dishFormSchema.safeParse({
        name: ' ',
        categoryId: '',
        description: '',
        prepNotes: '',
        tagIds: [],
      }).success,
    ).toBe(false);
  });
  it('detects duplicate names per category, case-insensitively', () => {
    expect(isDuplicateDishName(catalogue.dishes, 'kathol', ' chana ')).toBe(true);
    expect(isDuplicateDishName(catalogue.dishes, 'sabzi', 'Chana')).toBe(false);
    expect(isDuplicateDishName(catalogue.dishes, 'kathol', 'Chana', 'd1')).toBe(false);
  });
});

describe('category reordering', () => {
  const list: Category[] = [
    cat('sabzi', 'Regular Sabzi', 'lunch_primary', 10),
    cat('kathol', 'Kathol', 'lunch_primary', 20),
    cat('fruit', 'Fruit Sabzi', 'lunch_primary', 30),
    cat('acc', 'Main Accompaniments', 'accompaniment', 40),
    cat('dal', 'Dal', 'general', 50),
    cat('dinner', 'Dinner Options', 'dinner', 60),
  ];

  it('moves within the same type and returns the full order', () => {
    expect(moveCategory(list, 'kathol', 'up')).toEqual([
      'kathol',
      'sabzi',
      'fruit',
      'acc',
      'dinner',
      'dal',
    ]);
    expect(moveCategory(list, 'kathol', 'down')?.slice(0, 3)).toEqual(['sabzi', 'fruit', 'kathol']);
  });

  it('never moves across types or past the ends', () => {
    expect(moveCategory(list, 'sabzi', 'up')).toBeNull();
    expect(moveCategory(list, 'fruit', 'down')).toBeNull();
    expect(moveCategory(list, 'acc', 'up')).toBeNull();
    expect(moveCategory(list, 'missing', 'up')).toBeNull();
  });

  it('applies an order the same way the database stores it', () => {
    const ids = moveCategory(list, 'kathol', 'up')!;
    const applied = orderedCategories(applyCategoryOrder(list, ids));
    expect(applied.map((c) => c.id)).toEqual(ids);
    expect(applied[0]!.sort_order).toBe(10);
  });
});
