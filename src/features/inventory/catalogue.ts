import { z } from 'zod';
import type { Database } from '@/types/database.types';

export type CategoryRole = Database['public']['Enums']['category_role'];
export type TagColor = 'neutral' | 'sage' | 'amber' | 'info';

export interface Category {
  id: string;
  name: string;
  slug: string;
  role: CategoryRole;
  sort_order: number;
  is_archived: boolean;
}

export interface Dish {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  prep_notes: string | null;
  is_archived: boolean;
  tagIds: string[];
}

export interface Tag {
  id: string;
  name: string;
  color: TagColor;
}

export interface Catalogue {
  categories: Category[];
  dishes: Dish[];
  tags: Tag[];
  favouriteIds: Set<string>;
}

/** What each category type means. The lunch rule (M4) is built on these roles. */
export const ROLE_INFO: Record<CategoryRole, { label: string; plural: string; hint: string }> = {
  lunch_primary: {
    label: 'Lunch main',
    plural: 'Lunch mains',
    hint: 'Lunch has exactly one main dish, from one of these categories.',
  },
  accompaniment: {
    label: 'Accompaniment',
    plural: 'Accompaniments',
    hint: 'Optional with lunch. Any number can be chosen alongside the main dish.',
  },
  dinner: {
    label: 'Dinner',
    plural: 'Dinner',
    hint: 'Dinner can have several dishes.',
  },
  general: {
    label: 'Other',
    plural: 'Other dishes',
    hint: 'Can be added to dinner. Never added to lunch automatically.',
  },
};

export const ROLE_ORDER: CategoryRole[] = ['lunch_primary', 'accompaniment', 'dinner', 'general'];

export const TAG_COLORS: TagColor[] = ['neutral', 'sage', 'amber', 'info'];

export interface CatalogueFilters {
  query: string;
  role: CategoryRole | 'all';
  tagIds: string[];
  favouritesOnly: boolean;
  showArchived: boolean;
}

export const DEFAULT_FILTERS: CatalogueFilters = {
  query: '',
  role: 'all',
  tagIds: [],
  favouritesOnly: false,
  showArchived: false,
};

export interface CategoryGroup {
  category: Category;
  dishes: Dish[];
  /** Dishes in the category before filtering (for counts and empty states). */
  total: number;
}

export interface RoleSection {
  role: CategoryRole;
  groups: CategoryGroup[];
}

/** Case- and accent-insensitive comparison key. */
export function normalise(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export function groupCatalogue(cat: Catalogue, f: CatalogueFilters): RoleSection[] {
  const q = normalise(f.query);
  const tagName = new Map(cat.tags.map((t) => [t.id, normalise(t.name)]));
  const filtering = q !== '' || f.tagIds.length > 0 || f.favouritesOnly;

  const matches = (d: Dish) => {
    if (d.is_archived && !f.showArchived) return false;
    if (f.favouritesOnly && !cat.favouriteIds.has(d.id)) return false;
    if (f.tagIds.length > 0 && !f.tagIds.every((id) => d.tagIds.includes(id))) return false;
    if (q === '') return true;
    const haystack = [d.name, d.description ?? '', ...d.tagIds.map((id) => tagName.get(id) ?? '')];
    return haystack.some((s) => normalise(s).includes(q));
  };

  const dishesByCategory = new Map<string, Dish[]>();
  for (const d of cat.dishes) {
    const list = dishesByCategory.get(d.category_id) ?? [];
    list.push(d);
    dishesByCategory.set(d.category_id, list);
  }

  return ROLE_ORDER.filter((role) => f.role === 'all' || f.role === role)
    .map((role) => {
      const groups = cat.categories
        .filter((c) => c.role === role && (f.showArchived || !c.is_archived))
        .sort((a, b) => a.sort_order - b.sort_order || byName(a, b))
        .map((category) => {
          const all = dishesByCategory.get(category.id) ?? [];
          return { category, dishes: all.filter(matches).sort(byName), total: all.length };
        })
        // While searching/filtering, hide categories with no matches.
        .filter((g) => !filtering || g.dishes.length > 0);
      return { role, groups };
    })
    .filter((s) => s.groups.length > 0);
}

export function countMatches(sections: RoleSection[]): number {
  return sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.dishes.length, 0), 0);
}

/** Categories a dish may be placed in (same rule as the database). */
export function categoryOptionsFor(
  categories: Category[],
  dish: Pick<Dish, 'category_id'> | null,
): Category[] {
  const active = categories.filter((c) => !c.is_archived || c.id === dish?.category_id);
  if (!dish) return active;
  const role = categories.find((c) => c.id === dish.category_id)?.role;
  return active.filter((c) => c.role === role);
}

// ---------- form schemas ----------

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, { message: `${label} must be under ${max} characters` })
    .transform((v) => (v === '' ? null : v));

export const dishFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: 'Enter a dish name' })
    .max(80, { message: 'Keep the name under 80 characters' }),
  categoryId: z.string().min(1, { message: 'Choose a category' }),
  description: optionalText(500, 'Description'),
  prepNotes: optionalText(2000, 'Preparation notes'),
  tagIds: z.array(z.string()),
});

export type DishFormValues = z.input<typeof dishFormSchema>;
export type DishInput = z.output<typeof dishFormSchema>;

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: 'Enter a category name' })
    .max(60, { message: 'Keep the name under 60 characters' }),
  role: z.enum(['lunch_primary', 'accompaniment', 'dinner', 'general']),
});

export const tagNameSchema = z
  .string()
  .trim()
  .min(1, { message: 'Enter a tag name' })
  .max(30, { message: 'Keep tag names under 30 characters' });

/** Collect the first error message per field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_');
    out[key] ??= issue.message;
  }
  return out;
}

/** Client-side duplicate check mirroring the DB's unique (category, lower(name)). */
export function isDuplicateDishName(
  dishes: Dish[],
  categoryId: string,
  name: string,
  exceptId?: string,
): boolean {
  const n = normalise(name);
  return dishes.some(
    (d) => d.category_id === categoryId && d.id !== exceptId && normalise(d.name) === n,
  );
}

/** Categories in display order: by type (lunch mains first), then sort order, then name. */
export function orderedCategories(categories: Category[]): Category[] {
  return [...categories].sort(
    (a, b) =>
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      a.sort_order - b.sort_order ||
      byName(a, b),
  );
}

/**
 * Move a category one step up or down among categories of the same type.
 * Returns the household's complete new order (ids), or null if it can't move.
 */
export function moveCategory(
  categories: Category[],
  id: string,
  direction: 'up' | 'down',
): string[] | null {
  const ordered = orderedCategories(categories);
  const index = ordered.findIndex((c) => c.id === id);
  const current = ordered[index];
  if (!current) return null;
  const step = direction === 'up' ? -1 : 1;
  const neighbour = ordered[index + step];
  if (!neighbour || neighbour.role !== current.role) return null;
  ordered[index] = neighbour;
  ordered[index + step] = current;
  return ordered.map((c) => c.id);
}

/** Apply a full id order to categories (sort_order = position × 10, as the database does). */
export function applyCategoryOrder(categories: Category[], ids: string[]): Category[] {
  const position = new Map(ids.map((id, i) => [id, (i + 1) * 10]));
  return categories.map((c) => ({ ...c, sort_order: position.get(c.id) ?? c.sort_order }));
}
