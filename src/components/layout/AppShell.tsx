import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import { PageSkeleton } from './PageSkeleton';
import { BottomNav } from './BottomNav';
import { MobileTopBar } from './MobileTopBar';
import { Sidebar } from './Sidebar';

export function AppShell() {
  const location = useLocation();
  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-full focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-cream-50"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="lg:pl-[18.5rem]">
        <MobileTopBar />
        <main
          id="main"
          className="mx-auto w-full max-w-6xl px-4 pt-5 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:pt-8 lg:pb-14 xl:px-10"
        >
          <OfflineBanner className="mb-4" />
          <Suspense fallback={<PageSkeleton />}>
            {/* Keyed by path: each section arrives with a short rise (CSS; reduced-motion aware). */}
            <div key={location.pathname} className="page-enter">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
