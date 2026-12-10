import { describe, expect, it } from 'vitest';
import { toUserMessage } from './errors';

describe('toUserMessage', () => {
  it('maps common failures to friendly text', () => {
    expect(toUserMessage(new TypeError('Failed to fetch'))).toMatch(/internet connection/);
    expect(toUserMessage({ status: 429, message: 'email rate limit exceeded' })).toMatch(/wait/);
    expect(toUserMessage({ message: 'Token has expired or is invalid' })).toMatch(/expired/);
    expect(toUserMessage({ code: '42501', message: 'permission denied for table x' })).toMatch(
      /permission/,
    );
    expect(toUserMessage({ message: 'A household must keep at least one admin' })).toMatch(
      /at least one admin/,
    );
  });

  it('passes on calendar rule messages for admins (audit issue 6)', () => {
    const dup =
      'Sud Atham already has a protected date on 15 Jan 2027. Move or remove that date first.';
    expect(toUserMessage({ code: 'MMJCF', message: dup })).toBe(dup);
    expect(toUserMessage({ code: '22023', message: 'Row 3: invalid date' })).toBe(
      'Row 3: invalid date',
    );
    expect(
      toUserMessage({
        code: '22023',
        message: 'Row 7: paksha must be sud/vad and parva pacham/atham/chovdas',
      }),
    ).toMatch(/^Row 7: paksha must be/);
    expect(
      toUserMessage({ code: '22023', message: 'Expected a list of at most 2000 rows' }),
    ).toMatch(/2000 rows/);
    expect(
      toUserMessage({
        code: '22023',
        message: 'This Jain calendar convention is not implemented yet',
      }),
    ).toMatch(/not implemented/);
    expect(
      toUserMessage({
        code: '42501',
        message: 'Only a household admin can import the Jain calendar',
      }),
    ).toMatch(/Only a household admin/);
    expect(
      toUserMessage({
        code: '23505',
        message: 'duplicate key value violates unique constraint "jain_observances_unique"',
      }),
    ).toBe('This observance is already entered on that date.');
    // Non-admins get the database's generic refusal, which says nothing about other dates.
    expect(
      toUserMessage({
        code: '42501',
        message: 'permission denied for table jain_calendar_entries',
      }),
    ).toBe("You don't have permission to do that.");
  });

  it('never leaks unknown raw errors', () => {
    expect(toUserMessage({ message: 'syntax error at or near "select"' })).toBe(
      'Something went wrong. Please try again.',
    );
    expect(toUserMessage(undefined)).toBe('Something went wrong. Please try again.');
  });

  it('explains catalogue rules', () => {
    expect(toUserMessage({ code: '23505', message: 'duplicate key value' })).toMatch(
      /already used/,
    );
    expect(toUserMessage({ code: '23503', message: 'violates foreign key' })).toMatch(
      /Archive it instead/,
    );
    expect(
      toUserMessage({ code: '23514', message: 'Dishes cannot be added to an archived category' }),
    ).toMatch(/Restore it/);
    expect(
      toUserMessage({
        code: '23514',
        message: 'A dish can only move to a category of the same type',
      }),
    ).toMatch(/same type/);
  });

  it('explains meal-planner rules', () => {
    expect(toUserMessage({ code: 'MMOVR', message: 'x' })).toMatch(/already planned/);
    expect(toUserMessage({ code: 'MMSTL', message: 'x' })).toMatch(/changed by someone else/);
    expect(
      toUserMessage({
        code: '23505',
        message: 'duplicate key value violates unique constraint "meal_plan_items_one_primary"',
      }),
    ).toBe('Lunch can have only one main dish.');
    expect(
      toUserMessage({
        code: '23514',
        message: 'This day is a cook holiday. Plan a special meal instead.',
      }),
    ).toBe('This day is a cook holiday. Plan a special meal instead.');
  });
});

describe('toUserMessage — sharing (M6)', () => {
  it('passes on invite and Cook View messages written for people', () => {
    const invalid = 'This invite link has expired. Ask a household admin for a new one.';
    expect(toUserMessage({ code: 'MMINV', message: invalid })).toBe(invalid);
    for (const message of [
      'Only a household admin can invite people',
      'Only a household admin can manage Cook View links',
      'Invites can be for an admin or a member only',
      'This household already has 20 open invites. Revoke some first.',
      'This household already has 10 active Cook View links. Revoke one first.',
      'This household already has the maximum number of members (30)',
      'The PIN must be 4 to 8 digits',
    ]) {
      expect(toUserMessage({ code: '42501', message })).toBe(message);
    }
  });

  it('keeps generic permission errors generic', () => {
    expect(
      toUserMessage({ code: '42501', message: 'permission denied for table cook_access_links' }),
    ).toBe("You don't have permission to do that.");
  });
});

describe('toUserMessage — kitchen stock & shopping (M7)', () => {
  it('passes on the custom-coded stock errors', () => {
    const neg = 'Only 1 kg recorded. Adjust the stock if the real amount is different.';
    expect(toUserMessage({ code: 'MMNEG', message: neg })).toBe(neg);
    const unt =
      "Can't convert Packets to kg. Add a conversion for this item first (for example 1 packet = 500 g).";
    expect(toUserMessage({ code: 'MMUNT', message: unt })).toBe(unt);
    const pur = 'This item has already been marked as bought';
    expect(toUserMessage({ code: 'MMPUR', message: pur })).toBe(pur);
  });

  it('passes on stock and shopping rules written for people', () => {
    for (const [code, message] of [
      ['23514', 'This item has not been counted yet. Use Adjust to record how much you have.'],
      ['23514', 'Enter a quantity greater than zero'],
      ['23514', 'An expiry date can only be set when adding stock'],
      ['23514', 'That quantity is too small to record in kg'],
      ['23514', "Packets and g don't convert automatically. Enter the current amount in g."],
      ['23514', 'Tea is not low or out of stock (Not-counted items are never suggested)'],
      ['23514', 'Give a quantity with its unit, or neither'],
      ['23514', 'This list is archived'],
      ['42501', "You don't have permission to change this household's stock"],
      ['42501', "You don't have permission to change this shopping list"],
    ] as const) {
      expect(toUserMessage({ code, message })).toBe(message);
    }
  });

  it('keeps raw database errors generic', () => {
    expect(
      toUserMessage({ code: '42501', message: 'permission denied for table stock_transactions' }),
    ).toBe("You don't have permission to do that.");
    expect(
      toUserMessage({
        code: '23505',
        message: 'duplicate key value violates unique constraint "inventory_items_name_key"',
      }),
    ).toBe('That name is already used here. Choose a different name.');
    expect(
      toUserMessage({ code: '23514', message: 'new row violates check constraint "x_check"' }),
    ).toBe('Some of the values are not valid. Please check the form.');
  });
});
