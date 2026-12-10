import { Construction } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge, Card, EmptyState } from '@/components/ui';
import { SECTIONS, type SectionId } from '@/app/navigation';

/** Honest placeholder for sections whose functionality arrives in a later milestone. */
export function SectionPlaceholder({ id }: { id: SectionId }) {
  const section = SECTIONS[id];
  const Icon = section.icon;
  return (
    <>
      <PageHeader title={section.label} description={section.description} />
      <Card>
        <EmptyState
          icon={<Icon className="size-7" aria-hidden />}
          title="Not built yet"
          description={
            <>
              This section is scheduled for milestone <strong>{section.milestone}</strong>.
            </>
          }
          action={
            <Badge tone="amber">
              <Construction className="size-3.5" aria-hidden /> In development
            </Badge>
          }
        />
      </Card>
    </>
  );
}
