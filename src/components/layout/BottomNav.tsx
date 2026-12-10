import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { Ellipsis } from 'lucide-react';
import { cn } from '@/lib/cn';
import { MOBILE_MORE, MOBILE_PRIMARY, SECTIONS, sectionForPath } from '@/app/navigation';
import { Sheet } from '@/components/ui';

const itemClass = (active: boolean) =>
  cn(
    'flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[11px] font-medium transition-colors',
    active ? 'text-sage-700' : 'text-ink-subtle hover:text-ink',
  );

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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-cream-200 bg-cream-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto flex max-w-lg">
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
                    <span
                      className={cn(
                        'grid h-7 w-12 place-items-center rounded-full transition-colors',
                        isActive && 'bg-sage-100',
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    {section.shortLabel}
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
            <span
              className={cn(
                'grid h-7 w-12 place-items-center rounded-full',
                moreActive && 'bg-sage-100',
              )}
            >
              <Ellipsis className="size-5" aria-hidden />
            </span>
            More
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="grid grid-cols-1 gap-1 pb-2">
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
                    'flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors',
                    active ? 'bg-sage-100' : 'hover:bg-cream-200/70',
                  )}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-sage-600 shadow-sm">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{section.label}</span>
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
