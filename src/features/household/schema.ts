import { z } from 'zod';
import { isValidTimeZone } from '@/lib/dates';
import { DEFAULT_HOUSEHOLD_LOCATION } from '@/lib/household-defaults';
import type { HouseholdDetailsInput } from './api';

/** Raw form values (strings straight from inputs). */
export interface HouseholdFormValues {
  name: string;
  locationName: string;
  latitude: string;
  longitude: string;
  timezone: string;
}

const optionalNumber = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: 'custom', message: `${label} must be between ${min} and ${max}` });
        return z.NEVER;
      }
      return Math.round(n * 1e5) / 1e5;
    });

export const householdFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, { message: 'Give your household a name' })
      .max(80, { message: 'Keep the name under 80 characters' }),
    locationName: z
      .string()
      .trim()
      .max(120, { message: 'Keep the place name under 120 characters' })
      .transform((v) => (v === '' ? null : v)),
    latitude: optionalNumber('Latitude', -90, 90),
    longitude: optionalNumber('Longitude', -180, 180),
    timezone: z.string().refine(isValidTimeZone, { message: 'Choose a valid timezone' }),
  })
  .superRefine((v, ctx) => {
    if ((v.latitude === null) !== (v.longitude === null)) {
      ctx.addIssue({
        code: 'custom',
        path: [v.latitude === null ? 'latitude' : 'longitude'],
        message: 'Enter both latitude and longitude, or leave both empty',
      });
    }
  });

export type HouseholdFormErrors = Partial<Record<keyof HouseholdFormValues, string>>;

export function parseHouseholdForm(
  values: HouseholdFormValues,
): { ok: true; data: HouseholdDetailsInput } | { ok: false; errors: HouseholdFormErrors } {
  const result = householdFormSchema.safeParse(values);
  if (result.success) return { ok: true, data: result.data };
  const errors: HouseholdFormErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof HouseholdFormValues | undefined;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

/** IANA timezones for the picker, always including the current value. */
export function timeZoneOptions(current: string): string[] {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = [];
  }
  const set = new Set(zones);
  for (const z of ['Asia/Kolkata', 'UTC', current]) if (z) set.add(z);
  return [...set].sort();
}

export const DEFAULT_FORM_VALUES: HouseholdFormValues = {
  name: '',
  locationName: DEFAULT_HOUSEHOLD_LOCATION.locationName,
  latitude: String(DEFAULT_HOUSEHOLD_LOCATION.latitude),
  longitude: String(DEFAULT_HOUSEHOLD_LOCATION.longitude),
  timezone: DEFAULT_HOUSEHOLD_LOCATION.timezone,
};

export function toFormValues(h: {
  name: string;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
}): HouseholdFormValues {
  return {
    name: h.name,
    locationName: h.location_name ?? '',
    latitude: h.latitude === null ? '' : String(h.latitude),
    longitude: h.longitude === null ? '' : String(h.longitude),
    timezone: h.timezone,
  };
}
