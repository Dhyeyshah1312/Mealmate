import { Link } from 'react-router';
import { Settings } from 'lucide-react';
import { SECTIONS } from '@/app/navigation';
import { useCurrentHousehold } from '@/features/household/household-context';
import { BrandMark } from './BrandMark';

export function MobileTopBar() {
  const { household } = useCurrentHousehold();
  return (
    <header className="glass-light sticky top-0 z-30 flex h-16 items-center gap-3 border-x-0 border-t-0 border-b-cream-300/60 px-4 pt-[env(safe-area-inset-top)] lg:hidden">
      <BrandMark compact />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-display text-[17px] font-extrabold tracking-tight">
          Meal<span className="editorial font-normal text-brand-600">Mate</span>
        </p>
        <p className="truncate text-xs font-medium text-ink-muted">{household.name}</p>
      </div>
      <Link
        to={SECTIONS.settings.path}
        className="grid size-11 place-items-center rounded-full bg-white text-ink shadow-[var(--shadow-card)] ring-1 ring-cream-300/70 transition-transform active:scale-95"
        aria-label={SECTIONS.settings.label}
      >
        <Settings className="size-5" aria-hidden />
      </Link>
    </header>
  );
}
