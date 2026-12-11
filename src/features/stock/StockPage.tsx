import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ReactNode } from 'react';
import {
  CalendarClock,
  Minus,
  Plus,
  Search,
  SearchX,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { FoodImage } from '@/components/media/FoodImage';
import {
  Alert,
  Button,
  buttonBase,
  buttonSizes,
  buttonVariants,
  EmptyState,
  Skeleton,
  TextInput,
} from '@/components/ui';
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
import { heroImage, stockCategoryImage } from '@/lib/media/resolve';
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
import { LevelMeter, StatusBadge, StockThumb } from './visual';

export default function StockPage() {
  const stock = useStock();
  const canManage = useCanManageStock();
  const section = SECTIONS.stock;
  return (
    <>
      <PageHeader
        title={section.label}
        eyebrow="Kitchen · Pantry & fridge"
        description={section.description}
        media={heroImage('hero-spices')}
        actions={
          <Link to="/shopping" className={cn(buttonBase, buttonVariants.glass, buttonSizes.md)}>
            <ShoppingCart className="size-4" aria-hidden />
            Shopping list
          </Link>
        }
      />
      {stock.isPending ? (
        <StockSkeleton />
      ) : stock.error ? (
        <Alert title="Couldn't load kitchen stock">{toUserMessage(stock.error)}</Alert>
      ) : (
        <StockView data={stock.data} canManage={canManage} />
      )}
    </>
  );
}

function StockSkeleton() {
  return (
    <div role="status" aria-label="Loading kitchen stock" className="space-y-5">
      <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-12 w-full rounded-full" />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-[var(--radius-card)]" />
        ))}
      </div>
      <span className="sr-only">Loading kitchen stock</span>
    </div>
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
    <div className="space-y-6">
      <StockOverview counts={counts} filter={filter} onFilter={setFilter} />

      {sections.length > 1 && (
        <nav aria-label="Jump to category" className="-mx-4 sm:mx-0">
          <ul className="no-scrollbar flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 sm:px-0">
            {sections.map(({ category, rows }) => (
              <li key={category.id} className="shrink-0 snap-start">
                <a
                  href={`#section-${category.id}`}
                  className="group relative flex h-20 w-40 items-end overflow-hidden rounded-[var(--radius-tile)] bg-ink-900 p-3 text-cream-50 shadow-[var(--shadow-card)] sm:w-44"
                >
                  <FoodImage
                    mediaKey={stockCategoryImage(category.name)}
                    label={category.name}
                    sizes="176px"
                    zoom
                    className="absolute inset-0"
                  />
                  <span className="scrim-b absolute inset-0" aria-hidden />
                  <span className="relative min-w-0 leading-tight">
                    <span className="line-clamp-2 text-[13px] font-bold">{category.name}</span>
                    <span className="text-[11px] text-cream-100/80">
                      {rows.length} {rows.length === 1 ? 'item' : 'items'}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-subtle"
              aria-hidden
            />
            <TextInput
              type="search"
              aria-label="Search stock"
              placeholder="Search items"
              className="rounded-full pl-11"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {canManage && (
            <Button
              onClick={() => setForm({ item: null })}
              icon={<Plus className="size-4" aria-hidden />}
              className="h-12"
            >
              New item
            </Button>
          )}
        </div>

        <div
          className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
          role="group"
          aria-label="Filter by status"
        >
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                'h-10 shrink-0 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-all duration-200 active:scale-95',
                filter === f.value
                  ? 'bg-ink-900 text-cream-50 shadow-[0_4px_12px_-4px_rgb(33_27_39/0.5)]'
                  : 'bg-white text-ink-muted ring-1 ring-cream-300 ring-inset hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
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
          <section
            key={category.id}
            id={`section-${category.id}`}
            aria-labelledby={`cat-${category.id}`}
            className="scroll-mt-24"
          >
            <div className="mb-3 flex items-baseline gap-2.5">
              <h2 id={`cat-${category.id}`} className="text-xl font-extrabold tracking-tight">
                {category.name}
              </h2>
              <span className="rounded-full bg-cream-200 px-2 py-0.5 text-xs font-semibold text-ink-muted tabular-nums">
                {rows.length}
              </span>
            </div>
            <ul className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {rows.map(({ item, status }) => (
                <StockRow
                  key={item.id}
                  item={item}
                  categoryName={category.name}
                  status={status}
                  unitName={index.unitOf(item)}
                  canManage={canManage}
                  onOpen={() => setDetailId(item.id)}
                  onAction={(type) => openAction(item, type)}
                />
              ))}
            </ul>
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
  categoryName,
  status,
  unitName,
  canManage,
  onOpen,
  onAction,
}: {
  item: StockItem;
  categoryName: string;
  status: ItemStatus;
  unitName: Parameters<typeof formatAmount>[1] | undefined;
  canManage: boolean;
  onOpen: () => void;
  onAction: (type: StockOperation) => void;
}) {
  const extra = status.flags.filter((f) => f !== status.primary && f !== 'in_stock');
  const urgent = ['out', 'expired'].includes(status.primary);
  return (
    <li
      className={cn(
        'group relative flex flex-col gap-3 rounded-[var(--radius-card)] bg-white p-3.5 shadow-[var(--shadow-card)] ring-1 transition-shadow duration-300 hover:shadow-[var(--shadow-lift)]',
        urgent ? 'ring-danger-500/30' : 'ring-ink-900/[0.04]',
        item.isArchived && 'opacity-70',
      )}
      data-testid="stock-row"
    >
      <div className="flex items-start gap-3">
        <StockThumb name={item.name} categoryName={categoryName} className="size-16" />
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 rounded-xl text-left after:absolute after:inset-0 after:rounded-[var(--radius-card)] after:content-['']"
        >
          <span className="block truncate text-[15px] font-bold text-ink">{item.name}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StatusBadge status={status.primary} />
            {extra.map((f) => (
              <StatusBadge key={f} status={f} />
            ))}
          </span>
        </button>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline gap-2 text-sm text-ink-muted">
          {item.quantity === null || !unitName ? (
            <p className="font-medium">Not counted</p>
          ) : (
            <p
              // Re-mounts when the quantity changes, so a new amount rises in.
              key={item.quantity}
              className="animate-rise text-lg leading-none font-extrabold text-ink tabular-nums"
            >
              {formatAmount(item.quantity, unitName)}
            </p>
          )}
          {item.minThreshold !== null && unitName && (
            <p className="text-xs">low at {formatAmount(item.minThreshold, unitName)}</p>
          )}
        </div>
        <LevelMeter
          quantity={item.quantity}
          minThreshold={item.minThreshold}
          level={status.level}
        />
        {status.daysLeft !== null && (
          <p
            className={cn(
              'inline-flex items-center gap-1.5 text-xs font-semibold',
              status.expiry === 'expired'
                ? 'text-danger-700'
                : status.expiry === 'expiring'
                  ? 'text-saffron-800'
                  : 'text-ink-muted',
            )}
          >
            <CalendarClock className="size-3.5" aria-hidden />
            {expiryText(status.daysLeft)}
          </p>
        )}
      </div>

      {canManage && !item.isArchived && (
        <div className="relative z-10 mt-auto flex gap-1.5 border-t border-cream-200 pt-3">
          <IconAction label={`Add ${item.name}`} onClick={() => onAction('add')} primary>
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
  primary = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  primary?: boolean;
}) {
  const verb = label.split(' ')[0];
  return (
    <button
      type="button"
      aria-label={label}
      title={verb}
      onClick={onClick}
      className={cn(
        'inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-all duration-200 active:scale-95',
        primary
          ? 'bg-lime-300 text-ink-950 hover:bg-lime-200'
          : 'bg-cream-100 text-ink-muted hover:bg-cream-200 hover:text-ink',
      )}
    >
      {children}
      <span aria-hidden>{verb}</span>
    </button>
  );
}
