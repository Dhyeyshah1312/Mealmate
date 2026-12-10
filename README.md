# MealMate (working name)

Shared household meal planning and kitchen management for a Jain household: lunch and dinner planning, dish catalogue, kitchen stock and shopping lists, smart suggestions, confirmed cooking history, a read-only Cook View, and an integrated Indian holiday + Shwetambar Deravasi Jain calendar (Pacham, Atham, Chovdas).

**Status:** see [PROJECT_STATUS.md](PROJECT_STATUS.md). Design docs: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [CALENDAR_DATA_SOURCES.md](CALENDAR_DATA_SOURCES.md).

Stack: React 19 + TypeScript + Vite + Tailwind CSS 4 + Lucide · TanStack Query · React Router · Supabase (Postgres, Auth, Realtime, RLS) · Vercel · PWA.

## Requirements

- Node.js **22.13+** (see `.nvmrc`; 22.12 works with an engine warning)
- For the local Supabase stack: Docker (Docker Desktop or Docker Engine)

## Getting started

```bash
npm install
cp .env.example .env.local      # then fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                     # http://localhost:5173
```

Without Supabase credentials the app still runs and shows a "Supabase is not configured" banner.

### Local Supabase (needs Docker)

```bash
npx supabase start              # starts Postgres/Auth/Realtime locally and applies supabase/migrations
npx supabase status             # prints the API URL and publishable key for .env.local
npx supabase db reset           # re-apply all migrations from scratch
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck + production build to `dist/` |
| `npm run typecheck` / `lint` / `format:check` | Static checks (lint fails on any warning) |
| `npm test` | All Vitest projects: **unit** (jsdom) and **db** (migrations + RLS in PGlite) |
| `npm run test:db` | Database tests only |
| `npm run test:e2e` | Playwright at desktop, Pixel 7 and 360 px widths (first run: `npx playwright install chromium`). Builds into `dist-e2e` against a **fake** Supabase URL; auth and REST calls are answered by an in-memory fake (`tests/e2e/fake-supabase.ts`), so E2E never touches your real project |
| `npm run check` | typecheck + lint + format + tests |

### How database tests work

`tests/db/harness.ts` boots [PGlite](https://pglite.dev) (real Postgres compiled to WASM) and loads a small shim of Supabase's platform pieces: the `anon`/`authenticated`/`service_role` roles, `auth.users`, `auth.uid()` and Supabase's default privileges. It then applies every file in `supabase/migrations/` in order. Tests run queries **as specific signed-in users** to prove Row Level Security isolates households. No Docker is needed. CI additionally applies the migrations to a real Supabase Postgres container.

## Project layout

```
src/
  app/            navigation config, routes, providers, shared pages
  components/     ui/ (design system) and layout/ (AppShell, Sidebar, BottomNav)
  features/       one folder per section (dashboard, planner, stock, ...)
  lib/            supabase client, env validation, dates, query client
supabase/
  migrations/     timestamped SQL migrations (source of truth for the schema)
tests/
  db/             PGlite harness + RLS/constraint tests
  e2e/            Playwright specs
```

## Deployment (Vercel)

Framework preset: Vite. Build command `npm run build`, output `dist`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Vercel project. `vercel.json` provides the SPA fallback rewrite.
