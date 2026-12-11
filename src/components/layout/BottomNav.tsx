import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { Ellipsis } from 'lucide-react';
import { m } from 'motion/react';
import { cn } from '@/lib/cn';
import { SPRING } from '@/lib/motion/spring';
import { MOBILE_MORE, MOBILE_PRIMARY, SECTIONS, sectionForPath } from '@/app/navigation';
import { Sheet } from '@/components/ui';

const itemClass = (active: boolean) =>
  cn(
    'relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10.5px] font-semibold tracking-wide transition-colors duration-200',
    active ? 'text-ink-950' : 'text-ink-300 hover:text-white',
  );

function ActivePill() {
  return (
    <m.span
      layoutId="bottom-nav-active"
      className="absolute inset-0 rounded-full bg-lime-300"
      transition={SPRING.snappy}
      aria-hidden
    />
  );
}

/** Floating dock on phones and tablets: four destinations plus "More". */
export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const current = sectionForPath(location.pathname);
  const moreActive = !!current && MOBILE_MORE.includes(current.id);

  return (
    <>
      <nav
        aria-label="Main"
        data-testid="bottom-nav"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 lg:hidden"
      >
        <div className="surface-ink mx-auto flex max-w-md gap-1 rounded-full p-1.5 shadow-[var(--shadow-raised)] ring-1 ring-white/10">
          {MOBILE_PRIMARY.map((id) => {
            const section = SECTIONS[id];
            const Icon = section.icon;
            return (
              <NavLink
                key={id}
                to={section.path}
                end={section.path === '/'}
                className={({ isActive }) => itemClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    {isActive && <ActivePill />}
                    <Icon className="relative size-5" aria-hidden />
                    <span className="relative">{section.shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}
          <button
            type="button"
            className={itemClass(moreActive)}
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            {moreActive && <ActivePill />}
            <Ellipsis className="relative size-5" aria-hidden />
            <span className="relative">More</span>
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="stagger grid grid-cols-1 gap-2 pb-2 sm:grid-cols-2">
          {MOBILE_MORE.map((id) => {
            const section = SECTIONS[id];
            const Icon = section.icon;
            const active = current?.id === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    navigate(section.path);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-3xl p-3 text-left ring-1 transition-all duration-200 active:scale-[0.98]',
                    active
                      ? 'bg-lime-300 ring-lime-400'
                      : 'bg-white ring-cream-300/70 hover:ring-ink-200',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-11 shrink-0 place-items-center rounded-2xl',
                      active ? 'bg-ink-900 text-lime-300' : 'bg-cream-100 text-ink',
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span data-nav-label className="block text-sm font-bold text-ink">
                      {section.label}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {section.description}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}
