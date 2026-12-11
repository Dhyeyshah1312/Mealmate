import { useId, useState } from 'react';
import { Check, Plus, Search, Star, X } from 'lucide-react';
import { Button, Chip, SegmentedControl, TextInput } from '@/components/ui';
import {
  chooseLunchCategory,
  chooseLunchPrimary,
  toggleAccompaniment,
  type LunchSelection,
  type PlanItem,
} from '@/domain/meals';
import { normalise, type Catalogue, type Dish } from '@/features/inventory/catalogue';
import { FoodImage } from '@/components/media/FoodImage';
import { cn } from '@/lib/cn';
import type { DishIndex } from './hooks';
import { dishPhoto } from './media';

/** Tiny round dish photo used inside chips (decorative; the chip text names the dish). */
function ChipPhoto({ dishId, name, index }: { dishId: string; name: string; index: DishIndex }) {
  return (
    <FoodImage
      mediaKey={dishPhoto(dishId, index)}
      label={name}
      sizes="48px"
      className="-ml-2 size-6 shrink-0 rounded-full text-[6px] ring-2 ring-white"
    />
  );
}

/** Active dishes of the given categories, favourites first, then by name. Keeps `keep` visible. */
function pickable(catalogue: Catalogue, categoryIds: Set<string>, keep: string[] = []): Dish[] {
  return catalogue.dishes
    .filter((d) => categoryIds.has(d.category_id) && (!d.is_archived || keep.includes(d.id)))
    .sort(
      (a, b) =>
        Number(catalogue.favouriteIds.has(b.id)) - Number(catalogue.favouriteIds.has(a.id)) ||
        a.name.localeCompare(b.name),
    );
}

function activeCategories(catalogue: Catalogue, role: string) {
  return catalogue.categories
    .filter((c) => c.role === role && !c.is_archived)
    .sort((a, b) => a.sort_order - b.sort_order);
}

// ---------------------------------------------------------------- lunch

export function LunchPicker({
  catalogue,
  index,
  value,
  onChange,
}: {
  catalogue: Catalogue;
  index: DishIndex;
  value: LunchSelection;
  onChange: (next: LunchSelection) => void;
}) {
  const radioName = useId();
  const lunchCategories = activeCategories(catalogue, 'lunch_primary');
  const accompanimentCategories = activeCategories(catalogue, 'accompaniment');
  const mains = value.categoryId
    ? pickable(catalogue, new Set([value.categoryId]), value.primaryId ? [value.primaryId] : [])
    : [];
  const sides = pickable(
    catalogue,
    new Set(accompanimentCategories.map((c) => c.id)),
    value.accompanimentIds,
  );

  return (
    <div className="space-y-5">
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">
          Main dish <span className="font-normal text-ink-muted">— choose exactly one</span>
        </legend>
        <div className="-mx-1 overflow-x-auto px-1">
          <SegmentedControl
            label="Main dish type"
            className="min-w-max"
            options={lunchCategories.map((c) => ({ value: c.id, label: c.name }))}
            value={value.categoryId}
            onChange={(id) => onChange(chooseLunchCategory(value, id))}
          />
        </div>
        {!value.categoryId ? (
          <p className="text-sm text-ink-muted">
            First choose {lunchCategories.map((c) => c.name).join(', ')}.
          </p>
        ) : mains.length === 0 ? (
          <p className="text-sm text-ink-muted">This category has no dishes yet.</p>
        ) : (
          <div
            role="radiogroup"
            aria-label="Main dish"
            className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3"
          >
            {mains.map((d) => {
              const checked = value.primaryId === d.id;
              return (
                <label
                  key={d.id}
                  className={cn(
                    'group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-white text-sm ring-1 transition-all duration-300',
                    'focus-within:ring-2 focus-within:ring-ink-900 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]',
                    checked
                      ? 'shadow-[var(--shadow-glow-lime)] ring-2 ring-ink-900'
                      : 'ring-cream-300/80',
                  )}
                >
                  <FoodImage
                    mediaKey={dishPhoto(d.id, index)}
                    label={d.name}
                    zoom
                    sizes="(min-width: 640px) 200px, 45vw"
                    className="aspect-[4/3] w-full"
                  />
                  {/* A real radio (keyboard + screen readers), styled as a corner check. */}
                  <input
                    type="radio"
                    name={radioName}
                    className={cn(
                      'absolute top-2 right-2 size-6 cursor-pointer appearance-none rounded-full border-2 border-white bg-ink-950/35 backdrop-blur transition-colors',
                      'checked:border-ink-900 checked:bg-lime-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
                    )}
                    checked={checked}
                    onChange={() => onChange(chooseLunchPrimary(value, d.id, index.categoryOf))}
                  />
                  {checked && (
                    <Check
                      className="pointer-events-none absolute top-[0.8rem] right-[0.8rem] size-3.5 text-ink-950"
                      strokeWidth={3}
                      aria-hidden
                    />
                  )}
                  <span className="flex min-h-11 items-center gap-1.5 px-3 py-2">
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate',
                        checked ? 'font-bold text-ink' : 'font-semibold text-ink',
                      )}
                    >
                      {d.name}
                    </span>
                    {catalogue.favouriteIds.has(d.id) && (
                      <Star
                        className="size-3.5 shrink-0 fill-brand-500 text-brand-500"
                        aria-label="Favourite"
                      />
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {value.primaryId && (
          <button
            type="button"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            onClick={() => onChange(chooseLunchPrimary(value, null, index.categoryOf))}
          >
            Clear main dish
          </button>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">
          Accompaniments{' '}
          <span className="font-normal text-ink-muted">— optional, choose any number</span>
        </legend>
        {sides.length === 0 ? (
          <p className="text-sm text-ink-muted">No accompaniments in the catalogue.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sides.map((d) => (
              <Chip
                key={d.id}
                className="pl-2.5"
                icon={<ChipPhoto dishId={d.id} name={d.name} index={index} />}
                selected={value.accompanimentIds.includes(d.id)}
                onSelectedChange={(on) => onChange(toggleAccompaniment(value, d.id, on))}
              >
                {d.name}
              </Chip>
            ))}
          </div>
        )}
        <p className="text-xs text-ink-muted">
          For Roti + Rice, choose both. Nothing is added automatically.
        </p>
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------- dinner

export function DinnerPicker({
  catalogue,
  index,
  value,
  onChange,
}: {
  catalogue: Catalogue;
  index: DishIndex;
  value: PlanItem[];
  onChange: (next: PlanItem[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState('');
  const [customError, setCustomError] = useState<string>();
  const categories = catalogue.categories
    .filter((c) => (c.role === 'dinner' || c.role === 'general') && !c.is_archived)
    .sort((a, b) =>
      a.role === b.role ? a.sort_order - b.sort_order : a.role === 'dinner' ? -1 : 1,
    );
  const selectedIds = value.flatMap((i) => (i.dish_id ? [i.dish_id] : []));
  const q = normalise(query);

  const toggle = (dishId: string, on: boolean) =>
    onChange(
      on
        ? [...value, { dish_id: dishId, custom_name: null, role: 'dinner_dish' }]
        : value.filter((i) => i.dish_id !== dishId),
    );

  function addCustom() {
    const name = custom.trim();
    if (!name) return;
    if (name.length > 80) {
      setCustomError('Keep it under 80 characters');
      return;
    }
    const clash = value.some(
      (i) => normalise(i.custom_name ?? index.nameOf(i.dish_id ?? '') ?? '') === normalise(name),
    );
    if (clash) {
      setCustomError('Already in this dinner');
      return;
    }
    setCustomError(undefined);
    onChange([...value, { dish_id: null, custom_name: name, role: 'dinner_dish' }]);
    setCustom('');
  }

  return (
    <div className="space-y-5">
      <section aria-label="Chosen dinner dishes" className="space-y-2">
        <h3 className="text-sm font-semibold">
          Dinner <span className="font-normal text-ink-muted">— any number of dishes</span>
        </h3>
        {value.length === 0 ? (
          <p className="text-sm text-ink-muted">Nothing chosen yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {value.map((item, i) => {
              const name = item.dish_id ? index.nameOf(item.dish_id) : item.custom_name;
              return (
                <li
                  key={`${item.dish_id ?? item.custom_name}-${i}`}
                  className="inline-flex h-10 animate-[rise_380ms_var(--ease-out-expo)_both] items-center gap-1.5 rounded-full bg-ink-900 pr-1 pl-1.5 text-sm font-semibold text-cream-50"
                >
                  {item.dish_id ? (
                    <FoodImage
                      mediaKey={dishPhoto(item.dish_id, index)}
                      label={name ?? ''}
                      sizes="56px"
                      className="size-7 shrink-0 rounded-full text-[7px]"
                    />
                  ) : (
                    <span className="size-1.5" aria-hidden />
                  )}
                  {name}
                  {!item.dish_id && <span className="text-xs font-normal">(custom)</span>}
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    className="grid size-8 place-items-center rounded-full text-ink-300 hover:bg-white/15 hover:text-white"
                    onClick={() => onChange(value.filter((_, j) => j !== i))}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-subtle"
          aria-hidden
        />
        <TextInput
          type="search"
          aria-label="Find a dinner dish"
          placeholder="Find a dinner dish"
          className="pl-11"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {categories.map((c) => {
        const dishes = pickable(catalogue, new Set([c.id]), selectedIds).filter(
          (d) => q === '' || normalise(d.name).includes(q),
        );
        if (dishes.length === 0) return null;
        return (
          <div key={c.id} className="space-y-2">
            <h4 className="text-[11px] font-bold tracking-[0.16em] text-ink-subtle uppercase">
              {c.name}
            </h4>
            <div className="flex flex-wrap gap-2">
              {dishes.map((d) => (
                <Chip
                  key={d.id}
                  className="pl-2.5"
                  icon={<ChipPhoto dishId={d.id} name={d.name} index={index} />}
                  selected={selectedIds.includes(d.id)}
                  onSelectedChange={(on) => toggle(d.id, on)}
                >
                  {d.name}
                </Chip>
              ))}
            </div>
          </div>
        );
      })}

      <div className="space-y-1.5">
        <label htmlFor="custom-dinner" className="block text-sm font-medium">
          Custom dish
        </label>
        <div className="flex gap-2">
          <TextInput
            id="custom-dinner"
            value={custom}
            maxLength={80}
            placeholder="e.g. Masala Khichdi"
            aria-invalid={customError ? true : undefined}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustom();
              }
            }}
          />
          <Button
            variant="secondary"
            onClick={addCustom}
            icon={<Plus className="size-4" aria-hidden />}
          >
            Add
          </Button>
        </div>
        {customError && <p className="text-xs font-medium text-danger-700">{customError}</p>}
        <p className="text-xs text-ink-muted">
          Lunch-only dishes (sabzi, kathol, accompaniments) aren't listed here; add them as a custom
          dish if you want them for dinner.
        </p>
      </div>
    </div>
  );
}
