import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/lib/pwa';
import { cn } from '@/lib/cn';

/** Shown while the device is offline: reads come from the last-loaded copy, writes fail. */
export function OfflineBanner({ className }: { className?: string }) {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className={cn(
        'flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-700',
        className,
      )}
    >
      <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <span className="font-medium">You&rsquo;re offline.</span> Showing what was last loaded on
        this device. Changes can&rsquo;t be saved until you&rsquo;re back online.
      </p>
    </div>
  );
}
