import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppErrorBoundary } from '@/app/AppErrorBoundary';
import { Providers } from '@/app/Providers';
import { routes } from '@/app/routes';
import { UpdateBanner } from '@/components/pwa/UpdateBanner';
import { initInstallPrompt } from '@/lib/pwa';
import '@/styles/index.css';

initInstallPrompt();

const router = createBrowserRouter(routes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Providers>
        <RouterProvider router={router} />
        <UpdateBanner />
      </Providers>
    </AppErrorBoundary>
  </StrictMode>,
);
