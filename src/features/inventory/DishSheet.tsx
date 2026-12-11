import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Plus, Trash2 } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Chip,
  Field,
  SelectInput,
  Sheet,
  TextArea,
  TextInput,
  useToast,
} from '@/components/ui';
import { FoodImage } from '@/components/media/FoodImage';
import { useCurrentHousehold } from '@/features/household/household-context';
import { dishImage } from '@/lib/media/resolve';
import { plannerKeys } from '@/features/planner/api';
import { DishIngredients } from '@/features/stock/DishIngredients';
import { toUserMessage } from '@/lib/errors';
import { createDish, createTag, deleteDish, setDishArchived, updateDish } from './api';
import {
  categoryOptionsFor,
  dishFormSchema,
  fieldErrors,
  isDuplicateDishName,
  ROLE_INFO,
  ROLE_ORDER,
  tagNameSchema,
  type Catalogue,
  type Dish,
  type DishFormValues,
} from './catalogue';
import { useInvalidateCatalogue } from './hooks';
import { TagBadge } from './TagBadge';

export interface DishSheetTarget {
  dish: Dish | null;
  /** For new dishes: preselect this category. */
  categoryId?: string;
}

export function DishSheet({
  target,
  onClose,
  catalogue,
  canEdit,
}: {
  target: DishSheetTarget | null;
  onClose: () => void;
  catalogue: Catalogue;
  canEdit: boolean;
}) {
  const title = !target?.dish ? 'Add dish' : canEdit ? 'Edit dish' : target.dish.name;
  return (
    <Sheet open={target !== null} onClose={onClose} title={title}>
      {target?.dish && (
        <FoodImage
          mediaKey={dishImage({
            name: target.dish.name,
            categorySlug: catalogue.categories.find((c) => c.id === target.dish!.category_id)?.slug,
            categoryRole: catalogue.categories.find((c) => c.id === target.dish!.category_id)?.role,
          })}
          label={target.dish.name}
          sizes="(min-width: 640px) 512px, 100vw"
          className="mb-5 aspect-[21/9] w-full rounded-[1.4rem]"
        />
      )}
      {target &&
        (canEdit ? (
          <>
            <DishForm
              key={target.dish?.id ?? 'new'}
              target={target}
              catalogue={catalogue}
              onDone={onClose}
            />
            {target.dish && <DishIngredients dishId={target.dish.id} canEdit />}
          </>
        ) : target.dish ? (
          <>
            <DishDetails dish={target.dish} catalogue={catalogue} />
            <DishIngredients dishId={target.dish.id} canEdit={false} />
          </>
        ) : null)}
    </Sheet>
  );
}

function DishDetails({ dish, catalogue }: { dish: Dish; catalogue: Catalogue }) {
  const category = catalogue.categories.find((c) => c.id === dish.category_id);
  const tags = catalogue.tags.filter((t) => dish.tagIds.includes(t.id));
  return (
    <dl className="space-y-4 text-sm">
      <div>
        <dt className="text-ink-muted">Category</dt>
        <dd className="mt-0.5 font-medium">
          {category?.name}{' '}
          {category && <span className="text-ink-muted">({ROLE_INFO[category.role].label})</span>}
        </dd>
      </div>
      {dish.description && (
        <div>
          <dt className="text-ink-muted">Description</dt>
          <dd className="mt-0.5 whitespace-pre-line">{dish.description}</dd>
        </div>
      )}
      {dish.prep_notes && (
        <div>
          <dt className="text-ink-muted">Preparation notes</dt>
          <dd className="mt-0.5 whitespace-pre-line">{dish.prep_notes}</dd>
        </div>
      )}
      {tags.length > 0 && (
        <div>
          <dt className="text-ink-muted">Tags</dt>
          <dd className="mt-1 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <TagBadge key={t.id} tag={t} />
            ))}
          </dd>
        </div>
      )}
      {dish.is_archived && <Badge>Archived</Badge>}
    </dl>
  );
}

function DishForm({
  target,
  catalogue,
  onDone,
}: {
  target: DishSheetTarget;
  catalogue: Catalogue;
  onDone: () => void;
}) {
  const { household } = useCurrentHousehold();
  const invalidate = useInvalidateCatalogue();
  const queryClient = useQueryClient();
  const toast = useToast();
  const dish = target.dish;

  const options = categoryOptionsFor(catalogue.categories, dish);
  const [values, setValues] = useState<DishFormValues>({
    name: dish?.name ?? '',
    categoryId: dish?.category_id ?? target.categoryId ?? '',
    description: dish?.description ?? '',
    prepNotes: dish?.prep_notes ?? '',
    tagIds: dish?.tagIds ?? [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<'save' | 'archive' | 'delete' | 'tag' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [newTagError, setNewTagError] = useState<string>();

  const selectedRole = catalogue.categories.find((c) => c.id === values.categoryId)?.role;

  async function run(kind: NonNullable<typeof busy>, fn: () => Promise<void>) {
    setBusy(kind);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = dishFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (isDuplicateDishName(catalogue.dishes, parsed.data.categoryId, parsed.data.name, dish?.id)) {
      setErrors({ name: 'A dish with this name already exists in this category' });
      return;
    }
    setErrors({});
    void run('save', async () => {
      if (dish) await updateDish(household.id, dish, parsed.data);
      else await createDish(household.id, parsed.data);
      await invalidate();
      toast.show({ title: dish ? 'Dish saved' : `${parsed.data.name} added`, tone: 'success' });
      onDone();
    });
  }

  function addTag() {
    const parsed = tagNameSchema.safeParse(newTag);
    if (!parsed.success) {
      setNewTagError(parsed.error.issues[0]?.message);
      return;
    }
    const existing = catalogue.tags.find((t) => t.name.toLowerCase() === parsed.data.toLowerCase());
    setNewTagError(undefined);
    if (existing) {
      setValues((v) => ({ ...v, tagIds: [...new Set([...v.tagIds, existing.id])] }));
      setNewTag('');
      return;
    }
    void run('tag', async () => {
      const tag = await createTag(household.id, parsed.data, 'neutral');
      await invalidate();
      setValues((v) => ({ ...v, tagIds: [...v.tagIds, tag.id] }));
      setNewTag('');
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Dish name" error={errors.name}>
        {(p) => (
          <TextInput
            {...p}
            autoFocus={!dish}
            maxLength={80}
            value={values.name}
            onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
            placeholder="e.g. Turiya"
          />
        )}
      </Field>

      <Field
        label="Category"
        error={errors.categoryId}
        hint={
          dish
            ? 'A dish can move only to another category of the same type.'
            : selectedRole && ROLE_INFO[selectedRole].hint
        }
      >
        {(p) => (
          <SelectInput
            {...p}
            value={values.categoryId}
            onChange={(e) => setValues((v) => ({ ...v, categoryId: e.target.value }))}
          >
            <option value="" disabled>
              Choose a category…
            </option>
            {ROLE_ORDER.map((role) => {
              const inRole = options
                .filter((c) => c.role === role)
                .sort((a, b) => a.sort_order - b.sort_order);
              if (inRole.length === 0) return null;
              return (
                <optgroup key={role} label={ROLE_INFO[role].plural}>
                  {inRole.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </SelectInput>
        )}
      </Field>

      <Field label="Description (optional)" error={errors.description}>
        {(p) => (
          <TextArea
            {...p}
            rows={2}
            maxLength={500}
            value={values.description}
            onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
          />
        )}
      </Field>

      <Field label="Preparation notes (optional)" error={errors.prepNotes}>
        {(p) => (
          <TextArea
            {...p}
            rows={3}
            maxLength={2000}
            value={values.prepNotes}
            onChange={(e) => setValues((v) => ({ ...v, prepNotes: e.target.value }))}
            placeholder="e.g. Soak overnight. Less oil."
          />
        )}
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Tags (optional)</legend>
        {catalogue.tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {[...catalogue.tags]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((t) => (
                <Chip
                  key={t.id}
                  selected={values.tagIds.includes(t.id)}
                  onSelectedChange={(on) =>
                    setValues((v) => ({
                      ...v,
                      tagIds: on ? [...v.tagIds, t.id] : v.tagIds.filter((id) => id !== t.id),
                    }))
                  }
                >
                  {t.name}
                </Chip>
              ))}
          </div>
        )}
        <div className="flex items-start gap-2">
          <Field label="New tag" error={newTagError} className="min-w-0 flex-1">
            {(p) => (
              <TextInput
                {...p}
                value={newTag}
                maxLength={30}
                placeholder="e.g. Quick, Guests"
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
              />
            )}
          </Field>
          <Button
            variant="secondary"
            className="mt-7"
            onClick={addTag}
            loading={busy === 'tag'}
            icon={<Plus className="size-4" aria-hidden />}
          >
            Add tag
          </Button>
        </div>
      </fieldset>

      {error && <Alert>{error}</Alert>}

      {confirmDelete && dish ? (
        <div className="space-y-3 rounded-2xl bg-danger-50 p-4">
          <p className="text-sm text-danger-700">
            Delete <strong>{dish.name}</strong> permanently? Dishes used in plans or history can't
            be deleted; archive them instead to hide them from pickers. Saved combinations that
            include this dish are deleted with it.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={() =>
                void run('delete', async () => {
                  await deleteDish(dish.id);
                  await invalidate();
                  // Saved combinations containing the dish were deleted with it.
                  await queryClient.invalidateQueries({
                    queryKey: plannerKeys.combinations(household.id),
                  });
                  toast.show({ title: `${dish.name} deleted`, tone: 'success' });
                  onDone();
                })
              }
            >
              Delete permanently
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="submit" loading={busy === 'save'} disabled={busy !== null}>
            {dish ? 'Save changes' : 'Add dish'}
          </Button>
          {dish && (
            <>
              <Button
                variant="secondary"
                loading={busy === 'archive'}
                disabled={busy !== null}
                icon={
                  dish.is_archived ? (
                    <ArchiveRestore className="size-4" aria-hidden />
                  ) : (
                    <Archive className="size-4" aria-hidden />
                  )
                }
                onClick={() =>
                  void run('archive', async () => {
                    await setDishArchived(dish.id, !dish.is_archived);
                    await invalidate();
                    toast.show({
                      title: dish.is_archived ? `${dish.name} restored` : `${dish.name} archived`,
                      tone: 'success',
                    });
                    onDone();
                  })
                }
              >
                {dish.is_archived ? 'Restore' : 'Archive'}
              </Button>
              <Button
                variant="ghost"
                className="ml-auto text-danger-700"
                disabled={busy !== null}
                icon={<Trash2 className="size-4" aria-hidden />}
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </Button>
            </>
          )}
        </div>
      )}
    </form>
  );
}
