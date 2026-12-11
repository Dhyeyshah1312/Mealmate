import { useState } from 'react';
import { Alert, Button, Field, Sheet, TextInput, useToast } from '@/components/ui';
import { SLOT_LABEL } from '@/domain/meals';
import { useCurrentHousehold } from '@/features/household/household-context';
import {
  addDays,
  daysBetween,
  formatRange,
  formatShortDate,
  isIsoDate,
  startOfWeek,
  type IsoDate,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { duplicatePlans, type DuplicateResult } from './api';
import { useInvalidatePlanner } from './hooks';

export interface CopyRequest {
  mode: 'day' | 'week';
  from: IsoDate;
  /** Preset target (e.g. from dragging a day onto another). Still previewed and confirmed. */
  to?: IsoDate;
}

export function CopySheet({
  request,
  onClose,
}: {
  request: CopyRequest | null;
  onClose: () => void;
}) {
  const title = request?.mode === 'week' ? 'Copy this week' : 'Copy this day';
  return (
    <Sheet open={request !== null} onClose={onClose} title={title}>
      {request && (
        <CopyBody
          key={`${request.mode}-${request.from}-${request.to ?? ''}`}
          request={request}
          onDone={onClose}
        />
      )}
    </Sheet>
  );
}

const describe = (list: DuplicateResult['conflicts']) =>
  list.map((x) => `${formatShortDate(x.date)} ${SLOT_LABEL[x.slot].toLowerCase()}`).join(', ');

function CopyBody({ request, onDone }: { request: CopyRequest; onDone: () => void }) {
  const { household } = useCurrentHousehold();
  const invalidate = useInvalidatePlanner();
  const toast = useToast();
  const days = request.mode === 'week' ? 7 : 1;
  const [target, setTarget] = useState<IsoDate>(request.to ?? addDays(request.from, days));
  const [preview, setPreview] = useState<DuplicateResult | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  // A week is always copied onto a whole week (same weekdays, so Sunday stays Sunday).
  const effectiveTarget =
    request.mode === 'week' && isIsoDate(target)
      ? startOfWeek(target, household.week_starts_on)
      : target;
  const sourceLabel =
    request.mode === 'week'
      ? formatRange(request.from, addDays(request.from, 6))
      : formatShortDate(request.from);

  function validTarget(): string | null {
    if (!isIsoDate(effectiveTarget)) return 'Choose a date';
    if (Math.abs(daysBetween(request.from, effectiveTarget)) < days) {
      return request.mode === 'week' ? 'Choose a different week' : 'Choose a different day';
    }
    return null;
  }

  async function run(overwrite: boolean, dryRun: boolean) {
    const problem = validTarget();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await duplicatePlans(household.id, request.from, effectiveTarget, days, {
        overwrite,
        dryRun,
      });
      if (dryRun) {
        if (result.copied.length === 0 && result.conflicts.length === 0) {
          setPreview(result);
          return;
        }
        if (result.conflicts.length === 0) {
          // Nothing would be replaced: go ahead without asking.
          await run(false, false);
          return;
        }
        setPreview(result);
        return;
      }
      await invalidate();
      const skipped = result.skipped_cook_holiday.length;
      toast.show({
        title: `Copied ${result.copied.length} ${result.copied.length === 1 ? 'meal' : 'meals'}`,
        description:
          [
            result.conflicts.length > 0 ? `${result.conflicts.length} approved kept` : '',
            skipped > 0 ? `${skipped} skipped (cook holiday)` : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        tone: 'success',
      });
      onDone();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-2xl bg-cream-100 p-4 text-sm text-ink-muted">
        Copy <strong className="text-ink">{sourceLabel}</strong> (lunch and dinner, with notes).
        Approved meals are never replaced without asking. Planned meals are not copied onto a cook
        holiday.
      </p>
      <Field
        label={request.mode === 'week' ? 'To the week containing' : 'To'}
        hint={
          request.mode === 'week' && isIsoDate(effectiveTarget)
            ? `Week of ${formatRange(effectiveTarget, addDays(effectiveTarget, 6))}`
            : undefined
        }
      >
        {(p) => (
          <TextInput
            {...p}
            type="date"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setPreview(null);
              setError(undefined);
            }}
          />
        )}
      </Field>

      {error && <Alert>{error}</Alert>}

      {preview && preview.copied.length === 0 && preview.conflicts.length === 0 && (
        <Alert tone="info">
          {preview.skipped_cook_holiday.length > 0
            ? `Nothing to copy: ${describe(preview.skipped_cook_holiday)} would fall on a cook holiday.`
            : 'There are no meals to copy.'}
        </Alert>
      )}

      {preview && preview.conflicts.length > 0 ? (
        <div className="space-y-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-700" role="alert">
          <p>
            {preview.conflicts.length} approved{' '}
            {preview.conflicts.length === 1 ? 'meal is' : 'meals are'} already planned:{' '}
            {describe(preview.conflicts)}.
          </p>
          {preview.skipped_cook_holiday.length > 0 && (
            <p>Not copied (cook holiday): {describe(preview.skipped_cook_holiday)}.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" loading={busy} onClick={() => void run(true, false)}>
              Replace them
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void run(false, false)}>
              Keep them, copy the rest
            </Button>
          </div>
        </div>
      ) : (
        <Button loading={busy} onClick={() => void run(false, true)}>
          Copy
        </Button>
      )}
    </div>
  );
}
