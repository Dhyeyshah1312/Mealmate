import { Link } from 'react-router';
import { Activity, ClipboardCheck, ShoppingBag } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui';
import { OUTCOME_INFO } from '@/domain/history';
import { SLOT_LABEL } from '@/domain/meals';
import { useHistory } from '@/features/history/hooks';
import { useShopping } from '@/features/shopping/hooks';
import { useStock, useStockIndex } from '@/features/stock/hooks';
import { addDays, formatShortDate, type IsoDate } from '@/lib/dates';

interface Event {
  at: string;
  kind: 'cooked' | 'bought';
  title: string;
  detail: string;
}

function relative(at: string): string {
  const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** What the household recorded recently: cooking confirmations and groceries bought (real data). */
export function ActivityCard({ today }: { today: IsoDate }) {
  const history = useHistory(addDays(today, -7), today);
  const shopping = useShopping();
  const stock = useStock();
  const stockIndex = useStockIndex(stock.data);

  const events: Event[] = [
    ...(history.data ?? []).map((e) => ({
      at: e.recorded_at,
      kind: 'cooked' as const,
      title: `${SLOT_LABEL[e.slot]} · ${formatShortDate(e.date)} — ${OUTCOME_INFO[e.status].label}`,
      detail: e.items.map((i) => i.name).join(', '),
    })),
    ...(shopping.data?.lines ?? [])
      .filter((l) => l.status === 'purchased' && l.purchasedAt)
      .map((l) => ({
        at: l.purchasedAt!,
        kind: 'bought' as const,
        title: `Bought ${
          l.inventoryItemId
            ? (stockIndex.item.get(l.inventoryItemId)?.name ?? 'an item')
            : (l.customName ?? 'an item')
        }`,
        detail: 'From the shopping list',
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  const loading = history.isPending || shopping.isPending;

  return (
    <Card>
      <CardHeader
        eyebrow="Household"
        icon={<Activity className="size-5" aria-hidden />}
        title="Recent activity"
        action={
          <Link to="/history" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
            History
          </Link>
        }
      />
      <CardBody>
        {loading ? (
          <div className="space-y-3" aria-hidden>
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
        ) : events.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Nothing recorded this week yet. Confirmed meals and groceries bought will appear here.
          </p>
        ) : (
          <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[1.1rem] before:w-px before:bg-cream-300">
            {events.map((event, i) => {
              const Icon = event.kind === 'cooked' ? ClipboardCheck : ShoppingBag;
              return (
                <li key={`${event.at}-${i}`} className="relative flex gap-3">
                  <span
                    className={
                      event.kind === 'cooked'
                        ? 'relative grid size-9 shrink-0 place-items-center rounded-full bg-lime-300 text-ink-950'
                        : 'relative grid size-9 shrink-0 place-items-center rounded-full bg-peach-200 text-peach-700'
                    }
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="text-sm font-semibold text-ink">{event.title}</p>
                    <p className="truncate text-xs text-ink-muted">
                      {event.detail ? `${event.detail} · ` : ''}
                      {relative(event.at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
