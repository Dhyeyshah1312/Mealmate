import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DayContext } from '@/domain/rules';
import {
  DEFAULT_SUGGESTION_SETTINGS,
  type EngineDish,
  type EngineInput,
  type SuggestionSettings,
} from '@/domain/suggestions';
import { useCalendarRange, usePreferences } from '@/features/calendar/hooks';
import { useHistory } from '@/features/history/hooks';
import { useCurrentHousehold } from '@/features/household/household-context';
import type { PreferencesRow } from '@/features/household/api';
import type { Catalogue } from '@/features/inventory/catalogue';
import { useCatalogue } from '@/features/inventory/hooks';
import { usePlans } from '@/features/planner/hooks';
import { addDays, localDateIn, type IsoDate } from '@/lib/dates';
import { fetchRules, ruleKeys } from './api';

export function useRules() {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: ruleKeys.all(household.id),
    queryFn: () => fetchRules(household.id),
  });
}

export function settingsFromPreferences(p: PreferencesRow | undefined): SuggestionSettings {
  if (!p) return DEFAULT_SUGGESTION_SETTINGS;
  return {
    lunchRepeatDays: p.suggestion_lunch_repeat_days,
    dinnerRepeatDays: p.suggestion_dinner_repeat_days,
    limitTagId: p.suggestion_limit_tag_id,
    limitPerWeek: p.suggestion_limit_per_week,
    avoidSameLunchCategory: p.suggestion_avoid_same_lunch_category,
    defaultAccompanimentIds: p.default_lunch_accompaniment_ids,
  };
}

export function engineDishes(catalogue: Catalogue): EngineDish[] {
  const categories = new Map(catalogue.categories.map((c) => [c.id, c]));
  return catalogue.dishes.flatMap((d) => {
    const c = categories.get(d.category_id);
    if (!c) return [];
    return [
      {
        id: d.id,
        name: d.name,
        category_id: d.category_id,
        categoryRole: c.role,
        tagIds: d.tagIds,
        isFavourite: catalogue.favouriteIds.has(d.id),
        isArchived: d.is_archived || c.is_archived,
      },
    ];
  });
}

/** History looked at: covers the 30-day maximum repeat window and the current week. */
const HISTORY_DAYS = 35;

/**
 * Everything the suggestion engine needs for meals between `from` and `to`: confirmed
 * history before them, every plan from today to a fortnight after `to`, rules, settings and
 * calendar facts. `input` is null while anything is loading.
 */
export function useEngineInput(from: IsoDate, to: IsoDate) {
  const { household } = useCurrentHousehold();
  const today = localDateIn(household.timezone);
  const catalogue = useCatalogue();
  const prefs = usePreferences();
  const rules = useRules();
  const history = useHistory(addDays(today, -HISTORY_DAYS), today);
  const planFrom = from < today ? from : today;
  const plans = usePlans(planFrom, addDays(to, 14));
  const calendar = useCalendarRange(from, to);

  const input = useMemo<EngineInput | null>(() => {
    if (!catalogue.data || !prefs.data || !rules.data || !history.data || !plans.data) return null;
    if (calendar.loading) return null;
    const days = new Map<IsoDate, DayContext>(
      calendar.days.map((d) => [
        d.date,
        {
          date: d.date,
          parvas: d.parvas.map((p) => ({ paksha: p.paksha, parva: p.parva })),
          holidayTypes: d.holidays.flatMap((h) => h.entries.map((e) => e.type)),
        },
      ]),
    );
    return {
      dishes: engineDishes(catalogue.data),
      settings: settingsFromPreferences(prefs.data),
      rules: rules.data,
      cookHolidayWeekdays: household.cook_holiday_weekdays,
      weekStartsOn: household.week_starts_on,
      today,
      history: history.data.map((h) => ({
        date: h.date,
        slot: h.slot,
        status: h.status,
        items: h.items,
      })),
      plans: plans.data.map((p) => ({ date: p.plan_date, slot: p.slot, items: p.items })),
      day: (date) => days.get(date) ?? { date, parvas: [], holidayTypes: [] },
    };
  }, [
    catalogue.data,
    prefs.data,
    rules.data,
    history.data,
    plans.data,
    calendar.loading,
    calendar.days,
    household,
    today,
  ]);

  return {
    input,
    today,
    plans: plans.data,
    catalogue: catalogue.data,
    error: catalogue.error ?? prefs.error ?? rules.error ?? history.error ?? plans.error ?? null,
  };
}
