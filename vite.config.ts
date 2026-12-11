import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Preload the two Latin fonts used above the fold (body + headings). Without this the browser
 * only discovers them after the CSS and the route's JavaScript, which delays the largest paint.
 */
function preloadFonts(patterns: RegExp[]): Plugin {
  return {
    name: 'mealmate-preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => patterns.some((p) => p.test(f)));
        return files.map((file) => ({
          tag: 'link',
          attrs: {
            rel: 'preload',
            as: 'font',
            type: 'font/woff2',
            href: `/${file}`,
            crossorigin: '',
          },
          injectTo: 'head' as const,
        }));
      },
    },
  };
}

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  plugins: [
    preloadFonts([
      /inter-latin-wght-normal-.*\.woff2$/,
      /plus-jakarta-sans-latin-wght-normal-.*\.woff2$/,
    ]),
    react(),
    tailwindcss(),
    VitePWA({
      // The app asks before activating a new version (update banner), never mid-edit.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon.svg', 'icons/favicon.ico', 'icons/apple-touch-icon-180x180.png'],
      manifest: {
        id: '/',
        name: 'MealMate',
        short_name: 'MealMate',
        description: 'Shared household meal planning, kitchen stock and Jain calendar.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f8f5ee',
        theme_color: '#f8f5ee',
        lang: 'en-IN',
        icons: [
          { src: '/icons/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: "Today's menu (Cook View)",
            short_name: 'Cook View',
            url: '/cook',
            icons: [{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          { name: 'Menu planner', short_name: 'Planner', url: '/planner' },
          { name: 'Shopping list', short_name: 'Shopping', url: '/shopping' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Last-seen data readable offline. Network first, so online reads are always fresh;
            // only GETs (never writes, auth or RPCs). Cleared on sign-out (src/lib/pwa.ts).
            urlPattern: ({ url, request }) =>
              request.method === 'GET' && url.pathname.startsWith('/rest/v1/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'mealmate-api',
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 400, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: { alias },
  server: { port: 5173, strictPort: true },
  build: {
    rolldownOptions: {
      output: {
        // Long-lived vendor chunks: app deploys don't invalidate these in the browser cache.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            // Only pages with forms and the calendar need these; keep them off the first load.
            { name: 'zod', test: /node_modules[\\/]zod[\\/]/ },
            { name: 'astronomy', test: /node_modules[\\/]astronomy-engine[\\/]/ },
            // motion is left ungrouped so its lazily-loaded animation features (LazyMotion) stay
            // in their own async chunk instead of being merged into the start-up vendor chunk.
            {
              name: 'vendor',
              test: /node_modules[\\/](?!(framer-motion|motion|motion-dom|motion-utils)[\\/])/,
            },
          ],
        },
      },
    },
  },
  preview: { port: 4173, strictPort: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          setupFiles: ['./src/test/setup.ts'],
          // Image-rich screens (month grid, week board) render large DOMs; jsdom is slow with them
          // when the whole suite runs in parallel. Real-browser speed is covered by e2e/Lighthouse.
          testTimeout: 15_000,
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'db',
          environment: 'node',
          include: ['tests/db/**/*.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
