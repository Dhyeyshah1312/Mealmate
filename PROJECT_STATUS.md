# Project Status

_Last updated: 10 Dec 2026 (M10 complete — owner sign-off 10 Dec 2026; deployed to https://mealmate-psi-murex.vercel.app — see *M10*)_

## Current phase

**Milestone 10 — Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA: complete — signed off by the owner on 10 Dec 2026.** Steps 1–3 and 6 (PWA, responsive polish, reliability, performance/accessibility) are implemented and pass every automated check. **Step 4 (Vercel deployment) is done (10 Dec 2026):** the owner pushed to GitHub and deployed to https://mealmate-psi-murex.vercel.app; the live build was checked and connects to Supabase (Auth URL settings still to be confirmed during manual QA). **Step 5 (manual QA):** the owner signed M10 off as complete; manual QA results were not reported in this session, so those checks stay recorded as ⏳ not tested by hand, not as passed. Any problem found later on the live app is handled as a follow-up fix. See *M10* below.

M9 (Cooking Confirmation → Optional Stock Deduction) was accepted by the owner as implementation-complete on 10 Dec 2026.

M8 (Cooking History, Daily Confirmation, Analytics & Smart Suggestions) was accepted by the owner as implementation-complete on 10 Dec 2026.

M7 (Kitchen Stock & Grocery Inventory) was accepted by the owner as implementation-complete on 10 Dec 2026.

**Milestone numbering revised 10 Dec 2026 (owner decision):** M8 = Cooking History, Daily Confirmation, Analytics & Smart Suggestions (was M9); M9 = Cooking Confirmation → Optional Stock Deduction (remaining part of old M10); M10 = Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA (was M11). The Shopping List (old M8) and the planning side of Menu ↔ Stock were delivered in M7 and will not be rebuilt. Sections below dated before 10 Dec 2026 use the numbers current at the time.

M6 (Sharing & Cook View) was implemented on 9 Dec 2026; its manual checks are part of the deferred QA.

M5 (Calendar) was approved and closed on 9 Dec 2026, with two verification limitations recorded below (*M5 — closure*).

M4 (Menu Planner) was closed on 3 Dec 2026 after the owner's live-project testing and approval.

M1 remains open only for the first GitHub Actions run (owner will push later).

## MealMate 2.0 — UI/UX redesign (11 Dec 2026, implemented; photos and owner review pending)

The presentation layer was redesigned on the owner's direction (ink / cream / coral / lime / peach, editorial type, image-led layouts, motion). No database, RPC, RLS, rule or route changes. See ARCHITECTURE.md §13 for the design system.

**Delivered**
- **Foundation:** new tokens, self-hosted fonts and UI kit, lazy `motion` (strict `m.*`), CSS entrance/reveal animations that respect reduced motion, and the `FoodImage` component with photo resolvers.
- **Shell:** floating ink sidebar and phone dock with an animated lime indicator, page transitions, skeleton loading.
- **Redesigned screens:**
  - Dashboard: greeting hero, quick actions, today's lunch and dinner, the next six days, check-in, household activity, calendar, stock and groceries.
  - Planner: visual week board; dragging a day opens the existing Copy flow, and nothing saves on drop.
  - Dish catalogue, plus a new dish detail page at `/inventory/:dishId`.
  - Kitchen Stock (level meters, status icons and text), Shopping.
  - Calendar, with a new Week view. Provisional labelling is unchanged.
  - Sign-in, onboarding and invite (split-screen), Cook View, History, Suggestions, Settings (with a Photo credits card).
- **Fixes found while redesigning:** Cook View showed the cook holiday in saffron (the parva colour); it is now plum.

**Results:**
- typecheck, lint (0 warnings), format: clean
- unit tests: 373/373
- database tests: 285/285
- e2e: 262 passed, 10 skipped as before, across 4 device profiles
- production build: passes

No test assertion was weakened. The one test selector changed is the More-sheet label (it now uses `data-nav-label` instead of a CSS class). The unit-test timeout was raised to 15 s because jsdom is slow with the larger month grid.

**Open items**
1. **Food photography not yet added.** The curation run (Wikimedia Commons, vegetarian-only, licensed) was stopped at the owner's request to save time. Every photo slot currently shows a designed monogram tile; `src/lib/media/manifest.ts` is an empty stub. Follow-up: finish `scripts/media` (search → pick → `build.mjs`). The resolvers and credits card pick the photos up automatically.
2. **Lighthouse mobile performance on /sign-in is 86** (desktop 99; accessibility, best practices and SEO all 100). It was 94 before the redesign, so this is below the M10 target of 90.
   - Done already: preloading the three above-the-fold fonts and deferring the animation engine to idle raised it from 83 to 86.
   - Remaining cause: render delay of the sign-in route (larger stylesheet, web fonts).
   - Next steps to try: trim the stylesheet or inline critical CSS, drop one display font, or make the sign-in route non-lazy.
3. **Not seen by a person yet:** the new design with real photos, drag-to-copy in a real browser, and real devices. Owner review is needed.
4. **Not committed or pushed.**

## Milestone summary

| Milestone | Status |
|---|---|
| M0 Architecture review (Rev. 2) | ✅ Approved 2 Dec 2026 |
| M1 Foundation | 🟡 Implemented; local + live-DB acceptance passed; awaiting first CI run (owner will push later) |
| M2 Auth & Household core | ✅ Closed 2 Dec 2026: automated acceptance passed; owner verified real sign-in + household setup on the live project |
| M3 Dish Catalogue | ✅ Closed 3 Dec 2026: automated acceptance passed; owner tested on the live project (incl. category reordering persisting after reload) and approved |
| M4 Menu Planner | ✅ Closed 3 Dec 2026: automated acceptance passed; owner decisions 1–4 applied (decision 3 corrected: deleting a dish deletes every saved combination containing it, unless the dish is protected by an actual meal plan); owner tested on the live project and approved |
| M5 Calendar | ✅ Closed 9 Dec 2026: owner approved after the six audit corrections (migrations `20261209000100`, `…000200` live). Two verification limitations remain open; see *M5 — closure* |
| M6 Sharing & Cook View | 🟡 Implemented 9 Dec 2026; automated acceptance passed; migrations `20261209000300`, `…000400` live. Manual QA deferred to the end |
| M7 Kitchen Stock & Grocery Inventory | ✅ Accepted as implementation-complete 10 Dec 2026 (includes the Shopping List and the planning side of Menu ↔ Stock); all automated checks pass; migrations `20261209000500`, `…000600`, `…000700` live. Manual QA deferred to M10 |
| M8 Cooking History, Daily Confirmation, Analytics & Smart Suggestions | ✅ Accepted as implementation-complete 10 Dec 2026; all automated checks pass; migrations `20261210000100`, `…000200`, `…000300` live. Manual QA deferred to M10 |
| M9 Cooking Confirmation → Optional Stock Deduction | ✅ Accepted as implementation-complete 10 Dec 2026; all automated checks pass; migrations `20261210000400`, `…000500` live. Manual QA deferred to M10 |
| M10 Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA | ✅ Complete — owner sign-off 10 Dec 2026. PWA, responsive polish, reliability, performance done and tested (no migrations); deployed to https://mealmate-psi-murex.vercel.app; manual QA results not recorded (⏳) |

## M10 — Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA (10 Dec 2026, complete — owner sign-off)

### Audit at the start of M10

| Area | Already there (M1–M9) | Missing → done in M10 |
|---|---|---|
| PWA | SVG favicon, theme colour, viewport with safe areas | Manifest, PNG/maskable/Apple icons, service worker, offline app shell, install UX, update prompt, Cook View shortcut and separate Cook View install |
| Responsive | Sidebar ≥ 1024 px, bottom bar + More sheet below; 360 px overflow check on empty pages | 768 px tablet project; overflow checks with real data and open dialogs at 360 / 412 / 768 / 1280 px; two layout fixes |
| Reliability | Root route error page; lazy routes; friendly error messages incl. "Can't reach the server"; loading/empty states per page | Error boundary inside the shell (navigation stays), app-level boundary, "app was updated" handling for stale chunks, offline banner, offline reads, Cook View last menu offline, offline writes fail fast |
| Performance | Route-level code splitting, vendor chunks | Validation library and astronomy engine moved off the first load (start-up vendor JS 200 kB → 69 kB raw) |
| Deployment | `vercel.json` SPA rewrite | Rewrite fixed for the service worker/manifests/robots, security and cache headers, explicit build settings. **Deployed** — https://mealmate-psi-murex.vercel.app |

### What was built

- **PWA** (`vite-plugin-pwa` 2, `src/lib/pwa.ts`, `src/components/pwa/`):
  - Manifest: MealMate, standalone, 64/192/512 px icons, a full-bleed **maskable** icon and a full-bleed 180 px **Apple touch icon** (generated from the existing logo), shortcuts **Today's menu (Cook View)**, Planner, Shopping list. iOS meta tags.
  - **Cook View installs as its own app**: on `/cook` the page switches to `cook.webmanifest` (start URL and scope `/cook`, title "Today's menu"), so the cook's home-screen icon opens the menu, not the sign-in page.
  - **Service worker** (Workbox, generated): precaches the app shell (57 files); any route opens offline. Supabase REST **reads** (GET `/rest/v1/…`) use a network-first cache (`mealmate-api`, 6 s timeout, 7 days, 400 entries), so the last-seen menu, stock and shopping list are readable offline. Writes, auth and RPCs are never cached or queued. **The cache is deleted on sign-out** (shared devices).
  - **Update prompt:** a new version waits until the person taps **Update** ("Later" keeps the current one); checks hourly. Nothing reloads mid-edit.
  - **Install experience:** Settings → *Install the app* (Install button where the browser offers it; Share → Add to Home Screen steps on iPhone/iPad; "already installed"; browser-menu hint otherwise) and a one-time, dismissible install suggestion on the dashboard.
  - **Offline:** a banner in the app and the Cook View; queries still try (the service worker answers from cache); writes fail at once with "Can't reach the server". The **Cook View keeps the last menu** it loaded (menu fields only, tied to its session, cleared on "Close on this phone") and says *Couldn't refresh. Showing the menu from …* with the date when it is not today's.
- **Reliability:** errors inside a page now show inside the shell (navigation stays); an app-level boundary catches anything else; a missing lazy chunk after a deploy shows *MealMate has been updated → Reload*; technical error text is folded under *Details*.
- **Responsive polish:** calendar-card dates no longer wrap ("Mon, 14 / Dec") at 360/768 px; the planner's week actions get their own row on phones and stay right-aligned from 640 px.
- **Performance:** zod is no longer loaded at start-up (env and sign-in checks are plain code, same messages); zod and astronomy-engine have their own lazily loaded chunks; a constant moved out of the tithi engine so the realtime hook no longer pulls the astronomy library into the first load.
- **Deployment preparation (`vercel.json`):** framework/build/output set; SPA rewrite excludes `sw.js`, `workbox-*.js`, both manifests and `robots.txt`; headers `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy` (geolocation for the app itself only); immutable caching for `/assets/*`; `sw.js` never cached. `robots.txt` keeps `/cook` and `/invite` out of search engines.
- **No database changes** in M10 (no migrations). No business rule was changed.

### Automated results (10 Dec 2026)

| Check | Result |
|---|---|
| Typecheck, lint (0 warnings), Prettier | ✅ Passed |
| Unit / component tests | ✅ 373 passed (+10: update prompt only on Update, Later; offline banner follows online status; install states, captured prompt used once, hint dismissed for good, installed state; iOS detection; sign-out clears the API cache; stale-chunk message without technical text; details folded; Cook View saved menu per session and cleared on close) |
| Database tests (PGlite) | ✅ 285 passed (+4 in `tests/db/isolation.test.ts`: every public table with `household_id` is discovered from the catalogue (≥ 25), household A's data is present in ≥ 20 of them, **household B's admin and member read none of A's rows in any table**, anon reads nothing) |
| Browser tests (Playwright) | ✅ 262 passed, 10 skipped by design, on **desktop 1280, Pixel 7, 360 px and the new 768 px tablet** project (+30: `pwa.spec.ts` — manifest, icons served as PNG, Cook View shortcut, Cook View's own manifest, service worker controls the page, a never-visited deep link opens offline, offline banner, Cook View shows the last menu offline; `responsive.spec.ts` — all 9 sections with real data plus the confirm, stock-item and planner dialogs have no horizontal scrolling). Existing specs run with the service worker blocked (it would bypass the in-memory Supabase fake) |
| Production build | ✅ Passed (57 precached files) |
| Production build → live Supabase (local preview, real env) | ✅ Sign-in page renders (no setup screen); Cook View with an unknown token calls the live `cook_open_session` (HTTP 200, no writes for unknown tokens) and shows *Link not working*; no page errors |
| Migrations local vs live | ✅ 22 / 22 match (no new migrations) |
| `supabase db lint --remote` | ✅ Clean |

### Lighthouse (Lighthouse 12, headless Chromium, local production build)

| Page | Mode | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|---|
| `/sign-in` | Mobile (simulated slow 4G) | **94** (FCP 2.3 s, LCP 2.6 s, TBT 60 ms, CLS 0) | **100** | 100 | 91 → `robots.txt` added afterwards |
| `/sign-in` | Desktop | **100** (LCP 0.6 s) | **100** | 100 | 91 → as above |
| `/cook` | Mobile | **95** (FCP 2.2 s, LCP 2.5 s, TBT 30 ms, CLS 0) | **100** | 100 | 91 → as above |
| `/cook` | Desktop | **100** | **100** | 100 | 91 → as above |

Before the bundle work, mobile performance was 91 (`/sign-in`) and 92 (`/cook`). **Not measured yet:** signed-in pages (Dashboard, Planner, Stock…) and the deployed site. They need a real signed-in session on the deployment and must be recorded during the manual QA pass.

### Manual QA status — honest record

**Owner sign-off: 10 Dec 2026** ("M10 complete"). Recorded honestly: manual QA results were not reported in this session, so those checks stay recorded as ⏳ not tested by hand, not as passed.

**No manual QA test has been executed by me in M10.** Signing in to the live app needs a one-time code sent to a real email inbox, which I can't receive. The PWA checks need real Android and iOS devices. Everything in the M6, M7, M8 and M9 checklists below, and the platform checks here, is **⏳ not yet tested by hand**. The automated equivalents listed in each milestone's results table pass.

**M10 platform checklist (to run on the deployed site):**

1. Android Chrome: open the site → *Install* (dashboard suggestion or Settings → Install the app) → icon on the home screen is the green fork-and-knife, not white-cornered → opens full screen.
2. iPhone Safari: Share → Add to Home Screen → icon and name "MealMate" → opens full screen; status bar readable.
3. Cook View install: open a Cook View link on a phone → Add to Home Screen → the icon is called "Today's menu" and opens straight to the menu.
4. Long-press the installed app icon (Android) → *Today's menu (Cook View)* shortcut works.
5. Offline: load Dashboard, Planner and Shopping; turn on airplane mode → reopen the app → offline banner, last data shown; try to save a meal → "Can't reach the server"; nothing saved.
6. Cook View offline: open it once online, go offline, reopen → menu shown with *Couldn't refresh…*.
7. Update: after a new deploy, an open app shows *A new version of MealMate is available* → Update reloads into the new version; Later keeps working.
8. Sign out → sign in as another member on the same phone → offline copy of the previous session is gone.
9. Layout at 360 px (small Android), 768 px (tablet portrait) and 1280 px (laptop) on real devices: no sideways scrolling; bottom bar + More below 1024 px.
10. Lighthouse (Chrome DevTools, mobile) on the deployed Dashboard while signed in: performance and accessibility ≥ 90; record the numbers here.

### Outstanding issues and blockers

1. **Deployment — done (10 Dec 2026).** GitHub `Dhyeyshah1312/Mealmate` (`main` at `7662798`) is imported into Vercel; production URL https://mealmate-psi-murex.vercel.app. Verified from this machine: all routes, both manifests, `sw.js`, icons and `robots.txt` are served with the right types; the `vercel.json` security and cache headers are applied; the bundle contains the Supabase URL and publishable key and no secret/service-role key; Cook View calls the live `cook_open_session` RPC (200, fake link correctly rejected as *Link not working*). The first deployment had no Supabase env vars (*Supabase is not configured*); the owner added them and redeployed.
2. **Supabase Auth URLs (after deployment).** Supabase → Authentication → URL Configuration: set *Site URL* to the production URL and add `https://<production-domain>/**` to *Redirect URLs*, so magic links and invite sign-ins return to the deployed app. Owner to confirm for https://mealmate-psi-murex.vercel.app (tested by the first live sign-in in QA).
3. **Manual QA (M6–M10)** not executed (see above). Owner sign-off pending.
4. **Signed-in Lighthouse** not measured (needs a real signed-in session). Deployed public pages measured 10 Dec 2026 (Lighthouse 12, perf/a11y/best-practices/SEO): `/sign-in` mobile 97/100/100/100, desktop 100/100/100/100; `/cook` mobile 98/100/100/63, desktop 100/100/100/63. The `/cook` SEO score is low by design (`noindex` + `robots.txt` keep private Cook links out of search engines).
5. **CI (M1)**: still waiting on the first push.
6. **Jain calendar** stays Provisional until the printed calendar is available (unchanged).
7. Email delivery uses Supabase's default sender (rate-limited); a custom SMTP provider is still recommended before wider use.
8. `npm audit`: **0** advisories in production dependencies. **4 moderate** in development dependencies, all in the build-time chain `vite-plugin-pwa` → `workbox-build` → `glob` / `minimatch`, which runs on our own files during `npm run build` and isn't shipped to the browser. Not auto-fixed (`--force` would change major versions); recheck before release.

## M9 — Cooking Confirmation → Optional Stock Deduction (10 Dec 2026)

Built from the owner's M9 brief of 10 Dec 2026 and the approved Q18 default ("offered, always user-approved and skippable").

### Decisions taken (implementation details within the brief)

| # | Topic | What was built |
|---|---|---|
| 1 | When the offer appears | Right after a successful confirmation of **Cooked as planned**, **Partially cooked** or **Menu changed** (dashboard card, the confirm sheet on Dashboard and History), when **all** of these hold: the household preference is on (default **on**), the person may change stock (admin, or member while *Members can change stock* is on), at least one cooked dish has stock items linked, and the meal was not already deducted. Never for **Didn't cook** |
| 2 | Which items are listed | Only stock items linked (Dishes → ingredients) to dishes that the **saved confirmation** records as cooked. The sheet reloads the saved record, so it never uses the plan or what the screen assumed. Custom dishes have no links and are named as "No stock items linked" |
| 3 | Pre-filled amounts | Pre-filled and ticked only when **every** cooked dish that uses the item has a configured amount that converts to the item's stock unit. One configured unit is kept as is (e.g. 150 g); mixed units are added up in the stock unit |
| 4 | Unknown amounts | Unticked, empty, labelled **Quantity not set**. The person can type an amount (which ticks the line) or leave it. The database refuses any line without a quantity and unit, so nothing is filled in by itself |
| 5 | Other flags | **Check unit** (configured unit has no conversion: pre-filled but unticked); **Not counted** and **Archived** items are shown but can't be ticked |
| 6 | Editing | Every line: tick/untick, amount, unit (the item's usable units). The button shows how many items will be deducted; lines that would go below the recorded stock, have no amount or can't convert block the button |
| 7 | Skip | **Skip** (or closing the sheet) writes nothing. The meal can still be deducted later from History (**Deduct ingredients**), regardless of the preference |
| 8 | Once per meal | A confirmation can be deducted once (`cooking_history.stock_deducted_at`). A second submission, from any phone, is refused (`MMDED`) and the sheet says so |
| 9 | Corrections | Changing or removing a deducted confirmation never deducts, re-deducts or reverses stock. The confirm sheet shows *Ingredients were already deducted…* and the offer does not reappear. Fix stock by hand (Adjust/Add) if needed |
| 10 | Permissions | The deduction needs both: admin or member (cooks never) **and** permission to change stock. The preference is admin-only, like the other stock preferences (Settings → Kitchen stock) |
| 11 | Ledger | Each line is one `consume` row with reason **`cooking`**, linked by `cooking_history_id`, written through the existing stock write path (same lock, unit conversion, archived and no-negative rules). Stock history shows *Used 150 g in cooking* with the note *Lunch, 2026-12-09* |

### What was built

- **Database** (`20261210000400_cooking_stock_deduction.sql`, lint follow-up `…000500`; additive):
  - `household_preferences.offer_stock_deduction_on_confirm` (boolean, default true; admin-editable).
  - `cooking_history.stock_deducted_at`, `stock_deducted_by`.
  - `stock_transactions.cooking_history_id` (no foreign key: the ledger is append-only and outlives a removed confirmation), reason `'cooking'` added to the allowed reasons, and a check that `cooking` rows are always `consume` rows linked to a history record (and only those are linked).
  - `mm_apply_stock_change` gained a 9-argument version that records the link; the original 8-argument signature now delegates to it, so manual changes, purchases and unit changes behave exactly as before. Neither is callable by clients.
  - `deduct_cooking_ingredients(history, lines, expected_updated_at)`: locks the confirmation; refuses outsiders, cooks, members without stock permission, an already-deducted meal (`MMDED`), a changed confirmation (`MMSTL`), *Didn't cook*, an empty list, lines without quantity or unit, duplicate items, and any item not linked to a dish recorded as cooked. Applies every line through the shared write path; one failing line (e.g. would go negative, no conversion, archived, not counted) rolls back the whole deduction. Marks the confirmation as deducted. Realtime: `stock` and `history` areas bump through the existing triggers.
- **App:**
  - `src/domain/stock/deduction.ts`: builds the list from cooked dishes + links + stock (never guessing), and validates each edited line like the database does.
  - **Deduct ingredients from stock?** sheet (`DeductSheet`), opened by `useDeductionOffer` after a confirmation, or from History.
  - **Meal History:** *Stock deducted* label; **Deduct ingredients** for counted meals not yet deducted (people who can change stock).
  - **Settings → Kitchen stock:** *Offer to deduct ingredients after cooking* (admins; on by default).
  - Stock item history labels cooking rows.
- **Unchanged:** planning, drafts, suggestions, approval, confirming and *Didn't cook* never touch stock. M8 behaviour is the same apart from the optional sheet after a confirmation.

### Tests and results (10 Dec 2026)

| Check | Result |
|---|---|
| Typecheck, lint (0 warnings), Prettier | ✅ Passed |
| Unit / component tests | ✅ 363 passed (+28 since M8: 16 in `src/domain/stock/deduction.test.ts` (only cooked dishes' items, configured amount pre-filled and ticked, unknown amount empty/unticked/flagged, summing per item in one or mixed units, item conversions and missing conversions, one unknown link makes the item unknown, not-counted and archived never ticked, unlinked dishes, line validation incl. over-stock and too-small amounts); 12 in `src/features/history/deduct-ui.test.tsx` (offer after *cooked as planned* with only cooked dishes, Skip writes nothing, exact edited payload incl. a typed unknown amount, over-stock and empty amounts block, `MMDED` shows "already deducted", no offer for *Didn't cook*, with the preference off, without stock permission, or when no cooked dish has links, partial lists only the recorded dishes, History badge and action only for counted undeducted meals, correcting a deducted meal warns and doesn't offer)) |
| Database tests (PGlite, real Postgres) | ✅ 281 passed (27 new in `tests/db/deduction.test.ts`: preference default and admin-only; ledger link check; manual changes still unlinked; internal path not callable; **planning, drafts, approval, confirming and didn't-cook create no transactions**; **skip leaves stock and the record untouched**; non-cooked planned dish and unlinked item refused; **no quantity/unit → refused (never guessed)**; empty, duplicate, zero, malformed lines refused; unit without conversion refused; **all-or-nothing rollback** when one line would go negative; stale record refused; **approved, edited lines recorded exactly** as consume/cooking with the link, note and user; **repeated submission refused** (with old, new or no version) and nothing changes; **corrections keep the mark and never re-deduct or reverse**; didn't-cook refused; menu-changed uses only the dishes cooked; archived and not-counted items refused; cook, outsider, other household and other household's item refused; member refused when stock edits are off; anon can't execute; realtime bumps; removing a confirmation keeps the ledger rows). The M7 lock test was updated for the two `mm_apply_stock_change` signatures |
| Browser tests (Playwright: desktop, Pixel 7, 360 px) | ✅ 232 passed, 8 skipped by design (15 new = 5 scenarios × 3 viewports: edit, untick and type an unknown amount → exactly 2 ledger rows linked to the record → *Stock deducted* in History → a correction doesn't deduct again; Skip leaves stock unchanged, *Didn't cook* offers nothing, deduct later from History; partially cooked lists only what was cooked and an unknown amount can't be deducted until typed; another phone deducted first → refused, stock unchanged; preference switched off in Settings → no offer, History action still there) |
| Production build | ✅ Passed |
| Migrations local vs live | ✅ 22 / 22 match |
| `supabase db lint --remote` | ✅ Clean (after `…000500`; `…000400` had an untyped `'{}'` array initialiser) |
| Live read-only checks | ✅ Before pushing: 0 stock transactions and 0 history rows, so the reason-check change touched no data. After: the existing household has the offer on; 0 stock transactions, 0 history rows, the 3 meal plans unchanged; `deduct_cooking_ingredients` executable by signed-in users only (not anon); both `mm_apply_stock_change` signatures by no client role; the cooking-link check is in place |

### Limitations, deferred items and things not verified

- **Not tested by hand on the live app** (manual QA deferred to M10).
- Seeded dish links have **no quantities** (M7 decision), so until the household enters amounts on Dishes → ingredients, every line starts as *Quantity not set* and nothing is pre-filled.
- If the offer can't be decided yet (stock permission or links still loading on a slow connection), it is not shown; the meal can be deducted from History.
- Removing a deducted confirmation keeps its ledger rows (the ledger is append-only) but drops the "deducted" mark with the record. Recording that meal again starts a new record that could be deducted again; the confirm sheet warns before removal. Corrections (Change) keep the mark.
- No automatic reversal: a wrong deduction is fixed with Adjust/Add on the stock item.
- Deducted amounts are what the person approved; there is no per-person portion scaling.
- Activity log: still not built.

### How to test M9 (for the deferred QA pass, on the live app)

1. **Set up:** Dishes → Roti → link *Atta* 150 g; Rice → link *Rice* 200 g; Bhindi → link *Cooking Oil* with no amount. Kitchen Stock → Adjust Atta to 1 kg, Rice to 2 kg, Cooking Oil to 1 L.
2. **Offer:** plan yesterday's lunch Bhindi + Roti + Rice. Dashboard → **Cooked as planned** → expect *Deduct ingredients from stock?* with Atta 150 g and Rice 200 g ticked, Cooking Oil unticked and *Quantity not set*, and nothing for dishes not cooked.
3. **Edit and approve:** change Atta to 0.2 kg, untick Rice, type 15 ml for oil → **Deduct 2 items**. Expect Atta 0.8 kg, Oil 0.985 L, Rice unchanged; each item's history shows *Used … in cooking* with *Lunch, date*.
4. **Once only:** Meal History → that lunch shows *Stock deducted* and no *Deduct ingredients*. **Change** it → expect the "already deducted" note; save a correction → no new offer, stock unchanged.
5. **Skip:** confirm another cooked meal → **Skip** → stock unchanged; History shows **Deduct ingredients** for it.
6. **Partial / didn't cook:** plan a lunch, **Partially** → untick Roti → only the remaining dishes' items appear. **Didn't cook** another meal → no offer.
7. **Over stock:** in the sheet type more than is recorded → *More than the recorded stock* and Deduct disabled.
8. **Two phones:** open the same offer on two phones (or History → Deduct on both) → deduct on one → the other says *already deducted*; stock deducted once.
9. **Permissions:** as admin turn off *Members can change stock* → a member confirming a meal gets no offer and no History action. A cook sees neither.
10. **Preference:** Settings → Kitchen stock → untick *Offer to deduct ingredients after cooking* → confirming shows no offer; History still has the action.
11. **Never automatic:** plan, save drafts, run suggestions, approve, confirm without deducting → Kitchen Stock unchanged.

## M8 — Cooking History, Daily Confirmation, Analytics & Smart Suggestions (10 Dec 2026)

Built from the plan the owner approved on 10 Dec 2026, using the defaults listed there.

### Decisions taken (defaults from the approved plan, plus implementation details)

| # | Topic | What was built |
|---|---|---|
| 1 | Repeat windows | Lunch main **7 days**, dinner dishes **7 days** (admin-editable, 0–30). A main dish is also never suggested on the day before or after, whatever the window |
| 2 | Tag limit | **Paneer**-tagged dishes at most **2 a week** (tag and number editable; "No limit" allowed). Set for the existing household and every new one |
| 3 | Lunch category balance | On by default: the category of the lunch on the day before or after is avoided **when another category still has a candidate** |
| 4 | Past drafts | Shown in the confirmation card with a Draft label and can be confirmed |
| 5 | Confirming today | Allowed. Future dates are refused by the database |
| 6 | Outside food / skipped / fasting meals | Not asked about. Any past meal (planned or not) can be recorded from History; an unplanned one is recorded as **Menu changed** |
| 7 | Permissions | Admins and members confirm cooking and use suggestions; the cook role only reads. **Rules and suggestion settings: admins only.** Deleting a confirmation: admins only |
| 8 | "Prefer dishes in stock" | Not built (optional in the plan) |
| 9 | Look-back | The existing `confirmation_lookback_days` (default 3) now drives the dashboard card: today plus the previous 3 days. Admin-editable (1–14) |
| 10 | Outcome values | `cooked_status` has exactly the four outcomes (the schema draft also listed `outside_food` and `cook_holiday`, which are plan statuses, not cooking outcomes) |
| 11 | Suggestion settings storage | Separate typed columns instead of one `suggestion_settings` JSON column, so the database checks every value and the limit tag is a real foreign key |
| 12 | Dinner suggestions | One dish from a **dinner** category. "Other" categories (e.g. Dal) are never suggested on their own; saved combinations are not used by the engine yet |
| 13 | Fill My Week | Fills **empty** meals only (approved and draft meals are left alone). Quick and Random can replace an existing meal only after the person ticks "Replace it"; the replacement is a draft |
| 14 | Approval | Explicit: **Approve** per draft or **Approve all** (Suggestions page), and **Approve N drafts** for the week (Planner). Opening a draft in the editor and saving it also approves it, as before. Incomplete drafts (lunch without a main) are reported, not approved |

### What was built

- **Database** (`20261210000100_cooking_history.sql`, `20261210000200_meal_rules_suggestions.sql`, lint follow-up `…000300`; all additive):
  - `cooking_history` (one row per household, date and meal) and `cooking_history_items` (only what was actually cooked, with a snapshot of the dish and category names, so renaming or archiving a dish never rewrites history). A dish used in history can't be deleted.
  - `confirm_cooking(date, meal, outcome, items, notes, expected_updated_at, plan_updated_at)` is the **only** way into history. *Cooked as planned* copies the plan's dishes; *Partially cooked* keeps only ticked plan dishes (others are refused); *Menu changed* applies the planning lunch rules (exactly one main from a lunch-main category, accompaniments only from accompaniment categories, no Dal as a main, no custom main); *Didn't cook* records no dishes. Future dates are refused. Confirming an already-confirmed meal without its version is refused (`MMHST`), and a stale correction or a plan changed meanwhile is refused (`MMSTL`).
  - `meal_rules` (household-created, none preloaded; trigger: always / Jain parva with optional Sud or Vad / weekday / holiday type; optional lunch or dinner; effect: never suggest / prefer (strength 1–5) a tag, category or dish, or set the meal to fasting / skipped / eating out). The database checks that each rule's fields fit together; deleting the targeted tag, category or dish deletes the rule.
  - Suggestion preferences on `household_preferences` (repeat windows, limit tag and count, category balance, default lunch accompaniments).
  - `save_suggested_plans` writes **drafts only**, never on a cook-holiday weekday or a past date, and never replaces an existing meal unless asked for that meal (an approved one also needs the version the person saw). Everything skipped is reported back.
  - `approve_meal_plans` approves drafts at the version the person saw; already-approved, changed, incomplete or unknown meals are reported.
  - Realtime: new `history` area; rules travel with `settings`.
- **Suggestion engine** (`src/domain/suggestions.ts`, runs on the device because the Jain dates are calculated there): hard filters (cook holidays, past dates, archived dishes, rule exclusions, repeat window from **confirmed** cooking plus plans from today on plus its own picks, adjacent days, tag limit per week), then scoring (days since last cooked, lunch-category share over 14 days, prefer rules, favourites) and a seeded weighted pick. *Regenerate* = new seed. *Random* = a uniform pick after the hard filters. Unconfirmed past plans are ignored.
- **Dashboard:** "Was it cooked?" card with four one-tap outcomes per meal (*Partially* opens a tick-list; *Menu changed* opens the usual lunch or dinner picker).
- **Meal History page:** confirmed and unconfirmed meals by date, record or correct any past meal (corrections are sent with the loaded version; admins can remove a confirmation), and an **Analytics** tab for 7, 15 or 30 days (meals cooked, share that followed the plan, each outcome, most and least cooked, popular dinners, repeats with the closest gap, lunch categories, and active dishes not cooked in the period). Analytics read **confirmed history only**.
- **Smart Suggestions page:** Fill my week (choose the week and the meals), Quick (three alternatives for one meal) and Random, with reasons for each suggestion, *Regenerate*, *Save as drafts*, and a "Drafts waiting for approval" list with Approve / Approve all.
- **Planner:** drafts created by suggestions show **Suggested** next to Draft; **Approve N drafts** for the visible week.
- **Settings:** *Suggestions and cooking confirmation* card and *Meal rules* card (admins edit; others read).
- **Nothing in M8 changes kitchen stock.** The optional deduction step after confirmation is M9.

### Tests and results (10 Dec 2026)

| Check | Result |
|---|---|
| Typecheck, lint (0 warnings), Prettier | ✅ Passed |
| Unit / component tests | ✅ 335 passed (+42 since M7: 25 engine, rules, pending-confirmation and analytics tests in `src/domain/suggestions.test.ts` (never Sunday or past, never existing meals, exactly one lunch main and never Dal, default accompaniments only when set, no repeats within the window across a filled week, confirmed vs unconfirmed vs didn't-cook history, upcoming plans count but the replaced meal doesn't, adjacent-day rule with a 0-day window, Paneer limit per week, lunch category balance, exclude/prefer/inactive/set-status/holiday rules, determinism and regenerate, quick alternatives, random only from allowed dishes, analytics counts, repeats, categories, not cooked); 16 component tests in `src/features/history/history-ui.test.tsx` (confirmation card order and window, one-tap outcomes with the plan version, partial tick-list, menu-changed lunch picker, cook read-only, history page and analytics from confirmed history only, corrections with the loaded version, Fill my week drafts without Sunday, regenerate, quick replace confirmation, explicit approval, cook blocked, rule creation, member read-only); 1 realtime-area test) |
| Database tests (PGlite, real Postgres) | ✅ 254 passed (35 new in `tests/db/history.test.ts`: all four outcomes; partial = ticked plan items only; menu-changed lunch rules (no accompaniment-only, no Dal main, no two mains, no custom main); didn't-cook has no dishes; as-planned needs a planned meal; past drafts; future refused, today allowed; double confirmation refused, correction with the version, stale correction refused, one row per meal; plan changed meanwhile refused; unknown outcome and other household's dish refused; cook, outsider and other household refused; no direct insert/update; household isolation; admin-only delete; anon denied; unconfirmed plans create no history; **no stock transactions**; dish in history undeletable and rename keeps the snapshot; history realtime bump; rules: none preloaded, admin-only writes, shape checks, cross-household target refused, cascade on tag delete; suggestion defaults incl. Paneer limit, admin-only, range checks, tag FK and set-null on delete; save as drafts with source, never Sunday or past, existing approved/draft kept unless asked, approved needs the version, manual source and cook-holiday status refused, cooks/outsiders refused, lunch rules still enforced, no history or stock written; approval at the version, stale/incomplete/approved/unknown reported, cooks/outsiders/other households refused) |
| Browser tests (Playwright: desktop, Pixel 7, 360 px) | ✅ 217 passed, 8 skipped by design (21 new = 7 scenarios × 3 viewports: the four outcomes from the dashboard → history labels → analytics count only confirmed; **two-phone realtime** confirmation and a correction with the loaded version; cook read-only; Fill my week → drafts only, Sunday skipped, approved meal kept, no repeats → Suggested in the planner → Approve; Quick asks before replacing an approved meal; recently confirmed dish not suggested while an unconfirmed plan doesn't count; a weekday rule set in Settings turns Monday dinner into Fasting, and members can't change rules) |
| Production build | ✅ Passed |
| Migrations local vs live | ✅ 20 / 20 match |
| `supabase db lint --remote` | ✅ Clean (after `…000300`) |
| Live read-only checks | ✅ 0 history rows, 0 rules, the 3 existing meal plans unchanged, 0 stock transactions; the existing household's Paneer limit was set; `confirm_cooking`, `save_suggested_plans`, `approve_meal_plans` are executable by signed-in users only (not anon); the internal helpers `mm_household_today` and `seed_suggestion_settings` by no client role |

### Limitations, deferred items and things not verified

- **Not tested by hand on the live app** (manual QA deferred to M10).
- Rules are matched against the Jain dates the calendar shows (Provisional until verified) and the holiday types the household has chosen to show.
- The engine suggests one dish per dinner; saved combinations and the optional "prefer dishes in stock" bonus are not used.
- With a small catalogue and a 7-day window some dinners can't be filled; the page says *No dish fits the rules and repeat window* instead of repeating a dish.
- Analytics use the last 30 days; there are no charts beyond simple bars, and no export.
- Activity log: still not built.

### How to test M8 (for the deferred QA pass, on the live app)

1. **Confirm:** plan yesterday's lunch and dinner. Dashboard → *Was it cooked?* → **Cooked as planned** for lunch. Dinner → **Menu changed** → pick another dish → save. Expect both gone from the card.
2. **Partial / didn't cook:** plan a lunch with Roti and Rice for two days ago → **Partially** → untick Rice → save. Plan a dinner → **Didn't cook**.
3. **History:** Meal History → expect the outcome labels; a planned meal nobody confirmed shows *Not confirmed*. **Change** a confirmation; as admin, remove one. Record an unplanned meal for an earlier date.
4. **Analytics:** Analytics tab → 7 / 15 / 30 days. Expect only confirmed meals counted; a *Didn't cook* meal is counted under its outcome but its dishes are not.
5. **Fill my week:** Smart Suggestions → next week → Suggest. Expect no Sunday, no dish twice, at most 2 Paneer dinners, and nothing over meals already planned. Regenerate → different picks. Save → Planner shows *Draft* + *Suggested* → **Approve**.
6. **Quick / Random:** pick a date that already has an approved meal → Suggest → expect *Save as draft* disabled until *Replace it* is ticked.
7. **Rules:** Settings → Meal rules → "On Chovdas, dinner: never suggest Paneer" → Fill a week containing Chovdas → expect no Paneer that evening. Add "Every Saturday, dinner: Fasting" → expect Saturday dinner suggested as Fasting.
8. **Two phones:** confirm a meal on one phone; the card on the other updates within seconds.
9. **Stock:** confirm several meals; expect Kitchen Stock unchanged.

## M7 — Kitchen Stock & Grocery Inventory (9 Dec 2026)

### Decisions taken where the brief and the existing plan differed

| # | Topic | What was built, and why |
|---|---|---|
| 1 | Scope | The brief covers the plan's M7, the old **M8 (Shopping List)** and the planning half of the old **M10**. All three were built in M7. The remaining milestones were renumbered on 10 Dec 2026 (see *Current phase*) |
| 2 | Low-stock items on the list | The plan had an automatic trigger. The brief says suggestions must be **reviewed and editable before adding**, so there is no automatic adding: the Shopping page offers a "low or out of stock" review sheet. The server re-checks the rule |
| 3 | Who may change stock | New preference **Members can change stock** (default **on**), separate from the dish-catalogue permission (default off). Admins always can; the cook role can only view. Dish ingredient links follow the catalogue permission. Shopping: admins and members |
| 4 | Expiry warning | Default **7 days** (the schema draft said 3); editable in Settings, overridable per item |
| 5 | Fruit links | Kacha Kela and Pakka Kela were added as stock items (pieces) so the three fruit sabzis can link to their fruit. Links have **no quantity** |
| 6 | Not counted in the planner check | Reported as **Not counted**, not "missing", so it is never assumed to be out of stock. Not pre-selected |
| 7 | Drafts in the ingredient check | **Owner decision 10 Dec 2026:** approved meals only by default. Draft meals are listed separately with a **Draft** label and an *Include draft meals* option. Even when included, draft needs are never pre-ticked or pre-filled: approved meals decide what is pre-selected, and anything extra from drafts reaches the list only by the person's own tick or edit. Rows affected by drafts carry a Draft label and show what approved meals alone need |
| 8 | Prices, suppliers, budgets | Not built (brief) |
| 9 | Starter onboarding checklist | Not built. Starter items are seeded for every household as Not counted. Unwanted items can be archived |

### What was built

- **Database** (`20261209000500_kitchen_stock.sql`, `20261209000600_shopping_and_ingredients.sql`, lint follow-up `…000700`; all additive; details in DATABASE_SCHEMA implementation log and M7 notes):
  - Units (kg, g, L, ml, Pieces, Packets, Containers, plus household custom units); categories; storage locations; items; per-item conversions; append-only ledger; shopping lists and lines; dish ingredient links.
  - Starter data for the existing household and every new one: 6 categories, 58 items (Butter once, under Dairy), all **Not counted**; default list "Shopping list"; the 3 fruit-sabzi links.
- **Security and integrity:**
  - Quantities change **only** through security-definer RPCs: `record_stock_transaction`, `change_stock_unit`, `confirm_purchase`. Each one locks the item row, validates on the server, converts units (only kg↔g, L↔ml, or a conversion the household entered), refuses negative stock (`MMNEG`) and non-convertible units (`MMUNT`), and writes a ledger row (item, type, delta, before, after, user, time, note).
  - Clients are never granted the `quantity` or stock-unit columns. The ledger cannot be updated or deleted, even by the table owner.
  - Shopping lines can only be added through `add_shopping_items`, which skips duplicates. A purchase stays all-or-nothing (stock and line together), and a line can't be bought twice (`MMPUR`).
  - Everything is household-scoped by RLS. Item deletion is admin-only (archiving is preferred).
- **Kitchen Stock page** (`/stock`):
  - Overview counts that are also filters; search; status filter (All, Low, Out, Expiring soon, Expired, Not counted, In stock, Archived); a list grouped by category with quantity, low threshold, expiry text and status badges.
  - **Add / Consume / Adjust** on each row. The sheet shows a before → after preview, any unit the item can use, and an expiry date when adding.
  - Consuming more than recorded is blocked and offers **Adjust stock**; a not-counted item opens on Adjust.
  - **New item** form (new category, custom unit). Item detail with status, details, unit conversions ("1 packet = 0.5 kg"), stock-unit change (automatic for kg↔g / L↔ml, otherwise a recount), archive/restore, and **recent changes** with who and when.
- **Shopping List page** (`/shopping`):
  - Default list plus optional extra lists (create, archive).
  - Manual entries with quantity, unit and notes; a typed name that matches a stock item links to it.
  - Review sheet for low/out-of-stock suggestions, pre-filled with each item's usual amount and editable.
  - Edit and remove pending lines.
  - **Bought** opens a confirmation with the received amount and a stock preview. Custom lines can link to an existing stock item, create a new one, or stay untracked. "Recently bought" history.
- **Menu Planner integration:**
  - The dish sheet (Food Inventory) has **Ingredients from stock**: link items with an optional per-meal quantity.
  - The planner's **Ingredients** button compares the week's planned meals with stock (Enough / Not enough / Out of stock / Not counted / Quantity unknown / Units don't match). The person ticks what to add (source "Meal plan" with the date range).
  - **Nothing in planning changes stock.**
- **Dashboard:** the placeholder card is now the Kitchen stock summary (same counts as the stock page, the items needing attention, and the number of lines on the shopping list).
- **Settings:** new Kitchen stock card (members can change stock; warning days before expiry), admin-only.
- **Realtime:** new `stock` and `shopping` areas; another phone sees stock and list changes without reloading.

### Tests and results (9 Dec 2026)

| Check | Result |
|---|---|
| Typecheck, lint (0 warnings), Prettier | ✅ Passed |
| Unit / component tests | ✅ 288 passed (41 new: unit conversion and rounding parity with SQL, parsing and limits, status and expiry rules incl. per-item warning days, counts, low-stock suggestions, requirements comparison (sums, shortfall, unknown, incompatible, conversions, archived, statuses that count), realtime areas, error messages, and 18 component tests for the stock page, sheets, shopping page, purchase flows, dashboard card and the planner ingredient check) |
| Database tests (PGlite, real Postgres) | ✅ 219 passed (43 new in `tests/db/stock.test.ts`: seed contents, Butter once, all Not counted, fruit links with null quantity, add/consume/adjust ledger rows, ledger invariant (quantity = last `after` = sum of deltas), negative prevention, not-counted consume, kg↔g, L↔ml, tiny amounts, packets need a conversion, no redefining automatic pairs, expiry only on add, archived items, interleaved updates from two phones (no lost update), row lock present, no direct quantity/unit writes, append-only ledger even for the owner, unit change (automatic and recount), custom units isolated, members' item edits and validation, household isolation for reads and RPCs, the members-can-change-stock preference, admin-only preferences, anon denied on all 9 tables and the RPC, duplicate-free shopping lines, low-stock rules, list writes never touch stock, pending vs purchased line rules, extra lists, atomic purchase incl. rollback, buy-twice refused, link and create items on purchase, cross-household purchase and link refused, ingredient link permissions and cross-household refusal, **planning creates zero stock transactions**, realtime area bumps, new household seeding and household delete cascade). The M4 guard test was made precise for the new sync areas |
| Browser tests (Playwright: desktop, Pixel 7, 360 px) | ✅ 196 passed, 8 skipped by design (24 new = 8 scenarios × 3 viewports: count/consume in grams/negative refused/packets/history; status filters and the expiry warning setting; read-only member; reviewed suggestions → no duplicate → purchase into stock; untracked and new-item purchases; link ingredient → planner check → selective add with stock untouched; dashboard card; **two-phone realtime** for stock and shopping) |
| Production build | ✅ Passed |
| Migrations local vs live | ✅ 17 / 17 match |
| `supabase db lint --remote` | ✅ Clean (after `…000700`) |
| Live read-only checks | ✅ The existing household got 6 categories, 58 items (0 counted), 1 default list and 3 ingredient links; its 3 meal plans are unchanged; 0 stock transactions; internal helpers and seed functions are not executable by any client role; anon can't execute any stock or shopping RPC |

**Follow-up (10 Dec 2026, draft meals decision):** frontend-only change (no migration). Unit/component 293 passed (+5: draft comparison rules, approval split, draft section and opt-in), DB 219 passed, browser 196 passed / 8 skipped (the planner scenario now also covers a draft meal on all three viewports), build passed. Also fixed a date-dependent M6 browser test: the fake server now uses the same frozen clock as the page for invite expiry (test-only change in `tests/e2e/fake-sharing.ts` / `fake-supabase.ts` / `sharing.spec.ts`).

### Limitations, deferred items and things not verified

- **Not tested by hand on the live app** (manual QA deferred to the end by the owner). Live behaviour is covered by the migrations' live checks, the Postgres tests and the fake-backed browser tests.
- **True parallel concurrency** can't be run in PGlite (single connection). The tests prove interleaved updates are applied to the latest value and that every write path takes a `FOR UPDATE` row lock. Two real sessions racing on the hosted database were not exercised.
- The app's unit-conversion preview mirrors the SQL rules (tested in isolation). The database result is what is recorded, and it is shown after saving.
- One expiry date per item (no batches). Adding stock with an expiry date replaces the item's date.
- Not built (deferred): starter checklist onboarding, a "quick update" search box on the dashboard, editing or deleting categories, locations and custom units in the UI (the database allows it), offline shopping, purchase price/supplier, stock deduction after cooking confirmation (now M9), activity log.
- The ingredient check uses the visible week only (from today in the current week). Quantities are "per meal" with no servings scaling.

### How to test M7 (for the deferred QA pass, on the live app)

1. **Stock:** Kitchen Stock → everything shows Not counted. Potato → Consume: it opens on Adjust. Set 2 kg. Consume 500 g: expect 1.5 kg. Consume 2 kg: expect it blocked with **Adjust stock**. Open Potato: expect the two changes in Recent changes, with your name.
2. **Units:** Papad → Add: only packets are offered. Besan → details → add a conversion (1 packet = 0.5 kg) → Add 2 packets: expect +1 kg.
3. **Status:** set Rice's "Low when at or below" to 1 kg and record 0.5 kg; expect Low (list, filter and dashboard). Add Milk with an expiry date 3 days away: expect Expiring soon. Settings → Warn before expiry → 2: expect it no longer expiring.
4. **Shopping:** Shopping List → Review the low-stock suggestions → change the quantity → add. Add "rice" by hand: expect "already on the list". Bought → change the amount → confirm. Expect the line under Recently bought, and Rice's stock increased by that amount.
5. **Custom lines:** add "Candles" → Bought → Don't track. Add "Kokum" → Bought → New item → Masalas, g, 200: expect a new stock item with 200 g.
6. **Planner:** Food Inventory → Dal Fry → link Toor Dal 200 g. Plan Dal Fry this week (approved) → Planner → Ingredients: expect Toor Dal compared with stock. Tick it and add: expect a "Meal plan" line. Expect stock **unchanged**. Save another Dal Fry meal as a **draft**: expect it listed under *Draft* and not counted until *Include draft meals* is ticked; then the extra need is shown but not pre-ticked.
7. **Two phones:** open Kitchen Stock on both. Consume on one: expect the other to update within seconds. The same for adding a shopping line.
8. **Permissions:** as admin, turn off "Members can change stock"; on a member's phone, expect the stock page read-only.

## M6 — Sharing & Cook View (9 Dec 2026) — implemented; manual QA deferred

### Decisions assumed (the docs left these open; please confirm or correct)

| # | Question | What was built |
|---|---|---|
| 1 | `activity_log` is in the plan's M6 row but not in your M6 scope | **Not built.** Left for a later milestone |
| 2 | The `cook` member role exists in the enum | Invites and the members list offer **Admin and Member only**; the database refuses `cook` invites. The cook uses the Cook View link |
| 3 | How invites are delivered (no email service) | A **copyable / shareable link** `…/invite#<token>`, shown once. Send it on WhatsApp etc. |
| 4 | Invite expiry and uses | **7 days, single use** (database allows 1–30 days, 1–10 uses). Max 20 open invites per household |
| 5 | Accepting | The invitee signs in with their own email (existing code flow), sees the household name and role, and taps **Join household**. Already a member: nothing changes, the invite is not used up, and an admin invite never upgrades an existing member |
| 6 | Member management | Admins change roles (Admin/Member) and remove members; anyone can leave. The existing last-admin guard still applies |
| 7 | Cook session lifetime | **30 days** per device, never beyond the link's own expiry. Max 20 devices per link |
| 8 | Days shown to the cook | Chosen per link: today only up to today + 7 days (form default: today and tomorrow) |
| 9 | PIN | Optional, **4–8 digits**, recommended. Changing or removing the PIN signs every device out |
| 10 | Draft plans | The cook sees **approved meals only**; a draft shows as "Menu not final yet" |
| 11 | Realtime scope | Plans and saved combinations, dish catalogue, members, household settings and preferences, invites and cook links. The calendar is not live-updated (it refreshes on focus as before) |
| 12 | Realtime design | A per-household change signal (`household_sync`) instead of publishing `meal_plans` directly, because Realtime cannot filter or RLS-check DELETE events (it would leak deleted-row ids across households). Recorded in DATABASE_SCHEMA M6 notes |

### What was built

- **Database** (`20261209000300_sharing_cook_view.sql`, plus lint follow-up `…000400`; details in DATABASE_SCHEMA implementation log):
  - Tables `household_invites`, `cook_access_links`, `cook_link_sessions`, `household_sync`.
  - Admin RPCs for invites and links; `invite_preview` and `accept_invite` for signed-in users.
  - `cook_open_session`, `cook_get_menu` and `cook_end_session` for the cook (no account).
- **Security:**
  - Every token (invite, cook link, device session) is 32 random bytes, returned once and stored only as a SHA-256 hash.
  - PINs are bcrypt-hashed. Five wrong PINs lock the link for 15 minutes.
  - Revoking a link deletes its sessions immediately.
  - Hash columns are not readable by any client role, and clients cannot insert or update these tables directly.
  - Unknown, revoked and malformed links all give the same answer.
  - Tokens travel only in the URL fragment, which is never sent to a server, and are removed from the address bar once the page has loaded.
  - The cook's phone stores only the device session, never the link token or the PIN.
- **Household & Settings:**
  - **Members:** list, role change, remove, leave, plus an **Invite someone** section (Member/Admin) with a one-time link (copy / share) and open invites with revoke.
  - **Cook View:** create a link (name, optional PIN, days shown, prep notes on/off); each link shows status (Active / Revoked / Expired / Locked), PIN, "last used". You can change the days, add, change, reset or remove the PIN, revoke, and delete revoked links.
  - Destructive actions ask for a second tap.
- **`/invite` page:** works signed out; it keeps the token through the sign-in round trip for up to 24 hours on that device.
- **`/cook` page:** a standalone, read-only, large-type page.
  - Shows today plus the configured number of days, lunch and dinner with dishes, sides, plan notes and prep notes, and Cook Holiday / eating out / fasting states.
  - Refreshes on focus and every 5 minutes, and has a Refresh button.
  - **Close on this phone** signs the device out.
- **Realtime:**
  - Each open app subscribes to its household's change signal and refetches only what changed, so two open phones see each other's changes without refreshing.
  - Subscriptions are removed on unmount or household switch.
  - After a reconnect, or coming back from more than a minute in the background, everything is refetched once.
  - **M4 stale-write protection is unchanged:** an open meal editor keeps the version it was opened with, so saving over someone else's newer change is still refused (`MMSTL`), and replacing an approved meal still asks (`MMOVR`). This is proven end-to-end with two phones.

### Tests and results (9 Dec 2026)

| Check | Result |
|---|---|
| Typecheck, lint (0 warnings), Prettier | ✅ Passed |
| Unit / component tests | ✅ 247 passed (32 new: links/tokens, pending-invite storage, PIN rules, realtime area mapping, realtime hook subscribe/filter/reconnect/cleanup/background, Settings members and cook-link cards, `/invite`, `/cook`, error messages) |
| Database tests (PGlite, real Postgres) | ✅ 176 passed (42 new in `tests/db/sharing.test.ts`: token and PIN hashing, role matrix, household isolation, hash columns unreadable, no direct writes, expired, revoked, used, malformed invites, existing-member no-op, PIN lockout and unlock, PIN reset signs devices out, revoke kills sessions, session and link expiry, menu content (approved only, no other household's data, no ids or emails, prep-notes switch, cook holiday), anon can execute exactly 3 functions, change-signal bumps and isolation, household delete still cascades) |
| Browser tests (Playwright: desktop, Pixel 7, 360 px) | ✅ 172 passed, 8 skipped by design (48 new: invites create, revoke and accept (signed out and in), invalid links, roles, member view, cook link with PIN, wrong PIN, lockout, revoke stops an open Cook View, read-only checks, **two-phone realtime**, **stale-write protection with two phones**, reconnect catch-up). The new spec also passed 6× repeated on all three viewports (288/288) |
| Production build | ✅ Passed |
| Migrations local vs live | ✅ 14 / 14 match |
| `supabase db lint --remote` | ✅ Clean (after `…000400`) |
| Live read-only checks | ✅ anon can execute only the 3 cook functions; only `household_sync` is in the Realtime publication; no client role can read `token_hash`, `pin_hash` or `session_hash`; the existing household got its sync row |

**Fixed along the way:** unit tests could open a real Realtime WebSocket (only `fetch` was blocked). It connected without a session, and anon has no access to `household_sync`, so no data was readable. The test setup now blocks WebSocket and replaces the Supabase client in every unit test. E2E builds already point at a non-existent fake host.

### Limitations and things not verified

- **Not tested against the live project with real accounts:** real invite acceptance by a second person, real Realtime between two phones, and the Cook View on a real phone. These are covered by the fake-backed browser tests and the Postgres tests only; the owner checklist below covers them.
- Realtime behaviour on the hosted service (RLS check per subscriber, reconnect after the phone sleeps) is implemented per the Supabase docs but only exercised against a fake socket.
- A cook-view lockout can be triggered by anyone who has the link (by design: the PIN protects a link that has leaked). An admin can reset it at once.
- Removed members are not notified in real time (they lose access immediately; their app shows the change on next load or focus).
- The Cook View is not yet an installable home-screen app (PWA is now M10); "Add to Home Screen" from the browser works as a bookmark.

### How to test M6 (owner checklist, on the live app)

1. **Invite:** Settings → Members → Invite as **Member** → Create invite link → Copy. Open it on a second phone with a different email, sign in with the code, tap **Join household**. Expect the household to open, and the person to appear in Members on both phones.
2. **Invite rules:** open the same link again from a third account; expect "already been used". Create another invite, **Revoke** it, open it; expect "not valid".
3. **Roles:** make the new person Admin, then Member again. Try to demote yourself while you are the only admin; expect it to be disabled.
4. **Realtime:** keep the Planner open on both phones. Plan a lunch on one; expect it to appear on the other within a few seconds, without refreshing.
5. **Stale edit:** open the same meal on both phones, save on phone B, then save on phone A. Expect "changed by someone else", and B's version kept.
6. **Cook View:** Settings → Cook View → New Cook View link, with PIN, today and tomorrow. Open the link on another phone (not signed in) and enter a wrong PIN: expect "4 tries left". Enter the right PIN: expect today's and tomorrow's meals, notes, prep notes, and no edit controls. Close the browser and reopen `/cook`: expect it still opens.
7. **Revoke:** revoke the link in Settings, then tap Refresh on the cook's phone. Expect "Link not working".
8. **Lockout:** on a new PIN link, enter 5 wrong PINs. Expect it locked for about 15 minutes. **Reset PIN** in Settings unlocks it.

## M5 — closure (9 Dec 2026)

The owner approved and closed M5 on 9 Dec 2026. All six audit corrections (below) were implemented.

Final results:

| Check | Result |
|---|---|
| Typecheck, lint, formatting | ✅ Passed |
| Unit and component tests | ✅ 215 passed |
| Database tests | ✅ 134 passed |
| Browser tests | ✅ 124 passed, 8 skipped by design |
| Production build | ✅ Passed |
| Local vs live migrations | ✅ All 12 match |
| Database lint (live) | ✅ Clean |

**Outstanding verification limitations. These were NOT completed:**
1. **Live cross-household leak probe not performed.** The owner declined the production write test. The fix (`20261209000200`) was reviewed, confirmed present on live by a read-only check of the function definition, and tested against the test database, where the leak test fails without the fix and passes with it. No behavioural test was run against the live database.
2. **Jain parva dates not yet compared with the printed Jain calendar.** Every calculated date stays labelled **Provisional** (or **Provisional · Needs review**) until an admin verifies it or imports the printed calendar.

All earlier M5 limitations and decisions below remain in force.

## M5 — audit corrections (9 Dec 2026)

After the owner's review of the M5 audit, the six required corrections were made. M5 is **not approved**; nothing from M6 was started.

| # | Issue | Status | Change |
|---|---|---|---|
| 1 | Central optional list shown as complete although Ahmedabad's 3 local picks are missing | ✅ Fixed | `supabase/seed/holidays/202{6,7}-central-dopt.json`: central optional coverage is now **partial**, with a note naming the missing Ahmedabad picks and Delhi's choices (Holi, Ram Navami, Janmashtami). New generated data migration `20261209000100`. The partial-list notice is now a visible info box ("Some holiday lists are incomplete"), with one line per list |
| 2 | Cross-household leak: the duplicate-date check ran before access control and named another household's date | ✅ Fixed | New migration `20261209000200`: `jain_entry_before_write` refuses anyone who is not an admin of the row's household (`42501`, no date named) **before** it reads any protected date. RLS policies and grants are unchanged |
| 3 | Unverified holidays (e.g. Bakri Eid "reported new date", 28 May 2026) looked like official public holidays on phones | ✅ Fixed | `groupHolidays`: public-holiday styling only for verified entries. Phone cells: a hollow red ring for unverified and a filled dot for verified. Desktop and week cells: red dashed-underlined name with "(unverified)". Type badges are neutral when unverified. Legend entry added |
| 4 | Flagged dates said only "Needs review" | ✅ Fixed | The label is now **"Provisional · Needs review"** everywhere: badge, day panel, dashboard, legend and screen-reader labels (`STATUS_LABEL`) |
| 5 | A superseded calculated date was hidden from its own day | ✅ Fixed | `supersededParvas()` in `provider.ts`. The calculated day shows a grey struck-through "(calc.)" label (phone: an outlined marker), a reference note in the day panel and a week-view line. It is never highlighted and never offered for verification. The protected day stays the highlighted, authoritative one |
| 6 | Calendar and import errors showed "Something went wrong" | ✅ Fixed | `toUserMessage`: the duplicate-date message (now "Sud Atham already has a protected date on 15 Jan 2027. Move or remove that date first."), import "Row N: …" errors, the 2000-row limit, the unimplemented-convention message, the admin-only import message and duplicate observances are shown as written. These reach only admins; non-admins get the generic permission message |

**Migrations applied to the live project (9 Dec 2026)**

| Migration | What it does | Checked before applying |
|---|---|---|
| `20261209000100_holidays_central_optional_partial.sql` | Regenerated from the central JSON. Idempotent upserts. | Diff against `…000600`: only the six central coverage rows change (notes; optional → partial). Holiday rows are identical |
| `20261209000200_jain_entry_admin_guard.sql` | Replaces `jain_entry_before_write()` only | Same logic plus the leading admin check and the readable message. The function's grants are re-revoked |

- **Dry run:** `db push --dry-run` listed exactly these two migrations. They were applied with `npx supabase db push --remote --yes`.
- **After applying:** `migration list` shows local = remote for all 12 migrations, and `db lint` is clean.
- **Live read-only checks:** the trigger contains the admin check before the date lookup; the central optional coverage is partial for 2026 and 2027; there are still 292 holiday rows, 1 of them unverified.
- **Not done on live:** a live *behavioural* re-test (an outsider insert inside a rolled-back statement). The Supabase CLI requires explicit owner consent for writing statements on production, and the owner declined it. The behaviour is proven on the database tests (below). See *M5 — closure*.

**Tests (9 Dec 2026)**

| Suite | Result |
|---|---|
| Typecheck, lint (0 warnings), format | ✅ |
| Unit + component | ✅ 215 (+10): superseded list, status label, unverified grouping, central-optional partial notice, error messages, and component tests for issues 1, 3, 4 and 5 |
| Database (PGlite) | ✅ 134 (+2). New: an outsider, member or cook writing next to a protected date gets `42501` and no date; an outsider's own household still gets its duplicate check; an outsider cannot probe observances. The central optional coverage is partial; both central data migrations re-run without duplicates. **With the fix migration removed, the leak test fails** (checked), so it really guards the fix |
| E2E (desktop, Pixel 7, 360 px) | ✅ 124 passed (+6), 8 skipped by design. Adds the superseded day, the readable duplicate-date refusal, "Provisional · Needs review" on 23 Dec, the incomplete-lists notice and the unverified holiday marker on a phone |
| Production build | ✅ |
| Screenshots (1280 px and 360 px) | ✅ Superseded 14 Dec / verified 15 Dec, hollow-ring unverified holiday, incomplete-lists notice, needs-review legend |

**Remaining limitations (accepted in the audit; unchanged)**
- "Remove verification" and observance delete have no confirmation step.
- If one CSV lists the same observance twice, the preview count differs from the result (no duplicate is created).
- Calling the import function directly (not through the app) accepts `infinity` and US-style dates; the app's parser rejects both.
- An admin calling the API directly can tag a verified date with an unimplemented convention.
- Two simultaneous admin writes of the same parva could both succeed.
- Calculation failures are not announced.
- The convention-switch behaviour can't be exercised while only one convention exists.

### How to re-test the corrections (in addition to the M5 checklist below)

1. **Issue 1:** Calendar → the blue "Some holiday lists are incomplete" box lists *Optional / restricted holidays (India (central government)) — The 3 optional holidays chosen locally for Ahmedabad are not included* and *Festivals (Gujarat)*. Turn off "Optional / restricted holidays" in Settings and the first line disappears.
2. **Issue 3:** on a phone, open May 2026. 27 May has a filled red dot and a red date. 28 May has a **hollow** ring and a normal date. Tap 28 May: "Unverified" badge, grey "Gujarat" badge, source "(not official)". On desktop, 28 May reads "… reported new date (unverified)" in red with a dashed underline.
3. **Issue 4:** 23 Dec 2026 (and 20 Feb 2027) show "Provisional · Needs review" on the day card and in the legend.
4. **Issue 5:** on 14 Dec 2026 tap **Matches printed calendar**, then **Move date** to 15 Dec.
   - 15 Dec: highlighted Sud Pacham, Verified.
   - 14 Dec: not highlighted; grey struck-through "Sud Pacham (calc.)" (phone: an outlined marker). Its panel says "Calculated Sud Pacham — superseded, for reference only … your protected date is Tue, 15 Dec".
   - The week view shows the same.
   - Afterwards, remove the test entry.
5. **Issue 6:**
   - With the 15 Dec entry still present, use **Add from printed calendar** on 16 Dec for Sud Pacham. Expect: "Sud Pacham already has a protected date on 15 Dec 2026. Move or remove that date first."
   - Import a CSV with an existing observance twice on the same date and save it manually again. Expect "This observance is already entered on that date."
6. **Issue 2** has no app-visible step: the app never lets a non-admin try. It is covered by the database tests; a live check needs your consent (see above).

## M5 — what was built

**Calendar engine** (`src/domain/calendar/`, runs on the device; no network)
- **Tithi** (`tithi.ts`, astronomy-engine 2.1.19, MIT):
  - The udaya tithi is the tithi in force at local sunrise: Moon–Sun elongation ÷ 12°.
  - Sunrise uses the household's latitude, longitude and timezone. The household chooses either the top edge of the sun (standard, with refraction) or the centre of the disc.
  - Kshaya (a tithi with no sunrise of its own) and vriddhi (a tithi spanning two sunrises) are detected from consecutive sunrises.
  - `COMPUTATION_VERSION = tithi-engine/1`.
- **Conventions** (`conventions.ts`): only `provisional_basic` is implemented, as approved.
  - Only Pacham, Atham and Chovdas, in Sud and Vad (tithis 5, 8, 14, 20, 23, 29).
  - A kshaya parva is observed on the previous day; a vriddhi parva on the second day.
  - **Needs review** (never guessed) when:
    - a Chovdas is next to a kshaya or vriddhi Poonam or Amas;
    - a parva boundary is within 15 minutes of sunrise; or
    - there is no sunrise.
  - Ek-tithi and Be-tithi are listed but cannot be selected ("Awaiting family confirmation"). The database also refuses them.
- **Provider** (`provider.ts`): the UI only uses the `JainCalendarProvider` interface, so the engine can later be replaced by an official dataset.
  - `mergeParvas` puts protected dates first: a verified, imported or manual date replaces the calculated date of the same occurrence (same paksha + parva within ±3 days).
  - When the two differ, both dates are shown.
- **Holidays** (`holidays.ts`): six distinct types (national, central gazetted, Gujarat public, optional/restricted, festival, bank), filtered by the household's regions and types.
  - The same holiday from several lists is grouped into one entry, with every type badge shown.
  - Coverage notices distinguish "not loaded" from "no holidays".
- **CSV import parser** (`importCsv.ts`):
  - Accepts ISO or DD/MM/YYYY dates; sud/shukla, vad/krishna; pacham/5/panchami, atham/8/ashtami, chovdas/chaudas/14/chaturdashi; observances by name.
  - Errors give line numbers. The downloadable template contains headers only, so example dates can never be imported by accident.

**Database** (see DATABASE_SCHEMA.md, implementation log; all three migrations are applied to the live project)
- `20261203000500_calendar.sql`:
  - Conventions; holiday-type preferences, with bank off by default.
  - Protected Jain dates and observances, admin-write and member-read under RLS.
  - Duplicate-occurrence guard `MMJCF`.
  - Import RPC: dry run, idempotent, reports conflicts and never overwrites.
  - Global holiday, source and coverage tables, read-only to signed-in users.
- `…000600` / `…000700`: holiday data migrations generated by `scripts/holidays-to-sql.ts` from source-cited JSON (`supabase/seed/holidays/`).
  - The generator refuses a "verified" row without an official source.
  - The SQL is idempotent. Re-running it was tested, and re-generating it today gives byte-identical files.
  - No service-role key is used.

**Calendar page** (`/calendar`)
- **Views:** Month and Week, with ‹ › navigation and Today. The URL keeps `?date=&view=`, so a day can be linked to.
  - The week follows the household's week start.
- **Month cells:**
  - day number and plain daily tithi (e.g. "Sud 7"), not highlighted;
  - Pacham, Atham and Chovdas as saffron labels: dashed when calculated, solid when verified, with ⚠ when they need review;
  - holidays in terracotta (public) or grey (optional and others), marked "(unverified)" where relevant;
  - Cook Holiday tint, today's circle and the selected-day outline.
  - On a phone, cells show coloured markers, and the details appear below the grid. On desktop the detail panel sits beside the grid.
  - Every cell has a spoken summary.
- **Selected day:**
  - tithi at sunrise, sunrise time and the location used;
  - kshaya tithis that day and any Poonam/Amas review note;
  - each parva with its status (**Provisional** / **Needs review** / **Verified**), source, kshaya/vriddhi adjustment, the tithi's start and end, and review reasons;
  - observances; holidays with type badges, region, Verified/Unverified, description and source link (non-official sources say so);
  - lunch and dinner from the planner, with **Open in planner** (`/planner?date=…` opens that week).
- **Admin only:**
  - "Matches printed calendar" saves a calculated date as verified.
  - Move date (it becomes a manual entry) and Remove verification.
  - "Add from printed calendar" adds a parva date or a named observance.
  - **Import Jain calendar** sheet: paste or upload a CSV, see a preview (dry run), then import. It reports new, confirmed, unchanged and conflicting dates.
- **Notices:**
  - no location set (asks an admin to set it, and does not guess);
  - unimplemented convention;
  - a year's holiday lists not loaded or not verified;
  - partial lists (Gujarat festivals), combined into one line.

**Household & Settings → Calendar & cooking days** (previously read-only)
- Admins can edit:
  - pakshas (at least one);
  - convention (only implemented ones are selectable);
  - sunrise definition;
  - Cook Holiday weekdays;
  - week start;
  - holiday regions and types (bank off by default).
- The fixed rule "only Pacham (5), Atham (8), Chovdas (14)" is shown, not editable.
- Location and timezone stay in Household details (admin), as before.
- Members and cooks see the same values read-only. The database enforces this too.
- Saving refreshes the calendar, planner and dashboard.

**Dashboard:** the Calendar card now shows today's tithi, parva, observances and holidays, plus the next two weeks' parva dates and holidays, and a note when a year's holiday data isn't loaded.

**Unchanged:** M2–M4 behaviour. The only planner change is the optional `?date=` link target. Navigation now describes the calendar as "Jain tithis, Pacham / Atham / Chovdas, and Indian public holidays" ("household events" was not in the M5 scope).

## M5 — tests and results (3 Dec 2026)

| Suite | Result |
|---|---|
| Typecheck, lint (0 warnings), format | ✅ |
| Unit + component (jsdom) | ✅ 205 tests (+81 in M5). Tithi engine: naming, IST boundary, London vs Ahmedabad, disc-centre sunrise, the **30-date Drik Panchang Ahmedabad cross-check (all match: tithi equal, sunrise ≤ 2 min, tithi end ≤ 3 min)**, kshaya/vriddhi detection, yearly invariants. Conventions: synthetic kshaya/vriddhi/Poonam-Amas cases and the real 2026 year (12–13 of each parva per paksha, 28–31-day gaps). Merge, holidays, coverage and the CSV parser. 18 calendar/dashboard/planner-link component tests; 4 settings tests |
| Database (PGlite): migrations, RLS, calendar rules | ✅ 132 tests (+30 in M5): conventions, preferences, admin-only edits, protected dates (verify, ±3-day conflict, move becomes manual, source guard), household isolation, import (dry run, re-run idempotent, conflicts, bad rows), observances, cascade, holiday coverage, official-source rule, Bakri Eid pair, no 2028 data, read-only and anon denial, data migrations re-run without duplicates |
| E2E (desktop, Pixel 7, 360 px) | ✅ 118 passed (+24 in M5: 8 calendar scenarios × 3 devices), 8 skipped by design. Covers month view, verify→move→reload, import preview/import/re-run, settings→calendar, week view and planner link, dashboard, member read-only, and the phone layout (no sideways scroll; details below the grid) |
| Production build | ✅ (Calendar page chunk 8.8 kB gzip) |
| Live project | ✅ Migrations 0500–0700 applied; `migration list` shows local = remote for all 10; `db lint` clean; anon gets 401/42501 on all six calendar tables and the import RPC |
| Visual check (month, week, settings and dashboard at 1280 px and 360 px) | ✅ Two fixes made: parva labels no longer truncate in desktop cells, and the repeated per-year "partial festivals" notice is now one line |
| **Owner testing on the live project** | ⏳ Pending |

Acceptance criteria (the owner's M5 brief, sections A–E):

| Criterion | Evidence |
|---|---|
| A. Month and week views, prev/next, Today, date selection, day detail | Component + E2E (3 devices) |
| A. Tithi info; parva highlighting; holidays/festivals; Cook Holiday; responsive | Component: every December 2026 day has its tithi; exactly the calculated parva dates are highlighted, and no others. E2E phone layout test |
| B. Only Pacham/Atham/Chovdas, both pakshas, no other highlighting | Domain targets 5/8/14/20/23/29; component test checks every day of a month; pakshas setting tested (Vad off → no Vad parvas) |
| B. Local-sunrise tithi, household lat/lon/tz, swappable provider | Engine tests incl. London vs Ahmedabad and the 30-date cross-check; `JainCalendarProvider` interface |
| B. Ek/Be-tithi unimplemented | UI radios disabled; DB trigger refuses; provider calculates nothing for them (component test) |
| B. Kshaya → previous day, vriddhi → second day; Poonam/Amas flagged, not guessed | Convention tests (synthetic + real year); "Needs review" shown with the reason |
| B. Computed = **Provisional**; protected dates never overwritten | Calculated dates are never stored (D21). Protected rows win in the merge; import never overwrites (DB + E2E re-run) |
| B. No inferred festivals/observances; ready for printed-calendar import | No observances are generated. Import (CSV, dry run) + manual entry + verify, tested in DB, component and E2E |
| C. Distinct classifications; bank off by default | 6 `holiday_type` values; default preference excludes bank (DB + component + E2E) |
| C. Official GAD/DoPT sources; unverified labelled; no estimates as official | Generator refuses verified rows without an official source (DB test checks the live data). The one unverified row is labelled in cells, details and dashboard |
| C. Not-loaded years show a notice | `holiday_coverage`; 2028 notice (component + E2E) |
| D. Editable settings, permissions, shared and persistent | Settings tests (admin save, validation, member read-only); DB: member/cook updates refused; E2E settings→calendar |
| E. New migrations only; RLS; isolation; safe re-runs; no privileged keys; M2–M4 untouched | Applied migrations unchanged; DB isolation and anon tests; idempotent import and data migrations; no service-role key anywhere; all M2–M4 tests still pass |

## M5 — calendar data status (3 Dec 2026)

| Data | Status | Detail |
|---|---|---|
| Central government 2026 (DoPT OM F.No.12/2/2023-JCA, 3 Jul 2025) | ✅ **Official, verified** | 3 national, 11 central gazetted, 37 optional/restricted (incl. Delhi's 3 chosen optional holidays). Moon-dependent dates carry a note |
| Central government 2027 (DoPT OM, 16 Jul 2026) | ✅ **Official, verified** | 3 national, 11 central gazetted, 35 optional/restricted |
| Gujarat 2026 (GAD notification GS/22/2025) | ✅ **Official, verified** | 25 public, 40 optional, 19 bank; 13 "festival" rows = holidays the notification names but does not declare because they fall on a weekend |
| Gujarat 2027 (GAD GS/34/2026, corrected by GS/35/2026) | ✅ **Official, verified** | 18 public, 38 optional, 18 bank, 21 weekend-named festivals |
| 2026 Bakri Eid moved to 28 May | ⚠️ **Unverified** | The official list says 27 May (shown as verified). A news report (DeshGujarat) of a change to 28 May is shown as a separate **Unverified** row. The High Court change we found applies to courts only |
| Festivals beyond the official lists | ❌ **Not loaded** | Only festivals named in the GAD lists. The app shows "Partial list only" for Gujarat festivals. Calendarific is not used (see decisions) |
| Ahmedabad's 3 locally chosen central optional holidays | ❌ **Missing** (flagged in the app since 9 Dec) | Chosen each year by the local coordination committee; not found in an official source. The central optional list is marked partial, and the calendar says so |
| 2028 holidays | ❌ **Missing** | The app shows "2028: holiday data not loaded yet … not a complete list" |
| Jain parva dates (all years) | 🟠 **Provisional** (calculated) | Computed for the household location, the basic kshaya/vriddhi rule and the chosen sunrise definition. Some are marked **Needs review** (Poonam/Amas neighbours, near-sunrise boundaries). Nothing is verified until an admin verifies or imports from the printed calendar |
| Jain calendar cross-check | ✅ 30/30 | 30 Ahmedabad dates from Drik Panchang (third-party, retrieved 3 Dec 2026, including a vriddhi and two kshaya cases) match the engine. This is a cross-check, not ground truth |
| Jain observances (Paryushan, Samvatsari, Ayambil Oli, …) | ❌ **None loaded** | Not inferred, by design; they arrive with the printed-calendar import or manual entry |
| Printed Jain calendars 2026 and 2027 | ⏳ **Awaiting the owner** | Import path ready (Calendar → Import Jain calendar) |

## M5 — decisions for the owner to confirm

These were reported before implementation; the defaults below were applied and are easy to change.
1. **Festivals / Calendarific:** not used. Only festivals named in official GAD lists are shown (labelled partial). Calendarific would need an API key and is not an authority. *Default: leave it out.*
2. **Gujarati month name and Vikram Samvat:** not shown. Their month boundaries (amanta / purnimanta, adhik maas) need the same family confirmation as Ek/Be-tithi. *Default: wait.*
3. **Ahmedabad's 3 local central optional holidays:** not loaded, because no official source was found. *Default: add them if you can share the local circular.*
4. **D21: provisional dates are calculated, not stored** (a deviation from the schema proposal). This means a settings change never leaves stale rows. Only protected dates are stored. *Please confirm.*
5. **Household events** (`calendar_events`) are not part of M5. *Confirm they can wait (or drop them).*

## How to test M5 (manual checklist)

Use the live app as an **admin** unless noted. Today's date and the household location (Ahmedabad) are what the calendar uses.

**Calendar basics**
1. Open **Calendar**. The current month shows Monday first (or your week start), today is circled, and Sundays are tinted as Cook Holiday.
2. Use ‹ › and **Today**. Switch to **Week** and back. Reload the page; it stays on the same date and view.
3. Every day shows a plain tithi ("Sud 7", "Poonam", "Amas"). Only Pacham, Atham and Chovdas are highlighted, in both Sud and Vad, and labelled Provisional or Needs review.

**Jain dates against your printed calendar**

4. Pick 5–10 Pacham/Atham/Chovdas dates in December 2026 and January 2027 and compare them with the printed calendar. Note any that differ, especially the Needs-review ones. *This is the most important check.*
5. On a date that matches, tap **Matches printed calendar**. It shows Verified and stays after reload.
6. On a date that differs, use **Move date** (or verify, then move) to the printed date. It shows Verified · Entered by an admin, with "The calculation gives …".
7. Try **Add from printed calendar** for a parva or an observance (e.g. Samvatsari), then remove a test entry with **Remove verification** or the bin icon.
8. **Import Jain calendar:** paste a few rows from the printed calendar, **Check file**, read the preview, then **Import**. Import the same rows again: everything should be unchanged.

**Holidays**

9. 26 Jan, 15 Aug, 2 Oct 2026: National. Diwali / Christmas: Central and Gujarat badges, source link opens the official PDF.
10. 27 May 2026 is Bakri Eid (verified). 28 May shows the **Unverified** reported new date.
11. Open December 2027: a notice says 2028 holiday data isn't loaded.

**Settings** (Household & Settings → Calendar & cooking days)

12. Turn off Vad: Vad parvas disappear from the calendar. Turn it back on.
13. Turn on Bank holidays: bank holidays appear. Turn them off again.
14. Change Cook Holiday days or the week start: the calendar and planner follow. Restore Sunday / Monday.
15. Ek-tithi and Be-tithi cannot be selected.

**Other**

16. Dashboard: the Calendar card shows today's tithi and the next two weeks.
17. A day's **Open in planner** opens that week in the planner.
18. As a **member** (or cook): everything is visible, but there are no verify, import, add or save controls, and settings are read-only.
19. On a phone: the month fits the screen, and tapping a day shows its details below the grid.

## M4 — what was built

**Database** (migrations `20261203000200_menu_planner.sql`, `20261203000300_menu_planner_lint.sql` and `20261203000400_combination_dish_delete.sql`, all applied to the live project; `db lint --linked` clean; anon gets 401/42501 on the new tables and RPCs)
- **`meal_plans`:** one row per household, date and slot (lunch/dinner).
  - Statuses: *Planned*, *Unplanned*, *Cook holiday*, *Eating out / ordering in*, *Skipped*, *Fasting*, *Special*.
  - Approval: *Approved* or *Draft*.
  - Notes.
  - The database refuses a *Planned* meal on a cook-holiday weekday (Sunday by default; the weekdays come from Household Settings).
- **`meal_plan_items`:** dishes from the catalogue, or a custom name (dinner only).
- **The rules are enforced by the database itself, not just the app:**
  - **Lunch:**
    - At most one *main*, and it must come from a *Lunch main* category (Regular Sabzi / Kathol / Fruit Sabzi).
    - Accompaniments must come from *Accompaniment* categories, and any number is allowed.
    - **Dal can never be a lunch main.**
    - Nothing is ever added automatically.
  - **Dinner:** any number of dishes from *Dinner* or *Other* categories (so Dal is fine), plus custom dishes.
  - **An approved lunch** (planned or special) must have exactly one main. An approved planned dinner needs at least one dish. Drafts may be incomplete.
  - Only *Planned* and *Special* meals can have dishes.
  - A dish used in a plan can't be deleted (archive it instead).
- **Saving goes through one RPC, `upsert_meal_plan`, with overwrite protection:**
  - If someone else saved the same meal after you opened it, the save is refused (*stale edit*).
  - If you create a meal where an approved one already exists, the database asks for confirmation first.
- **`duplicate_meal_plans`:** copies a day, or a week (1–14 days), with a dry-run preview.
  - Approved meals at the destination are kept unless you choose to replace them. Drafts are replaced.
  - A *Planned* meal is never copied onto a cook holiday; it is reported as skipped instead.
- **Saved combinations** (`saved_combinations` + items, via `save_combination`) belong to the planner and are shared by the household. Lunch combinations must follow the same one-main rule. Deleting a dish deletes every combination containing it (owner decision 3).
- **No stock is touched.** Planning creates no stock rows or transactions. A DB test asserts there are no stock triggers.
- **Permissions:** admins and members plan; cooks can only read; other households see nothing.

**App: Menu Planner page**
- **Week view, Monday–Sunday** (week start comes from Household Settings), with previous/next/"This week" navigation.
  - Today is highlighted.
  - Sunday has a *Cook Holiday* badge.
  - Each meal shows its dishes (e.g. "Chana · Roti, Rice"), its status, a *Draft* badge and any notes.
- **Lunch editor:**
  - Step 1 is the main dish type (Regular Sabzi / Kathol / Fruit Sabzi; Dal isn't offered). Step 2 is exactly one main dish, using radio buttons, so two can't be picked.
  - Switching type clears the main; dishes are never combined.
  - Accompaniments are independent on/off chips. The hint reads "For Roti + Rice, choose both."
  - Favourites are listed first.
- **Dinner editor:** any number of dishes, with a search box and chips grouped by category, plus custom dishes.
- **Status menu ("What's happening?"):** on a cook holiday, *Planned* isn't offered and *Special* is the default.
- **Saving:**
  - **Save** stores an approved meal; **Save as draft** allows an incomplete lunch.
  - **Clear** asks for confirmation first.
  - If another member planned the same meal meanwhile, you're asked: **Replace it** or **Keep theirs**.
  - If your copy is out of date, you're offered **Reload the latest version**.
- **Combinations:** "Use …" applies a combination to the meal you're editing. "Save this lunch/dinner as a combination" suggests a name such as "Kobi + Roti + Rice". Combinations can be deleted.
- **Copy day / Copy week:**
  - Copy shows a preview first.
  - If approved meals would be replaced, it asks: **Replace them** or **Keep them, copy the rest**.
  - Cook-holiday skips are reported.
- **Cooks** see the plan and meal details read-only.
- **Dashboard:** the "Today's menu" card now shows today's lunch and dinner from the plan.

## M4 — tests and results (3 Dec 2026)

| Suite | Result |
|---|---|
| Typecheck, lint (0 warnings), format | ✅ |
| Unit + component (jsdom) | ✅ 124 tests (+35 in M4: meal rules, dates, errors, 17 planner/dashboard component tests) |
| Database (PGlite): migrations + RLS + planner rules | ✅ 102 tests (+32 for M4) |
| E2E (desktop, Pixel 7, 360 px) | ✅ 94 passed (+33 in M4: 11 planner scenarios × 3 devices), 8 skipped by design |
| Production build | ✅ |
| Live project: all three M4 migrations applied, lint clean, anon denied on new tables and RPCs | ✅ |
| Visual check (week, lunch and dinner editors at 360 px; week and dashboard on desktop) | ✅ |
| **Owner testing on the live project** | ✅ 3 Dec 2026, approved; M4 closed |

Acceptance criteria (IMPLEMENTATION_PLAN.md M4 row):

| Criterion | Evidence |
|---|---|
| Weekly planner | Component: Mon–Sun, today, week navigation. E2E: same on 3 devices |
| Lunch: exactly 1 primary from one eligible category + multiple accompaniments (UI + DB) | DB: second primary rejected; Dal / accompaniment / dinner dish as primary rejected; approved lunch with no primary rejected at commit; accompaniment from a lunch-main category rejected. Component + E2E: only 3 lunch-main types offered, one radio checked, switching category clears the main (no combining), Roti + Rice both selected, Dal never offered, nothing auto-added |
| Dinner: multiple / custom / combos | DB: several dishes + custom name; lunch-only dish rejected. Component + E2E: Pav Bhaji + Dal Fry + custom "Masala Khichdi"; combinations saved, listed and reused (lunch and dashboard) |
| Save / edit / duplicate, persistence | DB: upsert, edit, draft, copy day/week. E2E: plan → reload → still there; copy week keeps approved targets and copies the rest |
| Sunday Cook Holiday | DB: *Planned* on Sunday (and any configured weekday) rejected; copy never puts *Planned* onto Sunday. UI: badge, *Planned* not offered, *Special* default |
| Statuses, incl. unplanned meals | DB: every status; dishes only on planned/special. E2E: *Unplanned* and *Eating out* saved with no dishes |
| Overwrite protection | DB: stale edit (MMSTL) and unconfirmed overwrite (MMOVR) refused, confirm works. Component + E2E: "Replace it / Keep theirs" and "Reload the latest version" |
| Owner decisions 1–4 (3 Dec) | See *M4 — owner decisions* below; decision 3 required a change, now done and tested |
| No automatic stock deduction | DB: no stock tables or triggers touched by planning (asserted) |
| RLS / roles | DB: other household sees nothing and can't write; cook can read but not write; anon denied. E2E: cook view is read-only and sends no writes |

Fixes along the way:
- **Deleting a whole household failed** once plans existed, because the dish reference was checked mid-cascade. Fixed by making dish references *deferred* (checked at the end of the transaction), which also applies to the M3 dish → category link (D20). Single deletes of a used dish or category are still refused.
- The live linter flagged untyped `'[]'` literals in `duplicate_meal_plans`. Fixed by a follow-up migration (`…000300`); the applied migration was not edited.
- E2E fake sessions now have a far-future expiry, so tests can move the browser clock to a fixed date.

## M4 — owner decisions (3 Dec 2026)

Recorded from the owner's review of the M4 report. The implementation was checked against each one:

| # | Decision | Implementation |
|---|---|---|
| 1 | Dinner choices come only from *Dinner* and *Other* categories (Dal included). Lunch-only dishes are not listed for dinner; custom dinner entries are enough. | ✅ Already matched. Enforced in the DB (`validate_meal_item` rejects lunch-only dishes at dinner) and the UI (dinner picker lists dinner/other categories + custom input). No change. |
| 2 | A *Special* lunch must have exactly one main dish, like any lunch. | ✅ Already matched. The DB completeness check covers approved *planned* and *special* lunches; the editor shows the lunch picker for *Special* and requires one main. No change. |
| 3 | Deleting a dish removes every saved combination that contains it. Dishes used in actual meal plans stay protected; archive instead. | ⚠️ **Changed.** Previously only the dish was removed *from* a combination, leaving the rest (a lunch combination could lose its main dish), and the first M4 report overstated this. New migration `20261203000400_combination_dish_delete.sql` (live, lint clean) deletes the whole combination. If the dish is in a plan, the delete is refused and nothing changes, combinations included. The delete confirmation now says so, and the planner refreshes its combination list. Covered by 2 new DB tests (the main one fails without the migration) and a new E2E test. |
| 4 | Live multi-device updates wait for M6; keep the current overwrite protection. | ✅ Already matched. Stale-edit and overwrite-confirmation protection unchanged. Realtime is planned in M6. |

Other M4 scope notes:
- **Drafts:** manual saves are approved. *Save as draft* lets you keep an unfinished lunch; drafts are replaced without asking when copying. The suggestion engine (now M8) will create drafts for approval.
- **Cook View link** (no login, token + PIN) is M6. In M4 a signed-in *cook* member can read the plan.
- Meal **confirmation** ("was it actually cooked?") and history are now M8. Nothing in M4 counts as cooked.

## How to test M4

1. `npm run dev`, sign in, and open **Menu Planner**. You should see this week Mon–Sun, today highlighted, and Sunday marked *Cook Holiday*.
2. **Lunch:**
   1. Tap a weekday's Lunch and choose **Kathol → Chana**.
   2. Switch to **Regular Sabzi**: Chana disappears and nothing is combined. Pick **Kobi**.
   3. Turn on **Roti** and **Rice** and save. The card shows "Kobi · Roti, Rice". Reload and check it's still there.
3. Check that **Dal** never appears in the lunch editor.
4. With only Roti selected, **Save lunch** is refused, but **Save as draft** works and shows a *Draft* badge.
5. **Dinner:** add Pav Bhaji, Dal Fry and a custom dish, then save.
6. **Sunday:** open a meal. *Planned* isn't in the menu and *Special* is preselected. Try *Eating out*.
7. **Unplanned:** set any weekday meal to *Unplanned* and save.
8. **Combinations:** in a lunch, tap **Save this lunch as a combination**, then open another day and use it.
9. **Copy:**
   1. Use **Copy day** on a planned day, and **Copy week** onto next week.
   2. Plan one approved meal in the target first, to see the *Replace them / Keep them* question.
   3. A Sunday target is reported as skipped.
10. **Overwrite protection** (two tabs): open the same meal in both, save in tab A, then save in tab B. Tab B is offered **Reload the latest version**.
11. **Dashboard:** today's planned meals appear in *Today's menu*.
12. **Food Inventory:** try deleting a dish used in a plan. It's refused with "archive it instead".
13. Save a combination with a dish that isn't in any plan (e.g. a test dish you add), delete that dish in Food Inventory, and check the combination is gone from the planner.

## M3 — what was built

**Database** (`supabase/migrations/20261202000300_dish_catalogue.sql`, applied to the live project; `db lint --linked` clean; anon gets 401/42501 on all five new tables)
- **Categories** with a fixed type: *Lunch main*, *Accompaniment*, *Dinner*, *Other*. The type can't be changed after creation, because the M4 lunch rule depends on it.
- **Dishes:**
  - Name, description and preparation notes; names are unique per category, ignoring case.
  - Archive/restore (with `archived_at`).
  - A dish may only move to another category of the same type, and never into an archived category.
  - The category must belong to the same household; this is enforced by the database, not just the app.
- **Tags:** household-defined, with a colour. Only "Paneer" is seeded; no dietary tags are assumed.
- **Favourites:** per member and private.
- **Safe delete:**
  - A category that still has dishes can't be deleted.
  - Deleting a dish removes only its tag links and favourites.
  - From M4, dishes used in plans or history will be undeletable via the same foreign-key mechanism, and the app already explains "archive it instead".
- **Permissions (Q8):** admins edit; members edit only when an admin enables it; cooks never. Everyone can favourite.
- **Seed data:**
  - Contents: the full starter catalogue from DATABASE_SCHEMA.md §10, 6 categories and 44 dishes.
    - Regular Sabzi ×9.
    - Kathol ×6, including **Chana**.
    - Fruit Sabzi: Jamrukh / Kacha Kela / Pakka Kela **Sabzi**.
    - Main Accompaniments: Roti, Paratha, Bhakri, Rice.
    - Dal ×3, as *Other*, never a lunch main.
    - Dinner Options ×19.
  - Every new household gets it.
  - **Your existing live household was backfilled** by the migration, since it had no categories.

**App: Food Inventory page**
- Dishes are grouped **Lunch mains → Accompaniments → Dinner → Other dishes**. Each group explains its rule, e.g. "Lunch has exactly one main dish…" and "Optional with lunch. Any number…".
- Search covers name, description and tag names, ignoring case and accents. Filters: type, tags, favourites, show archived. There's a result count and a "Clear filters" empty state.
- One-tap favourite star, updated instantly and rolled back with a message if saving fails.
- **Add/Edit dish sheet:**
  - Fields: name, category (grouped by type), description, preparation notes.
  - Tags can be chosen or created inline.
  - Duplicate names are caught before saving.
  - When editing, only categories of the same type are offered.
  - Archive/Restore, and Delete with confirmation; a blocked delete is explained.
- **Categories manager:** add with a type (the type's rule is shown), rename, archive/restore. Delete is disabled while the category has dishes.
- **Tags manager:** add, rename, recolour, and delete with a confirmation that says how many dishes lose the tag.
- **Read-only mode** for members without edit rights: they can view dish details (including prep notes) and mark favourites.
- **Settings:** a new "Dish catalogue" card where admins toggle "Members can edit the dish catalogue" (off by default).

**Addition (3 Dec 2026, owner request): category reordering**
- In **Categories**, each category has ↑ / ↓ arrows that move it within its type (lunch mains, accompaniments, dinner, other). Types never mix; the arrows are disabled at the ends of each type.
- The new order appears instantly everywhere and is saved through one atomic database call (`reorder_categories`, migration `20261203000100`). It's stored on the household, so it **persists across reloads and every member sees it**.
- Only people who can edit the catalogue can reorder. If saving fails, the previous order comes back with a message.
- Up/down arrows were chosen over drag-and-drop: they work reliably with touch, keyboard and screen readers and need no extra library.

## M3 — tests and results (2–3 Dec 2026)

| Suite | Result |
|---|---|
| Typecheck, lint (0 warnings), format | ✅ |
| Unit + component (jsdom) | ✅ 89 tests (+30 in M3) |
| Database (PGlite): migrations + RLS | ✅ 70 tests (+31 for M3) |
| E2E (desktop, Pixel 7, 360 px) | ✅ 61 passed (+24 in M3), 8 skipped by design |
| Production build | ✅ |
| Live project: both M3 migrations applied, lint clean, anon denied on new tables | ✅ |
| **Owner testing on the live project** (catalogue + category reordering, persistence after reload) | ✅ 3 Dec 2026, approved |
| Visual check (catalogue and categories manager at 360 px, edit sheet on desktop) | ✅ |

Acceptance criteria (IMPLEMENTATION_PLAN.md M3 row and §7 checklist):

| Criterion | Evidence |
|---|---|
| CRUD for dishes, categories, accompaniments, tags | DB tests (admin create/rename/archive), component tests, E2E add→edit→archive→restore→delete. Accompaniments are dishes in the *Accompaniment* category |
| Archive / restore | DB `archived_at` test; E2E archive hides, "Show archived" reveals, restore returns |
| Safe delete / delete-restrict | DB: category with dishes refused, empty category deleted; UI: delete disabled + explanation; FK error → "archive it instead" |
| Chana present (in Kathol) | DB seed test; component + E2E |
| Fruit dish ↔ stock item distinction | DB: Fruit Sabzi holds exactly the three "… Sabzi" dishes; no dish is named Jamrukh/Kela. The *stock-item* side (and the Sabzi→fruit requirement links) arrives with `inventory_items` in M7 |
| Favourites | Per member, private, can't be forged for another user/household (DB); optimistic toggle + rollback (component); persists across reload (E2E) |
| Category reordering (owner addition) | DB: order stored and identical for admin and member; editors only (members when allowed); incomplete/duplicate/foreign lists rejected with nothing changed. Component: moves within type only, full order sent, instant update, rollback on failure. E2E: reorder → reload → same order; a member sees the admin's order |
| RLS / isolation | Cross-household reads return nothing; cross-household category/tag links rejected by FK; anon denied; members/cooks can't edit unless allowed |

Other fixes in this milestone:
- Unit tests now **fail on any real network request**, so tests can never touch the live project.
- The Testing Library wait was raised to 5 s because lazy-loaded pages were occasionally slow under a full parallel run.

## M3 — scope notes (please confirm)

- **Dish ingredient requirements** (e.g. Jamrukh Sabzi → Jamrukh, null quantity) need the kitchen-stock items table, so they are built in **M7**, as the plan's dependency chain implies. Nothing is lost: the seeded dish names are what M7 will link to.
- **Saved combinations** (e.g. "Kobi + Roti + Rice") belong to the planner and will be built in **M4**.
- **Roti + Rice** (owner decision, 3 Dec): Roti and Rice stay separate accompaniments; selecting both means Roti + Rice. No combined entry will be created.
- **Category reordering** (owner decision, 3 Dec): added to M3, see above.

## How to test M3

1. `npm run dev`, sign in, and open **Food Inventory**. Your existing household should already have the starter catalogue.
2. Check the groups: Chana is in Kathol; Fruit Sabzi has the three "… Sabzi" dishes; Dal is under *Other dishes*, not lunch.
3. Add a dish with the **+** on a category, using notes and a new tag. Edit it, archive it (it disappears), turn on **Show archived**, restore it, then delete it.
4. Open an existing lunch dish: the category list offers only lunch-main categories.
5. Star a few dishes, reload, and filter by **Favourites**. Search "paneer".
6. **Categories:** Delete is disabled for categories with dishes. Add one (e.g. "Farsan", type Other), rename it, then delete it while empty.
7. **Tags:** rename and recolour Paneer, add and delete a tag.
8. **Reordering:** in Categories, move Kathol above Regular Sabzi with ↑, close the sheet and check the page order, reload, and check it stayed. Signed in as another member (once invites exist), they see the same order.
9. Optional, with a second account: invite isn't available until M6, so this needs a manual membership row. The read-only member view is covered by automated tests.

## M2 — what was built

**Database** (`supabase/migrations/20261202000200_auth_households.sql`, applied to project `pczoligxojdxgrawkfjf`; `db lint --linked` clean)
- `profiles`: one per auth user, created automatically on sign-up (name from the email's first part, editable). Holds **no email**: other members only see display names.
- Profile visibility: yourself plus people you share a household with. You can only edit your own profile, and `last_household_id` can only point at a household you belong to.
- `create_household()` RPC, the only way to create a household. In one transaction it creates the household, makes you admin, creates default preferences (Jain pakshas Sud+Vad, convention `provisional_basic`, Sunday cook holiday) and selects it. Max 20 households per user.

**App**
- **Sign-in** (`/sign-in`): email → 6-digit code *or* the magic link in the same email. No passwords. 60 s resend cooldown, friendly errors, returns you to the page you were trying to open (open-redirect safe).
- **Route guards**: not configured → setup screen; restoring session → spinner; signed out → sign-in; no household → onboarding; load failure → retry + sign out (never a blank screen).
- **Onboarding** (`/onboarding`): household name, place name, latitude/longitude, timezone (prefilled Ahmedabad / 23.0225, 72.5714 / Asia/Kolkata). Also "Use my location" and "Reset to Ahmedabad". Validates ranges and requires both coordinates or neither.
- **Household & Settings**:
  - Household details: editable by admins, read-only ("View only") for others.
  - Household switcher and "Create another household".
  - Members list with roles (invites arrive in M6).
  - Calendar card, read-only: Jain calendar **Provisional**, convention pending family confirmation; Pacham/Atham/Chovdas in Sud and Vad; Sunday cook holiday.
  - Your name, and sign out.
- **Shell**: the current household's name is shown in the sidebar and mobile top bar. The sidebar becomes a switcher when you belong to several households.
- **Dashboard**: "today" now uses the household's timezone; the Cook Holiday badge uses the household's cook-holiday weekdays.
- Sign-out clears all cached data, so one account never sees another's.

**Tooling**: production build split into cached vendor chunks (react 98 kB, supabase 57 kB, vendor 37 kB, app 10 kB gzip). There is no longer a >500 kB chunk warning.

## M2 — tests and results (2 Dec 2026)

| Suite | Result |
|---|---|
| Typecheck, lint (0 warnings), format | ✅ |
| Unit + component (jsdom) | ✅ 59 tests (+31) |
| Database (PGlite): migrations + RLS | ✅ 39 tests (+12 for M2) |
| E2E (desktop, Pixel 7, 360 px) | ✅ 37 passed, 8 skipped by design |
| Production build | ✅ |
| Live project: both migrations applied, `db lint --linked` clean | ✅ |
| Visual check, desktop + 360 px (sign-in, onboarding, settings) | ✅ |
| **Owner manual verification on the live project** (real email sign-in, household setup) | ✅ 2 Dec 2026 |

What the tests prove:
- **DB:** profile auto-created on sign-up with no email column; members see each other's names, strangers don't; you can't edit others' profiles or select a household you don't belong to. `create_household` is atomic, makes the creator admin, creates preferences, validates timezone/coordinates, is denied to anon, and is capped at 20. Two households stay fully isolated. Admins can edit location/timezone; members can't.
- **Guards:** every state above routes correctly. The `next` parameter is preserved, and external/protocol-relative redirects (`//x`, `/\x`) are rejected.
- **Onboarding/Settings:**
  - Ahmedabad defaults are submitted exactly; edited location is submitted; validation blocks bad input.
  - Members get read-only fields and no Save button.
  - The Provisional label and the three tithis in Sud and Vad are shown.
  - Name save and the household switcher work.
- **E2E** runs against a production build with a fake Supabase (never the real project):
  - Full sign-in: wrong code shows an error, the right code returns you to the page you wanted.
  - New user onboarding, admin edits location, member read-only.
  - Switching households persists the choice; sign-out survives a reload.
  - Every test asserts no unexpected network calls.

**Live verification:** the owner completed a real email sign-in and household setup on the live project on 2 Dec 2026; the tested flows worked as expected.

## M2 — scope notes (please confirm)

- The plan lists `create_household` as also seeding the **dish catalogue, storage locations and starter stock list**. Those tables don't exist until M3 and M7. So the function is extended in those milestones (noted in the migration). No requirement has been dropped.
- **Preferences** are shown read-only in M2. Editing them belongs with the features they control: calendar preferences in M5, inventory permission in M7, confirmation look-back in M8 (renumbered).
- The plan's "pgTAP" isolation test is implemented as PGlite/Vitest tests (D15). The CI job will additionally lint against real Supabase Postgres.

## How to test M2

1. **Supabase Dashboard → Authentication → URL Configuration**:
   - Site URL `http://localhost:5173`.
   - Redirect URLs: add `http://localhost:5173/**` (later also your Vercel URL).
2. **Optional but recommended:** Authentication → Email Templates → *Magic Link*: add the code line, e.g. `<p>Or enter this code: {{ .Token }}</p>`. Without it, the email only contains a link. Links opened from an email app on iPhone open in Safari, not in an installed PWA, so the code is the reliable path there.
3. `npm run dev` → open http://localhost:5173 and you land on Sign in.
4. Enter your email and use the code or the link. You land on "Set up your household", prefilled with Ahmedabad.
5. Create it. The dashboard shows today's date in IST, and the sidebar or top bar shows the household name.
6. Settings:
   - Change name, location and timezone, then Save; reload and check the change persisted.
   - Check the members list and the Provisional calendar card.
   - Create a second household and switch between them.
7. Sign out, then try opening `/planner`. You should be sent to sign-in, and returned to `/planner` after signing in.
8. Supabase's built-in email sender is limited to a few emails per hour. If codes stop arriving, wait, or configure custom SMTP (Auth → SMTP).

Automated: `npm run check` and `npm run test:e2e`.

## M1 — what was built

**Tooling**
- Vite 8 + React 19 + TypeScript 6 (strict, `noUncheckedIndexedAccess`) + Tailwind CSS 4 + Lucide.
- React Router 7 (lazy-loaded section routes), TanStack Query 5, Zod 4, supabase-js 2.
- ESLint 9 (zero-warning policy), Prettier, Vitest 5 (two projects: `unit` in jsdom, `db` in Node), Playwright 1.65.
- Supabase CLI 3.5 (`supabase/config.jsonc`; auth redirect URLs point at the Vite dev server).
- `.env.example`, `.nvmrc`, `vercel.json` (SPA fallback), GitHub Actions workflow (`.github/workflows/ci.yml`).

**Design system** (`src/components/ui`, tokens in `src/styles/index.css`)
- Cream/sage palette plus reserved semantic tones: saffron = Jain parva, terracotta = holidays, plum = Sunday Cook Holiday.
- Button, Card, Badge, Chip (independent multi-select, for accompaniments), SegmentedControl (single choice with radio semantics, for the lunch category), Sheet (accessible modal: Escape, focus trap, scroll lock; bottom sheet on mobile), Toast, EmptyState, Spinner.
- Respects `prefers-reduced-motion` and iOS safe-area insets.

**App shell & navigation** (`src/app/navigation.ts` is the single source)
- Desktop: sidebar with **Plan** (Dashboard, Calendar, Menu Planner, Smart Suggestions, Meal History) and **Kitchen** (Food Inventory, Kitchen Stock, Shopping List), with Household & Settings pinned separately.
- Mobile: bottom bar (Today, Planner, Calendar, Shopping, More), a More sheet with the remaining 4 sections + Settings, and a top-bar Settings shortcut.
- Sections show an honest "Not built yet — milestone Mx" placeholder. The Dashboard shows today's date in the household timezone (default Asia/Kolkata).
- A clear banner appears when Supabase env vars are missing. Error and not-found pages.

**Database** (`supabase/migrations/20261202000100_foundation.sql`)
- `households` (timezone validated, lat/lon range and pairing checks, `cook_holiday_weekdays` default `{0}` = Sunday), `household_members`, `household_preferences` (Jain pakshas default `{sud,vad}`, convention default `provisional_basic`).
- RLS helpers `is_member()` / `has_role()` (security definer, empty search_path). RLS enabled with policies on every table.
- `anon` has no privileges on any table or function. Client `UPDATE` grants are column-scoped (ids, `created_by` and timestamps are immutable). No client INSERT on households or members: the M2 RPCs will do that.
- A trigger guarantees every household keeps at least one admin; cascading deletes of a whole household still work.

**Library code**: env validation (never throws), Supabase client (null when unconfigured), timezone-correct date helpers, the household defaults constant (Ahmedabad 23.0225 N, 72.5714 E, Asia/Kolkata — editable in Settings from M2).

## M1 — tests and results (2 Dec 2026)

| Suite | Command | Result |
|---|---|---|
| Typecheck, lint (0 warnings), format | `npm run check` (first half) | ✅ pass |
| Unit + component (jsdom) | `npm test` → project `unit` | ✅ 28 tests |
| Database: migrations + RLS (PGlite) | `npm test` → project `db` | ✅ 27 tests |
| E2E: desktop 1280 px, Pixel 7, 360 px | `npm run test:e2e` | ✅ 16 passed (8 skipped by design: desktop-only tests on phones and vice versa) |
| Production build | `npm run build` | ✅ |
| Visual check (screenshots, desktop + 360 px + More sheet) | manual | ✅ |

What the tests prove:
- **Navigation:** the 8 sections in the brief's order, with Settings separate; every section reachable on desktop and mobile; active state; no horizontal scroll at 360 px; deep links; not-found page; no console errors.
- **Controls:** the single-choice control can never hold two selections; chips toggle independently; the sheet is accessible.
- **Dates:** the household-timezone day flips at IST midnight, not UTC midnight; Sunday detection.
- **Database:** RLS on every public table; household A can't read or update household B; users with no household see nothing; anon is denied everywhere; members can't change roles or the household; admins can; last-admin guard; column-level protections; default values; validation of timezone, coordinates, weekdays and pakshas. A harness self-test proves queries really run as the non-superuser `authenticated` role.

## Blockers / needs owner input

1. **First CI run (M1).** The repo `github.com/Dhyeyshah1312/Mealmate` exists but nothing has been committed or pushed; you said you'll push later. Git also has no `user.name`/`user.email` configured on this machine.
2. **Docker is not installed.** No local Supabase stack. *Mitigated:* DB tests use PGlite. Types are generated from the linked cloud project (`npm run gen:types`) and migrations are pushed to it directly. Fine for now; a separate staging project is worth considering before real family data goes in.

## Known issues

- Node on this machine is 22.12; one dev dependency wants ≥ 22.13. It produces a warning only; `.nvmrc` pins 22.13.
- First-load JS reduced in M10 (zod and astronomy-engine now load only with the pages that need them). Lighthouse mobile performance 94–95 on the public pages; signed-in pages still to be measured on the deployment.
- Migrations are pushed straight to the single (production) Supabase project. There is no staging project yet.
- PWA built in M10 (manifest, service worker, offline shell, install and update prompts); real-device install checks still to be done by hand.

## Owner decisions in force

- Pacham/Atham/Chovdas highlighted in **both** Sud and Vad; no other tithis highlighted.
- Ek-tithi / Be-tithi: configurable, **not implemented until the family confirms**. Computed dates stay **Provisional** until verified against the printed calendar.
- Gujarat holiday data not confirmed from an official notification stays labelled **unverified**; estimates are never shown as official.
- Lunch: exactly one primary from one eligible category; multiple optional accompaniments.
- Sunday cook holiday; secure read-only Cook View link (token + optional PIN).
- Only confirmed cooking enters history. **Planned meals never deduct stock.** (M9) Ingredients are deducted only when a person approves the list after confirming a cooked meal; the offer is on by default, skippable, and admin-switchable.
- Stock consumption beyond the recorded quantity is blocked, with an "adjust stock count" shortcut (built in M7).
- (M7 brief) Manual QA is deferred until all development milestones are complete; automated checks keep running and gate each milestone.
- (M7 brief) No prices, budgets or expense tracking in M7; no automatic deductions; no invented ingredient quantities; packet sizes only when the household enters them.
- One expiry date per stock item in V1.
- Ahmedabad is the default location; lat/lon/timezone are editable in Household Settings.

## Architectural decisions

ARCHITECTURE.md §2, D1–D14. Added in M1:
- **D15** — Database tests run in PGlite with a Supabase platform shim (`tests/db/supabase-shim.sql`), so RLS is testable without Docker. CI also applies migrations to real Supabase Postgres.
- **D16** — `household_preferences` columns are added by the milestone that owns them (stock, suggestions, etc.), rather than all up front.
- **D17** — E2E tests build against a fake Supabase URL and answer Auth/REST calls with an in-memory fake (`tests/e2e/fake-supabase.ts`), so they are deterministic, need no secrets in CI and never touch real data. Real-backend behaviour is covered by the DB tests plus a manual live sign-in per auth-related milestone.
- **D18** — `create_household` seeding grows with the milestones that add the seeded tables (M3 dish catalogue, M7 storage locations/starter stock).
- **D19** — Catalogue foreign keys use `NO ACTION` instead of `RESTRICT`, so whole-household deletes cascade while single deletes of referenced rows are refused. A category's type is immutable after creation.
- **D20** — (M4) Dish references from meal-plan items, and the M3 dish → category reference, are `DEFERRABLE INITIALLY DEFERRED`: checked at commit, so a household delete cascades cleanly, while deleting a dish used in a plan, or a category with dishes, is still refused. Deleting a dish deletes the saved combinations that contain it (trigger `dishes_delete_combinations`, M4 owner decision). Meal-plan writes go only through RPCs (`upsert_meal_plan`, `duplicate_meal_plans`, `save_combination`); tables grant no direct INSERT/UPDATE.
- **D21** — (M5, needs owner confirmation) Provisional Jain dates are calculated on the device (astronomy-engine) and never stored. The database stores only protected dates: an admin-verified calculated date, an import from the printed calendar, or a manual entry. A protected date supersedes the calculated date of the same paksha + parva within ±3 days, and a second protected date for the same occurrence is refused (`MMJCF`). Holiday data is global, loaded by generated, idempotent data migrations from source-cited JSON, with a `holiday_coverage` table so missing years are announced rather than shown as empty.
- **D22** — (M6, needs owner confirmation) Realtime uses one `household_sync` change-signal row per household (deferred triggers, once per transaction) instead of publishing data tables, because Realtime cannot filter or RLS-check DELETE events. Invite and Cook View tokens live only in URL fragments and are stored only as SHA-256 hashes; the cook's device keeps only a session token.
- **D23** — (M7) Stock quantities are written only by security-definer RPCs that lock the item row and append to an immutable ledger. Clients are not granted the quantity or stock-unit columns (column privileges instead of a guard trigger). Stock status is derived by one shared client module (`src/domain/stock/status.ts`) mirrored on the server by `mm_is_low_or_out`, instead of a status view. Low-stock items are suggested for review, never auto-added. A separate `members_can_edit_stock` permission (default on) keeps the dish-catalogue permission independent.
- **D24** — (M9) Cooking deductions reuse the M7 ledger: `deduct_cooking_ingredients` validates lines against the dishes recorded as cooked and applies each through the shared `mm_apply_stock_change` path (extended with a history link; the original signature delegates). Once-only is enforced by a lock on the confirmation and `stock_deducted_at`; the ledger link has no foreign key because the ledger is append-only. The client never guesses quantities; the database refuses lines without one.
- **D25** — (M10) PWA via `vite-plugin-pwa` (generated Workbox service worker, prompt-to-update). Only Supabase REST GETs are cached (network-first) and the cache is cleared on sign-out; no offline writes. The Cook View swaps to its own manifest on `/cook` so it installs as a separate app. Playwright blocks service workers except in `pwa.spec.ts`, because a worker would answer requests before the in-memory Supabase fake.

## Recurring maintenance

- Each Nov/Dec: add next year's Gujarat GAD and DoPT lists as JSON in `supabase/seed/holidays/` (official sources only; anything else `"verified": false`), generate a **new** migration with `node --experimental-strip-types scripts/holidays-to-sql.ts supabase/migrations/<timestamp>_holidays_<year>.sql <files>`, run `npm run test:db`, then `npx supabase db push --remote`. Watch for later corrigenda (as GS/35/2026 corrected 2027).
- Each year: import the printed Jain calendar (Calendar → Import Jain calendar) and review any **Needs review** dates. Provisional dates for any year are calculated automatically; nothing needs generating.
