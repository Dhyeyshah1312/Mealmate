import { useMemo, useState } from 'react';
import { ChevronRight, FolderCog, Plus, Search, SearchX, Star, Tags } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  SegmentedControl,
  Spinner,
  TextInput,
} from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { cn } from '@/lib/cn';
import { toUserMessage } from '@/lib/errors';
import {
  countMatches,
  DEFAULT_FILTERS,
  groupCatalogue,
  ROLE_INFO,
  ROLE_ORDER,
  type Catalogue,
  type CatalogueFilters,
  type CategoryRole,
  type Dish,
} from './catalogue';
import { DishSheet, type DishSheetTarget } from './DishSheet';
import { useCanEditCatalogue, useCatalogue, useToggleFavourite } from './hooks';
import { CategoriesSheet, TagsSheet } from './ManageSheets';
import { TagBadge } from './TagBadge';

const ROLE_FILTERS: { value: CategoryRole | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...ROLE_ORDER.map((r) => ({ value: r, label: ROLE_INFO[r].plural })),
];

export default function InventoryPage() {
  const catalogue = useCatalogue();
  const canEdit = useCanEditCatalogue();
  const section = SECTIONS.inventory;

  return (
    <>
      <PageHeader title={section.label} description={section.description} />
      {catalogue.isPending ? (
        <Spinner label="Loading dishes" />
      ) : catalogue.error ? (
        <Alert title="Couldn't load the dish catalogue">{toUserMessage(catalogue.error)}</Alert>
      ) : (
        <CatalogueView catalogue={catalogue.data} canEdit={canEdit} />
      )}
    </>
  );
}

function CatalogueView({ catalogue, canEdit }: { catalogue: Catalogue; canEdit: boolean }) {
  const [filters, setFilters] = useState<CatalogueFilters>(DEFAULT_FILTERS);
  const [dishTarget, setDishTarget] = useState<DishSheetTarget | null>(null);
  const [manage, setManage] = useState<'categories' | 'tags' | null>(null);
  const toggleFavourite = useToggleFavourite();

  const sections = useMemo(() => groupCatalogue(catalogue, filters), [catalogue, filters]);
  const matches = countMatches(sections);
  const filtering =
    filters.query !== '' ||
    filters.role !== 'all' ||
    filters.tagIds.length > 0 ||
    filters.favouritesOnly;
  const tagById = new Map(catalogue.tags.map((t) => [t.id, t]));
  const set = (patch: Partial<CatalogueFilters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div className="space-y-5">
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => setDishTarget({ dish: null })}
            icon={<Plus className="size-4" aria-hidden />}
          >
            Add dish
          </Button>
          <Button
            variant="secondary"
            onClick={() => setManage('categories')}
            icon={<FolderCog className="size-4" aria-hidden />}
          >
            Categories
          </Button>
          <Button
            variant="secondary"
            onClick={() => setManage('tags')}
            icon={<Tags className="size-4" aria-hidden />}
          >
            Tags
          </Button>
        </div>
      ) : (
        <Alert tone="info">
          You can browse dishes and mark favourites. Only admins can change the catalogue; an admin
          can allow members to edit it in Household &amp; Settings.
        </Alert>
      )}

      <div className="space-y-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden
          />
          <TextInput
            type="search"
            aria-label="Search dishes"
            placeholder="Search dishes, notes or tags"
            className="pl-10"
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </div>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <SegmentedControl
            label="Dish type"
            options={ROLE_FILTERS}
            value={filters.role}
            onChange={(role) => set({ role })}
            className="min-w-max"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Chip
            selected={filters.favouritesOnly}
            onSelectedChange={(favouritesOnly) => set({ favouritesOnly })}
            icon={<Star className="size-4" aria-hidden />}
          >
            Favourites
          </Chip>
          {[...catalogue.tags]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t) => (
              <Chip
                key={t.id}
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
            selected={filters.showArchived}
            onSelectedChange={(showArchived) => set({ showArchived })}
          >
            Show archived
          </Chip>
        </div>
        {filtering && (
          <p className="text-sm text-ink-muted" aria-live="polite">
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
          <section key={s.role} aria-labelledby={`role-${s.role}`} className="space-y-3">
            <div>
              <h2 id={`role-${s.role}`} className="text-lg font-semibold">
                {ROLE_INFO[s.role].plural}
              </h2>
              <p className="text-sm text-ink-muted">{ROLE_INFO[s.role].hint}</p>
            </div>
            {s.groups.map((g) => (
              <Card key={g.category.id} data-testid={`category-${g.category.slug}`}>
                <div className="flex items-center gap-2 px-5 pt-4 pb-2">
                  <h3 className="font-semibold">{g.category.name}</h3>
                  <span className="text-sm text-ink-muted">
                    {g.dishes.length}
                    {filtering && g.dishes.length !== g.total ? ` of ${g.total}` : ''}
                  </span>
                  {g.category.is_archived && <Badge>Archived</Badge>}
                  {canEdit && !g.category.is_archived && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      aria-label={`Add dish to ${g.category.name}`}
                      onClick={() => setDishTarget({ dish: null, categoryId: g.category.id })}
                    >
                      <Plus className="size-4" aria-hidden />
                    </Button>
                  )}
                </div>
                {g.dishes.length === 0 ? (
                  <p className="px-5 pb-4 text-sm text-ink-subtle">No dishes yet.</p>
                ) : (
                  <ul className="divide-y divide-cream-200 border-t border-cream-200">
                    {g.dishes.map((d) => (
                      <DishRow
                        key={d.id}
                        dish={d}
                        favourite={catalogue.favouriteIds.has(d.id)}
                        tags={d.tagIds.flatMap((id) => tagById.get(id) ?? [])}
                        onOpen={() => setDishTarget({ dish: d })}
                        onFavourite={(on) => toggleFavourite.mutate({ dishId: d.id, on })}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            ))}
          </section>
        ))
      )}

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
    </div>
  );
}

function DishRow({
  dish,
  favourite,
  tags,
  onOpen,
  onFavourite,
}: {
  dish: Dish;
  favourite: boolean;
  tags: { id: string; name: string; color: Catalogue['tags'][number]['color'] }[];
  onOpen: () => void;
  onFavourite: (on: boolean) => void;
}) {
  return (
    <li className="flex items-center">
      <button
        type="button"
        aria-pressed={favourite}
        aria-label={`${favourite ? 'Remove' : 'Add'} ${dish.name} ${favourite ? 'from' : 'to'} favourites`}
        onClick={() => onFavourite(!favourite)}
        className="grid size-11 shrink-0 place-items-center pl-2 text-ink-subtle hover:text-amber-600"
      >
        <Star
          className={cn('size-[18px]', favourite && 'fill-amber-400 text-amber-500')}
          aria-hidden
        />
      </button>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-4 text-left hover:bg-cream-50"
      >
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate font-medium', dish.is_archived && 'text-ink-muted')}>
            {dish.name}
          </span>
          {(tags.length > 0 || dish.is_archived || dish.description) && (
            <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
              {dish.is_archived && <Badge>Archived</Badge>}
              {tags.map((t) => (
                <TagBadge key={t.id} tag={t} />
              ))}
              {dish.description && (
                <span className="truncate text-xs text-ink-muted">{dish.description}</span>
              )}
            </span>
          )}
        </span>
        <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
      </button>
    </li>
  );
}
