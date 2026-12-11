import type { PlanItem } from '@/domain/meals';
import type { MediaKey } from '@/lib/media/manifest';
import { dishImage } from '@/lib/media/resolve';
import type { DishIndex } from './hooks';

/** Photo for a catalogue dish, chosen by its real name and category (see lib/media/resolve). */
export function dishPhoto(dishId: string | null | undefined, index: DishIndex): MediaKey | null {
  if (!dishId) return null;
  const dish = index.dish.get(dishId);
  if (!dish) return null;
  const category = index.category.get(dish.category_id);
  return dishImage({ name: dish.name, categorySlug: category?.slug, categoryRole: category?.role });
}

/**
 * The photo that represents a meal: the lunch main dish, else the first catalogue dish, else a
 * custom dish whose name matches the photo library (e.g. "Masala Khichdi"). Null → monogram tile.
 */
export function mealPhoto(items: PlanItem[], index: DishIndex): MediaKey | null {
  const lead = items.find((i) => i.role === 'primary' && i.dish_id) ?? items.find((i) => i.dish_id);
  if (lead) return dishPhoto(lead.dish_id, index);
  const custom = items.find((i) => i.custom_name);
  return custom?.custom_name ? dishImage({ name: custom.custom_name }) : null;
}

/**
 * All distinct photos for a meal's items, in order: primary first, then remaining dishes.
 * Deduplicates by media key so the same photo doesn't appear twice.
 */
export function mealPhotos(
  items: PlanItem[],
  index: DishIndex,
): { key: MediaKey; label: string }[] {
  const seen = new Set<MediaKey>();
  const result: { key: MediaKey; label: string }[] = [];
  const sorted = [...items].sort((a, b) =>
    a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : 0,
  );
  for (const item of sorted) {
    const key = dishPhoto(item.dish_id, index);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const label = (item.dish_id ? index.nameOf(item.dish_id) : item.custom_name) ?? '';
    result.push({ key, label });
  }
  return result;
}

/** Name used for the monogram fallback. */
export function mealLabel(items: PlanItem[], index: DishIndex): string {
  const lead = items.find((i) => i.role === 'primary') ?? items[0];
  if (!lead) return '';
  return (lead.dish_id ? index.nameOf(lead.dish_id) : lead.custom_name) ?? '';
}
