import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="relative grid size-16 place-items-center">
        <div className="absolute inset-0 rotate-6 rounded-[1.35rem] bg-lime-300" aria-hidden />
        <div className="relative grid size-16 place-items-center rounded-[1.35rem] bg-ink-900 text-lime-300">
          {icon}
        </div>
      </div>
      <h3 className="mt-5 text-lg font-bold text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
