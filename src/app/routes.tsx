import { lazy } from 'react';
import type { RouteObject } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from './guards/RequireAuth';
import { RequireHousehold } from './guards/RequireHousehold';
import { RootLayout } from './guards/RootLayout';
import { RouteError } from './pages/RouteError';

const SignInPage = lazy(() => import('@/features/auth/SignInPage'));
const OnboardingPage = lazy(() => import('@/features/household/OnboardingPage'));
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'));
const PlannerPage = lazy(() => import('@/features/planner/PlannerPage'));
const InventoryPage = lazy(() => import('@/features/inventory/InventoryPage'));
const StockPage = lazy(() => import('@/features/stock/StockPage'));
const ShoppingPage = lazy(() => import('@/features/shopping/ShoppingPage'));
const SuggestionsPage = lazy(() => import('@/features/suggestions/SuggestionsPage'));
const HistoryPage = lazy(() => import('@/features/history/HistoryPage'));
const SettingsPage = lazy(() => import('@/features/household/SettingsPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const InvitePage = lazy(() => import('@/features/sharing/InvitePage'));
const CookPage = lazy(() => import('@/features/cook/CookPage'));

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { path: 'sign-in', element: <SignInPage /> },
      // Handles its own sign-in step so the invite token (URL fragment) is not lost.
      { path: 'invite', element: <InvitePage /> },
      // Cook View: no account, read-only, outside every auth/household guard.
      { path: 'cook', element: <CookPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: 'onboarding', element: <OnboardingPage /> },
          {
            element: <RequireHousehold />,
            children: [
              {
                element: <AppShell />,
                children: [
                  {
                    // Errors inside a page keep the navigation on screen.
                    errorElement: <RouteError />,
                    children: [
                      { index: true, element: <DashboardPage /> },
                      { path: 'calendar', element: <CalendarPage /> },
                      { path: 'planner', element: <PlannerPage /> },
                      { path: 'inventory', element: <InventoryPage /> },
                      { path: 'stock', element: <StockPage /> },
                      { path: 'shopping', element: <ShoppingPage /> },
                      { path: 'suggestions', element: <SuggestionsPage /> },
                      { path: 'history', element: <HistoryPage /> },
                      { path: 'settings', element: <SettingsPage /> },
                      { path: '*', element: <NotFoundPage /> },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];
