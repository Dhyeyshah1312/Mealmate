import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';
import { BRAND, SECTIONS, SIDEBAR_GROUPS, type NavSection } from '@/app/navigation';
import { HouseholdSwitcher } from '@/features/household/HouseholdSwitcher';
import { useCurrentHousehold } from '@/features/household/household-context';

function SidebarLink({ section }: { section: NavSection }) {
  const Icon = section.icon;
  return (
    <NavLink
      to={section.path}
      end={section.path === '/'}
      className={({ isActive }) =>
        cn(
          'flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
          isActive
            ? 'bg-sage-100 text-sage-800'
            : 'text-ink-muted hover:bg-cream-200/70 hover:text-ink',
        )
      }
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      {section.label}
    </NavLink>
  );
}

export function Sidebar() {
  const BrandIcon = BRAND.icon;
  const { household, memberships } = useCurrentHousehold();
  return (
    <aside
      data-testid="sidebar"
      className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-cream-200 bg-cream-50 lg:flex"
    >
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="grid size-9 place-items-center rounded-xl bg-sage-600 text-white">
          <BrandIcon className="size-5" aria-hidden />
        </div>
        <span className="text-lg font-semibold tracking-tight">{BRAND.name}</span>
      </div>
      <div className="px-5 pb-3" data-testid="current-household">
        {memberships.length > 1 ? (
          <HouseholdSwitcher compact />
        ) : (
          <p className="truncate text-sm text-ink-muted">{household.name}</p>
        )}
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <p className="px-3 pb-1.5 text-xs font-semibold tracking-wide text-ink-subtle uppercase">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((id) => (
                <SidebarLink key={id} section={SECTIONS[id]} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-cream-200 px-3 py-3">
        <SidebarLink section={SECTIONS.settings} />
      </div>
    </aside>
  );
}
