import { useState } from 'react';
import { Download } from 'lucide-react';
import { Alert, Button, Field, Sheet, TextArea, useToast } from '@/components/ui';
import { PARVA_LABEL } from '@/domain/calendar/conventions';
import {
  IMPORT_EXAMPLE,
  IMPORT_TEMPLATE,
  parseJainCsv,
  type ImportParseResult,
} from '@/domain/calendar/importCsv';
import { PAKSHA_LABEL } from '@/domain/calendar/tithi';
import { useCurrentHousehold } from '@/features/household/household-context';
import { formatShortDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { importJainCalendar, type ImportResult } from './api';
import { useInvalidateCalendar } from './hooks';

/**
 * Admin import of dates from the family's printed Jain calendar. Always previews (dry run) first;
 * re-importing the same file changes nothing, and dates already verified/imported/entered are
 * never overwritten — differences come back as conflicts.
 */
export function ImportJainSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { household } = useCurrentHousehold();
  const invalidate = useInvalidateCalendar();
  const toast = useToast();
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ImportParseResult | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  function reset() {
    setParsed(null);
    setPreview(null);
    setDone(null);
    setError(undefined);
  }

  function close() {
    setText('');
    reset();
    onClose();
  }

  async function check() {
    reset();
    const result = parseJainCsv(text);
    setParsed(result);
    if (result.errors.length > 0 || result.rows.length === 0) return;
    setBusy(true);
    try {
      setPreview(await importJainCalendar(household.id, result.rows, true));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!parsed) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await importJainCalendar(household.id, parsed.rows, false);
      setDone(result);
      setPreview(null);
      await invalidate();
      toast.show({ title: `Imported ${result.inserted + result.updated} dates`, tone: 'success' });
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
    reset();
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jain-calendar-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const summary = done ?? preview;

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Import Jain calendar"
      description="Enter dates exactly as your printed Jain calendar gives them. Imported dates are marked Verified and are never changed by recalculation."
    >
      <div className="space-y-4">
        <div className="space-y-1 text-sm text-ink-muted">
          <p>
            One row per date. Columns: <code>date</code> (YYYY-MM-DD or DD/MM/YYYY),{' '}
            <code>paksha</code> (sud/vad), <code>parva</code> (pacham/atham/chovdas), or{' '}
            <code>observance</code> for a named day, and optional <code>notes</code>.
          </p>
          <p className="text-xs">Format only — not real dates:</p>
          <pre className="overflow-x-auto rounded-lg bg-cream-100 p-2 text-xs">
            {IMPORT_EXAMPLE}
          </pre>
          <Button
            size="sm"
            variant="ghost"
            icon={<Download className="size-4" aria-hidden />}
            onClick={downloadTemplate}
          >
            Download empty template
          </Button>
        </div>

        <Field label="CSV file">
          {(p) => (
            <input
              {...p}
              type="file"
              accept=".csv,text/csv,text/plain"
              className="block w-full text-sm"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          )}
        </Field>
        <Field label="…or paste the rows">
          {(p) => (
            <TextArea
              {...p}
              rows={8}
              className="font-mono text-xs"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                reset();
              }}
            />
          )}
        </Field>

        {parsed && parsed.errors.length > 0 && (
          <Alert>
            <span className="block font-medium">Fix these rows, then check again:</span>
            <ul className="mt-1 list-disc pl-4">
              {parsed.errors.slice(0, 20).map((e) => (
                <li key={`${e.line}-${e.message}`}>
                  Line {e.line}: {e.message}
                </li>
              ))}
            </ul>
            {parsed.errors.length > 20 && <span>…and {parsed.errors.length - 20} more.</span>}
          </Alert>
        )}
        {parsed && parsed.errors.length === 0 && parsed.rows.length === 0 && (
          <Alert tone="info">There are no rows to import.</Alert>
        )}
        {error && <Alert>{error}</Alert>}

        {summary && (
          <div
            className="space-y-2 rounded-xl border border-cream-300 p-3 text-sm"
            data-testid="import-summary"
          >
            <p className="font-medium">
              {done ? 'Import finished' : 'Preview — nothing saved yet'}
            </p>
            <ul className="space-y-0.5">
              <li>New dates: {summary.inserted}</li>
              <li>Calculated dates now confirmed by the printed calendar: {summary.updated}</li>
              <li>Already saved, unchanged: {summary.unchanged}</li>
              <li>Conflicts (skipped): {summary.conflicts.length}</li>
            </ul>
            {summary.conflicts.length > 0 && (
              <div className="rounded-lg bg-amber-50 p-2 text-amber-700">
                <p>
                  These differ from a date you already protected. They were not imported; move or
                  remove the existing date first if the printed calendar is right.
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {summary.conflicts.map((c) => (
                    <li key={`${c.date}-${c.paksha}-${c.parva}`}>
                      {PAKSHA_LABEL[c.paksha]} {PARVA_LABEL[c.parva]}: file says{' '}
                      {formatShortDate(c.date)}, saved as {formatShortDate(c.existing_date)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {done ? (
            <Button onClick={close}>Done</Button>
          ) : preview ? (
            <>
              <Button
                loading={busy}
                onClick={() => void commit()}
                disabled={preview.inserted + preview.updated === 0}
              >
                Import {preview.inserted + preview.updated} dates
              </Button>
              <Button variant="ghost" onClick={reset}>
                Back
              </Button>
            </>
          ) : (
            <Button loading={busy} onClick={() => void check()} disabled={!text.trim()}>
              Check file
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
