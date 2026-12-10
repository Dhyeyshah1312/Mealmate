import { describe, expect, it } from 'vitest';
import { parseHouseholdForm, timeZoneOptions, type HouseholdFormValues } from './schema';

const base: HouseholdFormValues = {
  name: 'Shah Family',
  locationName: 'Ahmedabad, Gujarat',
  latitude: '23.0225',
  longitude: '72.5714',
  timezone: 'Asia/Kolkata',
};

describe('parseHouseholdForm', () => {
  it('parses a valid form into typed values', () => {
    expect(parseHouseholdForm(base)).toEqual({
      ok: true,
      data: {
        name: 'Shah Family',
        locationName: 'Ahmedabad, Gujarat',
        latitude: 23.0225,
        longitude: 72.5714,
        timezone: 'Asia/Kolkata',
      },
    });
  });

  it('allows an empty location (both coordinates blank)', () => {
    const r = parseHouseholdForm({ ...base, locationName: ' ', latitude: '', longitude: '' });
    expect(r).toMatchObject({
      ok: true,
      data: { locationName: null, latitude: null, longitude: null },
    });
  });

  it('rejects a missing name, out-of-range or half-filled coordinates, bad timezone', () => {
    const r = parseHouseholdForm({
      name: '  ',
      locationName: '',
      latitude: '91',
      longitude: '',
      timezone: 'Mars/Base',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.name).toMatch(/name/);
      expect(r.errors.latitude).toMatch(/between -90 and 90/);
      expect(r.errors.timezone).toMatch(/timezone/);
    }
    const half = parseHouseholdForm({ ...base, longitude: '' });
    expect(half.ok).toBe(false);
    if (!half.ok) expect(half.errors.longitude).toMatch(/both/);
  });

  it('rejects non-numeric coordinates', () => {
    const r = parseHouseholdForm({ ...base, latitude: 'north' });
    expect(r.ok).toBe(false);
  });
});

describe('timeZoneOptions', () => {
  it('always contains Asia/Kolkata and the current value', () => {
    const zones = timeZoneOptions('Europe/London');
    expect(zones).toContain('Asia/Kolkata');
    expect(zones).toContain('Europe/London');
  });
});
