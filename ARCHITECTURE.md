# Architecture — Proposed (Revision 2)

Status: **Stack and modular direction approved by owner. Revision 2 awaiting final approval.**

## 1. Overview

```
┌──────────────────────── Browser / installed PWA ────────────────────────┐
│ React + TypeScript (Vite) · Tailwind design system · Lucide             │
│  ├─ Routing: React Router, lazy routes per section                      │
│  │    /app/*  authenticated household app (AppShell)                    │
│  │    /cook   standalone read-only Cook View (no account, no AppShell)  │
│  ├─ Server state: TanStack Query ◀── Realtime invalidation              │
│  ├─ Domain modules (pure TS, no React/Supabase imports, unit-tested):   │
│  │    meals · suggestions · calendar/tithi · stock · requirements ·     │
│  │    analytics · units                                                 │
│  ├─ Data layer: typed repositories over supabase-js (generated types)   │
│  └─ Service worker (vite-plugin-pwa / Workbox): app-shell cache         │
└───────────────┬─────────────────────────────────────────────────────────┘
                │ HTTPS (anon key + user JWT, or cook session token)
┌───────────────▼──────────────── Supabase ───────────────────────────────┐
│ Auth (email magic link / OTP; Google optional)                          │
│ Postgres: constraints · triggers · RLS · security-definer RPCs          │
│   (create_household, accept_invite, upsert_meal_plan, confirm_cooking,  │
│    record_stock_transaction, confirm_purchases, cook_open_session,      │
│    cook_get_menu, regenerate_jain_entries)                              │
│ Realtime: meal plans, history, inventory items, shopping list items     │
│ Edge Function (optional): sync-holidays (Calendarific key as secret)    │
└─────────────────────────────────────────────────────────────────────────┘
Hosting: Vercel (static SPA + SPA rewrites). No separate backend server.
```

## 2. Key decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | Business rules live in a pure-TS domain module **and** in DB constraints/triggers | Instant UI feedback, with DB-guaranteed correctness |
| D2 | Lunch = exactly one primary (Sabzi / Kathol / Fruit Sabzi) + **zero or more accompaniments** | Owner decision. Partial unique index on primary only |
| D3 | Plans, confirmed history and stock are three separate ledgers | Plans are intent, history is confirmed fact, stock is physical quantity |
| D4 | Dates are `date` in the household timezone | Avoids midnight-IST bugs |
| D5 | Jain calendar = computed + verified overrides behind a replaceable `JainCalendarProvider`. The convention is a **strategy registry keyed by a data value** | Owner condition: the provider is replaceable and the convention is configurable without redesign |
| D6 | Holidays = global, source-cited yearly dataset, with an optional Calendarific supplement | No permanent hardcoded list |
| D7 | Deterministic suggestion engine (scoring + seeded PRNG) | Testable, no paid LLM |
| D8 | **Cook View = revocable secure link + optional PIN.** It is served by two anon-callable RPCs that return read-only JSON | Owner decision. Read-only by construction |
| D9 | TanStack Query is the only client store for server state | No duplicated state |
| D10 | Generated DB types + Zod at the edges | Type safety |
| D11 | **Stock quantity changes only through the `record_stock_transaction` RPC** (row lock + append-only ledger + persisted quantity) | "Current quantity must be calculated and persisted reliably" |
| D12 | Ingredients are kitchen-stock items. Dishes link to them via `dish_ingredient_requirements` with **user-configured, nullable quantities** | One source of truth. Nothing invented |
| D13 | **Planning never deducts stock.** Deduction happens only through an explicit consume, or the optional step after cooking confirmation, which always needs a user's approval | Owner requirement |
| D14 | Unit conversion only within a dimension, or via user-defined item conversions. A mismatch is reported, never guessed | Avoids silently wrong shortfalls |

## 3. Navigation

Eight main sections, with **Household & Settings** kept separate:

| Desktop sidebar (grouped) | Mobile |
|---|---|
| **Plan:** Dashboard · Calendar · Menu Planner · Smart Suggestions · Meal History | **Bottom bar (5):** Dashboard · Planner · Calendar · Shopping · More |
| **Kitchen:** Food Inventory · Kitchen Stock · Shopping List | **"More" sheet:** Food Inventory · Kitchen Stock · Smart Suggestions · Meal History · Household & Settings |
| *Footer:* Household & Settings · profile · household switcher | Settings is also reachable from the avatar in the top bar |

Naming note: "Food Inventory" is the **dish catalogue** (what we can cook); "Kitchen Stock" holds **physical items** (what we have). Each page carries a one-line subtitle to make this clear.

## 4. Frontend modules

| Module | Responsibility |
|---|---|
| `features/dashboard` | Today's lunch/dinner, tithi/holiday badges, Cook Holiday indicator, upcoming dates, week strip, **cooking-confirmation card**, **Kitchen Stock summary card**, quick actions |
| `features/calendar` | Month/week views; date sheet with tithi (Provisional/Verified badge), paksha, holidays, events, meals, edit shortcut |
| `features/planner` | Weekly planner. Lunch picker: **(1)** category segmented control, **(2)** one dish, **(3)** multi-select accompaniment chips. Dinner multi-select/custom/combos. Duplicate day/week. Sunday styling |
| `features/inventory` | Dish catalogue: categories, dishes, accompaniments, tags, favourites, archive/restore, safe delete, **ingredient requirements editor** |
| `features/stock` | Kitchen Stock list (search, status filter, grouped by category), overview counts, item detail with transaction history, Add / Consume / Adjust sheet (with Adjust shortcut), units & conversions, unit change, dish ingredient links, planner ingredient check, dashboard stock card. Starter items are seeded Not counted (no onboarding checklist in M7) |
| `features/shopping` | Default list plus extra lists, grouped by category, check-off flow, purchase confirmation sheet, purchase history, "Generate from menu" |
| `features/suggestions` | Quick / Fill My Week / Random → draft review → approve |
| `features/history` | Confirmation workflow, history list, analytics |
| `features/household` | Members, invites, **cook links**, location/timezone, Jain convention, holiday regions, meal rules, stock and suggestion preferences |
| `features/cook` | Standalone Cook View: PIN entry, today's menu, prep notes, upcoming days, auto-refresh |
| `domain/*` | `meals`, `suggestions`, `calendar/tithi` + `calendar/conventions`, `stock` (status, unit conversion), `requirements`, `analytics` |
| `lib/calendar/providers` | `JainCalendarProvider`, `HolidayProvider` interfaces and implementations |

## 5. How the modules depend on each other

```
 Dish catalogue ──(dish_ingredient_requirements: user-configured qty)──▶ Kitchen Stock items
      │                                                                   ▲      │
      ▼                                                                   │      │ low / out (trigger)
 Menu Planner ──(planned dishes in date range)──▶ Requirements engine ────┘      ▼
      │                                         (required vs available)    Shopping List
      │                                                │ shortfalls             │
      │                                                └──── "Add to list" ────▶│ (source = meal_plan)
      ▼                                                                         │ confirm purchase
 Cooking confirmation ──▶ Cooking history ──▶ Analytics & Suggestions           ▼
      │ (optional, user-approved)                                     stock_transactions (add/purchase)
      └──────────────▶ stock_transactions (consume/cooking) ◀────────── manual Add / Consume / Adjust
 Calendar (tithi, holidays, events) ──▶ meal_rules ──▶ Suggestions
```

| Dependency | Direction | Notes |
|---|---|---|
| Requirements → Dish catalogue + Kitchen Stock | Hard | A dish without configured requirements contributes "no data", shown as a coverage gap |
| Requirements → Menu Planner | Hard | Reads approved plans in the window (drafts only if the preference is on). Skips cook-holiday days with no plan |
| Shopping List → Kitchen Stock | Hard | Low-stock auto-add and purchase → stock |
| Suggested grocery list → Requirements + Shopping List | Hard | Shortfalls are reviewed, then added as `meal_plan` lines |
| Stock deduction → Cooking confirmation | Optional (built in M9: offered after a counted confirmation, always user-approved, skippable, once per confirmation) | Never from planning |
| Suggestions → confirmed History + Calendar rules | Hard | Never from unconfirmed past plans |
| Kitchen Stock → Menu Planner | **None** | Stock can be built and used before any menu integration |

### Requirements engine (pure TS, `domain/requirements`)

**Input:** the plans in a window (default: the next 7 days), each planned dish's requirements, current stock (quantity, unit, conversions), and the quantities already on pending shopping lines.

**Steps:**
1. Expand plans into dish occurrences. A dish planned twice counts twice.
2. For each requirement, convert its quantity to the item's stock unit. If there is no conversion, the item gets the `unit_mismatch` flag.
3. Sum the requirements per item and compare them with `available = quantity`. The `already_on_list` amount is shown separately.

**Output per item** is one of:
- `sufficient`
- `insufficient(shortfall)`
- `missing` (out of stock or not counted)
- `quantity_unknown` (some requirement has a null quantity, so only presence can be checked)
- `unit_mismatch`

Each result lists the dishes and dates that need the item.

**Also shown:** a coverage line, e.g. "8 of 11 planned dishes have ingredients configured".

**The result is a suggestion only.** The user selects lines and quantities before anything is added to the shopping list. The result is a snapshot; it is not a reservation of stock.

**As built in M7** (`src/domain/stock/requirements.ts`, opened from the planner's **Ingredients** button for the visible week, from today on in the current week): planned and special meals count, drafts included. A **Not-counted** item is reported as `not_counted` rather than `missing`, so it is never assumed to be out of stock. Out-of-stock (0) is `missing`. Only `missing` and `insufficient` lines are pre-selected, and their pre-filled quantity is the shortfall (or the item's own usual amount when the requirement quantity is unknown). Pending shopping lines are not subtracted; `add_shopping_items` skips items already on the list and reports them instead. The coverage line shows how many planned dishes have no links.

## 6. Suggestion engine (deterministic)

1. **Hard filters:** archived dishes; cook-holiday days; `exclude` rules for the day's parva/events; dishes **confirmed cooked** within the repeat window; dishes already planned on the adjacent day.
2. **Score:**
   - `+ daysSinceLastConfirmedCook` (capped)
   - `+ categoryBalanceBonus`
   - `+ preferRuleWeight`
   - `+ favouriteBonus`
   - `− paneerPenalty`
   - `− comboRepeatPenalty`
3. **Pick:** a seeded weighted pick (regenerate = new seed). *Random* = a uniform pick after the hard filters.
4. **Fill My Week** feeds its own picks forward, so the week doesn't repeat. It skips approved days and cook-holiday days.
5. **Lunch output** = exactly one primary, plus the household's `default_lunch_accompaniment_ids` (empty unless configured). Never Dal, never a second category.
6. **Output is drafts only.** Overwriting an approved plan needs a per-day confirmation.

**Optional, off by default:** "prefer dishes whose ingredients are in stock" as a scoring bonus. It is only used once requirements are configured.

**As built in M8** (`src/domain/suggestions.ts`, run in the app because Jain dates are calculated on the device): the hard filters above plus the household's tag limit per week (Paneer, 2 by default), and the lunch category of the day before or after is avoided when another category still fits. The repeat window counts **confirmed** cooking, plans from today on and the engine's own earlier picks; past plans nobody confirmed are ignored. Scoring: days since last cooked (capped at 30), lunch-category share over 14 days, `8 × weight` per prefer rule, +6 for a favourite; weight = score². `set_status` rules turn the meal into that status with no dishes. Dinner suggestions are one dish from a dinner category. Fill My Week fills empty meals only; Quick (3 alternatives) and Random can replace an existing meal only after the person ticks *Replace it*. Saving goes through `save_suggested_plans` (drafts only, server-side checks), and approval through `approve_meal_plans`. The combo-repeat penalty and the in-stock bonus are not built.

## 7. Cooking confirmation workflow

- The dashboard card lists unconfirmed past meals (up to `confirmation_lookback_days`, default 3). Cook-holiday days without a plan are skipped.
- Each meal gets four one-tap options: **Yes, cooked as planned · Partially cooked · Menu changed · Didn't cook**. "Partially" opens a tick-list of the planned items; "Menu changed" opens the standard picker, with the same lunch rules.
- Optional next step (if `offer_stock_deduction_on_confirm` is on): "Deduct ingredients from stock?" It is prefilled from the configured requirements of the **actually cooked** dishes, every line is editable, and the user can skip it. When approved, it records `consume / cooking` transactions linked to the history row.
- Only confirmed rows enter history and analytics.
- **As built in M8:** the card lists plans with dishes from today back `confirmation_lookback_days` days (drafts included, labelled). *Cooked as planned* and *Didn't cook* are one tap; *Partially* opens the tick-list and *Menu changed* the usual picker. Meal History can record or correct any past meal (corrections send the loaded version; admins can remove one). Analytics (`src/domain/analytics.ts`) read confirmed history only, over 7, 15 or 30 days. The deduction step was added in M9.
- **As built in M9:** after a successful *Cooked as planned*, *Partially cooked* or *Menu changed* (dashboard card or confirm sheet), `useDeductionOffer` opens the **Deduct ingredients from stock?** sheet when the preference is on, the person can manage stock, at least one cooked dish has stock links, and the meal was not already deducted. The sheet re-reads the saved confirmation and builds its lines with `src/domain/stock/deduction.ts` (only items linked to the recorded dishes; amounts pre-filled and ticked only when every link has a convertible quantity; unknown amounts empty, unticked and labelled; not-counted and archived items shown but disabled). Skip writes nothing. Deduct calls `deduct_cooking_ingredients`, which re-checks everything, applies each line through the shared ledger path (`consume` / `cooking`, linked to the confirmation) atomically, and marks the confirmation so it can't be deducted twice (`MMDED`); corrections never deduct again. Meal History shows *Stock deducted* or a **Deduct ingredients** action. The preference is in Settings → Kitchen stock (admins).

## 8. Cook View

- `/cook#<token>`: the page reads the token from the fragment, asks for the PIN if one is set, and calls `cook_open_session`. The session token is stored in `localStorage` on that device, and the fragment is cleared from the address bar.
- It displays today's lunch and dinner (or "Cook Holiday"), plan notes, dish prep notes, and the next N days if enabled. Large type, a mobile-first single screen, and no editing controls.
- It refreshes on focus and every 5 minutes. Realtime isn't used here, because anon sessions have no RLS identity.
- Admins can create, label, set or reset the PIN, expire and **revoke** links in Household & Settings, and see "last used" for each link.
- The Cook View can be added to the home screen on its own; the manifest has a `/cook` shortcut.

## 9. Realtime

Each active household subscribes to `meal_plans`, `meal_plan_items`, `cooking_history`, `inventory_items` and `shopping_list_items`. Events invalidate queries. The shopping list is collaborative in real time; for example, one person in the shop sees items another person ticks at home.

**As built (M6, extended in M7):** clients subscribe to one `household_sync` row per household instead of the data tables (see D22 and DATABASE_SCHEMA M6 notes). Areas: `plans`, `catalogue` (incl. dish ingredient links), `members`, `settings` (incl. the stock permission), `sharing`, and from M7 `stock` (items, units, conversions, ledger) and `shopping` (lists and lines). Each changed area invalidates only its queries.

## 10. PWA and connectivity

- `vite-plugin-pwa`: precaches the app shell. Supabase GET requests use a short `NetworkFirst` cache, so the last-seen menu, stock and shopping list are readable offline.
- **No offline writes in v1.** Writes while offline show a clear "not saved" message. Checking items off the shopping list in a shop with poor signal is the most likely offline need, so a queued write for shopping list items is the first candidate for the later offline phase.
- Manifest, maskable icons, iOS meta tags, an install button where `beforeinstallprompt` exists, an iOS "Add to Home Screen" instruction sheet, and an update toast.
- **As built in M10:** `vite-plugin-pwa` 2 (`generateSW`, `registerType: 'prompt'`). Precache = built app shell (any route opens offline via the navigation fallback). Runtime cache `mealmate-api`: NetworkFirst for GET `/rest/v1/*` only (6 s timeout, 7 days, 400 entries), deleted on sign-out (`clearCachedData`). Queries use `networkMode: 'offlineFirst'` so the worker can answer offline; mutations use `'always'` so offline writes fail at once. `UpdateBanner` (Update / Later, hourly check), `OfflineBanner`, `InstallAppCard` + dashboard `InstallHint` (captured `beforeinstallprompt`, iOS steps). The Cook View switches to `cook.webmanifest` (start URL and scope `/cook`) so it installs as its own app, and keeps its last menu in `localStorage` for offline use. Errors: route `errorElement` inside the shell, `AppErrorBoundary` around the app, stale-chunk detection after deploys. Hosting: `vercel.json` (SPA rewrite excluding the worker, manifests and robots; security headers; immutable `/assets`; uncached `sw.js`).

## 11. Security

- Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` reach the browser. RLS is the boundary. `anon` has no table privileges, only the two cook RPCs.
- Service-role key: scripts and CI only. Third-party keys: Edge Function secrets.
- Invite and cook tokens are 32 random bytes, stored as SHA-256 hashes. PINs use bcrypt with lockout. All tokens are revocable and can expire.
- Every RPC checks membership and role internally and uses `set search_path = ''`.

## 12. Testing strategy

| Layer | Tool | Covers |
|---|---|---|
| Domain unit | Vitest | Lunch/dinner rules, Sunday logic, suggestion engine, tithi engine + conventions, stock status, unit conversion, requirements engine, analytics |
| Components | Vitest + Testing Library | Lunch picker, confirmation card, stock sheets, purchase confirmation |
| Database | pgTAP (`supabase test db`) | Constraints, triggers, RLS, RPCs, ledger invariants, cook link security |
| E2E | Playwright (desktop + mobile viewports) against local Supabase | Core journeys, realtime between two contexts, Cook View |
| PWA | Playwright `pwa.spec.ts` (manifest, icons, service worker, offline shell, Cook View offline) + manual checks on real Android + iOS devices, recorded in PROJECT_STATUS.md | Install, icons, offline app shell |

The full checklist is in IMPLEMENTATION_PLAN.md §7. A feature is "done" only with its tests listed as passing.

## 13. Design system — MealMate 2.0 (Dec 2026)

A presentation-layer redesign. Data, RPCs, RLS, the domain rules and every route are unchanged.

- **Identity.** The palette is "Kitchen Editorial": ink `#211B27`, cream `#F7F3EC`, coral `#F15B45` (`brand-*`), lime `#D7EB83` and peach `#E9C9B4`.
  - Fonts are self-hosted with `@fontsource`, so they work offline and need no third-party requests. Headings use Plus Jakarta Sans, body text uses Inter, and Instrument Serif italic accents one word of big headings (`.editorial`, `EditorialTitle`).
  - Semantic tones keep their meanings: saffron = parva, rose (`terracotta-*`) = holidays, plum = Sunday cook holiday.
  - Contrast is checked against WCAG AA. Muted text is at least 5.7:1 and subtle text at least 4.7:1 on cream. Filled coral buttons use `brand-600` with white text (5.1:1). Coral `#F15B45` carries ink text (5.1:1). Lime always carries ink text.
- **Tokens and utilities** live in `src/styles/index.css`:
  - surfaces: `.surface-ink`, `.glass`, `.glass-light`
  - scrims for legible text over photos: `.scrim-b`, `.scrim-l`
  - loading: `.skeleton`
  - motion: `.stagger`, `.page-enter`, `.reveal` (scroll-linked, progressive), `.zoom-media`
- **UI kit** (`src/components/ui`): pill `Button` (variants primary/ink, accent/coral, lime, secondary, ghost, danger, glass; the class maps live in `button-styles.ts` so links can look like buttons), `Card` tones (paper, ink, peach, lime, plain), `Badge`, `Chip`, `SegmentedControl` (spring thumb), `Sheet`, `Skeleton`, `EmptyState`, `Spinner`. Component APIs are unchanged from M1–M10.
- **Shell.** A floating dark sidebar on desktop and a floating dark dock on phones/tablets, each with a lime active indicator (`layoutId` spring). Page content rises in on route change. `PageHeader` is either an editorial block or, with `media`, an immersive photo band.
- **Photography.** `src/lib/media/manifest.ts` is generated by `scripts/media/build.mjs` from `scripts/media/sources.json` and served from `public/media/{food,hero,stock}` as responsive WebP.
  - Photos are curated from Wikimedia Commons: vegetarian only, licences CC0 / PD / CC BY / CC BY-SA, credited in Settings → Photo credits.
  - Dishes and stock items have no image column. `src/lib/media/resolve.ts` picks a photo by name (most specific word match first), then by category.
  - `FoodImage` is lazy, uses `srcset`, shows a dominant-colour placeholder, fades in, and falls back to a monogram tile. It is decorative (`alt=""`) because the name is always printed next to it.
  - Unknown dishes show their category photo. No photo is ever presented as a specific dish it isn't.
- **Motion.** `motion` v15 runs through `<MotionProvider>`: `LazyMotion` with features loaded asynchronously (its own chunk, about 38 kB gzipped, kept off the first load) and `MotionConfig reducedMotion="user"`.
  - Use `m.*` only; strict mode forbids `motion.*`. Springs come from `src/lib/motion/spring.ts`.
  - Entrance and reveal animations are CSS, so content is never hidden behind JavaScript and `prefers-reduced-motion` turns them off globally.
- **Drag and drop (planner).** Dropping a day onto another opens the existing Copy sheet pre-filled. Nothing saves on drop, and the copy still goes through `duplicate_meal_plans` with its preview and conflict checks. The "Copy day" button is the keyboard and touch equivalent.
