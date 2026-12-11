import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Chip,
  Field,
  SelectInput,
  TextInput,
  useToast,
} from '@/components/ui';
import { usePreferences } from '@/features/calendar/hooks';
import { updateSuggestionPreferences, type PreferencesRow } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import { useCatalogue } from '@/features/inventory/hooks';
import { toUserMessage } from '@/lib/errors';

interface Form {
  lunch: string;
  dinner: string;
  tag: string;
  perWeek: string;
  avoid: boolean;
  sides: string[];
  lookback: string;
}

const fromPrefs = (p: PreferencesRow): Form => ({
  lunch: String(p.suggestion_lunch_repeat_days),
  dinner: String(p.suggestion_dinner_repeat_days),
  tag: p.suggestion_limit_tag_id ?? '',
  perWeek: String(p.suggestion_limit_per_week),
  avoid: p.suggestion_avoid_same_lunch_category,
  sides: p.default_lunch_accompaniment_ids,
  lookback: String(p.confirmation_lookback_days),
});

function whole(value: string, min: number, max: number): number | null {
  const n = Number(value);
  return value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Repeat windows, tag limit, lunch category balance, default accompaniments, look-back (M8). */
export function SuggestionSettingsCard() {
  const prefs = usePreferences();
  return (
    <Card>
      <CardHeader
        icon={<Sparkles className="size-5" aria-hidden />}
        title="Suggestions and cooking confirmation"
        subtitle="How Smart Suggestions choose dishes, and how far back the dashboard asks what was cooked."
      />
      <CardBody>
        {prefs.data ? (
          <SuggestionSettingsForm key={prefs.data.updated_at} prefs={prefs.data} />
        ) : (
          <p className="text-sm text-ink-subtle">Loading…</p>
        )}
      </CardBody>
    </Card>
  );
}

function SuggestionSettingsForm({ prefs }: { prefs: PreferencesRow }) {
  const { household, isAdmin } = useCurrentHousehold();
  const catalogue = useCatalogue();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => fromPrefs(prefs));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const tags = catalogue.data?.tags ?? [];
  const accCategories = new Set(
    (catalogue.data?.categories ?? []).filter((c) => c.role === 'accompaniment').map((c) => c.id),
  );
  const accompaniments = (catalogue.data?.dishes ?? []).filter(
    (d) => accCategories.has(d.category_id) && (!d.is_archived || form.sides.includes(d.id)),
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    const lunch = whole(form.lunch, 0, 30);
    const dinner = whole(form.dinner, 0, 30);
    const perWeek = whole(form.perWeek, 0, 14);
    const lookback = whole(form.lookback, 1, 14);
    const next: typeof errors = {};
    if (lunch === null) next.lunch = 'Whole days, 0–30';
    if (dinner === null) next.dinner = 'Whole days, 0–30';
    if (perWeek === null) next.perWeek = '0–14';
    if (lookback === null) next.lookback = 'Whole days, 1–14';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    try {
      await updateSuggestionPreferences(household.id, {
        suggestion_lunch_repeat_days: lunch!,
        suggestion_dinner_repeat_days: dinner!,
        suggestion_limit_tag_id: form.tag || null,
        suggestion_limit_per_week: perWeek!,
        suggestion_avoid_same_lunch_category: form.avoid,
        default_lunch_accompaniment_ids: form.sides,
        confirmation_lookback_days: lookback!,
      });
      await queryClient.invalidateQueries({ queryKey: householdKeys.preferences(household.id) });
      toast.show({ title: 'Saved', tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const disabled = !isAdmin || busy;
  return (
    <form onSubmit={save} noValidate className="space-y-4" aria-label="Suggestion settings">
      <div className="flex flex-wrap gap-3">
        <Field
          label="Don't repeat a lunch main within (days)"
          error={errors.lunch}
          className="w-72"
        >
          {(p) => (
            <TextInput
              {...p}
              inputMode="numeric"
              disabled={disabled}
              value={form.lunch}
              onChange={(e) => set('lunch', e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Don't repeat a dinner dish within (days)"
          error={errors.dinner}
          className="w-72"
        >
          {(p) => (
            <TextInput
              {...p}
              inputMode="numeric"
              disabled={disabled}
              value={form.dinner}
              onChange={(e) => set('dinner', e.target.value)}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label="Limit dishes tagged" hint="e.g. Paneer" className="w-56">
          {(p) => (
            <SelectInput
              {...p}
              disabled={disabled}
              value={form.tag}
              onChange={(e) => set('tag', e.target.value)}
            >
              <option value="">No limit</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <Field label="At most this many a week" error={errors.perWeek} className="w-56">
          {(p) => (
            <TextInput
              {...p}
              inputMode="numeric"
              disabled={disabled || !form.tag}
              value={form.perWeek}
              onChange={(e) => set('perWeek', e.target.value)}
            />
          )}
        </Field>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-5 accent-brand-600"
          checked={form.avoid}
          disabled={disabled}
          onChange={(e) => set('avoid', e.target.checked)}
        />
        <span>
          <span className="font-medium">Vary the lunch category</span>
          <span className="block text-ink-muted">
            Avoid the same category (Regular Sabzi, Kathol, Fruit Sabzi) on consecutive days when
            another fits.
          </span>
        </span>
      </label>
      <fieldset>
        <legend className="text-sm font-medium">Accompaniments added to suggested lunches</legend>
        <p className="text-sm text-ink-muted">
          None unless you choose them. The main dish is always exactly one.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {accompaniments.map((d) => (
            <Chip
              key={d.id}
              selected={form.sides.includes(d.id)}
              disabled={disabled}
              onSelectedChange={(on) =>
                set('sides', on ? [...form.sides, d.id] : form.sides.filter((x) => x !== d.id))
              }
            >
              {d.name}
            </Chip>
          ))}
        </div>
      </fieldset>
      <Field
        label="Ask what was cooked for the last (days)"
        hint="The dashboard lists unconfirmed meals from today back this many days."
        error={errors.lookback}
        className="w-72"
      >
        {(p) => (
          <TextInput
            {...p}
            inputMode="numeric"
            disabled={disabled}
            value={form.lookback}
            onChange={(e) => set('lookback', e.target.value)}
          />
        )}
      </Field>
      {isAdmin ? (
        <Button type="submit" variant="secondary" loading={busy}>
          Save suggestion settings
        </Button>
      ) : (
        <p className="text-sm text-ink-muted">Only an admin can change suggestion settings.</p>
      )}
    </form>
  );
}
