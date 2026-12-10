import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { calendarKeys } from '@/features/calendar/api';
import { catalogueKeys } from '@/features/inventory/api';
import { householdKeys } from '@/features/household/keys';
import { plannerKeys } from '@/features/planner/api';
import { supabase } from '@/lib/supabase';
import { shoppingKeys } from '@/features/shopping/api';
import { stockKeys } from '@/features/stock/api';
import { historyKeys } from '@/features/history/api';
import { ruleKeys } from '@/features/suggestions/api';
import { sharingKeys } from './api';

/** The change-signal row the database keeps per household (see migration 20261209000300). */
export interface SyncRow {
  household_id: string;
  plans_rev: number | string;
  catalogue_rev: number | string;
  members_rev: number | string;
  settings_rev: number | string;
  sharing_rev: number | string;
  /** Added in M7 (migration 20261209000600). Older rows/fixtures may lack them. */
  stock_rev?: number | string;
  shopping_rev?: number | string;
  /** Added in M8 (migration 20261210000200). */
  history_rev?: number | string;
}

export type SyncArea =
  'plans' | 'catalogue' | 'members' | 'settings' | 'sharing' | 'stock' | 'shopping' | 'history';
const AREAS: SyncArea[] = [
  'plans',
  'catalogue',
  'members',
  'settings',
  'sharing',
  'stock',
  'shopping',
  'history',
];

/** Which areas changed between two sync rows. No previous row → everything. */
export function changedAreas(prev: SyncRow | null, next: SyncRow): SyncArea[] {
  if (!prev) return AREAS;
  return AREAS.filter((a) => String(prev[`${a}_rev`]) !== String(next[`${a}_rev`]));
}

/** Invalidate the cached queries behind each changed area; active ones refetch at once. */
export function invalidateAreas(
  queryClient: QueryClient,
  householdId: string,
  userId: string,
  areas: SyncArea[],
): Promise<unknown> {
  const keys: (readonly unknown[])[] = [];
  for (const area of areas) {
    if (area === 'plans') {
      keys.push(plannerKeys.all(householdId), plannerKeys.combinations(householdId));
    } else if (area === 'catalogue') {
      keys.push(catalogueKeys.all(householdId), catalogueKeys.canEdit(householdId));
    } else if (area === 'members') {
      keys.push(householdKeys.members(householdId), householdKeys.session(userId));
    } else if (area === 'settings') {
      keys.push(
        householdKeys.session(userId),
        householdKeys.preferences(householdId),
        catalogueKeys.canEdit(householdId),
        calendarKeys.all(householdId),
        stockKeys.canManage(householdId),
        ruleKeys.all(householdId),
      );
    } else if (area === 'stock') {
      // Includes each item's history (['stock', id, 'history', itemId]).
      keys.push(stockKeys.all(householdId));
    } else if (area === 'shopping') {
      keys.push(shoppingKeys.all(householdId));
    } else if (area === 'history') {
      keys.push(historyKeys.all(householdId));
    } else {
      keys.push(sharingKeys.invites(householdId), sharingKeys.cookLinks(householdId));
    }
  }
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/**
 * Keep this household's cached data fresh while the app is open.
 *
 * One Realtime channel per household listens to UPDATEs of its `household_sync` row
 * (RLS: members only). Each event says which areas changed; their queries are invalidated
 * and refetched, so a second phone sees a new plan without a manual refresh.
 *
 * Realtime only refreshes what is displayed. It never edits a form that is open: saving an
 * edit still sends the version it was loaded from, so M4's stale-write protection (MMSTL) and
 * explicit overwrite confirmation (MMOVR) apply exactly as before.
 *
 * After a reconnect (or when the tab becomes visible again) everything is invalidated once,
 * because events sent while disconnected are not replayed.
 */
export function useHouseholdRealtime(householdId: string, userId: string): void {
  const queryClient = useQueryClient();
  const last = useRef<SyncRow | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    last.current = null;
    let disposed = false;
    let wasSubscribed = false;
    let needsCatchUp = false;

    const catchUp = () => {
      last.current = null;
      void invalidateAreas(queryClient, householdId, userId, AREAS);
    };

    const channel: RealtimeChannel = client
      .channel(`household-sync:${householdId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'household_sync',
          filter: `household_id=eq.${householdId}`,
        },
        (payload) => {
          if (disposed) return;
          const row = payload.new as SyncRow;
          if (row.household_id !== householdId) return;
          const areas = changedAreas(last.current, row);
          last.current = row;
          if (areas.length > 0) void invalidateAreas(queryClient, householdId, userId, areas);
        },
      )
      .subscribe((status) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          // First connect: data was just loaded. Reconnect: we may have missed events.
          if (wasSubscribed && needsCatchUp) catchUp();
          wasSubscribed = true;
          needsCatchUp = false;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          needsCatchUp = true;
        }
      });

    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null && Date.now() - hiddenAt > 60_000) {
        // Phones suspend background sockets; refresh after a longer absence.
        hiddenAt = null;
        catchUp();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void client.removeChannel(channel);
    };
  }, [queryClient, householdId, userId]);
}
