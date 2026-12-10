import { isRouteErrorResponse, useRouteError } from 'react-router';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button, Card, EmptyState } from '@/components/ui';
import { isChunkLoadError } from '@/lib/pwa';

function describe(error: unknown): { title: string; description: string; detail?: string } {
  if (isChunkLoadError(error)) {
    return {
      title: 'MealMate has been updated',
      description: 'Reload to get the latest version. Nothing you saved has been lost.',
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      title: "You're offline",
      description: 'This page has not been loaded on this device yet. Reconnect and try again.',
    };
  }
  const detail = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : undefined;
  return {
    title: 'Something went wrong',
    description: 'Reload the page to try again. Saved data is safe.',
    detail,
  };
}

export function ErrorPanel({ error }: { error: unknown }) {
  const { title, description, detail } = describe(error);
  return (
    <div className="mx-auto max-w-lg p-6" role="alert">
      <Card>
        <EmptyState
          icon={<TriangleAlert className="size-7" aria-hidden />}
          title={title}
          description={description}
          action={
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="size-4" aria-hidden />
              Reload
            </Button>
          }
        />
        {detail && (
          <details className="px-5 pb-5 text-xs text-ink-subtle">
            <summary className="cursor-pointer">Details</summary>
            <p className="mt-1 break-words">{detail}</p>
          </details>
        )}
      </Card>
    </div>
  );
}

export function RouteError() {
  return <ErrorPanel error={useRouteError()} />;
}
