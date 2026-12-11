import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { dishImage } from '@/lib/media/resolve';
import type { Category, Dish, Tag } from './catalogue';
import { FavouriteButton } from './FavouriteButton';
import { TagBadge } from './TagBadge';

/**
 * Photo card for one dish. The card itself opens the dish sheet (edit, or details for
 * view-only members); the heart toggles the favourite; the arrow opens the full dish page.
 * Its accessible name is the dish name followed by its tags/description, as before.
 */
export function DishCard({
  dish,
  category,
  favourite,
  tags,
  onOpen,
  onFavourite,
}: {
  dish: Dish;
  category?: Pick<Category, 'slug' | 'role'>;
  favourite: boolean;
  tags: Pick<Tag, 'id' | 'name' | 'color'>[];
  onOpen: () => void;
  onFavourite: (on: boolean) => void;
}) {
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'block h-full w-full overflow-hidden rounded-[1.4rem] bg-white text-left ring-1 ring-ink-900/[0.05]',
          'shadow-[var(--shadow-card)] transition-[transform,box-shadow] duration-300 ease-[var(--ease-out-expo)]',
          'hover:-translate-y-1 hover:shadow-[var(--shadow-lift)] active:scale-[0.98]',
        )}
      >
        <FoodImage
          mediaKey={dishImage({
            name: dish.name,
            categorySlug: category?.slug,
            categoryRole: category?.role,
          })}
          label={dish.name}
          zoom
          sizes="(min-width: 1280px) 22vw, (min-width: 640px) 30vw, 48vw"
          className={cn('aspect-[4/3] w-full', dish.is_archived && 'grayscale')}
        />
        <span className="block px-3.5 pt-3 pb-3.5">
          <span
            className={cn(
              'block truncate font-display text-[15px] font-bold sm:text-base',
              dish.is_archived ? 'text-ink-muted' : 'text-ink',
            )}
          >
            {dish.name}
          </span>
          {(tags.length > 0 || dish.is_archived || dish.description) && (
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {dish.is_archived && <Badge>Archived</Badge>}
              {tags.map((t) => (
                <TagBadge key={t.id} tag={t} />
              ))}
              {dish.description && (
                <span className="line-clamp-1 text-xs text-ink-muted">{dish.description}</span>
              )}
            </span>
          )}
        </span>
      </button>
      <FavouriteButton
        dishName={dish.name}
        favourite={favourite}
        onChange={onFavourite}
        className="absolute top-2 right-2"
      />
      <Link
        to={`/inventory/${dish.id}`}
        aria-label={`View ${dish.name} details`}
        className="glass absolute top-2 left-2 grid size-11 place-items-center rounded-full text-white transition-[opacity,transform] duration-300 hover:scale-105 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
      >
        <ArrowUpRight className="size-5" aria-hidden />
      </Link>
    </li>
  );
}
