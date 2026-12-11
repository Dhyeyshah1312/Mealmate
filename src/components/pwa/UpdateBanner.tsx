import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';

const HOUR = 60 * 60 * 1000;

/**
 * "A new version is available" (M10). The new service worker waits until the person chooses
 * Update, so a deploy never reloads the page in the middle of an edit. Checks hourly.
 */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) window.setInterval(() => void registration.update(), HOUR);
    },
  });
  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[65] flex justify-center px-4 lg:bottom-6"
      data-testid="update-banner"
    >
      <div className="flex w-full max-w-sm flex-wrap items-center gap-3 rounded-2xl bg-white p-4 text-sm text-ink shadow-[var(--shadow-raised)]">
        <RefreshCw className="size-5 shrink-0 text-brand-600" aria-hidden />
        <p className="min-w-0 flex-1 font-medium">A new version of MealMate is available.</p>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void updateServiceWorker(true)}>
            Update
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
            Later
          </Button>
        </div>
      </div>
    </div>
  );
}
