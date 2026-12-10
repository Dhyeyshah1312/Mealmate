import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf, type IsoDate } from '@/lib/dates';
import { computeAnalytics } from './analytics';
import {
  countedEntries,
  pendingConfirmations,
  type ConfirmablePlan,
  type HistoryEntry,
} from './history';
import type { CategoryRole, MealSlot, PlanItem } from './meals';
import { describeRule, ruleApplies, rulesFor, type DayContext, type MealRule } from './rules';
import {
  candidatesFor,
  DEFAULT_SUGGESTION_SETTINGS,
  fillWeek,
  fillWeekTargets,
  isSuggestion,
  mainDishIds,
  quickSuggestions,
  randomSuggestion,
  seededRandom,
  type EngineDish,
  type EngineInput,
  type Suggestion,
} from './suggestions';

// Thursday 10 Dec 2026. Sundays: 13th, 20th. Next week: Mon 14 – Sun 20.
const TODAY = '2026-12-10';
const NEXT_WEEK = Array.from({ length: 7 }, (_, i) => addDays('2026-12-14', i));

const CAT = {
  sabzi: 'c-sabzi',
  kathol: 'c-kathol',
  fruit: 'c-fruit',
  acc: 'c-acc',
  dinner: 'c-din',
  dal: 'c-dal',
};
const ROLE: Record<string, CategoryRole> = {
  [CAT.sabzi]: 'lunch_primary',
  [CAT.kathol]: 'lunch_primary',
  [CAT.fruit]: 'lunch_primary',
  [CAT.acc]: 'accompaniment',
  [CAT.dinner]: 'dinner',
  [CAT.dal]: 'general',
};
const PANEER = 't-paneer';

function d(id: string, category: string, extra: Partial<EngineDish> = {}): EngineDish {
  return {
    id,
    name: id,
    category_id: category,
    categoryRole: ROLE[category]!,
    tagIds: [],
    isFavourite: false,
    isArchived: false,
    ...extra,
  };
}

const DISHES: EngineDish[] = [
  d('kobi', CAT.sabzi),
  d('bhindi', CAT.sabzi),
  d('palak', CAT.sabzi),
  d('tindora', CAT.sabzi),
  d('mag', CAT.kathol),
  d('chana', CAT.kathol),
  d('rajma', CAT.kathol),
  d('jamrukh', CAT.fruit),
  d('roti', CAT.acc),
  d('rice', CAT.acc),
  d('pav', CAT.dinner),
  d('pulao', CAT.dinner),
  d('poha', CAT.dinner),
  d('pasta', CAT.dinner),
  d('thepla', CAT.dinner),
  d('sev-tameta', CAT.dinner),
  d('gathiya', CAT.dinner),
  d('paneer-sabzi', CAT.dinner, { tagIds: [PANEER] }),
  d('palak-paneer', CAT.dinner, { tagIds: [PANEER] }),
  d('paneer-paratha', CAT.dinner, { tagIds: [PANEER] }),
  d('noodles', CAT.dinner, { isArchived: true }),
  d('dal-fry', CAT.dal),
];
const CATEGORY_OF = new Map(DISHES.map((x) => [x.id, x.category_id]));

const lunchOf = (id: string): PlanItem[] => [{ dish_id: id, custom_name: null, role: 'primary' }];
const dinnerOf = (...ids: string[]): PlanItem[] =>
  ids.map((id) => ({ dish_id: id, custom_name: null, role: 'dinner_dish' }));

const noDay = (date: IsoDate): DayContext => ({ date, parvas: [], holidayTypes: [] });

function input(over: Partial<EngineInput> = {}): EngineInput {
  return {
    dishes: DISHES,
    settings: { ...DEFAULT_SUGGESTION_SETTINGS, limitTagId: PANEER },
    rules: [],
    cookHolidayWeekdays: [0],
    weekStartsOn: 1,
    today: TODAY,
    history: [],
    plans: [],
    day: noDay,
    ...over,
  };
}

function rule(over: Partial<MealRule>): MealRule {
  return {
    id: 'r1',
    name: 'Rule',
    is_active: true,
    trigger: 'always',
    parva: null,
    paksha: null,
    weekday: null,
    event_type: null,
    slot: null,
    effect: 'exclude',
    target_type: null,
    target_tag_id: null,
    target_category_id: null,
    target_dish_id: null,
    status_value: null,
    weight: 2,
    ...over,
  };
}

const suggestions = (rs: ReturnType<typeof fillWeek>) => rs.filter(isSuggestion);
const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1);

// ============================================================================
describe('suggestion engine: hard guarantees', () => {
  it('never schedules a Sunday (cook holiday) or a past date', () => {
    const { targets, skipped } = fillWeekTargets(
      [addDays(TODAY, -1), ...NEXT_WEEK],
      ['lunch', 'dinner'],
      [],
      [0],
      TODAY,
    );
    expect(targets.some((t) => weekdayOf(t.date) === 0)).toBe(false);
    expect(skipped.filter((s) => s.reason === 'cook_holiday').map((s) => s.date)).toEqual([
      '2026-12-20',
      '2026-12-20',
    ]);
    expect(skipped.filter((s) => s.reason === 'past')).toHaveLength(2);
    // Even when asked directly, the engine refuses a Sunday.
    for (const seed of SEEDS) {
      const r = quickSuggestions(input(), { date: '2026-12-13', slot: 'lunch' }, seed);
      expect(r).toEqual([{ date: '2026-12-13', slot: 'lunch', reason: 'cook_holiday' }]);
      expect(randomSuggestion(input(), { date: '2026-12-20', slot: 'dinner' }, seed)).toMatchObject(
        {
          reason: 'cook_holiday',
        },
      );
    }
    expect(quickSuggestions(input(), { date: '2026-12-09', slot: 'lunch' }, 1)[0]).toMatchObject({
      reason: 'past',
    });
  });

  it('never touches meals that already have a plan (approved or draft)', () => {
    const { targets, skipped } = fillWeekTargets(
      NEXT_WEEK,
      ['lunch', 'dinner'],
      [
        { date: '2026-12-14', slot: 'lunch' },
        { date: '2026-12-15', slot: 'dinner' },
      ],
      [0],
      TODAY,
    );
    expect(targets).toHaveLength(10);
    expect(skipped.filter((s) => s.reason === 'planned')).toHaveLength(2);
  });

  it('lunch = exactly one main from a lunch-main category; never Dal, never a second category', () => {
    for (const seed of SEEDS) {
      for (const s of suggestions(fillWeek(input(), fillTargets(), seed))) {
        const roles = s.items.map((i) => i.role);
        if (s.slot === 'lunch') {
          expect(roles.filter((r) => r === 'primary')).toHaveLength(1);
          expect(ROLE[CATEGORY_OF.get(s.mainDishId!)!]).toBe('lunch_primary');
          expect(s.items).toHaveLength(1); // no default accompaniments configured
        } else {
          expect(roles.every((r) => r === 'dinner_dish')).toBe(true);
          expect(ROLE[CATEGORY_OF.get(s.mainDishId!)!]).toBe('dinner');
        }
        expect(s.mainDishId).not.toBe('dal-fry');
        expect(s.mainDishId).not.toBe('noodles'); // archived
      }
    }
  });

  it('adds only the configured default accompaniments (active ones)', () => {
    const inp = input({
      settings: {
        ...DEFAULT_SUGGESTION_SETTINGS,
        defaultAccompanimentIds: ['roti', 'rice', 'pav', 'gone'],
      },
    });
    const [s] = quickSuggestions(inp, { date: '2026-12-14', slot: 'lunch' }, 3);
    expect((s as Suggestion).items.map((i) => [i.dish_id, i.role]).slice(1)).toEqual([
      ['roti', 'accompaniment'],
      ['rice', 'accompaniment'],
    ]);
  });

  it('never repeats a main dish within the repeat window (its own picks fed forward)', () => {
    for (const seed of SEEDS) {
      const picks = suggestions(fillWeek(input(), fillTargets(), seed));
      expect(picks).toHaveLength(12);
      for (const slot of ['lunch', 'dinner'] as MealSlot[]) {
        const ids = picks.filter((p) => p.slot === slot).map((p) => p.mainDishId);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });

  it('counts confirmed cooking in the window, but never unconfirmed past plans', () => {
    // Kobi cooked (confirmed) 3 days before Monday; Bhindi only planned in the past (never confirmed).
    const inp = input({
      history: [
        { date: '2026-12-11', slot: 'lunch', status: 'cooked_as_planned', items: lunchOf('kobi') },
        { date: '2026-12-09', slot: 'lunch', status: 'not_cooked', items: [] },
      ],
      plans: [{ date: '2026-12-08', slot: 'lunch', items: lunchOf('bhindi') }],
    });
    const ids = candidatesFor(inp, { date: '2026-12-14', slot: 'lunch' }).map((c) => c.dish.id);
    expect(ids).not.toContain('kobi');
    expect(ids).toContain('bhindi');
    // "Didn't cook" never counts as cooked.
    const inp2 = input({
      history: [{ date: '2026-12-11', slot: 'lunch', status: 'not_cooked', items: [] }],
    });
    expect(
      candidatesFor(inp2, { date: '2026-12-14', slot: 'lunch' }).map((c) => c.dish.id),
    ).toContain('kobi');
  });

  it('upcoming plans (approved or draft) count; the meal being replaced does not', () => {
    const inp = input({
      plans: [
        { date: '2026-12-15', slot: 'dinner', items: dinnerOf('pav') },
        { date: '2026-12-14', slot: 'dinner', items: dinnerOf('pulao') },
      ],
    });
    const ids = candidatesFor(inp, { date: '2026-12-14', slot: 'dinner' }).map((c) => c.dish.id);
    expect(ids).not.toContain('pav'); // planned the next day
    expect(ids).toContain('pulao'); // this meal's own current plan is being replaced
  });

  it('a 0-day window still never puts the same dish on consecutive days', () => {
    const inp = input({
      settings: { ...DEFAULT_SUGGESTION_SETTINGS, lunchRepeatDays: 0, dinnerRepeatDays: 0 },
      history: [{ date: TODAY, slot: 'dinner', status: 'menu_changed', items: dinnerOf('poha') }],
    });
    expect(
      candidatesFor(inp, { date: '2026-12-11', slot: 'dinner' }).map((c) => c.dish.id),
    ).not.toContain('poha');
    expect(
      candidatesFor(inp, { date: '2026-12-12', slot: 'dinner' }).map((c) => c.dish.id),
    ).toContain('poha');
  });

  it('limits the Paneer tag to N a week (history, plans and picks combined)', () => {
    for (const seed of SEEDS) {
      const picks = suggestions(fillWeek(input(), fillTargets(), seed));
      const paneer = picks.filter((p) => p.mainDishId?.includes('paneer'));
      expect(paneer.length).toBeLessThanOrEqual(2);
    }
    // One already planned this week + limit 1 → none suggested.
    const inp = input({
      settings: { ...DEFAULT_SUGGESTION_SETTINGS, limitTagId: PANEER, limitPerWeek: 1 },
      plans: [{ date: '2026-12-19', slot: 'dinner', items: dinnerOf('palak-paneer') }],
    });
    const ids = candidatesFor(inp, { date: '2026-12-14', slot: 'dinner' }).map((c) => c.dish.id);
    expect(ids.some((id) => id.includes('paneer'))).toBe(false);
    // The following week is not affected.
    expect(
      candidatesFor(inp, { date: '2026-12-22', slot: 'dinner' }).some(
        (c) => c.dish.id === 'paneer-sabzi',
      ),
    ).toBe(true);
  });

  it('avoids the same lunch category as the day before or after', () => {
    const inp = input({
      plans: [
        { date: '2026-12-14', slot: 'lunch', items: lunchOf('kobi') },
        { date: '2026-12-16', slot: 'lunch', items: lunchOf('mag') },
      ],
    });
    const cats = new Set(
      candidatesFor(inp, { date: '2026-12-15', slot: 'lunch' }).map((c) => c.dish.category_id),
    );
    expect([...cats]).toEqual([CAT.fruit]);
    // Turned off: other categories are allowed again.
    const off = input({
      ...inp,
      settings: { ...DEFAULT_SUGGESTION_SETTINGS, avoidSameLunchCategory: false },
    });
    expect(
      new Set(
        candidatesFor(off, { date: '2026-12-15', slot: 'lunch' }).map((c) => c.dish.category_id),
      ).size,
    ).toBe(3);
    // In a filled week, consecutive lunches never share a category.
    for (const seed of SEEDS) {
      const lunches = suggestions(fillWeek(input(), fillTargets(), seed)).filter(
        (s) => s.slot === 'lunch',
      );
      for (let i = 1; i < lunches.length; i++) {
        if (lunches[i]!.date !== addDays(lunches[i - 1]!.date, 1)) continue;
        expect(CATEGORY_OF.get(lunches[i]!.mainDishId!)).not.toBe(
          CATEGORY_OF.get(lunches[i - 1]!.mainDishId!),
        );
      }
    }
  });

  it('says so when nothing fits instead of breaking a rule', () => {
    const inp = input({
      rules: [rule({ effect: 'exclude', target_type: 'category', target_category_id: CAT.dinner })],
    });
    expect(quickSuggestions(inp, { date: '2026-12-14', slot: 'dinner' }, 1)).toEqual([
      { date: '2026-12-14', slot: 'dinner', reason: 'no_candidates' },
    ]);
  });
});

describe('suggestion engine: rules', () => {
  const chovdas = (date: IsoDate): DayContext => ({
    date,
    parvas: date === '2026-12-15' ? [{ paksha: 'sud', parva: 'chovdas' }] : [],
    holidayTypes: date === '2026-12-16' ? ['festival'] : [],
  });

  it('exclude rules remove dishes only on matching days and slots', () => {
    const inp = input({
      day: chovdas,
      rules: [
        rule({
          trigger: 'jain_parva',
          parva: 'chovdas',
          slot: 'dinner',
          target_type: 'tag',
          target_tag_id: PANEER,
        }),
      ],
    });
    const on = candidatesFor(inp, { date: '2026-12-15', slot: 'dinner' }).map((c) => c.dish.id);
    expect(on.some((id) => id.includes('paneer'))).toBe(false);
    const off = candidatesFor(inp, { date: '2026-12-14', slot: 'dinner' }).map((c) => c.dish.id);
    expect(off).toContain('paneer-sabzi');
    // Vad-only rule doesn't fire on a Sud Chovdas.
    const vad = input({
      day: chovdas,
      rules: [
        rule({
          trigger: 'jain_parva',
          parva: 'chovdas',
          paksha: 'vad',
          target_type: 'tag',
          target_tag_id: PANEER,
        }),
      ],
    });
    expect(
      candidatesFor(vad, { date: '2026-12-15', slot: 'dinner' }).map((c) => c.dish.id),
    ).toContain('paneer-sabzi');
  });

  it('prefer rules raise the score; inactive rules do nothing', () => {
    const preferRule = rule({
      effect: 'prefer',
      trigger: 'weekday',
      weekday: 1,
      target_type: 'dish',
      target_dish_id: 'thepla',
      weight: 5,
    });
    const scores = (rules: MealRule[]) =>
      new Map(
        candidatesFor(input({ rules }), { date: '2026-12-14', slot: 'dinner' }).map((c) => [
          c.dish.id,
          c.score,
        ]),
      );
    const withRule = scores([preferRule]);
    const without = scores([]);
    expect(withRule.get('thepla')! - without.get('thepla')!).toBe(40);
    expect(scores([{ ...preferRule, is_active: false }]).get('thepla')).toBe(without.get('thepla'));
    // Preferred dish wins most picks.
    let hits = 0;
    for (const seed of SEEDS) {
      const [s] = quickSuggestions(
        input({ rules: [preferRule] }),
        { date: '2026-12-14', slot: 'dinner' },
        seed,
      );
      if ((s as Suggestion).mainDishId === 'thepla') hits++;
    }
    // Uniform would give ~1 in 12; the preferred dish is picked far more often.
    expect(hits).toBeGreaterThan(SEEDS.length / 5);
  });

  it('set-status rules make the meal that status with no dishes', () => {
    const inp = input({
      day: chovdas,
      rules: [
        rule({
          name: 'Fast on Chovdas',
          trigger: 'jain_parva',
          parva: 'chovdas',
          slot: 'dinner',
          effect: 'set_status',
          status_value: 'fasting',
        }),
      ],
    });
    const rs = fillWeek(inp, fillTargets(), 5);
    const s = rs.find((r) => r.date === '2026-12-15' && r.slot === 'dinner') as Suggestion;
    expect(s).toMatchObject({
      status: 'fasting',
      items: [],
      mainDishId: null,
      reasons: ['Rule: Fast on Chovdas'],
    });
    const lunch = rs.find((r) => r.date === '2026-12-15' && r.slot === 'lunch') as Suggestion;
    expect(lunch.status).toBe('planned');
  });

  it('holiday-type rules', () => {
    const r = rule({
      trigger: 'calendar_event',
      event_type: 'festival',
      effect: 'set_status',
      status_value: 'outside_food',
    });
    expect(ruleApplies(r, chovdas('2026-12-16'), 'lunch')).toBe(true);
    expect(ruleApplies(r, chovdas('2026-12-15'), 'lunch')).toBe(false);
    expect(rulesFor([r], chovdas('2026-12-16'), 'dinner').status?.status_value).toBe(
      'outside_food',
    );
  });

  it('describes rules in plain English', () => {
    const names = {
      tag: () => 'Paneer',
      category: () => 'Kathol',
      dish: () => 'Thepla',
      status: () => 'Fasting',
    };
    expect(
      describeRule(
        rule({
          trigger: 'jain_parva',
          parva: 'chovdas',
          slot: 'dinner',
          target_type: 'tag',
          target_tag_id: PANEER,
        }),
        names,
      ),
    ).toBe('On Chovdas (Sud and Vad), dinner: never suggest dishes tagged Paneer');
    expect(
      describeRule(
        rule({ trigger: 'weekday', weekday: 6, effect: 'set_status', status_value: 'fasting' }),
        names,
      ),
    ).toBe('Every Saturday: Fasting');
  });
});

describe('suggestion engine: randomness', () => {
  it('the same seed gives the same week; regenerate (new seed) changes it', () => {
    const a = fillWeek(input(), fillTargets(), 42);
    expect(fillWeek(input(), fillTargets(), 42)).toEqual(a);
    const different = SEEDS.some(
      (s) => JSON.stringify(fillWeek(input(), fillTargets(), s)) !== JSON.stringify(a),
    );
    expect(different).toBe(true);
  });

  it('quick gives distinct alternatives; random picks only from allowed dishes', () => {
    const rs = quickSuggestions(
      input(),
      { date: '2026-12-14', slot: 'dinner' },
      9,
      3,
    ) as Suggestion[];
    expect(new Set(rs.map((r) => r.mainDishId)).size).toBe(3);
    const allowed = new Set(
      candidatesFor(input(), { date: '2026-12-14', slot: 'dinner' }).map((c) => c.dish.id),
    );
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const r = randomSuggestion(
        input(),
        { date: '2026-12-14', slot: 'dinner' },
        seed,
      ) as Suggestion;
      expect(allowed.has(r.mainDishId!)).toBe(true);
      expect(r.reasons).toEqual(['Random pick']);
      seen.add(r.mainDishId!);
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('seededRandom is deterministic and in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    for (let i = 0; i < 50; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('mainDishIds ignores accompaniments and custom names', () => {
    expect(
      mainDishIds([
        { dish_id: 'kobi', custom_name: null, role: 'primary' },
        { dish_id: 'roti', custom_name: null, role: 'accompaniment' },
        { dish_id: null, custom_name: 'Chaas', role: 'dinner_dish' },
      ]),
    ).toEqual(['kobi']);
  });
});

function fillTargets() {
  return fillWeekTargets(NEXT_WEEK, ['lunch', 'dinner'], [], [0], TODAY).targets;
}

// ============================================================================
function plan(date: IsoDate, slot: MealSlot, over: Partial<ConfirmablePlan> = {}): ConfirmablePlan {
  return {
    id: `${date}-${slot}`,
    plan_date: date,
    slot,
    status: 'planned',
    approval: 'approved',
    updated_at: 'x',
    items: slot === 'lunch' ? lunchOf('kobi') : dinnerOf('pav'),
    ...over,
  };
}

describe('pending confirmations', () => {
  it('lists unconfirmed meals with dishes from today back N days, most recent first', () => {
    const plans = [
      plan('2026-12-06', 'lunch'), // a Sunday special lunch, but outside the window
      plan('2026-12-07', 'lunch'), // exactly N days back: included
      plan('2026-12-08', 'dinner', { status: 'outside_food', items: [] }), // no dishes: not asked
      plan('2026-12-09', 'lunch'),
      plan('2026-12-09', 'dinner'), // already confirmed
      plan('2026-12-10', 'dinner', { approval: 'draft' }), // draft today: asked
      plan('2026-12-10', 'lunch'),
      plan('2026-12-11', 'lunch'), // future: not asked
    ];
    const history = [{ date: '2026-12-09', slot: 'dinner' as const }];
    expect(pendingConfirmations(plans, history, TODAY, 3).map((p) => p.id)).toEqual([
      '2026-12-10-lunch',
      '2026-12-10-dinner',
      '2026-12-09-lunch',
      '2026-12-07-lunch',
    ]);
    expect(pendingConfirmations(plans, history, TODAY, 1).map((p) => p.id)).toEqual([
      '2026-12-10-lunch',
      '2026-12-10-dinner',
      '2026-12-09-lunch',
    ]);
  });
});

// ============================================================================
function entry(
  date: IsoDate,
  slot: MealSlot,
  status: HistoryEntry['status'],
  items: { id: string; role?: PlanItem['role']; category?: string }[] = [],
): HistoryEntry {
  return {
    id: `${date}-${slot}`,
    date,
    slot,
    status,
    meal_plan_id: null,
    notes: null,
    recorded_by: null,
    recorded_at: '',
    updated_at: '',
    items: items.map((i) => ({
      dish_id: i.id.startsWith('custom:') ? null : i.id,
      custom_name: i.id.startsWith('custom:') ? i.id.slice(7) : null,
      role: i.role ?? (slot === 'lunch' ? 'primary' : 'dinner_dish'),
      name: i.id.startsWith('custom:') ? i.id.slice(7) : i.id.toUpperCase(),
      category_id: null,
      category_name: i.category ?? null,
    })),
  };
}

describe('analytics (confirmed history only)', () => {
  const H: HistoryEntry[] = [
    entry('2026-12-10', 'lunch', 'cooked_as_planned', [
      { id: 'kobi', category: 'Regular Sabzi' },
      { id: 'roti', role: 'accompaniment' },
    ]),
    entry('2026-12-10', 'dinner', 'menu_changed', [{ id: 'pav' }, { id: 'custom:Chaas' }]),
    entry('2026-12-09', 'lunch', 'partially_cooked', [{ id: 'mag', category: 'Kathol' }]),
    entry('2026-12-09', 'dinner', 'not_cooked'),
    entry('2026-12-07', 'lunch', 'cooked_as_planned', [{ id: 'kobi', category: 'Regular Sabzi' }]),
    entry('2026-12-07', 'dinner', 'cooked_as_planned', [{ id: 'pav' }]),
    entry('2026-12-01', 'dinner', 'cooked_as_planned', [{ id: 'pav' }]),
    entry('2026-11-01', 'lunch', 'cooked_as_planned', [{ id: 'chana' }]), // outside 30 days
  ];

  it('counts outcomes in the window and cooked meals separately', () => {
    const a = computeAnalytics(H, { today: TODAY, days: 7 });
    expect(a.from).toBe('2026-12-04');
    expect(a.confirmedMeals).toBe(6);
    expect(a.cookedMeals).toBe(5);
    expect(a.outcomes).toEqual({
      cooked_as_planned: 3,
      partially_cooked: 1,
      menu_changed: 1,
      not_cooked: 1,
    });
    expect(a.followedPlan).toBeCloseTo(4 / 6);
  });

  it('most cooked, popular dinners, repeats, lunch categories (accompaniments excluded)', () => {
    const a = computeAnalytics(H, { today: TODAY, days: 15 });
    expect(a.mostCooked.map((c) => [c.name, c.count])).toEqual([
      ['PAV', 3],
      ['KOBI', 2],
      ['Chaas', 1],
      ['MAG', 1],
    ]);
    expect(a.mostCooked.some((c) => c.name === 'ROTI')).toBe(false);
    expect(a.leastCooked[0]!.count).toBe(1);
    expect(a.popularDinners.map((c) => c.name)).toEqual(['PAV', 'Chaas']);
    expect(a.repeats.map((r) => [r.name, r.shortestGap])).toEqual([
      ['PAV', 3], // same shortest gap: cooked more often first
      ['KOBI', 3],
    ]);
    expect(a.lunchCategories).toEqual([
      { name: 'Regular Sabzi', count: 2 },
      { name: 'Kathol', count: 1 },
    ]);
  });

  it('lists main dishes not cooked in the period; empty history is safe', () => {
    const a = computeAnalytics(H, {
      today: TODAY,
      days: 30,
      mainDishes: [
        { id: 'kobi', name: 'Kobi' },
        { id: 'chana', name: 'Chana' },
        { id: 'bhindi', name: 'Bhindi' },
      ],
    });
    expect(a.notCooked.map((d) => d.name)).toEqual(['Bhindi', 'Chana']);
    const empty = computeAnalytics([], { today: TODAY, days: 7 });
    expect(empty.followedPlan).toBeNull();
    expect(empty.mostCooked).toEqual([]);
  });

  it('countedEntries drops "didn\'t cook"', () => {
    expect(countedEntries(H)).toHaveLength(7);
  });
});
