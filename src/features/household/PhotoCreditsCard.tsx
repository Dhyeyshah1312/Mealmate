import { Camera } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui';
import { MEDIA, type MediaEntry } from '@/lib/media/manifest';

/** Attribution for the food photography (Wikimedia Commons; CC BY / CC BY-SA require it). */
export function PhotoCreditsCard() {
  const entries = Object.entries(MEDIA) as [string, MediaEntry][];
  if (entries.length === 0) return null;
  return (
    <Card>
      <CardHeader
        icon={<Camera className="size-5" aria-hidden />}
        title="Photo credits"
        subtitle="Sources and licences of the food photography."
      />
      <CardBody>
        <details className="group">
          <summary className="cursor-pointer text-sm font-semibold text-brand-700 hover:text-brand-800">
            Show all {entries.length} credits
          </summary>
          <ul className="mt-3 grid gap-x-6 gap-y-2 text-xs text-ink-muted sm:grid-cols-2">
            {entries.map(([key, entry]) => (
              <li key={key} className="min-w-0">
                {entry.credit.sourceUrl ? (
                  <a
                    href={entry.credit.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-semibold text-ink underline-offset-2 hover:underline"
                  >
                    {entry.alt}
                  </a>
                ) : (
                  <span className="font-semibold text-ink">{entry.alt}</span>
                )}
                <span className="block truncate">
                  {entry.credit.author} ·{' '}
                  {entry.credit.licenseUrl ? (
                    <a
                      href={entry.credit.licenseUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline-offset-2 hover:underline"
                    >
                      {entry.credit.license}
                    </a>
                  ) : (
                    entry.credit.license
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </CardBody>
    </Card>
  );
}
