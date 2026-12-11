import type { PlanItem } from '@/domain/meals';
import type { DishIndex } from '@/features/planner/hooks';
import type { MediaKey } from '@/lib/media/manifest';
import { dishImage } from '@/lib/media/resolve';

/** The photo that best represents a meal: the dinner dish or lunch main, else the first dish. */
export function planPhoto(items: readonly PlanItem[], index: DishIndex): MediaKey | null {
  const ordered = [
    ...items.filter((i) => i.role === 'dinner_dish' || i.role === 'primary'),
    ...items.filter((i) => i.role === 'accompaniment'),
  ];
  for (const item of ordered) {
    if (item.dish_id) {
      const dish = index.dish.get(item.dish_id);
      if (!dish) continue;
      const category = index.category.get(dish.category_id);
      const key = dishImage({
        name: dish.name,
        categorySlug: category?.slug,
        categoryRole: category?.role,
      });
      if (key) return key;
    } else if (item.custom_name) {
      const key = dishImage({ name: item.custom_name });
      if (key) return key;
    }
  }
  return null;
}
