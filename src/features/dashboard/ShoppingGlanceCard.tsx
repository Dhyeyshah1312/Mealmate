import { Link } from 'react-router';
import { ArrowUpRight, ShoppingCart } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { Card, CardBody, CardHeader } from '@/components/ui';
import { useShopping } from '@/features/shopping/hooks';
import { useStock, useStockIndex } from '@/features/stock/hooks';
import { stockImage } from '@/lib/media/resolve';

/** Pending groceries at a glance, with product photos. Read-only; the list lives on /shopping. */
export function ShoppingGlanceCard() {
  const shopping = useShopping();
  const stock = useStock();
  const index = useStockIndex(stock.data);
  const pending = (shopping.data?.lines ?? []).filter((l) => l.status === 'pending');
  const categoryName = (id: string) =>
    stock.data?.categories?.find((c: { id: string; name: string }) => c.id === id)?.name;

  return (
    <Card tone="ink">
      <CardHeader
        eyebrow="Groceries"
        icon={<ShoppingCart className="size-5" aria-hidden />}
        title={
          shopping.isPending
            ? 'Shopping list'
            : `${pending.length} ${pending.length === 1 ? 'item' : 'items'} to buy`
        }
        action={
          <Link
            to="/shopping"
            aria-label="Open shopping list"
            className="grid size-10 place-items-center rounded-full bg-lime-300 text-ink-950 transition-transform hover:rotate-45"
          >
            <ArrowUpRight className="size-5" aria-hidden />
          </Link>
        }
      />
      <CardBody>
        {pending.length === 0 ? (
          <p className="text-sm text-ink-300">
            {shopping.isPending
              ? 'Loading…'
              : 'Nothing pending. Add items from Kitchen Stock or the list.'}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {pending.slice(0, 8).map((line) => {
              const item = line.inventoryItemId ? index.item.get(line.inventoryItemId) : undefined;
              const name = item?.name ?? line.customName ?? 'Item';
              return (
                <li
                  key={line.id}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white/[0.07] py-1 pr-3.5 pl-1 text-sm font-semibold text-cream-50 ring-1 ring-white/10"
                >
                  <FoodImage
                    mediaKey={stockImage({
                      name,
                      categoryName: item ? categoryName(item.categoryId) : null,
                    })}
                    label={name}
                    sizes="32px"
                    className="size-8 rounded-full text-[8px]"
                  />
                  {name}
                </li>
              );
            })}
            {pending.length > 8 && (
              <li className="inline-flex h-10 items-center rounded-full px-3 text-sm font-semibold text-lime-300">
                +{pending.length - 8} more
              </li>
            )}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
