import { useState, type ReactNode } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { Alert, Button } from '@/components/ui';

/**
 * A secret link shown exactly once, right after it is created. The database keeps only a hash,
 * so it cannot be shown again; closing this means creating a new link.
 */
export function OneTimeLink({
  url,
  title,
  children,
  onDone,
}: {
  url: string;
  title: string;
  children?: ReactNode;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="space-y-3 rounded-xl border border-brand-200 bg-brand-50 p-3"
      role="region"
      aria-label={title}
    >
      <p className="text-sm font-medium text-brand-800">{title}</p>
      <input
        readOnly
        value={url}
        aria-label="Link"
        onFocus={(e) => e.currentTarget.select()}
        className="h-11 w-full rounded-lg border border-cream-300 bg-white px-3 font-mono text-xs text-ink"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => void copy()}
          icon={
            copied ? (
              <Check className="size-4" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )
          }
        >
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        {canShare && (
          <Button
            size="sm"
            variant="secondary"
            icon={<Share2 className="size-4" aria-hidden />}
            onClick={() => void navigator.share({ url }).catch(() => undefined)}
          >
            Share
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
      <Alert tone="info">
        This link is shown only once. Send it privately (for example on WhatsApp). {children}
      </Alert>
    </div>
  );
}

/** Two-step button for destructive actions: first tap asks, second tap does it. */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  busy,
  disabled,
  icon,
  ariaLabel,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  ariaLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button
        size="sm"
        variant="ghost"
        icon={icon}
        disabled={disabled}
        loading={busy}
        aria-label={ariaLabel}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
    );
  }
  return (
    <span className="inline-flex gap-1">
      <Button
        size="sm"
        variant="danger"
        loading={busy}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </span>
  );
}
