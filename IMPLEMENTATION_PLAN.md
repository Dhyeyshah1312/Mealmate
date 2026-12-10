# MealMate — Requirements Review & Implementation Plan (Revision 2)

Status: **Revised per owner review (2 Dec 2026). Awaiting explicit approval. No application code has been written.**

Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) · [CALENDAR_DATA_SOURCES.md](CALENDAR_DATA_SOURCES.md) · [PROJECT_STATUS.md](PROJECT_STATUS.md)

---

## 1. Critical business rules (all preserved)

| Requirement | How it is preserved |
|---|---|
| Lunch = **exactly ONE primary** (Regular Sabzi / Kathol / Fruit Sabzi) | Partial unique index + validation trigger + a picker that only ever allows one category and one dish |
| **Accompaniments are separate, optional and multi-select** (Roti, Rice, Roti + Rice, Paratha, Bhakri…) | Zero or more `accompaniment` items, independent of the primary |
| Never auto-combine Sabzi + Kathol + Fruit; no auto Dal; no invented components | Engine and UI produce only primary + chosen accompaniments |
| Chana in Kathol; fruit ingredients ≠ dishes | Seed + test. Jamrukh/Kela are stock items; "… Sabzi" are dishes |
| Dinner: multiple, custom, saved combos | `dinner_dish` items, `custom_name`, `saved_combinations` |
| Sunday = permanent Cook Holiday | Derived every Sunday, distinct styling, excluded from all suggestions, optional special meals. Tithis and festivals still shown |
| Only Pacham, Atham, Chovdas highlighted, **in both Sud and Vad** | `jain_parva` enum has exactly 3 values. `jain_pakshas` = `{sud,vad}` |
| Jain convention **configurable**, not hardcoded | `jain_conventions` reference table + strategy registry. Ek/Be logic is added only after you confirm it |
| No unverified Jain dates presented as authoritative | All computed dates carry a **"Provisional"** badge until verified against your printed calendar |
| No permanent hardcoded holiday list | Yearly source-cited dataset + import |
| No assumed Jain dietary restrictions | Rules and tags are household-created only |
| Never overwrite approved meals silently | RPC confirmation flag + approval UI |
| Plans ≠ history; **only confirmed cooking counts** | `confirm_cooking` is the only path into history. Analytics and repetition read confirmed rows only |
| Cook View is read-only | Secure link + optional PIN, read-only RPC, no write path exists |
| **Planned meals never deduct stock** | No plan-table trigger touches stock. Deduction only via explicit consume or the user-approved step after confirmation |
| Ingredient quantities not invented | `dish_ingredient_requirements` are user-configured, with nullable quantities |
| All household data protected by RLS | Every household table has RLS; `anon` has no table access |

## 2. Owner decisions (recorded)

| # | Topic | Decision |
|---|---|---|
| Q1 | Parva pakshas | Pacham, Atham, Chovdas in **both Sud and Vad**. Only these three highlighted |
| Q2 | Ek-tithi / Be-tithi | **Not hardcoded.** A household preference; the owner will confirm with family. Must be changeable without DB redesign |
| Q3 | Printed calendar | Owner will try to provide 2026 and 2027. Until then all computed dates are **Provisional/Unverified** |
| Q6 | Accompaniments | **Multiple allowed**, optional, independent of the primary |
| Q9 | Cook access | **Read-only shareable link**, revocable token, optional PIN. Cook accounts possibly later |
| Q10 | Cooking history | One-tap confirmation next day: *cooked as planned / partially cooked / menu changed / didn't cook*. Only confirmed cooking enters history |
| New | Kitchen Stock & Shopping List | Added as a full module (sections 3–4 below) |

### Still-open questions (defaults will be used unless you say otherwise)

| # | Question | Default |
|---|---|---|
| Q4 | Household location for sunrise | Ahmedabad (23.0225 N, 72.5714 E), `Asia/Kolkata` |
| Q5 | Two primary dishes from the same category? | No. Exactly one primary |
| Q7 | Favourites | Per member |
| Q8 | Who edits the dish catalogue | Admin (member if enabled). Kitchen Stock and Shopping List: admin + member |
| Q11 | "Dal Fry + Jeera Rice", "Puri + Sukibhaji" | Kept as single dinner dishes, as listed |
| Q13 | Week start | Monday |
| Q14 | Language | English UI with Gujarati food names. i18n-ready |
| Q15 | Sign-in | Email magic link / OTP |
| Q16 | Holiday types shown | National, Gujarat public, major festivals. Optional holidays muted. Bank holidays off |
| Q17 | Should the suggestion engine propose accompaniments by default? | No, unless the household sets default accompaniments |
| Q18 | Stock deduction step after cooking confirmation | Offered (on), always user-approved and skippable |
| Q19 | Should consuming more than the recorded stock be blocked? | Blocked, with an "Adjust stock instead" shortcut. This keeps the ledger honest |
| Q20 | Expiry granularity | One expiry date per item in v1; per-batch expiry later |
| Q21 | Prices on purchases | Optional field, no budgeting features in v1 |

## 3. Kitchen Stock module: summary

- **Categories (configurable):** Vegetables & Fruits; Grains, Flour & Pulses; Masalas & Spices; Oils & Cooking Essentials; Dairy & Refrigerated; Other Kitchen Essentials. Plus custom categories and items.
- **Item fields:** name, category, available quantity, stock unit, minimum threshold, reorder quantity, optional expiry date, storage location, last updated, notes.
- **Units:** kg, g, l, ml, pieces, packets, containers, and custom units. Conversions within mass/volume are automatic; packets/containers convert only via user-defined per-item conversions.
- **Operations:** Add (purchase/restock), Consume, Adjust (stock count). Each one is written through one atomic RPC to an **append-only transaction ledger**, and the current quantity is persisted with a row lock.
- **Status (derived, timezone-aware):** In Stock · Low Stock · Out of Stock · Expiring Soon · Expired, plus **Not counted** for items not yet counted. Thresholds and expiry windows are set per item.
- **Onboarding:** a starter checklist from your lists. Items start *not counted* with no thresholds, so nothing is falsely shown as out of stock.
- **Dashboard card:** total tracked items, low-stock, out-of-stock, expiring soon (and expired), pending shopping lines, and a quick stock update (search an item, then +/−/set).

## 4. Shopping List module: summary

- A default shared list (more lists optional), with lines grouped by stock category.
- **Auto-add** of items that become low or out of stock (toggle). No duplicates. Items that were never counted are never added.
- Manual lines, linked to a stock item or free text, with quantity and unit.
- **Check-off → Confirm purchase:** the user enters the actual quantity, unit and optional price. This atomically records an `add / purchase` stock transaction. A free-text line can create a new stock item on confirmation.
- **Purchase history** (by date, item, member). Real-time sync between members.
- **"Generate from menu":** runs the requirements engine for the next N days and shows sufficient / short / missing / unknown-quantity / unit-mismatch results with the dishes and dates involved. The user picks what to add.

## 5. Development milestones and dependencies

_Revised 10 Dec 2026 (owner decision). ✓ = implemented. M8 and M9 accepted 10 Dec 2026; M10 in progress (deployment and manual QA pending)._

```
M1 Foundation ✓ ─▶ M2 Auth & Household ✓ ─┬─▶ M3 Dish Catalogue ✓ ─▶ M4 Menu Planner ✓ ─┬─▶ M6 Sharing & Cook View ✓
                                          │                                              │
                                          ├─▶ M5 Calendar ✓ ─────────────────────────────┼─▶ M8 Cooking History, Daily Confirmation, ✓
                                          │                                              │      Analytics & Smart Suggestions
                                          └─▶ M7 Kitchen Stock & Grocery Inventory ✓ ◀───┘             │
                                                (stock, shopping list, planning-side                    │
                                                 menu ↔ stock; needs M4 for ingredients)               │
                                                         │                                              │
                                                         └──────────────▶ M9 Cooking Confirmation → Optional Stock Deduction ✓
                                                                                                        │
                                          M10 Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA ◀── all
```

| Milestone | Deliverables | Depends on | Exit criteria (tested) |
|---|---|---|---|
| **M1 Foundation** | Vite/React/TS/Tailwind/Lucide, lint/format, Vitest, Playwright, Supabase CLI local stack, base migrations + RLS helpers, design system, AppShell with 8-section nav + Settings (desktop sidebar, mobile bottom bar + More), `.env.example`, CI | — | CI green; nav renders correctly at desktop and mobile widths |
| **M2 Auth & Household core** | Magic link, `create_household` (seeds dish catalogue, storage locations, starter stock list), household switcher, preferences | M1 | pgTAP isolation across two households |
| **M3 Dish Catalogue** ("Food Inventory") | Categories with roles, dishes, accompaniments, tags, favourites, archive/restore, safe delete | M2 | CRUD, delete-restrict, Chana present, fruit dish ↔ stock item distinction |
| **M4 Menu Planner** | Weekly planner, lunch picker (1 primary + multi accompaniments), dinner multi/custom/combos, save/edit/duplicate, Sunday Cook Holiday, statuses, overwrite protection | M3 | Lunch constraint tests (UI + DB), dinner combos, persistence, Sunday tests |
| **M5 Calendar** | Month/week views, date sheet, holiday dataset + import, tithi engine, `provisional_basic` convention, convention registry, Provisional/Verified labelling, verify/import UI, planner link | M2 (engine: M1) | Engine unit tests; 3-parva-only highlighting in both pakshas; "Provisional" shown on all unverified dates; convention switch regenerates without touching verified rows |
| **M6 Sharing & Cook View** | Invites, roles, realtime, activity log, cook links (token + PIN + revoke + expiry), `/cook` page | M4 | pgTAP role tests; cook link security tests; two-browser realtime E2E |
| **M7 Kitchen Stock & Grocery Inventory** ✓ (implemented 9 Dec 2026; scope widened, see note below) | Inventory categories, units + conversions, storage locations, items, Add/Consume/Adjust RPC, ledger, status, item history, starter stock, dashboard stock card. **Plus** the former M8 Shopping List (lists, manual lines, reviewed low-stock suggestions, purchase confirmation → stock, realtime) and the planning side of former M10 (dish ingredient links, requirements comparison with approved meals by default and drafts opt-in, selective "add to shopping list") | M2, M4 | Ledger invariant, concurrency, negative rejection, unit conversion, status classification (incl. timezone boundary); no duplicate pending lines; atomic purchase → stock; **planning creates zero transactions**; shortfall maths incl. unknown quantities and unit mismatches |
| **M8 Cooking History, Daily Confirmation, Analytics & Smart Suggestions** ✓ (former M9; implemented and accepted 10 Dec 2026) | Daily confirmation card (4 outcomes), cooking history, analytics (7/15/30-day, most/least cooked, popular dinners, repetition), suggestion engine (Quick / Fill Week / Random, approval), meal rules UI | M4, M5 | Only confirmed rows in analytics; engine never schedules Sunday, never repeats within the window, respects rules, never silently overwrites |
| **M9 Cooking Confirmation → Optional Stock Deduction** ✓ (remaining part of former M10; implemented and accepted 10 Dec 2026) | After a meal is confirmed as cooked, an optional "deduct ingredients?" step pre-filled from the ingredient links of the **actually cooked** dishes; every line editable; skippable; recorded as `consume` ledger entries linked to the history row; preference to offer the step | M7, M8 | Deduction only after explicit approval; editable; uses actually-cooked dishes only; unknown quantities never guessed; planning still creates zero transactions |
| **M10 Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA** (former M11; **in progress**: PWA, responsive, reliability, performance done; deployment blocked on Vercel access; manual QA not yet executed — see PROJECT_STATUS.md *M10*) | PWA (manifest, icons, SW, install UX, Cook View shortcut), responsive polish, error boundaries, performance, Vercel production deploy, docs, **the deferred manual QA of M6–M9** and the full acceptance checklist (§7) | all | Device install checks recorded; Lighthouse performance/accessibility ≥ 90; full checklist (§7) green; owner sign-off after manual QA |

M8 and M9 must run in order (M9 deducts from the cooking confirmations M8 introduces); M10 comes last. Jain-calendar verification (the M5 gate) can complete later, when your printed calendar arrives. Until then, the app ships with every Jain date marked Provisional.

**Scope change (9 Dec 2026, owner's M7 brief) and renumbering (10 Dec 2026, owner decision).** M7 delivered the Shopping List (old M8) and the planning side of Menu ↔ Stock (ingredient links + "what do the planned meals need?" → selective add to the shopping list); these are **not rebuilt** later. Low-stock items are offered as **reviewed suggestions** rather than auto-added. Prices, budgets and suppliers are out of scope. The remaining milestones were renumbered:

| New | Was | Scope |
|---|---|---|
| M8 | M9 | Cooking History, Daily Confirmation, Analytics & Smart Suggestions |
| M9 | M10 (remaining part) | Cooking Confirmation → Optional Stock Deduction |
| M10 | M11 | Finalisation, PWA, Responsive Polish, Deployment & Comprehensive QA |

Manual QA of M6 onwards is deferred to M10 (owner decision, 9 Dec 2026); automated checks gate every milestone. Older sections of PROJECT_STATUS keep the numbers that were current when they were written.

## 6. External accounts, keys and services

| Service | Needed for | Required? | Where secrets go |
|---|---|---|---|
| **Supabase** (free tier to start) | DB, Auth, Realtime, Edge Functions | Yes | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (frontend). Service role key + access token for scripts/CI only |
| **Vercel** | Hosting | Yes | Vercel env vars |
| **GitHub** | Source control + CI | Yes | Actions secrets |
| SMTP provider (e.g. Resend) | Reliable magic-link and invite emails | Strongly recommended | Supabase Auth settings |
| Calendarific | Festival supplement | Optional | Edge Function secret |
| Google OAuth | Google sign-in | Optional | Supabase Auth |
| Docker (local) | Local Supabase for dev and tests | Yes (dev) | — |

The Kitchen Stock module needs no additional services. No paid LLM or panchang API is required.

## 7. Testing checklist

**Dish catalogue & planner**
- [ ] Dish/category/accompaniment CRUD, archive/restore, safe-delete blocked when referenced
- [ ] Chana present in Kathol; fruit sabzi dishes linked to fruit stock items
- [ ] Lunch: a second primary is rejected (UI + DB); multiple accompaniments accepted; accompaniment-only lunch can't be saved as `planned`
- [ ] Lunch: Sabzi + Kathol + Fruit are never combined; Dal never auto-added
- [ ] Dinner: multiple dishes, custom dishes, saved combos
- [ ] Menu persistence, edit, duplicate day/week, overwrite protection
- [ ] Sunday: Cook Holiday derived, styled, excluded from suggestions; manual special meal allowed; tithis/festivals still shown

**Calendar**
- [ ] Tithi engine: elongation/udaya-tithi unit tests; kshaya/vriddhi detection
- [ ] Only Pacham/Atham/Chovdas highlighted, in both Sud and Vad
- [ ] Every non-verified Jain date shows "Provisional"
- [ ] Convention change: regenerates computed rows; verified/imported rows untouched; mismatched verified rows flagged `needs_review`
- [ ] Fixture match against your printed calendar (when provided)
- [ ] Holiday types distinguished; missing-year notice; source shown
- [ ] Location/timezone change recalculates; IST midnight boundary

**Rules, history, suggestions, analytics** (M8)
- [ ] Confirmation: all four outcomes recorded correctly; partial records only ticked items
- [ ] Unconfirmed plans excluded from history, analytics and repetition logic
- [ ] Tithi meal rules (exclude/prefer/set_status) respected
- [ ] Quick / Fill Week / Random: no Sunday, no recent repeats, category balance, paneer limit, approval required, regenerate changes the result

**Kitchen Stock** (M7)
- [ ] Add / Consume / Adjust write the ledger and quantity atomically
- [ ] Consume beyond stock rejected; adjust allowed
- [ ] Concurrent consumes serialise correctly (no lost update)
- [ ] Ledger append-only; direct quantity update blocked
- [ ] Unit conversion (kg↔g, l↔ml, user-defined packet conversion); mismatch reported, not guessed
- [ ] Status: in / low / out / expiring soon / expired / not counted, incl. per-item thresholds and timezone "today"
- [ ] Dashboard stock card counts match the stock view

**Shopping List** (M7)
- [ ] Low-stock suggestions (reviewed before adding; M7 replaced auto-add): no duplicate pending lines; not-counted items never suggested
- [ ] Manual lines (linked and free text)
- [ ] Purchase confirmation updates stock atomically; purchase history correct
- [ ] Two members see check-offs in real time

**Menu ↔ Stock integration** (planning side: M7; deduction: M9)
- [ ] Planning/editing/deleting meals creates **zero** stock transactions
- [ ] Requirements: summed across the window; dish planned twice counted twice; null quantity → `quantity_unknown`; unit mismatch flagged; coverage reported
- [ ] Approved meals compared by default; draft meals shown separately and included only on request; draft needs never pre-selected
- [ ] Suggested lines added only after user selection
- [ ] (M9) Deduction after confirmation is optional, editable and uses actually-cooked dishes only
- [ ] (M9) Skip writes nothing; unknown quantities are never pre-filled or deducted without a typed amount; one approval = one set of `consume`/`cooking` rows linked to the confirmation
- [ ] (M9) A second submission (any phone) and corrections never deduct again; one failing line rolls back the whole deduction; "Didn't cook" is never offered

**Household, security & permissions**
- [ ] RLS isolation for **every** table across two households
- [ ] Admin/member permissions per table
- [ ] Invites: expiry, revoke, max uses
- [ ] Cook link: valid / revoked / expired / wrong PIN / lockout; returns only menu fields; no write possible; `anon` has no table access

**Platform**
- [ ] Responsive at 360 px, 768 px, 1280 px; mobile nav with More sheet — *automated ✅ (M10: navigation + responsive specs on 360/412/768/1280 with real data and dialogs); real devices ⏳*
- [ ] PWA install on Android (prompt) and iOS (instructions); offline app shell; update toast — *built in M10; automated ✅ (manifest, icons, service worker, offline shell, Cook View offline; update/install prompts in component tests); real-device install ⏳*
- [ ] Lighthouse performance/accessibility ≥ 90 — *public pages ✅ (mobile 94–95 / 100, desktop 100 / 100, local production build); signed-in pages and deployed site ⏳*

*Checklist status (10 Dec 2026):* boxes stay unticked until the owner's manual QA on the deployed app. Automated evidence for every section is recorded per milestone in PROJECT_STATUS.md (DB, component and browser tests). M10 added a catalogue-driven cross-household isolation test covering every household-scoped table (`tests/db/isolation.test.ts`). The printed-calendar fixture item stays open until the calendar is available.

## 8. Technical risks

| Risk | Mitigation |
|---|---|
| Jain tithi accuracy and the unconfirmed convention | Provisional labelling, review flags, configurable convention, fixture verification gate |
| Holiday data staleness; Gujarat 2027 list not yet confirmed from an official source | Yearly import, unverified flag, missing-year notice |
| RLS leaks across households / cook link abuse | pgTAP for every table; hashed tokens, PIN lockout, revocation, no anon table access |
| Stock drift (people forget to record consumption) | Fast Adjust ("count now"), last-counted date shown, optional deduction after confirmation |
| Unit ambiguity (packet vs grams) | Explicit per-item conversions; mismatches surfaced |
| Requirements coverage is initially empty | Coverage indicator; the integration is useful even with partial data |
| Shopping in stores with poor signal | Cached read-only list in v1; queued shopping writes first in the offline phase |
| Supabase free tier pauses inactive projects; default email limits | Daily use; custom SMTP; upgrade if needed |
| iOS PWA limitations | Instruction sheet; no reliance on push |

## 9. Project folder structure

```
mealmate/
├─ .env.example · README.md · PROJECT_STATUS.md · ARCHITECTURE.md · DATABASE_SCHEMA.md · CALENDAR_DATA_SOURCES.md · IMPLEMENTATION_PLAN.md
├─ index.html · vite.config.ts · tsconfig*.json · eslint.config.js · playwright.config.ts
├─ public/icons/                       # PWA icons (maskable, apple-touch)
├─ src/
│  ├─ main.tsx · App.tsx · router.tsx
│  ├─ styles/                          # Tailwind entry, design tokens
│  ├─ components/{ui,layout}/          # Button, Card, Sheet, Badge, Chip… · AppShell, Sidebar, BottomNav, MoreSheet
│  ├─ features/
│  │  ├─ dashboard/  calendar/  planner/  inventory/      # inventory = dish catalogue
│  │  ├─ stock/      shopping/  suggestions/  history/
│  │  ├─ household/                    # members, invites, cook links, settings, meal rules
│  │  └─ cook/                         # standalone read-only Cook View
│  │     (each: components/, hooks/, api.ts, types.ts)
│  ├─ domain/                          # pure TS
│  │  ├─ meals/                        # lunchRules, dinnerRules, cookHoliday
│  │  ├─ suggestions/                  # engine, scoring, prng
│  │  ├─ calendar/
│  │  │  ├─ tithi/                     # astronomy, sunrise, tithiEngine
│  │  │  ├─ conventions/               # registry, provisionalBasic (ekTithi/beTithi added once confirmed)
│  │  │  └─ providers/                 # JainCalendarProvider, ComputedProvider, HolidayProvider
│  │  ├─ stock/                        # status, units/conversion
│  │  ├─ requirements/                 # planned menu → requirements → shortfalls
│  │  └─ analytics/
│  ├─ lib/                             # supabase client, queryClient, dates (tz), realtime, errors
│  ├─ hooks/  types/  pwa/
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/
│  ├─ functions/sync-holidays/         # optional
│  ├─ seed/{seed.sql, holidays/2026.json, holidays/2027.json}
│  └─ tests/                           # pgTAP
├─ scripts/                            # import-holidays.ts, import-jain-calendar.ts
├─ tests/{fixtures/jain/, e2e/}
└─ .github/workflows/ci.yml
```

## 10. Next step

On your explicit approval, I'll start **M1 Foundation** and update PROJECT_STATUS.md at the end of each milestone.
