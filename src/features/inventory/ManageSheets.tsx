import { useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Field,
  SelectInput,
  Sheet,
  TextInput,
  useToast,
} from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-context';
import { toUserMessage } from '@/lib/errors';
import {
  createCategory,
  createTag,
  deleteCategory,
  deleteTag,
  updateCategory,
  updateTag,
} from './api';
import {
  categoryFormSchema,
  fieldErrors,
  moveCategory,
  ROLE_INFO,
  ROLE_ORDER,
  TAG_COLORS,
  tagNameSchema,
  type Catalogue,
  type Category,
  type CategoryRole,
  type Tag,
  type TagColor,
} from './catalogue';
import { useInvalidateCatalogue, useReorderCategories } from './hooks';
import { TagBadge } from './TagBadge';

const COLOR_LABEL: Record<TagColor, string> = {
  neutral: 'Grey',
  sage: 'Green',
  amber: 'Amber',
  info: 'Blue',
};

/** Shared "run an action, toast errors, refresh" helper for the manage sheets. */
function useAction() {
  const invalidate = useInvalidateCatalogue();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, success?: string) {
    setBusy(key);
    try {
      await fn();
      await invalidate();
      if (success) toast.show({ title: success, tone: 'success' });
      return true;
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}

function InlineRename({
  initial,
  label,
  onSave,
  onCancel,
  busy,
}: {
  initial: string;
  label: string;
  onSave: (name: string) => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSave(value.trim());
      }}
    >
      <TextInput
        aria-label={label}
        autoFocus
        value={value}
        maxLength={60}
        onChange={(e) => setValue(e.target.value)}
        className="h-9"
      />
      <Button type="submit" size="sm" loading={busy} aria-label="Save name">
        <Check className="size-4" aria-hidden />
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel} aria-label="Cancel rename">
        <X className="size-4" aria-hidden />
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- categories

export function CategoriesSheet({
  open,
  onClose,
  catalogue,
}: {
  open: boolean;
  onClose: () => void;
  catalogue: Catalogue;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Categories"
      description="A category's type decides where its dishes can be used in the planner. It is fixed once created."
    >
      {open && <CategoriesBody catalogue={catalogue} />}
    </Sheet>
  );
}

function CategoriesBody({ catalogue }: { catalogue: Catalogue }) {
  const { household } = useCurrentHousehold();
  const { busy, run } = useAction();
  const reorder = useReorderCategories();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<CategoryRole>('dinner');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const counts = new Map<string, number>();
  for (const d of catalogue.dishes) counts.set(d.category_id, (counts.get(d.category_id) ?? 0) + 1);

  async function add(event: FormEvent) {
    event.preventDefault();
    const parsed = categoryFormSchema.safeParse({ name, role });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (catalogue.categories.some((c) => c.name.toLowerCase() === parsed.data.name.toLowerCase())) {
      setErrors({ name: 'A category with this name already exists' });
      return;
    }
    setErrors({});
    const nextOrder = Math.max(0, ...catalogue.categories.map((c) => c.sort_order)) + 10;
    const ok = await run(
      'add',
      () => createCategory(household.id, parsed.data.name, parsed.data.role, nextOrder),
      `${parsed.data.name} added`,
    );
    if (ok) setName('');
  }

  const row = (c: Category) => {
    const count = counts.get(c.id) ?? 0;
    return (
      <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
        {renaming === c.id ? (
          <InlineRename
            initial={c.name}
            label={`New name for ${c.name}`}
            busy={busy === `rename-${c.id}`}
            onCancel={() => setRenaming(null)}
            onSave={async (n) => {
              if (await run(`rename-${c.id}`, () => updateCategory(c.id, { name: n }), 'Renamed')) {
                setRenaming(null);
              }
            }}
          />
        ) : (
          <>
            <span className="flex shrink-0 flex-col">
              {(['up', 'down'] as const).map((dir) => {
                const next = moveCategory(catalogue.categories, c.id, dir);
                const Icon = dir === 'up' ? ArrowUp : ArrowDown;
                return (
                  <button
                    key={dir}
                    type="button"
                    disabled={!next || reorder.isPending}
                    aria-label={`Move ${c.name} ${dir}`}
                    onClick={() => next && reorder.mutate(next)}
                    className="grid h-6 w-8 place-items-center rounded-md text-ink-muted hover:bg-cream-200 hover:text-ink disabled:opacity-30"
                  >
                    <Icon className="size-4" aria-hidden />
                  </button>
                );
              })}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{c.name}</span>
              <span className="text-sm text-ink-muted">
                {count} {count === 1 ? 'dish' : 'dishes'}
              </span>
              {c.is_archived && <Badge className="ml-2">Archived</Badge>}
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Rename ${c.name}`}
              onClick={() => setRenaming(c.id)}
            >
              <Pencil className="size-4" aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={busy === `archive-${c.id}`}
              aria-label={`${c.is_archived ? 'Restore' : 'Archive'} ${c.name}`}
              onClick={() =>
                void run(
                  `archive-${c.id}`,
                  () => updateCategory(c.id, { is_archived: !c.is_archived }),
                  c.is_archived ? `${c.name} restored` : `${c.name} archived`,
                )
              }
            >
              {c.is_archived ? (
                <ArchiveRestore className="size-4" aria-hidden />
              ) : (
                <Archive className="size-4" aria-hidden />
              )}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-danger-700"
              disabled={count > 0}
              title={count > 0 ? 'Move or delete its dishes first, or archive it' : undefined}
              loading={busy === `delete-${c.id}`}
              aria-label={`Delete ${c.name}`}
              onClick={() =>
                void run(`delete-${c.id}`, () => deleteCategory(c.id), `${c.name} deleted`)
              }
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {ROLE_ORDER.map((r) => {
        const list = catalogue.categories
          .filter((c) => c.role === r)
          .sort((a, b) => a.sort_order - b.sort_order);
        if (list.length === 0) return null;
        return (
          <section key={r}>
            <h3 className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
              {ROLE_INFO[r].plural}
            </h3>
            <ul className="divide-y divide-cream-200">{list.map(row)}</ul>
          </section>
        );
      })}
      <p className="text-xs text-ink-muted">
        Use the arrows to change the order within each type; it is saved for everyone in the
        household. Categories that still have dishes can't be deleted. Archive them to hide them
        instead.
      </p>

      <form onSubmit={add} noValidate className="space-y-3 rounded-2xl bg-cream-100 p-4">
        <h3 className="text-sm font-semibold">Add a category</h3>
        <Field label="Name" error={errors.name}>
          {(p) => (
            <TextInput
              {...p}
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label="Type" hint={ROLE_INFO[role].hint}>
          {(p) => (
            <SelectInput
              {...p}
              value={role}
              onChange={(e) => setRole(e.target.value as CategoryRole)}
            >
              {ROLE_ORDER.map((r) => (
                <option key={r} value={r}>
                  {ROLE_INFO[r].label}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <Button
          type="submit"
          loading={busy === 'add'}
          icon={<Plus className="size-4" aria-hidden />}
        >
          Add category
        </Button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- tags

export function TagsSheet({
  open,
  onClose,
  catalogue,
}: {
  open: boolean;
  onClose: () => void;
  catalogue: Catalogue;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Tags"
      description="Your own labels for dishes, such as Paneer or Quick. Nothing is assumed."
    >
      {open && <TagsBody catalogue={catalogue} />}
    </Sheet>
  );
}

function TagsBody({ catalogue }: { catalogue: Catalogue }) {
  const { household } = useCurrentHousehold();
  const { busy, run } = useAction();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();

  const usage = new Map<string, number>();
  for (const d of catalogue.dishes) {
    for (const id of d.tagIds) usage.set(id, (usage.get(id) ?? 0) + 1);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const parsed = tagNameSchema.safeParse(name);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    if (catalogue.tags.some((t) => t.name.toLowerCase() === parsed.data.toLowerCase())) {
      setError('This tag already exists');
      return;
    }
    setError(undefined);
    if (await run('add', () => createTag(household.id, parsed.data, 'neutral'), 'Tag added')) {
      setName('');
    }
  }

  const sorted = [...catalogue.tags].sort((a, b) => a.name.localeCompare(b.name));

  const row = (t: Tag) => {
    const used = usage.get(t.id) ?? 0;
    if (confirmDelete === t.id) {
      return (
        <li key={t.id} className="space-y-2 py-2.5">
          <Alert>
            Delete the tag “{t.name}”? It will be removed from {used}{' '}
            {used === 1 ? 'dish' : 'dishes'}. The dishes themselves are kept.
          </Alert>
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="sm"
              loading={busy === `delete-${t.id}`}
              onClick={() => void run(`delete-${t.id}`, () => deleteTag(t.id), 'Tag deleted')}
            >
              Delete tag
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
          </div>
        </li>
      );
    }
    return (
      <li key={t.id} className="flex flex-wrap items-center gap-2 py-2.5">
        {renaming === t.id ? (
          <InlineRename
            initial={t.name}
            label={`New name for ${t.name}`}
            busy={busy === `rename-${t.id}`}
            onCancel={() => setRenaming(null)}
            onSave={async (n) => {
              if (await run(`rename-${t.id}`, () => updateTag(t.id, { name: n }), 'Renamed')) {
                setRenaming(null);
              }
            }}
          />
        ) : (
          <>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <TagBadge tag={t} />
              <span className="text-sm text-ink-muted">
                {used} {used === 1 ? 'dish' : 'dishes'}
              </span>
            </span>
            <SelectInput
              aria-label={`Colour for ${t.name}`}
              className="h-9 w-auto text-sm"
              value={t.color}
              onChange={(e) =>
                void run(`color-${t.id}`, () =>
                  updateTag(t.id, { color: e.target.value as TagColor }),
                )
              }
            >
              {TAG_COLORS.map((c) => (
                <option key={c} value={c}>
                  {COLOR_LABEL[c]}
                </option>
              ))}
            </SelectInput>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Rename ${t.name}`}
              onClick={() => setRenaming(t.id)}
            >
              <Pencil className="size-4" aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-danger-700"
              aria-label={`Delete ${t.name}`}
              onClick={() => setConfirmDelete(t.id)}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {sorted.length === 0 ? (
        <p className="text-sm text-ink-muted">No tags yet.</p>
      ) : (
        <ul className="divide-y divide-cream-200">{sorted.map(row)}</ul>
      )}
      <form onSubmit={add} noValidate className="flex items-start gap-2">
        <Field label="New tag" error={error} className="min-w-0 flex-1">
          {(p) => (
            <TextInput
              {...p}
              value={name}
              maxLength={30}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Button
          type="submit"
          className="mt-7"
          loading={busy === 'add'}
          icon={<Plus className="size-4" aria-hidden />}
        >
          Add
        </Button>
      </form>
    </div>
  );
}
