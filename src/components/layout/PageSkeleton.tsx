import { Skeleton } from '@/components/ui';

/** Shown while a section's code loads: the shape of a page, not a spinner. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-3 h-11 w-2/3 max-w-md" />
      <Skeleton className="mt-8 h-56 w-full rounded-[var(--radius-card)]" />
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-40 rounded-[var(--radius-card)]" />
        <Skeleton className="h-40 rounded-[var(--radius-card)]" />
        <Skeleton className="hidden h-40 rounded-[var(--radius-card)] lg:block" />
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
