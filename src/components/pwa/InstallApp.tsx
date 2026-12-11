import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { Button, Card, CardBody, CardHeader } from '@/components/ui';
import { promptInstall, useInstallState } from '@/lib/pwa';

const HINT_DISMISSED = 'mealmate.install-hint-dismissed';

function IosSteps() {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted" data-testid="install-ios">
      <li>
        Open MealMate in <span className="font-medium text-ink">Safari</span>.
      </li>
      <li>
        Tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> Share.
      </li>
      <li>
        Choose <span className="font-medium text-ink">Add to Home Screen</span>, then Add.
      </li>
    </ol>
  );
}

/** Settings → Install the app (M10): install button, iOS steps, or "already installed". */
export function InstallAppCard() {
  const state = useInstallState();
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardHeader
        icon={<Smartphone className="size-5" aria-hidden />}
        title="Install the app"
        subtitle="Open MealMate from your home screen like any other app. It also opens without a connection and shows what was last loaded."
      />
      <CardBody className="space-y-3" data-testid="install-card">
        {state === 'installed' ? (
          <p className="text-sm text-ink-muted">MealMate is installed on this device.</p>
        ) : state === 'prompt' ? (
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await promptInstall();
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download className="size-4" aria-hidden />
            Install MealMate
          </Button>
        ) : state === 'ios' ? (
          <IosSteps />
        ) : (
          <p className="text-sm text-ink-muted">
            Use your browser&rsquo;s menu and choose{' '}
            <span className="font-medium">Install app</span> or{' '}
            <span className="font-medium">Add to Home screen</span>.
          </p>
        )}
        <p className="text-xs text-ink-subtle">
          The cook can add the Cook View link to their own home screen; it opens straight to
          today&rsquo;s menu.
        </p>
      </CardBody>
    </Card>
  );
}

/** A one-time, dismissible install hint on the dashboard (only where installing is possible). */
export function InstallHint({ className }: { className?: string }) {
  const state = useInstallState();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(HINT_DISMISSED) === '1';
    } catch {
      return true;
    }
  });
  if (dismissed || (state !== 'prompt' && state !== 'ios')) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(HINT_DISMISSED, '1');
    } catch {
      /* private mode: just hide for now */
    }
    setDismissed(true);
  };
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border border-cream-300 bg-white p-4 text-sm ${className ?? ''}`}
      data-testid="install-hint"
    >
      <Smartphone className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-medium">Add MealMate to your home screen</p>
        {state === 'prompt' ? (
          <Button size="sm" onClick={() => void promptInstall().then(dismiss)}>
            <Download className="size-4" aria-hidden />
            Install
          </Button>
        ) : (
          <IosSteps />
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        className="rounded-lg p-1 text-ink-subtle hover:text-ink"
        aria-label="Dismiss install suggestion"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
