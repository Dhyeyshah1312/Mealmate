import { describe, expect, it } from 'vitest';
import {
  MAIN_SECTIONS,
  MOBILE_MORE,
  MOBILE_PRIMARY,
  SECTIONS,
  SIDEBAR_GROUPS,
  sectionForPath,
} from './navigation';

describe('navigation config', () => {
  it('has exactly the eight main sections from the brief, in order', () => {
    expect(MAIN_SECTIONS.map((id) => SECTIONS[id].label)).toEqual([
      'Dashboard',
      'Calendar',
      'Menu Planner',
      'Food Inventory',
      'Kitchen Stock',
      'Shopping List',
      'Smart Suggestions',
      'Meal History',
    ]);
  });

  it('keeps Household & Settings separate from the main sections', () => {
    expect(MAIN_SECTIONS).not.toContain('settings');
    expect(SECTIONS.settings.label).toBe('Household & Settings');
  });

  it('desktop sidebar groups cover each main section exactly once', () => {
    const inGroups = SIDEBAR_GROUPS.flatMap((g) => g.items);
    expect([...inGroups].sort()).toEqual([...MAIN_SECTIONS].sort());
    expect(new Set(inGroups).size).toBe(inGroups.length);
  });

  it('mobile bar + More sheet reach every section including settings, without duplicates', () => {
    const reachable = [...MOBILE_PRIMARY, ...MOBILE_MORE];
    expect(new Set(reachable)).toEqual(new Set([...MAIN_SECTIONS, 'settings']));
    expect(reachable.length).toBe(MAIN_SECTIONS.length + 1);
    expect(MOBILE_PRIMARY.length).toBeLessThanOrEqual(4);
  });

  it('distinguishes the dish catalogue from kitchen stock in descriptions', () => {
    expect(SECTIONS.inventory.description).toMatch(/dish catalogue/i);
    expect(SECTIONS.stock.description).toMatch(/physical items/i);
  });

  it('resolves the active section from a path', () => {
    expect(sectionForPath('/')?.id).toBe('dashboard');
    expect(sectionForPath('/stock')?.id).toBe('stock');
    expect(sectionForPath('/shopping/history')?.id).toBe('shopping');
    expect(sectionForPath('/stockholm')).toBeUndefined();
  });
});
