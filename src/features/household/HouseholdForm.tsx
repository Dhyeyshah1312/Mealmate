import { useMemo, useState, type FormEvent } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { Alert, Button, Field, SelectInput, TextInput } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import type { HouseholdDetailsInput } from './api';
import {
  DEFAULT_FORM_VALUES,
  parseHouseholdForm,
  timeZoneOptions,
  type HouseholdFormErrors,
  type HouseholdFormValues,
} from './schema';

export function HouseholdForm({
  initial,
  submitLabel,
  onSubmit,
  readOnly = false,
}: {
  initial: HouseholdFormValues;
  submitLabel: string;
  onSubmit: (data: HouseholdDetailsInput) => Promise<void>;
  readOnly?: boolean;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<HouseholdFormErrors>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const zones = useMemo(() => timeZoneOptions(values.timezone), [values.timezone]);

  const set = (key: keyof HouseholdFormValues) => (value: string) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseHouseholdForm(values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    setError(undefined);
    setBusy(true);
    try {
      await onSubmit(parsed.data);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function useMyLocation() {
    if (!('geolocation' in navigator)) {
      setError('Location is not available in this browser. Enter coordinates manually.');
      return;
    }
    setLocating(true);
    setError(undefined);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValues((v) => ({
          ...v,
          latitude: pos.coords.latitude.toFixed(4),
          longitude: pos.coords.longitude.toFixed(4),
          locationName: v.locationName === DEFAULT_FORM_VALUES.locationName ? '' : v.locationName,
        }));
        setLocating(false);
      },
      () => {
        setError("Couldn't get your location. You can type the coordinates instead.");
        setLocating(false);
      },
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  function resetToAhmedabad() {
    setValues((v) => ({
      ...v,
      locationName: DEFAULT_FORM_VALUES.locationName,
      latitude: DEFAULT_FORM_VALUES.latitude,
      longitude: DEFAULT_FORM_VALUES.longitude,
      timezone: DEFAULT_FORM_VALUES.timezone,
    }));
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Household name" error={errors.name}>
        {(p) => (
          <TextInput
            {...p}
            value={values.name}
            onChange={(e) => set('name')(e.target.value)}
            placeholder="e.g. Shah Family"
            maxLength={80}
            disabled={readOnly}
          />
        )}
      </Field>

      <fieldset className="space-y-4 rounded-2xl border border-cream-200 p-4">
        <legend className="flex items-center gap-1.5 px-1 text-sm font-medium">
          <MapPin className="size-4 text-brand-600" aria-hidden /> Location
        </legend>
        <p className="-mt-1 text-xs text-ink-muted">
          Used for sunrise times on the Jain calendar and for local dates. Defaults to Ahmedabad.
        </p>
        <Field label="Place name" error={errors.locationName}>
          {(p) => (
            <TextInput
              {...p}
              value={values.locationName}
              onChange={(e) => set('locationName')(e.target.value)}
              placeholder="e.g. Ahmedabad, Gujarat"
              disabled={readOnly}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude" error={errors.latitude}>
            {(p) => (
              <TextInput
                {...p}
                inputMode="decimal"
                value={values.latitude}
                onChange={(e) => set('latitude')(e.target.value)}
                disabled={readOnly}
              />
            )}
          </Field>
          <Field label="Longitude" error={errors.longitude}>
            {(p) => (
              <TextInput
                {...p}
                inputMode="decimal"
                value={values.longitude}
                onChange={(e) => set('longitude')(e.target.value)}
                disabled={readOnly}
              />
            )}
          </Field>
        </div>
        <Field label="Timezone" error={errors.timezone}>
          {(p) => (
            <SelectInput
              {...p}
              value={values.timezone}
              onChange={(e) => set('timezone')(e.target.value)}
              disabled={readOnly}
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={useMyLocation}
              loading={locating}
              icon={<LocateFixed className="size-4" aria-hidden />}
            >
              Use my location
            </Button>
            <Button variant="ghost" size="sm" onClick={resetToAhmedabad}>
              Reset to Ahmedabad
            </Button>
          </div>
        )}
      </fieldset>

      {error && <Alert>{error}</Alert>}
      {!readOnly && (
        <Button type="submit" size="lg" className="w-full sm:w-auto" loading={busy}>
          {submitLabel}
        </Button>
      )}
    </form>
  );
}
