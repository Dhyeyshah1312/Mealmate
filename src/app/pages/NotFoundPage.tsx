import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { FoodImage } from '@/components/media/FoodImage';
import { buttonBase, buttonSizes, buttonVariants } from '@/components/ui';
import { heroImage } from '@/lib/media/resolve';
import { cn } from '@/lib/cn';

export default function NotFoundPage() {
  return (
    <section className="relative isolate overflow-hidden rounded-[2rem] bg-ink-900 text-cream-50 shadow-[var(--shadow-lift)]">
      <FoodImage
        mediaKey={heroImage('hero-spices')}
        label="Not found"
        sizes="(min-width: 1024px) 70vw, 100vw"
        className="absolute inset-0 -z-10 opacity-60"
      />
      <div className="scrim-l absolute inset-0 -z-10" aria-hidden />
      <div className="flex min-h-[22rem] flex-col justify-center p-8 sm:p-12">
        <p className="font-display text-7xl font-extrabold text-lime-300 sm:text-8xl">404</p>
        <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Page not found</h2>
        <p className="mt-2 max-w-sm text-cream-100/85">
          That page doesn&rsquo;t exist. It may have moved, or the link was mistyped.
        </p>
        <Link
          to="/"
          className={cn(buttonBase, buttonSizes.md, buttonVariants.accent, 'mt-6 self-start')}
        >
          <ArrowLeft className="size-4" aria-hidden /> Go to Dashboard
        </Link>
      </div>
    </section>
  );
}
