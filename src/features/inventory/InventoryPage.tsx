import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderCog, Heart, Plus, Search, SearchX, Tags } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { FoodImage } from '@/components/media/FoodImage';
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  SegmentedControl,
  Skeleton,
  TextInput,
} from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { cn } from '@/lib/cn';
import { toUserMessage } from '@/lib/errors';
import { categoryImage, heroImage } from '@/lib/media/resolve';
import {
  countMatches,
  DEFAULT_FILTERS,
  groupCatalogue,
  ROLE_INFO,
  ROLE_ORDER,
  type Catalogue,
  type CatalogueFilters,
  type Category,
  type CategoryRole,
} from './catalogue';
import { DishCard } from './DishCard';
import { DishSheet, type DishSheetTarget } from './DishSheet';
import { useCanEditCatalogue, useCatalogue, useToggleFavourite } from './hooks';
import { CategoriesSheet, TagsSheet } from './ManageSheets';

const ROLE_FILTERS: { value: CategoryRole | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...ROLE_ORDER.map((r) => ({ value: r, label: ROLE_INFO[r].plural })),
];

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4';

export default function InventoryPage() {
  const catalogue = useCatalogue();
  const canEdit = useCanEditCatalogue();
  const section = SECTIONS.inventory;

  if (catalogue.isPending || catalogue.error) {
    return (
      <>
        <PageHeader
          title={section.label}
          eyebrow="Dish catalogue"
          description={section.description}
          media={heroImage('hero-thali')}
        />
        {catalogue.isPending ? (
          <div role="status" aria-label="Loading dishes">
            <div className="no-scrollbar flex gap-3 overflow-hidden">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-44 w-36 shrink-0 rounded-[1.4rem]" />
              ))}
            </div>
            <div className={cn(GRID, 'mt-8')}>
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="aspect-[4/5] rounded-[1.4rem]" />
              ))}
            </div>
            <span className="sr-only">Loading dishes</span>
          </div>
        ) : (
          <Alert title="Couldn't load the dish catalogue">{toUserMessage(catalogue.error)}</Alert>
        )}
      </>
    );
  }
  return <CatalogueView catalogue={catalogue.data} canEdit={canEdit} />;
}

function CatalogueView({ catalogue, canEdit }: { catalogue: Catalogue; canEdit: boolean }) {
  const section = SECTIONS.inventory;
  const [filters, setFilters] = useState<CatalogueFilters>(DEFAULT_FILTERS);
  const [dishTarget, setDishTarget] = useState<DishSheetTarget | null>(null);
  const [manage, setManage] = useState<'categories' | 'tags' | null>(null);
  // Set by the category rail; consumed after the (cleared) filters have rendered.
  const scrollTo = useRef<string | null>(null);
  const toggleFavourite = useToggleFavourite();

  const sections = useMemo(() => groupCatalogue(catalogue, filters), [catalogue, filters]);
  const browse = useMemo(
    () =>
      groupCatalogue(catalogue, DEFAULT_FILTERS).flatMap((s) =>
        s.groups.filter((g) => g.dishes.length > 0),
      ),
    [catalogue],
  );
  const matches = countMatches(sections);
  const filtering =
    filters.query !== '' ||
    filters.role !== 'all' ||
    filters.tagIds.length > 0 ||
    filters.favouritesOnly;
  const tagById = new Map(catalogue.tags.map((t) => [t.id, t]));
  const set = (patch: Partial<CatalogueFilters>) => setFilters((f) => ({ ...f, ...patch }));

  const activeDishes = catalogue.dishes.filter((d) => !d.is_archived);
  const favourites = activeDishes.filter((d) => catalogue.favouriteIds.has(d.id)).length;
  const activeCategories = catalogue.categories.filter((c) => !c.is_archived).length;

  // Category rail → jump to that category (filters are cleared so it is on the page).
  useEffect(() => {
    if (!scrollTo.current) return;
    const target = document.getElementById(`category-heading-${scrollTo.current}`);
    scrollTo.current = null;
    if (target) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      target.focus({ preventScroll: true });
    }
  }, [sections]);

  function jumpTo(category: Category) {
    setFilters((f) => ({ ...DEFAULT_FILTERS, showArchived: f.showArchived }));
    scrollTo.current = category.slug;
  }

  return (
    <>
      <PageHeader
        title={section.label}
        eyebrow="Dish catalogue"
        description={section.description}
        media={heroImage('hero-thali')}
        actions={
          canEdit ? (
            <>
              <Button
                variant="accent"
                onClick={() => setDishTarget({ dish: null })}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Add dish
              </Button>
              <Button
                variant="glass"
                onClick={() => setManage('categories')}
                icon={<FolderCog className="size-4" aria-hidden />}
              >
                Categories
              </Button>
              <Button
                variant="glass"
                onClick={() => setManage('tags')}
                icon={<Tags className="size-4" aria-hidden />}
              >
                Tags
              </Button>
            </>
          ) : undefined
        }
      >
        <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
          {[
            [activeDishes.length, activeDishes.length === 1 ? 'dish' : 'dishes'],
            [activeCategories, activeCategories === 1 ? 'category' : 'categories'],
            [favourites, favourites === 1 ? 'favourite' : 'favourites'],
          ].map(([value, label]) => (
            <li key={label} className="flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-extrabold text-cream-50">{value}</span>
              <span className="text-sm text-cream-100/75">{label}</span>
            </li>
          ))}
        </ul>
      </PageHeader>

      <div className="space-y-8">
        {!canEdit && (
          <Alert tone="info">
            You can browse dishes and mark favourites. Only admins can change the catalogue; an
            admin can allow members to edit it in Household &amp; Settings.
          </Alert>
        )}

        {browse.length > 0 && (
          <nav aria-label="Browse by category">
            <p className="mb-3 text-[11px] font-semibold tracking-[0.2em] text-ink-subtle uppercase">
              Browse by category
            </p>
            <ul className="no-scrollbar stagger -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
              {browse.map((g) => (
                <li key={g.category.id} className="snap-start">
                  <button
                    type="button"
                    onClick={() => jumpTo(g.category)}
                    className="group relative block h-44 w-36 overflow-hidden rounded-[1.4rem] bg-ink-900 text-left shadow-[var(--shadow-card)] transition-transform duration-300 hover:-translate-y-1 active:scale-[0.98] sm:h-48 sm:w-40"
                  >
                    <FoodImage
                      mediaKey={categoryImage(g.category)}
                      label={g.category.name}
                      zoom
                      sizes="160px"
                      className="absolute inset-0"
                    />
                    <span className="scrim-b absolute inset-0" aria-hidden />
                    <span className="absolute inset-x-0 bottom-0 p-3">
                      <span className="block font-display text-[15px] leading-tight font-bold text-white">
                        {g.category.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-cream-100/80">
                        {g.total} {g.total === 1 ? 'dish' : 'dishes'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-ink-subtle"
              aria-hidden
            />
            <TextInput
              type="search"
              aria-label="Search dishes"
              placeholder="Search dishes, notes or tags"
              className="h-14 rounded-full pl-13 text-base shadow-[var(--shadow-card)]"
              value={filters.query}
              onChange={(e) => set({ query: e.target.value })}
            />
          </div>
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <SegmentedControl
              label="Dish type"
              options={ROLE_FILTERS}
              value={filters.role}
              onChange={(role) => set({ role })}
              className="min-w-max"
            />
          </div>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            <Chip
              selected={filters.favouritesOnly}
              onSelectedChange={(favouritesOnly) => set({ favouritesOnly })}
              icon={<Heart className="size-4" aria-hidden />}
              className="shrink-0"
            >
              Favourites
            </Chip>
            {[...catalogue.tags]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((t) => (
                <Chip
                  key={t.id}
                  className="shrink-0"
                  selected={filters.tagIds.includes(t.id)}
                  onSelectedChange={(on) =>
                    set({
                      tagIds: on
                        ? [...filters.tagIds, t.id]
                        : filters.tagIds.filter((id) => id !== t.id),
                    })
                  }
                >
                  {t.name}
                </Chip>
              ))}
            <Chip
              className="shrink-0"
              selected={filters.showArchived}
              onSelectedChange={(showArchived) => set({ showArchived })}
            >
              Show archived
            </Chip>
          </div>
          {filtering && (
            <p className="text-sm font-medium text-ink-muted" aria-live="polite">
              {matches} {matches === 1 ? 'dish' : 'dishes'} found
            </p>
          )}
        </div>

        {sections.length === 0 ? (
          <Card>
            <EmptyState
              icon={<SearchX className="size-7" aria-hidden />}
              title="No dishes match"
              description="Try a different search, or clear the filters."
              action={
                <Button variant="secondary" onClick={() => setFilters(DEFAULT_FILTERS)}>
                  Clear filters
                </Button>
              }
            />
          </Card>
        ) : (
          sections.map((s) => (
            <section key={s.role} aria-labelledby={`role-${s.role}`} className="space-y-6">
              <div className="border-b border-cream-300/80 pb-3">
                <h2
                  id={`role-${s.role}`}
                  className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]"
                >
                  {ROLE_INFO[s.role].plural}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">{ROLE_INFO[s.role].hint}</p>
              </div>
              {s.groups.map((g) => (
                <div
                  key={g.category.id}
                  data-testid={`category-${g.category.slug}`}
                  className="scroll-mt-24"
                >
                  <div className="mb-3 flex items-center gap-2.5">
                    <h3
                      id={`category-heading-${g.category.slug}`}
                      tabIndex={-1}
                      className="scroll-mt-24 font-display text-lg font-bold focus:outline-none"
                    >
                      {g.category.name}
                    </h3>
                    <span className="rounded-full bg-cream-200 px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                      {g.dishes.length}
                      {filtering && g.dishes.length !== g.total ? ` of ${g.total}` : ''}
                    </span>
                    {g.category.is_archived && <Badge>Archived</Badge>}
                    {canEdit && !g.category.is_archived && (
                      <button
                        type="button"
                        aria-label={`Add dish to ${g.category.name}`}
                        onClick={() => setDishTarget({ dish: null, categoryId: g.category.id })}
                        className="ml-auto grid size-11 place-items-center rounded-full bg-white text-ink shadow-[var(--shadow-card)] ring-1 ring-cream-300/70 transition-transform hover:rotate-90 active:scale-95"
                      >
                        <Plus className="size-5" aria-hidden />
                      </button>
                    )}
                  </div>
                  {g.dishes.length === 0 ? (
                    <p className="rounded-[1.4rem] border border-dashed border-cream-300 px-5 py-6 text-sm text-ink-subtle">
                      No dishes yet.
                    </p>
                  ) : (
                    <ul className={cn(GRID, 'stagger')}>
                      {g.dishes.map((d) => (
                        <DishCard
                          key={d.id}
                          dish={d}
                          category={g.category}
                          favourite={catalogue.favouriteIds.has(d.id)}
                          tags={d.tagIds.flatMap((id) => tagById.get(id) ?? [])}
                          onOpen={() => setDishTarget({ dish: d })}
                          onFavourite={(on) => toggleFavourite.mutate({ dishId: d.id, on })}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </section>
          ))
        )}
      </div>

      <DishSheet
        target={dishTarget}
        onClose={() => setDishTarget(null)}
        catalogue={catalogue}
        canEdit={canEdit}
      />
      <CategoriesSheet
        open={manage === 'categories'}
        onClose={() => setManage(null)}
        catalogue={catalogue}
      />
      <TagsSheet open={manage === 'tags'} onClose={() => setManage(null)} catalogue={catalogue} />
    </>
  );
}
