import type { ReactNode } from 'react';
import { CircleAlert, Info } from 'lucide-react';
import { cn } from '@/lib/cn';

export function Alert({
  tone = 'error',
  title,
  children,
  className,
}: {
  tone?: 'error' | 'info';
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = tone === 'error' ? CircleAlert : Info;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-2xl p-3.5 text-sm',
        tone === 'error' ? 'bg-danger-50 text-danger-700' : 'bg-info-50 text-info-700',
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {title && <p className="font-medium">{title}</p>}
        {children}
      </div>
    </div>
  );
}
