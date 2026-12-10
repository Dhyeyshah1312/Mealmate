import { describe, expect, it } from 'vitest';
import type { Membership } from './api';
import { pickCurrent } from './household-context';

const m = (id: string, name: string): Membership => ({
  role: 'admin',
  household: {
    id,
    name,
    timezone: 'Asia/Kolkata',
    location_name: null,
    latitude: null,
    longitude: null,
    cook_holiday_weekdays: [0],
    week_starts_on: 1,
  },
});

describe('pickCurrent', () => {
  const list = [m('a', 'Alpha'), m('b', 'Beta')];
  it('uses the last selected household when still a member', () => {
    expect(pickCurrent(list, 'b')?.household.id).toBe('b');
  });
  it('falls back to the first membership when the last one is gone or unset', () => {
    expect(pickCurrent(list, 'zzz')?.household.id).toBe('a');
    expect(pickCurrent(list, null)?.household.id).toBe('a');
  });
  it('returns null with no memberships', () => {
    expect(pickCurrent([], 'a')).toBeNull();
  });
});
