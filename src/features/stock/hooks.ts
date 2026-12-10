import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_EXPIRY_WARNING_DAYS } from '@/domain/stock/status';
import type { Unit } from '@/domain/stock/units';
import { fetchPreferences } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import { localDateIn, type IsoDate } from '@/lib/dates';
import { fetchCanManageStock, fetchStock, stockKeys, type StockData, type StockItem } from './api';

export function useStock() {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: stockKeys.all(household.id),
    queryFn: () => fetchStock(household.id),
  });
}

/** Server-decided: admins always; members when the household allows it. */
export function useCanManageStock(): boolean {
  const { household } = useCurrentHousehold();
  const q = useQuery({
    queryKey: stockKeys.canManage(household.id),
    queryFn: () => fetchCanManageStock(household.id),
  });
  return q.data === true;
}

/** The household's default "expiring soon" period (Settings), 7 days unless changed. */
export function useExpiryWarningDays(): number {
  const { household } = useCurrentHousehold();
  const prefs = useQuery({
    queryKey: householdKeys.preferences(household.id),
    queryFn: () => fetchPreferences(household.id),
  });
  return prefs.data?.default_expiry_warning_days ?? DEFAULT_EXPIRY_WARNING_DAYS;
}

/** "Today" in the household's timezone, which is what expiry is measured against. */
export function useHouseholdToday(): IsoDate {
  const { household } = useCurrentHousehold();
  return localDateIn(household.timezone);
}

export function useInvalidateStock() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: stockKeys.all(household.id) });
}

export interface StockIndex {
  unit: Map<string, Unit>;
  item: Map<string, StockItem>;
  unitOf: (item: StockItem) => Unit | undefined;
}

export function useStockIndex(data: StockData | undefined): StockIndex {
  return useMemo(() => {
    const unit = new Map((data?.units ?? []).map((u) => [u.id, u]));
    const item = new Map((data?.items ?? []).map((i) => [i.id, i]));
    return { unit, item, unitOf: (i) => unit.get(i.stockUnitId) };
  }, [data]);
}
