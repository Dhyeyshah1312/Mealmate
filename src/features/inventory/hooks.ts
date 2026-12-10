import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui';
import { useUser } from '@/features/auth/auth-context';
import { useCurrentHousehold } from '@/features/household/household-context';
import { toUserMessage } from '@/lib/errors';
import {
  catalogueKeys,
  fetchCanEdit,
  fetchCatalogue,
  reorderCategories,
  setFavourite,
} from './api';
import { applyCategoryOrder, type Catalogue } from './catalogue';

export function useCatalogue() {
  const { household } = useCurrentHousehold();
  const user = useUser();
  return useQuery({
    queryKey: catalogueKeys.all(household.id),
    queryFn: () => fetchCatalogue(household.id, user.id),
  });
}

/** Server-decided (admin, or member when the household allows it). */
export function useCanEditCatalogue(): boolean {
  const { household } = useCurrentHousehold();
  const q = useQuery({
    queryKey: catalogueKeys.canEdit(household.id),
    queryFn: () => fetchCanEdit(household.id),
  });
  return q.data === true;
}

export function useInvalidateCatalogue() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: catalogueKeys.all(household.id) });
}

/** Optimistic favourite toggle (instant star, rolled back on failure). */
export function useToggleFavourite() {
  const { household } = useCurrentHousehold();
  const user = useUser();
  const queryClient = useQueryClient();
  const toast = useToast();
  const key = catalogueKeys.all(household.id);

  return useMutation({
    mutationFn: ({ dishId, on }: { dishId: string; on: boolean }) =>
      setFavourite(household.id, dishId, on, user.id),
    onMutate: async ({ dishId, on }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Catalogue>(key);
      if (previous) {
        const favouriteIds = new Set(previous.favouriteIds);
        if (on) favouriteIds.add(dishId);
        else favouriteIds.delete(dishId);
        queryClient.setQueryData<Catalogue>(key, { ...previous, favouriteIds });
      }
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      toast.show({ title: toUserMessage(error), tone: 'error' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Move a category up/down; the new order shows instantly and is saved for everyone. */
export function useReorderCategories() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const toast = useToast();
  const key = catalogueKeys.all(household.id);

  return useMutation({
    mutationFn: (ids: string[]) => reorderCategories(household.id, ids),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Catalogue>(key);
      if (previous) {
        queryClient.setQueryData<Catalogue>(key, {
          ...previous,
          categories: applyCategoryOrder(previous.categories, ids),
        });
      }
      return { previous };
    },
    onError: (error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      toast.show({ title: toUserMessage(error), tone: 'error' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
