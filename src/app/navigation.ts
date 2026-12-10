import {
  Archive,
  BookOpen,
  CalendarDays,
  ChefHat,
  History,
  LayoutDashboard,
  Settings,
  ShoppingCart,
  Sparkles,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';

export type SectionId =
  | 'dashboard'
  | 'calendar'
  | 'planner'
  | 'inventory'
  | 'stock'
  | 'shopping'
  | 'suggestions'
  | 'history'
  | 'settings';

export interface NavSection {
  id: SectionId;
  label: string;
  /** Shorter label for the mobile bottom bar. */
  shortLabel: string;
  path: string;
  icon: LucideIcon;
  /** One-line subtitle shown in the page header (clarifies e.g. dish catalogue vs kitchen stock). */
  description: string;
  /** Milestone in which the section's real functionality is delivered. */
  milestone: string;
}

export const SECTIONS: Record<SectionId, NavSection> = {
  dashboard: {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Today',
    path: '/',
    icon: LayoutDashboard,
    description: 'What are we eating today, and is anything important on the calendar?',
    milestone: 'M4–M9',
  },
  calendar: {
    id: 'calendar',
    label: 'Calendar',
    shortLabel: 'Calendar',
    path: '/calendar',
    icon: CalendarDays,
    description: 'Jain tithis, Pacham / Atham / Chovdas, and Indian public holidays.',
    milestone: 'M5',
  },
  planner: {
    id: 'planner',
    label: 'Menu Planner',
    shortLabel: 'Planner',
    path: '/planner',
    icon: UtensilsCrossed,
    description: 'Plan lunch and dinner for the week.',
    milestone: 'M4',
  },
  inventory: {
    id: 'inventory',
    label: 'Food Inventory',
    shortLabel: 'Dishes',
    path: '/inventory',
    icon: BookOpen,
    description: 'Dish catalogue: everything the household can cook.',
    milestone: 'M3',
  },
  stock: {
    id: 'stock',
    label: 'Kitchen Stock',
    shortLabel: 'Stock',
    path: '/stock',
    icon: Archive,
    description: 'Physical items in the kitchen, with quantities and expiry.',
    milestone: 'M7',
  },
  shopping: {
    id: 'shopping',
    label: 'Shopping List',
    shortLabel: 'Shopping',
    path: '/shopping',
    icon: ShoppingCart,
    description: 'Shared grocery list for the household.',
    milestone: 'M7',
  },
  suggestions: {
    id: 'suggestions',
    label: 'Smart Suggestions',
    shortLabel: 'Suggest',
    path: '/suggestions',
    icon: Sparkles,
    description: 'Rule-based meal ideas that avoid recent repeats.',
    milestone: 'M8',
  },
  history: {
    id: 'history',
    label: 'Meal History',
    shortLabel: 'History',
    path: '/history',
    icon: History,
    description: 'What was actually cooked, and cooking trends.',
    milestone: 'M8',
  },
  settings: {
    id: 'settings',
    label: 'Household & Settings',
    shortLabel: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Members, cook links, location, calendar and preferences.',
    milestone: 'M2/M6',
  },
};

/** Desktop sidebar: eight main sections in two groups. Settings is rendered separately. */
export const SIDEBAR_GROUPS: { label: string; items: SectionId[] }[] = [
  { label: 'Plan', items: ['dashboard', 'calendar', 'planner', 'suggestions', 'history'] },
  { label: 'Kitchen', items: ['inventory', 'stock', 'shopping'] },
];

/** The eight main sections, in the order specified by the product brief. */
export const MAIN_SECTIONS: SectionId[] = [
  'dashboard',
  'calendar',
  'planner',
  'inventory',
  'stock',
  'shopping',
  'suggestions',
  'history',
];

/** Mobile bottom bar: four direct destinations plus "More". */
export const MOBILE_PRIMARY: SectionId[] = ['dashboard', 'planner', 'calendar', 'shopping'];

/** Everything reachable from the mobile "More" sheet. */
export const MOBILE_MORE: SectionId[] = MAIN_SECTIONS.filter(
  (id) => !MOBILE_PRIMARY.includes(id),
).concat('settings');

export const BRAND = { name: 'MealMate', icon: ChefHat };

export function sectionForPath(pathname: string): NavSection | undefined {
  if (pathname === '/') return SECTIONS.dashboard;
  return Object.values(SECTIONS).find(
    (s) => s.path !== '/' && (pathname === s.path || pathname.startsWith(`${s.path}/`)),
  );
}
