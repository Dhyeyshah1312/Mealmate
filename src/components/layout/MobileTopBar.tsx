import { Link } from 'react-router';
import { Settings } from 'lucide-react';
import { BRAND, SECTIONS } from '@/app/navigation';
import { useCurrentHousehold } from '@/features/household/household-context';

export function MobileTopBar() {
  const BrandIcon = BRAND.icon;
  const { household } = useCurrentHousehold();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2.5 border-b border-cream-200 bg-cream-100/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
      <div className="grid size-8 place-items-center rounded-lg bg-sage-600 text-white">
        <BrandIcon className="size-4" aria-hidden />
      </div>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-semibold tracking-tight">{BRAND.name}</p>
        <p className="truncate text-xs text-ink-muted">{household.name}</p>
      </div>
      <Link
        to={SECTIONS.settings.path}
        className="grid size-10 place-items-center rounded-full text-ink-muted hover:bg-cream-200"
        aria-label={SECTIONS.settings.label}
      >
        <Settings className="size-5" aria-hidden />
      </Link>
    </header>
  );
}
