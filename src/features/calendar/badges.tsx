import { BadgeCheck, CircleAlert, Hourglass } from 'lucide-react';
import { Badge } from '@/components/ui';
import { HOLIDAY_TYPE_INFO, type HolidayType } from '@/domain/calendar/holidays';
import {
  parvaName,
  STATUS_LABEL,
  type DisplayParva,
  type JainStatus,
} from '@/domain/calendar/provider';

/** Verified / Provisional / Provisional · Needs review — always shown next to a Jain date. */
export function StatusBadge({ status }: { status: JainStatus }) {
  if (status === 'verified') {
    return (
      <Badge tone="sage">
        <BadgeCheck className="size-3.5" aria-hidden /> {STATUS_LABEL.verified}
      </Badge>
    );
  }
  if (status === 'needs_review') {
    return (
      <Badge tone="danger">
        <CircleAlert className="size-3.5" aria-hidden /> {STATUS_LABEL.needs_review}
      </Badge>
    );
  }
  return (
    <Badge tone="amber">
      <Hourglass className="size-3.5" aria-hidden /> {STATUS_LABEL.provisional}
    </Badge>
  );
}

/** e.g. "Vad Atham · Provisional" — the highlight for a parva day. */
export function ParvaBadge({ parva }: { parva: DisplayParva }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone="saffron" className="font-semibold">
        {parvaName(parva)}
      </Badge>
      <StatusBadge status={parva.status} />
    </span>
  );
}

/** Type of a holiday list. Unverified entries never get the public-holiday colour. */
export function HolidayTypeBadge({
  type,
  verified = true,
}: {
  type: HolidayType;
  verified?: boolean;
}) {
  const info = HOLIDAY_TYPE_INFO[type];
  return <Badge tone={info.strong && verified ? 'terracotta' : 'neutral'}>{info.short}</Badge>;
}

export function UnverifiedBadge() {
  return (
    <Badge tone="danger">
      <CircleAlert className="size-3.5" aria-hidden /> Unverified
    </Badge>
  );
}
