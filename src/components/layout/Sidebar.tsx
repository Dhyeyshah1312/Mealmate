import { NavLink } from 'react-router';
import { m } from 'motion/react';
import { cn } from '@/lib/cn';
import { SPRING } from '@/lib/motion/spring';
import { SECTIONS, SIDEBAR_GROUPS, type NavSection } from '@/app/navigation';
import { HouseholdSwitcher } from '@/features/household/HouseholdSwitcher';
import { useCurrentHousehold } from '@/features/household/household-context';
import { BrandMark } from './BrandMark';

function SidebarLink({ section }: { section: NavSection }) {
  const Icon = section.icon;
  return (
    <NavLink
      to={section.path}
      end={section.path === '/'}
      className={({ isActive }) =>
        cn(
          'group relative flex h-11 items-center gap-3 rounded-2xl px-3.5 text-[14px] font-semibold transition-colors duration-200',
          isActive ? 'text-ink-950' : 'text-ink-300 hover:bg-white/[0.06] hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <m.span
              layoutId="sidebar-active"
              className="absolute inset-0 rounded-2xl bg-lime-300 shadow-[var(--shadow-glow-lime)]"
              transition={SPRING.snappy}
              aria-hidden
            />
          )}
          <Icon
            className="relative size-[18px] shrink-0 transition-transform duration-300 group-hover:scale-110"
            aria-hidden
          />
          <span className="relative">{section.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function Sidebar() {
  const { household, memberships } = useCurrentHousehold();
  return (
    <aside
      data-testid="sidebar"
      className="surface-ink fixed inset-y-3 left-3 hidden w-[17rem] flex-col overflow-hidden rounded-[1.75rem] lg:flex"
    >
      <div className="flex h-20 items-center px-6">
        <BrandMark tone="dark" />
      </div>
      <div
        className="mx-4 mb-3 rounded-2xl bg-white/[0.05] px-3.5 py-3 ring-1 ring-white/10"
        data-testid="current-household"
      >
        <p className="text-[10px] font-semibold tracking-[0.16em] text-ink-300 uppercase">
          Household
        </p>
        {memberships.length > 1 ? (
          <div className="mt-1 [&_select]:bg-ink-800 [&_select]:text-cream-50 [&_select]:ring-white/10">
            <HouseholdSwitcher compact />
          </div>
        ) : (
          <p className="mt-0.5 truncate text-sm font-semibold text-cream-50">{household.name}</p>
        )}
      </div>
      <nav aria-label="Main" className="no-scrollbar flex-1 overflow-y-auto px-3 py-2">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <p className="px-3.5 pb-2 text-[10px] font-semibold tracking-[0.18em] text-ink-300/80 uppercase">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((id) => (
                <SidebarLink key={id} section={SECTIONS[id]} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 px-3 py-3">
        <SidebarLink section={SECTIONS.settings} />
      </div>
    </aside>
  );
}
