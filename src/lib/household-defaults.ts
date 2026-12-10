/**
 * Initial defaults for a new household (owner decision, 2 Dec 2026).
 * These are only defaults: latitude, longitude and timezone are editable in Household Settings.
 */
export const DEFAULT_HOUSEHOLD_LOCATION = {
  locationName: 'Ahmedabad, Gujarat',
  latitude: 23.0225,
  longitude: 72.5714,
  timezone: 'Asia/Kolkata',
} as const;

/** 0 = Sunday. The household cook is on holiday every Sunday. */
export const DEFAULT_COOK_HOLIDAY_WEEKDAYS = [0] as const;
