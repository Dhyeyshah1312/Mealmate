import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeAll, vi } from 'vitest';

// Unit tests must never reach a real server: any network call is a test bug.
// (Tests mock the feature `api` modules instead.)
// The Supabase client is replaced with "not configured", even when .env.local exists, so nothing
// (REST, Auth or the Realtime WebSocket) can connect to a real project.
vi.mock('@/lib/supabase', () => ({
  supabase: null,
  requireSupabase: () => {
    throw new Error('Unexpected Supabase call in a unit test: mock the feature api module');
  },
}));

class BlockedWebSocket {
  constructor(url: string | URL) {
    throw new Error(`Unexpected WebSocket in a unit test: ${String(url)}`);
  }
}

beforeAll(() => {
  globalThis.fetch = (input: RequestInfo | URL) =>
    Promise.reject(new Error(`Unexpected network request in a unit test: ${String(input)}`));
  globalThis.WebSocket = BlockedWebSocket as unknown as typeof WebSocket;
});

// Routes are lazy-loaded; the first render of a page can take >1 s under a full parallel run.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => cleanup());
