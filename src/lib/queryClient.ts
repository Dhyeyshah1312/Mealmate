import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: (failureCount, error) => {
          // Permission / validation errors will not fix themselves on retry.
          const status = (error as { status?: number } | null)?.status;
          if (status && status >= 400 && status < 500) return false;
          return failureCount < 2;
        },
        refetchOnWindowFocus: true,
        // Offline, still ask: the service worker answers from the last-loaded copy.
        networkMode: 'offlineFirst',
      },
      // Offline writes fail at once with "Can't reach the server" instead of waiting silently.
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}
