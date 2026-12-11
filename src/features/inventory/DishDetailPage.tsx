import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, CalendarClock, ChefHat, NotebookPen, Pencil, SearchX } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
  buttonBase,
  buttonSizes,
  buttonVariants,
} from '@/components/ui';
import { COUNTED_OUTCOMES } from '@/domain/history';
import { DishIngredients } from '@/features/stock/DishIngredients';
import { useHistory } from '@/features/history/hooks';
import { useCurrentHousehold } from '@/features/household/household-context';
import { cn } from '@/lib/cn';
import { addDays, formatLongDate, localDateIn } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { dishImage } from '@/lib/media/resolve';
import { ROLE_INFO, type Catalogue, type Dish } from './catalogue';
import { DishSheet } from './DishSheet';
import { FavouriteButton } from './FavouriteButton';
import { useCanEditCatalogue, useCatalogue, useToggleFavourite } from './hooks';
import { TagBadge } from './TagBadge';

/** How far back the "cooking record" looks (the history query is bounded by date). */
const RECORD_DAYS = 90;

const backLink = cn(buttonBase, buttonVariants.ghost, buttonSizes.sm, '-ml-2 mb-4');

export default function DishDetailPage() {
  const { dishId } = useParams();
  const catalogue = useCatalogue();
  const canEdit = useCanEditCatalogue();
  const navigate = useNavigate();
  const dish = catalogue.data?.dishes.find((d) => d.id === dishId);

  // Deleted from this page (via the sheet): go back to the catalogue instead of "not found".
  const seen = useRef(false);
  useEffect(() => {
    if (dish) seen.current = true;
    else if (seen.current && catalogue.data) navigate('/inventory', { replace: true });
  }, [dish, catalogue.data, navigate]);

  const back = (
    <Link to="/inventory" className={backLink}>
      <ArrowLeft className="size-4" aria-hidden />
      All dishes
    </Link>
  );

  if (catalogue.isPending) {
    return (
      <div role="status" aria-label="Loading dish">
        {back}
        <Skeleton className="aspect-[4/3] w-full rounded-[2rem] sm:aspect-[21/9]" />
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Skeleton className="h-40 rounded-[var(--radius-card)]" />
          <Skeleton className="h-40 rounded-[var(--radius-card)]" />
        </div>
        <span className="sr-only">Loading dish</span>
      </div>
    );
  }
  if (catalogue.error) {
    return (
      <>
        {back}
        <h1 className="sr-only">Dish</h1>
        <Alert title="Couldn't load the dish catalogue">{toUserMessage(catalogue.error)}</Alert>
      </>
    );
  }
  if (!dish) {
    return (
      <>
        {back}
        <Card>
          <EmptyState
            icon={<SearchX className="size-7" aria-hidden />}
            title="Dish not found"
            description="It may have been deleted. Browse the catalogue to find another dish."
          />
        </Card>
        <h1 className="sr-only">Dish not found</h1>
      </>
    );
  }
  return <DishDetail dish={dish} catalogue={catalogue.data} canEdit={canEdit} back={back} />;
}

function DishDetail({
  dish,
  catalogue,
  canEdit,
  back,
}: {
  dish: Dish;
  catalogue: Catalogue;
  canEdit: boolean;
  back: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const toggleFavourite = useToggleFavourite();
  const category = catalogue.categories.find((c) => c.id === dish.category_id);
  const role = category ? ROLE_INFO[category.role] : null;
  const tags = catalogue.tags.filter((t) => dish.tagIds.includes(t.id));
  const favourite = catalogue.favouriteIds.has(dish.id);

  return (
    <>
      {back}
      <header className="relative overflow-hidden rounded-[2rem] bg-ink-900 text-cream-50 shadow-[var(--shadow-lift)]">
        <FoodImage
          mediaKey={dishImage({
            name: dish.name,
            categorySlug: category?.slug,
            categoryRole: category?.role,
          })}
          label={dish.name}
          priority
          kenBurns
          sizes="(min-width: 1024px) 75vw, 100vw"
          className={cn('aspect-[4/3] w-full sm:aspect-[21/9]', dish.is_archived && 'grayscale')}
        />
        <div className="scrim-b absolute inset-0" aria-hidden />
        <FavouriteButton
          dishName={dish.name}
          favourite={favourite}
          onChange={(on) => toggleFavourite.mutate({ dishId: dish.id, on })}
          size="lg"
          className="absolute top-4 right-4"
        />
        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8">
          <div className="mb-3 flex flex-wrap gap-2">
            {category && <Badge tone="glass">{category.name}</Badge>}
            {role && <Badge tone="glass">{role.label}</Badge>}
            {dish.is_archived && <Badge>Archived</Badge>}
          </div>
          <h1 className="font-display text-4xl leading-[1.02] font-extrabold tracking-tight sm:text-6xl">
            {dish.name}
          </h1>
        </div>
      </header>

      <div className="mt-4 flex flex-wrap gap-2">
        {canEdit && (
          <Button onClick={() => setEditing(true)} icon={<Pencil className="size-4" aria-hidden />}>
            Edit dish
          </Button>
        )}
      </div>

      <div className="stagger mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <div className="space-y-4 p-5 sm:p-6">
            <SectionTitle icon={<NotebookPen className="size-5" aria-hidden />}>About</SectionTitle>
            {dish.description || dish.prep_notes ? (
              <dl className="space-y-4 text-[15px]">
                {dish.description && (
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
                      Description
                    </dt>
                    <dd className="mt-1 whitespace-pre-line">{dish.description}</dd>
                  </div>
                )}
                {dish.prep_notes && (
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
                      Preparation notes
                    </dt>
                    <dd className="mt-1 whitespace-pre-line">{dish.prep_notes}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-sm text-ink-subtle">No description or preparation notes yet.</p>
            )}
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Tags">
                {tags.map((t) => (
                  <TagBadge key={t.id} tag={t} />
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card tone="ink">
          <div className="space-y-3 p-5 sm:p-6">
            <SectionTitle icon={<ChefHat className="size-5" aria-hidden />} dark>
              Where it fits
            </SectionTitle>
            {category && role ? (
              <>
                <p className="font-display text-2xl font-extrabold text-cream-50">
                  {role.label}
                  <span className="editorial ml-2 font-normal text-peach-300">
                    · {category.name}
                  </span>
                </p>
                <p className="text-sm text-ink-300">{role.hint}</p>
              </>
            ) : (
              <p className="text-sm text-ink-300">No category.</p>
            )}
          </div>
        </Card>

        <CookingRecord dishId={dish.id} />

        <Card className="md:col-span-2">
          <div className="p-5 sm:p-6">
            <DishIngredients dishId={dish.id} canEdit={canEdit} />
          </div>
        </Card>
      </div>

      <DishSheet
        target={editing ? { dish } : null}
        onClose={() => setEditing(false)}
        catalogue={catalogue}
        canEdit={canEdit}
      />
    </>
  );
}

function SectionTitle({
  icon,
  children,
  dark = false,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <h2 className="flex items-center gap-2.5 text-[17px] font-bold">
      <span
        className={cn(
          'grid size-9 place-items-center rounded-xl',
          dark ? 'bg-white/10 text-lime-300' : 'bg-lime-300 text-ink-950',
        )}
      >
        {icon}
      </span>
      {children}
    </h2>
  );
}

/** Last time this dish was confirmed as cooked, and how often, from the cooking history. */
function CookingRecord({ dishId }: { dishId: string }) {
  const { household } = useCurrentHousehold();
  const today = localDateIn(household.timezone);
  const history = useHistory(addDays(today, -(RECORD_DAYS - 1)), today);
  const record = useMemo(() => {
    const cooked = (history.data ?? []).filter(
      (e) => COUNTED_OUTCOMES.has(e.status) && e.items.some((i) => i.dish_id === dishId),
    );
    const last = cooked.reduce<string | null>(
      (max, e) => (!max || e.date > max ? e.date : max),
      null,
    );
    return { count: cooked.length, last };
  }, [history.data, dishId]);

  return (
    <Card tone="peach" className="md:col-span-2">
      <div className="flex flex-wrap items-center gap-5 p-5 sm:p-6">
        <SectionTitle icon={<CalendarClock className="size-5" aria-hidden />}>
          Cooking record
        </SectionTitle>
        {history.isPending ? (
          <Skeleton className="h-8 w-48 bg-peach-300" />
        ) : history.error ? (
          <p className="text-sm text-danger-700">{toUserMessage(history.error)}</p>
        ) : (
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-peach-700 uppercase">
                Cooked in the last {RECORD_DAYS} days
              </dt>
              <dd className="font-display text-2xl font-extrabold">
                {record.count} {record.count === 1 ? 'time' : 'times'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-peach-700 uppercase">
                Last cooked
              </dt>
              <dd className="font-display text-2xl font-extrabold">
                {record.last ? formatLongDate(record.last) : 'Not recently'}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </Card>
  );
}
