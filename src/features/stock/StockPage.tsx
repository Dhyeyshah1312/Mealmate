import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ReactNode } from 'react';
import { Minus, Plus, Search, SearchX, ShoppingCart, SlidersHorizontal } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, Badge, Button, Card, EmptyState, Spinner, TextInput } from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import {
  countStatuses,
  expiryText,
  itemStatus,
  STOCK_STATUS_INFO,
  type ItemStatus,
} from '@/domain/stock/status';
import { formatAmount } from '@/domain/stock/units';
import { cn } from '@/lib/cn';
import { toUserMessage } from '@/lib/errors';
import type { StockData, StockItem, StockOperation } from './api';
import {
  useCanManageStock,
  useExpiryWarningDays,
  useHouseholdToday,
  useStock,
  useStockIndex,
} from './hooks';
import { ItemDetailSheet } from './ItemDetailSheet';
import { StockOverview, type StockFilter as Filter } from './StockOverview';
import { ItemFormSheet, type ItemFormTarget } from './ItemFormSheet';
import { StockActionSheet, type StockActionTarget } from './StockActionSheet';

export default function StockPage() {
  const stock = useStock();
  const canManage = useCanManageStock();
  const section = SECTIONS.stock;
  return (
    <>
      <PageHeader
        title={section.label}
        description={section.description}
        actions={
          <Link
            to="/shopping"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-cream-300 bg-white px-4 text-sm font-medium hover:bg-cream-50"
          >
            <ShoppingCart className="size-4" aria-hidden />
            Shopping list
          </Link>
        }
      />
      {stock.isPending ? (
        <Spinner label="Loading kitchen stock" />
      ) : stock.error ? (
        <Alert title="Couldn't load kitchen stock">{toUserMessage(stock.error)}</Alert>
      ) : (
        <StockView data={stock.data} canManage={canManage} />
      )}
    </>
  );
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...(['low', 'out', 'expiring', 'expired', 'not_counted', 'in_stock'] as const).map((s) => ({
    value: s,
    label: STOCK_STATUS_INFO[s].label,
  })),
  { value: 'archived', label: 'Archived' },
];

function StockView({ data, canManage }: { data: StockData; canManage: boolean }) {
  const today = useHouseholdToday();
  const warningDays = useExpiryWarningDays();
  const index = useStockIndex(data);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [action, setAction] = useState<StockActionTarget | null>(null);
  const [form, setForm] = useState<ItemFormTarget | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const active = useMemo(() => data.items.filter((i) => !i.isArchived), [data.items]);
  const counts = useMemo(
    () => countStatuses(active, today, warningDays),
    [active, today, warningDays],
  );

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = data.items
      .filter((i) => (filter === 'archived' ? i.isArchived : !i.isArchived))
      .map((item) => ({ item, status: itemStatus(item, today, warningDays) }))
      .filter(({ item, status }) => {
        if (q && !item.name.toLowerCase().includes(q)) return false;
        if (filter === 'all' || filter === 'archived') return true;
        return status.flags.includes(filter);
      });
    return data.categories
      .map((category) => ({
        category,
        rows: rows.filter((r) => r.item.categoryId === category.id),
      }))
      .filter((s) => s.rows.length > 0);
  }, [data, query, filter, today, warningDays]);

  const openAction = (item: StockItem, type: StockOperation) => {
    setDetailId(null);
    setAction({ item, type });
  };

  return (
    <div className="space-y-5">
      <StockOverview counts={counts} filter={filter} onFilter={setFilter} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden
          />
          <TextInput
            type="search"
            aria-label="Search stock"
            placeholder="Search items"
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {canManage && (
          <Button
            onClick={() => setForm({ item: null })}
            icon={<Plus className="size-4" aria-hidden />}
          >
            New item
          </Button>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={cn(
              'h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
              filter === f.value
                ? 'border-sage-500 bg-sage-50 text-sage-700'
                : 'border-cream-300 bg-white text-ink-muted hover:text-ink',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {!canManage && (
        <Alert tone="info">
          You can view stock. An admin has turned off stock changes for members (Settings).
        </Alert>
      )}

      {sections.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-6" aria-hidden />}
          title="No items match"
          description="Try a different search or status."
        />
      ) : (
        sections.map(({ category, rows }) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`}>
            <div className="mb-2 flex items-baseline gap-2">
              <h2 id={`cat-${category.id}`} className="text-base font-semibold">
                {category.name}
              </h2>
              <span className="text-sm text-ink-subtle">{rows.length}</span>
            </div>
            <Card>
              <ul className="divide-y divide-cream-200">
                {rows.map(({ item, status }) => (
                  <StockRow
                    key={item.id}
                    item={item}
                    status={status}
                    unitName={index.unitOf(item)}
                    canManage={canManage}
                    onOpen={() => setDetailId(item.id)}
                    onAction={(type) => openAction(item, type)}
                  />
                ))}
              </ul>
            </Card>
          </section>
        ))
      )}

      <StockActionSheet target={action} data={data} onClose={() => setAction(null)} />
      <ItemFormSheet
        target={form}
        data={data}
        onClose={() => setForm(null)}
        onSaved={(id) => setDetailId(id)}
      />
      <ItemDetailSheet
        itemId={detailId}
        data={data}
        canManage={canManage}
        onClose={() => setDetailId(null)}
        onAction={openAction}
        onEdit={(item) => {
          setDetailId(null);
          setForm({ item });
        }}
      />
    </div>
  );
}

function StockRow({
  item,
  status,
  unitName,
  canManage,
  onOpen,
  onAction,
}: {
  item: StockItem;
  status: ItemStatus;
  unitName: Parameters<typeof formatAmount>[1] | undefined;
  canManage: boolean;
  onOpen: () => void;
  onAction: (type: StockOperation) => void;
}) {
  const info = STOCK_STATUS_INFO[status.primary];
  const extra = status.flags.filter((f) => f !== status.primary && f !== 'in_stock');
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" data-testid="stock-row">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">{item.name}</span>
          <Badge tone={info.tone}>{info.label}</Badge>
          {extra.map((f) => (
            <Badge key={f} tone={STOCK_STATUS_INFO[f].tone}>
              {STOCK_STATUS_INFO[f].label}
            </Badge>
          ))}
        </span>
        <span className="mt-0.5 block text-sm text-ink-muted">
          {item.quantity === null || !unitName ? (
            'Not counted'
          ) : (
            <span className="font-medium text-ink">{formatAmount(item.quantity, unitName)}</span>
          )}
          {item.minThreshold !== null && unitName && (
            <> · low at {formatAmount(item.minThreshold, unitName)}</>
          )}
          {status.daysLeft !== null && <> · {expiryText(status.daysLeft)}</>}
        </span>
      </button>
      {canManage && !item.isArchived && (
        <div className="flex gap-1">
          <IconAction label={`Add ${item.name}`} onClick={() => onAction('add')}>
            <Plus className="size-4" aria-hidden />
          </IconAction>
          <IconAction label={`Consume ${item.name}`} onClick={() => onAction('consume')}>
            <Minus className="size-4" aria-hidden />
          </IconAction>
          <IconAction label={`Adjust ${item.name}`} onClick={() => onAction('adjust')}>
            <SlidersHorizontal className="size-4" aria-hidden />
          </IconAction>
        </div>
      )}
    </li>
  );
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label.split(' ')[0]}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-xl border border-cream-300 bg-white text-ink-muted hover:bg-cream-100 hover:text-ink"
    >
      {children}
    </button>
  );
}
