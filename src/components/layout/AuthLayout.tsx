import type { ReactNode } from 'react';
import { CalendarDays, ShoppingBasket, UtensilsCrossed } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { heroImage, type HeroKey } from '@/lib/media/resolve';
import { BrandMark } from './BrandMark';

const FEATURES = [
  { icon: UtensilsCrossed, text: 'Plan lunch and dinner for the whole week' },
  { icon: CalendarDays, text: 'Jain tithis, parva days and festivals at a glance' },
  { icon: ShoppingBasket, text: 'Kitchen stock and a shared shopping list' },
];

/**
 * Split-screen layout for signed-out and setup screens: immersive food photography with an
 * editorial headline beside the form. On phones the photo becomes a band above the form.
 */
export function AuthLayout({
  children,
  photo = 'hero-thali',
}: {
  children: ReactNode;
  photo?: HeroKey;
}) {
  return (
    <div className="min-h-dvh bg-cream-100 lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative isolate overflow-hidden bg-ink-900 text-cream-50 lg:sticky lg:top-0 lg:h-dvh">
        <FoodImage
          mediaKey={heroImage(photo)}
          label="MealMate"
          priority
          kenBurns
          sizes="(min-width: 1024px) 52vw, 100vw"
          className="absolute inset-0 -z-10"
        />
        <div className="scrim-b absolute inset-0 -z-10 lg:hidden" aria-hidden />
        <div
          className="absolute inset-0 -z-10 hidden bg-gradient-to-t from-ink-950/95 via-ink-950/45 to-ink-950/20 lg:block"
          aria-hidden
        />
        <div className="flex h-60 flex-col justify-between p-6 sm:h-72 sm:p-8 lg:h-full lg:p-12">
          <BrandMark tone="dark" />
          <div className="max-w-lg">
            <p className="text-[2rem] leading-[1] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Food you&rsquo;ll <span className="editorial font-normal text-peach-300">crave</span>,
              <br className="hidden sm:block" /> planned together.
            </p>
            <ul className="mt-8 hidden space-y-3 lg:block">
              {FEATURES.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-[15px] text-cream-100/90">
                  <span className="glass grid size-9 place-items-center rounded-full">
                    <Icon className="size-4 text-lime-300" aria-hidden />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>
      <main className="relative -mt-8 flex justify-center rounded-t-[2rem] bg-cream-100 px-4 pt-8 pb-12 sm:px-6 lg:mt-0 lg:items-center lg:rounded-none lg:px-12 lg:py-12">
        <div className="page-enter w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
