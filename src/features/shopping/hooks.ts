import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentHousehold } from '@/features/household/household-context';
import { stockKeys } from '@/features/stock/api';
import { fetchShopping, shoppingKeys } from './api';

export function useShopping() {
  const { household } = useCurrentHousehold();
  return useQuery({
    queryKey: shoppingKeys.all(household.id),
    queryFn: () => fetchShopping(household.id),
  });
}

/** Shopping is collaborative for admins and members (the database enforces the same rule). */
export function useCanEditShopping(): boolean {
  const { role } = useCurrentHousehold();
  return role === 'admin' || role === 'member';
}

/** After a purchase both the list and the stock change. */
export function useInvalidateShopping() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  return (alsoStock = false) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: shoppingKeys.all(household.id) }),
      alsoStock
        ? queryClient.invalidateQueries({ queryKey: stockKeys.all(household.id) })
        : Promise.resolve(),
    ]);
}
