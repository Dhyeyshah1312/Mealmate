import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HouseholdRealtime } from './HouseholdRealtime';

type Handler = (payload: { new: Record<string, unknown> }) => void;
type StatusCb = (status: string) => void;

const rt = vi.hoisted(() => {
  const state = {
    channels: [] as {
      name: string;
      filter: Record<string, string>;
      handler: Handler;
      status: StatusCb;
    }[],
    removed: [] as string[],
  };
  const client = {
    channel(name: string) {
      const entry = {
        name,
        filter: {},
        handler: () => {},
        status: () => {},
      } as (typeof state.channels)[0];
      const ch = {
        name,
        on(_type: string, filter: Record<string, string>, handler: Handler) {
          entry.filter = filter;
          entry.handler = handler;
          return ch;
        },
        subscribe(cb: StatusCb) {
          entry.status = cb;
          state.channels.push(entry);
          return ch;
        },
      };
      return ch;
    },
    removeChannel: async (ch: { name: string }) => {
      state.removed.push(ch.name);
    },
  };
  return { state, client };
});
vi.mock('@/lib/supabase', () => ({ supabase: rt.client, requireSupabase: () => rt.client }));

function setup(householdId = 'h1') {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, 'invalidateQueries');
  const view = render(
    <QueryClientProvider client={qc}>
      <HouseholdRealtime householdId={householdId} userId="u1" />
    </QueryClientProvider>,
  );
  const keys = () => spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
  return { qc, spy, view, keys };
}

const row = (over: Record<string, unknown> = {}) => ({
  household_id: 'h1',
  plans_rev: 1,
  catalogue_rev: 1,
  members_rev: 1,
  settings_rev: 1,
  sharing_rev: 1,
  ...over,
});

beforeEach(() => {
  rt.state.channels = [];
  rt.state.removed = [];
});

describe('useHouseholdRealtime', () => {
  it('subscribes to UPDATEs of this household’s sync row only', () => {
    setup();
    expect(rt.state.channels).toHaveLength(1);
    expect(rt.state.channels[0]!.filter).toEqual({
      event: 'UPDATE',
      schema: 'public',
      table: 'household_sync',
      filter: 'household_id=eq.h1',
    });
  });

  it('invalidates just the changed area after the first event', () => {
    const { spy, keys } = setup();
    const ch = rt.state.channels[0]!;
    ch.status('SUBSCRIBED');
    ch.handler({ new: row() }); // first event: everything
    spy.mockClear();
    ch.handler({ new: row({ plans_rev: 2 }) });
    expect(keys()).toEqual(['["meal-plans","h1"]', '["saved-combinations","h1"]']);
    spy.mockClear();
    ch.handler({ new: row({ plans_rev: 2 }) }); // no change
    expect(keys()).toEqual([]);
  });

  it('ignores events for another household', () => {
    const { spy } = setup();
    rt.state.channels[0]!.handler({ new: row({ household_id: 'other' }) });
    expect(spy).not.toHaveBeenCalled();
  });

  it('catches up once after a reconnect, not on the first connect', () => {
    const { spy, keys } = setup();
    const ch = rt.state.channels[0]!;
    ch.status('SUBSCRIBED');
    expect(spy).not.toHaveBeenCalled();
    ch.status('CHANNEL_ERROR');
    ch.status('SUBSCRIBED');
    expect(keys()).toContain('["meal-plans","h1"]');
    expect(keys()).toContain('["household-members","h1"]');
    expect(keys()).toContain('["cook-links","h1"]');
  });

  it('removes the channel on unmount and resubscribes when the household changes', () => {
    const { view } = setup('h1');
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <HouseholdRealtime householdId="h2" userId="u1" />
      </QueryClientProvider>,
    );
    expect(rt.state.removed).toContain('household-sync:h1');
    expect(rt.state.channels.map((c) => c.name)).toContain('household-sync:h2');
    view.unmount();
    expect(rt.state.removed).toContain('household-sync:h2');
  });

  it('refreshes after the app was in the background for over a minute', () => {
    vi.useFakeTimers();
    try {
      const { spy } = setup();
      const vis = vi.spyOn(document, 'visibilityState', 'get');
      vis.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(30_000);
      vis.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(spy).not.toHaveBeenCalled();
      vis.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(61_000);
      vis.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(spy).toHaveBeenCalled();
      vis.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });
});
