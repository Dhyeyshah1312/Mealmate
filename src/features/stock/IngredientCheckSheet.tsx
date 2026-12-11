import { useMemo, useState } from 'react';
import { Alert, Badge, Spinner } from '@/components/ui';
import { SLOT_LABEL } from '@/domain/meals';
import {
  compareWithDrafts,
  plannedDishesByApproval,
  REQUIREMENT_STATE_INFO,
  type DraftAwareLine,
} from '@/domain/stock/requirements';
import { formatAmount, type Unit } from '@/domain/stock/units';
import type { MealPlan } from '@/features/planner/api';
import { useShopping } from '@/features/shopping/hooks';
import { ReviewAddSheet, type ReviewRow } from '@/features/shopping/ReviewAddSheet';
import { formatRange, formatShortDate, type IsoDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useStock } from './hooks';
import { useIngredients } from './ingredients';

function describe(line: DraftAwareLine, unit: Unit): string {
  const label = REQUIREMENT_STATE_INFO[line.state].label;
  const have = line.item.quantity === null ? 'not counted' : formatAmount(line.item.quantity, unit);
  const need = line.required !== null ? formatAmount(line.required, unit) : null;
  const uses = `${line.uses} planned ${line.uses === 1 ? 'dish' : 'dishes'}`;
  const parts = [label];
  if (need) parts.push(`need ${need}${line.hasUnknown ? ' + unknown' : ''}`);
  else if (line.hasUnknown) parts.push('quantity not set on the dish');
  parts.push(`have ${have}`);
  if (line.hasIncompatible) parts.push("a dish uses a unit that doesn't convert");
  parts.push(uses);
  if (line.fromDrafts) {
    parts.push(
      line.approvedRequired !== null
        ? `approved meals alone need ${formatAmount(line.approvedRequired, unit)}`
        : 'needed only by draft meals',
    );
  }
  return parts.join(' · ');
}

/**
 * "What do the planned meals need?" for a date range. Read-only comparison with stock; the
 * person picks which items go on the shopping list. Planned meals never change stock.
 *
 * Approved meals are compared by default. Draft meals are listed separately and only join the
 * comparison when the person ticks "Include draft meals"; their needs are never pre-selected.
 */
export function IngredientCheckSheet({
  open,
  from,
  to,
  plans,
  dishName,
  onClose,
}: {
  open: boolean;
  from: IsoDate;
  to: IsoDate;
  plans: MealPlan[];
  dishName?: (dishId: string) => string | undefined;
  onClose: () => void;
}) {
  const ingredients = useIngredients();
  const stock = useStock();
  const shopping = useShopping();
  const [includeDrafts, setIncludeDrafts] = useState(false);

  const inRange = useMemo(
    () => plans.filter((p) => p.plan_date >= from && p.plan_date <= to),
    [plans, from, to],
  );
  const draftPlans = useMemo(
    () =>
      inRange
        .filter((p) => p.approval === 'draft' && p.items.some((i) => i.dish_id))
        .sort((a, b) => a.plan_date.localeCompare(b.plan_date) || a.slot.localeCompare(b.slot)),
    [inRange],
  );
  const result = useMemo(() => {
    if (!ingredients.data || !stock.data) return null;
    const { approved, drafts } = plannedDishesByApproval(inRange);
    const lines = compareWithDrafts(
      approved,
      drafts,
      includeDrafts,
      ingredients.data,
      stock.data.items,
      stock.data.units,
    );
    const counted = includeDrafts ? [...approved, ...drafts] : approved;
    const linkedDishes = new Set(ingredients.data.map((r) => r.dishId));
    const unlinked = new Set(
      counted.filter((p) => !linkedDishes.has(p.dishId)).map((p) => p.dishId),
    );
    return { lines, plannedCount: counted.length, unlinkedCount: unlinked.size };
  }, [ingredients.data, stock.data, inRange, includeDrafts]);

  if (!open) return null;
  const failure = ingredients.error ?? stock.error ?? shopping.error;
  if (failure || !result || !shopping.data || !stock.data) {
    return (
      <ReviewAddSheet
        key="loading"
        open
        title="Ingredients check"
        description={formatRange(from, to)}
        rows={[]}
        lists={[]}
        source="meal_plan"
        emptyText={failure ? "Couldn't load ingredients" : 'Loading…'}
        intro={
          failure ? (
            <Alert>{toUserMessage(failure)}</Alert>
          ) : (
            <Spinner label="Loading ingredients" />
          )
        }
        onClose={onClose}
      />
    );
  }

  const unitById = new Map(stock.data.units.map((u) => [u.id, u]));
  const rows: ReviewRow[] = result.lines.flatMap((line) => {
    const unit = unitById.get(line.item.stockUnitId);
    if (!unit) return [];
    return [
      {
        itemId: line.item.id,
        name: line.item.name,
        quantity: line.suggestedQuantity,
        unit,
        preselect: line.preselect,
        detail: (
          <>
            {line.fromDrafts && (
              <Badge tone="amber" className="mr-1">
                Draft
              </Badge>
            )}
            {describe(line, unit)}
          </>
        ),
      },
    ];
  });

  return (
    <ReviewAddSheet
      key="ready"
      // Including or excluding drafts starts a fresh selection (same sheet, focus kept).
      selectionKey={includeDrafts ? 'with-drafts' : 'approved'}
      open
      title="Ingredients check"
      description={`${includeDrafts ? 'Approved and draft' : 'Approved'} meals ${formatRange(from, to)} compared with kitchen stock. Tick what to add to the shopping list.`}
      rows={rows}
      lists={shopping.data.lists}
      source="meal_plan"
      range={{ from, to }}
      emptyText={
        result.plannedCount === 0
          ? draftPlans.length > 0 && !includeDrafts
            ? 'No approved meals with dishes in these days'
            : 'No planned dishes in these days'
          : 'None of the planned dishes have ingredients linked yet'
      }
      intro={
        <div className="mb-3 space-y-3 text-xs text-ink-muted" data-testid="ingredient-check-intro">
          {draftPlans.length > 0 && (
            <section
              aria-label="Draft meals"
              className="space-y-2 rounded-2xl bg-amber-50 p-4 text-amber-900"
              data-testid="draft-meals"
            >
              <p className="flex items-center gap-2 font-medium">
                <Badge tone="amber">Draft</Badge>
                {draftPlans.length} draft {draftPlans.length === 1 ? 'meal' : 'meals'} (not approved
                yet)
              </p>
              <ul className="space-y-0.5">
                {draftPlans.map((p) => (
                  <li key={p.id}>
                    {formatShortDate(p.plan_date)} {SLOT_LABEL[p.slot]}:{' '}
                    {p.items
                      .flatMap((i) => (i.dish_id ? [dishName?.(i.dish_id) ?? 'Dish'] : []))
                      .join(', ')}
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-brand-600"
                  checked={includeDrafts}
                  onChange={(e) => setIncludeDrafts(e.target.checked)}
                />
                <span>
                  Include draft meals in the comparison
                  <span className="block text-xs">
                    Their ingredients are never ticked for you. Tick and adjust them yourself.
                  </span>
                </span>
              </label>
            </section>
          )}
          {result.unlinkedCount > 0 && (
            <p>
              {result.unlinkedCount} planned{' '}
              {result.unlinkedCount === 1 ? 'dish has' : 'dishes have'} no ingredients linked (Dish
              Catalogue → dish → Ingredients from stock).
            </p>
          )}
          <p>Checking doesn't change stock. Planned meals never reduce inventory.</p>
        </div>
      }
      onClose={onClose}
    />
  );
}
