# Database Schema — Proposed (Revision 2)

Status: **Revised after owner review — awaiting final approval.** PostgreSQL 15+ on Supabase. All migrations will live in `supabase/migrations/` and are managed with the Supabase CLI.

Revision 2 changes:
- Lunch allows **multiple accompaniments**.
- **Cook View via a secure link** (token + optional PIN) instead of a cook account.
- **Confirmed-only cooking history** with four confirmation outcomes.
- **Configurable Jain convention** stored as data.
- New **Kitchen Stock & Shopping List** module.
- `ingredients` merged into `inventory_items`.

## Conventions

- Primary keys: `uuid default gen_random_uuid()`.
- Every table has `created_at timestamptz not null default now()`. Mutable tables have `updated_at`, set by a shared `set_updated_at()` trigger.
- **Calendar dates are `date` in the household timezone.** Exact moments (sunrise, tithi boundaries, purchases, transactions) use `timestamptz`.
- Every household-owned row carries `household_id`, denormalised onto child tables too, so RLS policies are simple and indexable.
- Quantities are `numeric(12,3)`, never floating point.
- Fixed sets are Postgres enums. Anything the household configures is a table.
- Inventory foreign keys use `on delete restrict`. **Anything referenced by plans, history, transactions or shopping lists can only be archived, not hard-deleted.** Child rows cascade from their parent.

## Enums

```sql
create type member_role        as enum ('admin', 'member', 'cook');          -- 'cook' reserved for future cook accounts; v1 uses links
create type category_role      as enum ('lunch_primary', 'accompaniment', 'dinner', 'general');
create type meal_slot          as enum ('lunch', 'dinner');
create type meal_status        as enum ('planned', 'unplanned', 'cook_holiday', 'outside_food', 'skipped', 'fasting', 'special');
create type plan_approval      as enum ('draft', 'approved');
create type plan_source        as enum ('manual', 'quick_suggestion', 'fill_week', 'random', 'duplicated');
create type item_role          as enum ('primary', 'accompaniment', 'dinner_dish');
create type cooked_status      as enum ('cooked_as_planned', 'partially_cooked', 'menu_changed', 'not_cooked');   -- M8: the four confirmation outcomes only
create type paksha             as enum ('sud', 'vad');
create type jain_parva         as enum ('pacham', 'atham', 'chovdas');       -- exactly these three
create type entry_source       as enum ('computed', 'imported', 'manual');
create type verify_status      as enum ('provisional', 'needs_review', 'verified');
create type holiday_type       as enum ('national', 'central_gazetted', 'state_public', 'optional', 'festival', 'bank', 'jain_observance');
create type rule_trigger       as enum ('always', 'jain_parva', 'weekday', 'calendar_event');
create type rule_effect        as enum ('exclude', 'prefer', 'set_status');
create type rule_target        as enum ('tag', 'category', 'dish');
-- Kitchen stock
create type unit_dimension     as enum ('mass', 'volume', 'count');
create type stock_txn_type     as enum ('add', 'consume', 'adjust');
create type stock_txn_reason   as enum ('purchase', 'restock', 'gift', 'initial_count', 'cooking', 'manual_use', 'wastage', 'expired', 'correction', 'other');
create type shopping_status    as enum ('pending', 'purchased', 'skipped');
create type shopping_source    as enum ('manual', 'low_stock', 'meal_plan');
```

---

## 1. Identity, household & access

| Table | Key columns | Constraints / notes |
|---|---|---|
| `profiles` | `id` (= `auth.users.id`), `display_name`, `avatar_url`, `last_household_id` | Created by trigger on sign-up |
| `households` | `id`, `name`, `timezone` (default `Asia/Kolkata`), `location_name`, `latitude`, `longitude`, `cook_holiday_weekdays smallint[]` default `{0}` (Sunday), `week_starts_on` default 1, `created_by` | Check: lat/lon in range |
| `household_members` | `household_id`, `user_id`, `role`, `display_name`, `joined_at` | PK `(household_id, user_id)`. Index `user_id`. A trigger keeps at least one admin |
| `household_invites` | `id`, `household_id`, `token_hash`, `role` (admin/member), `created_by`, `expires_at`, `max_uses`, `use_count`, `revoked_at` | Unique `token_hash`. Only the hash is stored |
| `household_preferences` | see below | 1:1 with household |
| `cook_access_links` | `id`, `household_id`, `label` (e.g. "Kitchen phone"), `token_hash`, `pin_hash` null, `upcoming_days smallint` default 0 (check 0–7), `show_prep_notes` default true, `expires_at` null, `revoked_at` null, `failed_pin_attempts`, `locked_until`, `last_used_at`, `created_by` | Unique `token_hash`. **Admin-only** via RLS. The PIN is hashed with `pgcrypto crypt()` (bcrypt) |
| `cook_link_sessions` | `id`, `link_id` (cascade), `session_hash`, `expires_at`, `last_seen_at` | **No client access.** Used only by security-definer RPCs |

`household_preferences` columns:

| Column | Default | Purpose |
|---|---|---|
| `jain_convention_code` → `jain_conventions.code` | `'provisional_basic'` | Configurable; changing it needs no schema change |
| `jain_pakshas paksha[]` | `{sud,vad}` | Owner decision: both pakshas |
| `sunrise_convention` | `'upper_limb_refraction'` | Sunrise definition used by the tithi engine |
| `holiday_regions text[]` / `holiday_types holiday_type[]` | `{IN,IN-GJ}` / national, state, festival | Holiday display |
| `members_can_edit_inventory` | false | Dish catalogue edit rights |
| `default_lunch_accompaniment_ids uuid[]` | `{}` | **(M8)** Accompaniments the suggestion engine proposes (none unless configured; max 6) |
| `confirmation_lookback_days` | 3 | How many unconfirmed past days the cooking-confirmation prompt shows (today plus this many days back; 1–14) |
| `members_can_edit_stock` | true | **(M7)** Members may change kitchen stock (add/consume/adjust, items, conversions, purchases that update stock). Admins always can |
| `auto_add_low_stock` | true | *Not built (M7 decision):* low/out-of-stock items are offered as reviewed suggestions, never added automatically |
| `default_expiry_warning_days` | **7** (M7; check 0–60) | "Expiring soon" window when the item doesn't set its own |
| `requirements_include_drafts` | false | Include draft (unapproved) plans in grocery requirement calculations |
| `offer_stock_deduction_on_confirm` | true | Show the *optional* "deduct ingredients?" step after confirming cooking (built in M9; admin-editable) |
| `suggestion_lunch_repeat_days`, `suggestion_dinner_repeat_days` | 7, 7 | **(M8)** Repeat windows (0–30). Built as typed columns instead of one `suggestion_settings jsonb` |
| `suggestion_limit_tag_id` → `tags`, `suggestion_limit_per_week` | Paneer tag, 2 | **(M8)** Tag limited per week (0–14). Deleting the tag clears it |
| `suggestion_avoid_same_lunch_category` | true | **(M8)** Avoid the lunch category of the day before or after when another fits |

### Cook View access (no account)

- `create_cook_link(hid, label, pin?, upcoming_days, expires_at?)` is admin only. It returns the raw token **once**. The token is 32 random bytes, base64url-encoded, and only its SHA-256 hash is stored.
- The link format is `https://<app>/cook#<token>`. The token sits in the URL **fragment**, so it never reaches server logs or Referer headers.
- `cook_open_session(token, pin)` is granted to `anon`. It validates the link (not revoked, not expired, not locked) and the PIN if one is set. After 5 failed attempts the link locks for 15 minutes. On success it returns a 30-day session token, which is stored hashed.
- `cook_get_menu(session)` is granted to `anon`. It returns **read-only JSON**: household name, today's and the next `upcoming_days` days' lunch and dinner (status, dish names, roles), plan notes and dish prep notes. Nothing else.
- No write RPC accepts a cook token or session. **Read-only is enforced by construction.** Revoking a link deletes its sessions immediately.

---

## 2. Dish catalogue ("Food Inventory")

| Table | Key columns | Constraints / notes |
|---|---|---|
| `categories` | `id`, `household_id`, `name`, `slug`, `role category_role`, `sort_order`, `icon`, `is_archived` | Unique `(household_id, slug)` |
| `dishes` | `id`, `household_id`, `category_id`, `name`, `description`, `prep_notes`, `is_archived`, `archived_at`, `created_by` | Unique `(household_id, category_id, lower(name))` |
| `tags`, `dish_tags` | tag `name`, `color` | Household-defined (e.g. "Paneer"). **No Jain dietary restrictions are assumed or seeded** |
| `favourites` | `user_id`, `dish_id`, `household_id` | PK `(user_id, dish_id)`. Per member |
| `saved_combinations`, `saved_combination_items` | `name`, `slot`. Items: `dish_id` or `custom_name`, `role`, `position` | e.g. "Dal Fry + Jeera Rice", "Kobi + Roti + Rice" |
| `dish_ingredient_requirements` | `id`, `household_id`, `dish_id`, `inventory_item_id`, `quantity` null, `unit_id` null, `is_optional`, `notes` | Unique `(dish_id, inventory_item_id)`. Check: `quantity` and `unit_id` are both null or both set. **The quantity is per single preparation for the household.** A null quantity means "needed, amount not configured". **Nothing is seeded except the definitional fruit-sabzi links, and those have null quantity** |

Accompaniments are dishes in a category with `role = 'accompaniment'`, presented in the UI as their own configurable list. The former `ingredients` table is **merged into `inventory_items`**, so "Jamrukh" exists once, as a kitchen-stock item, and "Jamrukh Sabzi" is a dish that requires it. This keeps the ingredient/dish distinction and gives the planner→stock link a single source of truth.

---

## 3. Planning (intended meals)

| Table | Key columns | Constraints / notes |
|---|---|---|
| `meal_plans` | `id`, `household_id`, `plan_date`, `slot`, `status`, `approval`, `source`, `notes`, `created_by`, `updated_by` | **Unique `(household_id, plan_date, slot)`** |
| `meal_plan_items` | `id`, `meal_plan_id`, `household_id`, `dish_id` null, `custom_name` null, `role`, `position` | Exactly one of `dish_id`/`custom_name`. **Partial unique `(meal_plan_id) where role = 'primary'`**. Unique `(meal_plan_id, dish_id)` |

The `validate_meal_item()` trigger is shared by plan, history and saved-combination items, and mirrored in `domain/meals`:

- **Lunch:** `primary` items must come from a `lunch_primary` category (Regular Sabzi, Kathol, Fruit Sabzi, or a household-added lunch category). There can be **at most one primary**, enforced by the partial unique index. `accompaniment` items come from `accompaniment` categories, and there may be **zero or more** (Roti, Rice, Roti + Rice, Paratha, Bhakri…). No other role is allowed, so there is no Dal and no second category.
- A lunch with status `planned` must have exactly one primary. This is checked by a deferred constraint trigger at commit, so a lunch can be saved with accompaniments only while it is still a draft.
- **Dinner:** `dinner_dish` items come from `dinner`/`general` categories or a custom name. Any number is allowed.
- **Cook-holiday weekdays (Sunday):** no row is needed. "Cook Holiday" is derived. Optional rows with status `special` / `outside_food` are allowed. Suggestion RPCs refuse these dates.
- An approved plan is replaced only when `upsert_meal_plan(..., p_confirm_overwrite => true)` is called.
- **Planning never touches stock.** No trigger on plan tables writes to `stock_transactions`.

---

## 4. Confirmed cooking history (separate from plans)

| Table | Key columns | Constraints / notes |
|---|---|---|
| `cooking_history` | `id`, `household_id`, `cooked_date`, `slot`, `status cooked_status`, `meal_plan_id` null (set null if the plan is cleared), `notes`, `recorded_by`, `recorded_at`, `updated_at`, `stock_deducted_at` null, `stock_deducted_by` null (M9) | **Unique `(household_id, cooked_date, slot)`**. A row exists **only after explicit confirmation**. `stock_deducted_at` is set once, by `deduct_cooking_ingredients`, and kept through corrections |
| `cooking_history_items` | `id`, `history_id`, `household_id`, `dish_id` null, `custom_name` null, `dish_name_snapshot`, `category_id_snapshot`, `category_name_snapshot`, `role`, `position` | Holds only what was **actually** cooked |
| `activity_log` | `id`, `household_id`, `actor_id`, `entity`, `entity_id`, `action`, `diff jsonb`, `at` | Written by triggers |

How each confirmation outcome is recorded by `confirm_cooking(date, slot, outcome, items?)`:

| Outcome | Stored as | Items recorded |
|---|---|---|
| Yes, cooked as planned | `cooked_as_planned` | Copied from the plan |
| Partially cooked | `partially_cooked` | The plan items the user ticks |
| Menu changed | `menu_changed` | What the user picks (same lunch rules apply) |
| Didn't cook | `not_cooked` | None |

**Analytics and repetition logic read only `cooking_history_items` whose parent status is `cooked_as_planned`, `partially_cooked` or `menu_changed`.** Unconfirmed past plans are never treated as cooked.

**Optional stock deduction (M9).** `deduct_cooking_ingredients(history, lines[{inventory_item_id, quantity, unit_id}], expected_updated_at)` runs only when a person approves the list. It locks the confirmation, refuses `not_cooked`, a second deduction (`MMDED`) and a changed record (`MMSTL`), requires admin/member **and** `can_manage_stock`, and accepts only items linked by `dish_ingredient_requirements` to a dish in that record's `cooking_history_items`, each with an explicit quantity and unit. Every line goes through `mm_apply_stock_change` as `consume` / reason `cooking` with `cooking_history_id`; one failing line rolls back all. Skipping writes nothing.

---

## 5. Kitchen Stock

| Table | Key columns | Constraints / notes |
|---|---|---|
| `inventory_categories` | `id`, `household_id`, `name`, `slug`, `sort_order`, `icon`, `is_archived` | Unique `(household_id, slug)`. Configurable |
| `units` | `id`, `household_id` null (null = system unit), `code`, `name`, `dimension`, `to_base_factor` null | System units: g (mass, 1), kg (1000), ml (volume, 1), l (1000), piece (count, 1), packet (count, null), container (count, null). Households add custom units (e.g. bunch, dozen). Unique code per scope |
| `item_unit_conversions` | `inventory_item_id`, `unit_id`, `factor_to_stock_unit` | e.g. "1 packet of Besan = 500 g". Defined by the user, never assumed |
| `storage_locations` | `id`, `household_id`, `name`, `sort_order` | Seeded: Pantry, Fridge, Freezer (editable) |
| `suppliers` *(optional)* | `id`, `household_id`, `name`, `phone`, `notes` | |
| `inventory_items` | `id`, `household_id`, `category_id`, `name`, `stock_unit_id`, **`quantity` null**, `min_threshold` null, `reorder_quantity` null, `expiry_date` null, `expiry_warning_days` null, `storage_location_id` null, `preferred_supplier_id` null, `notes`, `is_archived`, `last_counted_at`, `quantity_updated_at`, `updated_at`, `created_by` | Unique `(household_id, lower(name))`. Check `quantity >= 0`, `min_threshold >= 0`. **`quantity` null = "not yet counted"** |
| `stock_transactions` | `id`, `household_id`, `inventory_item_id`, `type`, `reason`, `quantity_entered`, `unit_entered_id`, `quantity_delta` (signed, in stock unit), `quantity_before`, `quantity_after`, `expiry_date_set` null, `shopping_list_item_id` null, `cooking_history_id` null, `unit_price` null, `note`, `created_by`, `created_at` | **Append-only**: no UPDATE/DELETE policies, and privileges revoked. Index `(inventory_item_id, created_at desc)`, `(household_id, created_at desc)` |

### Reliable quantity persistence

- **The only write path is the `record_stock_transaction(item, type, reason, qty, unit, …)` RPC.** It runs in a single transaction:
  1. `SELECT … FOR UPDATE` on the item (serialises concurrent updates).
  2. Convert the entered quantity to the stock unit. It rejects the write if no conversion exists; it never guesses.
  3. Compute `quantity_after`. `add` adds; `consume` subtracts and **rejects a negative result** (the UI offers "adjust instead"); `adjust` sets the absolute counted value.
  4. Insert the transaction with before/after values and update `inventory_items.quantity`.
- A guard trigger blocks any direct UPDATE of `inventory_items.quantity` outside the RPC. The RPC sets a transaction-local flag.
- Invariant tested by pgTAP: for every counted item, `quantity = quantity_after of its latest transaction`, and the ledger sums agree.

### Stock status (derived, never stored)

View `kitchen_stock_status` (`security_invoker`), evaluated with "today" in the household timezone:

| Flag | Condition |
|---|---|
| `not_counted` | `quantity is null` |
| `out_of_stock` | `quantity = 0` |
| `low_stock` | `quantity > 0 and min_threshold is not null and quantity <= min_threshold` |
| `expired` | `expiry_date < today` |
| `expiring_soon` | `today <= expiry_date <= today + coalesce(item.expiry_warning_days, pref.default_expiry_warning_days)` |
| `in_stock` | counted, `quantity > 0`, and not low |

Several flags can be true at once (e.g. low *and* expiring soon). The badge priority is: Not counted → Out of Stock → Expired → Expiring Soon → Low Stock → In Stock. Expiry is tracked at the item level in v1; per-batch expiry (lots) is a later enhancement.

---

## 6. Shopping List

| Table | Key columns | Constraints / notes |
|---|---|---|
| `shopping_lists` | `id`, `household_id`, `name`, `is_default`, `status` (`active`/`archived`), `created_by` | Partial unique `(household_id) where is_default` |
| `shopping_list_items` | `id`, `household_id`, `list_id`, `inventory_item_id` null, `custom_name` null, `quantity` null, `unit_id` null, `status`, `source`, `requirement_from` / `requirement_to` (date, for `meal_plan` source), `added_by`, `purchased_by`, `purchased_at`, `purchased_quantity`, `purchased_unit_id`, `unit_price` null, `supplier_id` null, `stock_transaction_id` null, `notes` | Exactly one of `inventory_item_id`/`custom_name`. **Partial unique `(list_id, inventory_item_id) where status = 'pending'`**, so there are no duplicate pending lines |

- **Auto low-stock:** an `AFTER UPDATE OF quantity` trigger on `inventory_items` fires when the item becomes low or out and `auto_add_low_stock` is on. It inserts a `low_stock` line into the default list unless a pending line already exists. The suggested quantity is `reorder_quantity` if one is set; otherwise it is left blank for the user. **Not-counted items are never auto-added.**
- **Purchase confirmation:** `confirm_purchases(lines[])` marks each line purchased with the actual quantity, unit and price. For lines linked to an inventory item it calls `record_stock_transaction(type 'add', reason 'purchase')` and stores the transaction id. All of this is one atomic transaction. Custom (unlinked) lines can optionally create a new stock item first.
- **Purchase history** = purchased `shopping_list_items` together with `stock_transactions where reason = 'purchase'`. That also covers stock added directly without a list.

---

## 7. Calendar

| Table | Key columns | Constraints / notes |
|---|---|---|
| `calendar_events` | `id`, `household_id`, `title`, `description`, `start_date`, `end_date`, `event_type`, `affects_meals`, `created_by` | Includes fasting/special observance days |
| `jain_conventions` *(global reference)* | `code` PK, `name`, `description`, `is_implemented`, `rules_confirmed` | Rows: `provisional_basic`, `tapagachh_be_tithi`, `tapagachh_ek_tithi`. The Be/Ek rows stay `is_implemented = false` until you confirm their case tables |
| `jain_calendar_entries` | `id`, `household_id`, `entry_date`, `paksha`, `tithi` (1–15), `parva jain_parva`, `convention_code`, `adjustment` (`none`, `kshaya_shift`, `vriddhi_second`, `adjacent_shift`), `sunrise_at`, `tithi_start_at`, `tithi_end_at`, `gujarati_month`, `vikram_samvat`, `source`, `status verify_status`, `computation_version`, `verified_by`, `verified_at`, `notes` | Unique `(household_id, entry_date, paksha, tithi, convention_code)`. Computed rows are always `provisional` or `needs_review` |
| `holiday_sources` | `id`, `name`, `url`, `year`, `retrieved_at` | Global |
| `public_holidays` | `id`, `holiday_date`, `name`, `type`, `region_code`, `description`, `source_id`, `is_verified` | Global. Unique `(holiday_date, region_code, lower(name))` |

**Convention change without redesign:** changing `jain_convention_code` triggers a regeneration. Computed rows for the new convention are created as `provisional`. Imported/manual/verified rows are never overwritten. Verified rows from a different convention are kept but shown as `needs_review` against the new one.

---

## 8. Rules

| Table | Key columns | Notes |
|---|---|---|
| `meal_rules` | `id`, `household_id`, `name`, `is_active`, `trigger`, `parva` null, `paksha` null, `weekday` null, `event_type holiday_type` null, `slot` null, `effect`, `target_type` null, `target_tag_id` / `target_category_id` / `target_dish_id` null, `status_value` null (fasting, skipped, outside_food), `weight` 1–5 | Replaces the brief's `tithi_meal_rules`, generalised. All rules are household-created; none are preloaded. **(M8)** One FK column per target type (cascade delete), and check constraints tie the trigger and effect fields together |

---

## 9. Row Level Security

Helpers (`security definer`, `stable`, `set search_path = ''`): `is_member(hid)`, `has_role(hid, roles[])`, `can_edit_inventory(hid)`, `can_manage_stock(hid)` (M7: admin, or member when `members_can_edit_stock`).

| Table group | SELECT | INSERT / UPDATE | DELETE |
|---|---|---|---|
| households, preferences | member | admin | admin (confirmed RPC) |
| household_members | member | admin (RPC); self: display_name | admin; self (leave) |
| household_invites, cook_access_links | admin | admin (RPC) | admin |
| cook_link_sessions | — | — (RPC only) | — |
| categories, dishes, tags, requirements | member | `can_edit_inventory` | `can_edit_inventory` (FK-restricted) |
| favourites | own | own | own |
| meal_plans/items, saved_combinations | member | admin, member | admin, member |
| cooking_history/items | member | RPC `confirm_cooking` (admin, member) | admin |
| inventory_categories, units (household), storage_locations, item_unit_conversions | member | `can_manage_stock` | `can_manage_stock` (FK-restricted) |
| inventory_items | member | `can_manage_stock`; `quantity` and `stock_unit_id` are **not granted** to clients (RPC only) | admin (FK-restricted; archive preferred) |
| stock_transactions | member | **RPC only** (`record_stock_transaction`, `change_stock_unit`, `confirm_purchase`, `deduct_cooking_ingredients`) | **never** (append-only trigger) |
| shopping_lists | member | admin, member (default list can't be archived) | — (archive) |
| shopping_list_items | member | insert: RPC `add_shopping_items` only; update: admin, member (pending lines, name/qty/unit/notes only); purchase: RPC `confirm_purchase` | admin, member (pending lines) |
| calendar_events, jain_calendar_entries, meal_rules | member | admin, member (rules and verification: admin) | admin |
| meal_plans via suggestions | — | RPC `save_suggested_plans` (drafts only) and `approve_meal_plans` (admin, member) | — |
| public_holidays, holiday_sources, jain_conventions, system units | authenticated | service role only | service role only |
| activity_log | admin | triggers | — |

The `anon` role has **no table privileges at all**. It can execute only `cook_open_session`, `cook_get_menu` and (added in M6) `cook_end_session`, which only deletes the caller's own session.

---

## 10. Seed data

**Dish catalogue** (per household, inserted by `create_household`):
- **Regular Sabzi** (lunch_primary): Kobi, Capsicum, Palak, Tindora, Bhindi, Flower (Cauliflower), Dudhi, Tomato, Choli
- **Kathol** (lunch_primary): Mag, **Chana**, Chole, Rajma, Vatana, Chana Dal
- **Fruit Sabzi** (lunch_primary): Jamrukh Sabzi, Kacha Kela Sabzi, Pakka Kela Sabzi
- **Dal** (general): Dal Fry, Dal Tadka, Dal Makhani
- **Dinner Options** (dinner): Paneer Punjabi Sabzi, Palak Paneer, Paneer Paratha, Dal Fry + Jeera Rice, Pav Bhaji, Pulao, Fried Rice, Manchurian, Noodles, Pasta, Thepla, Bhakri, Poha, Sev Tameta, Gathiya, Rasam Vada, Bread Pakoda, Samosa, Puri + Sukibhaji
- **Main Accompaniments** (accompaniment): Roti, Paratha, Bhakri, Rice
- Tag "Paneer" on the paneer dinners

**Kitchen Stock starter list.** Shown at onboarding as a checklist; the household ticks what it tracks. Items start **not counted** with **no thresholds**, so nothing is falsely shown as out of stock and nothing is auto-added to the shopping list.

| Category | Items |
|---|---|
| Vegetables & Fruits | Potatoes, Tomatoes, Onions, Capsicum, Cabbage, Spinach, Cauliflower, Bhindi, Dudhi, Tindora, Lemons, Bananas, Kacha Kela, Pakka Kela, Jamrukh |
| Grains, Flour & Pulses | Rice, Wheat Flour (Atta), Besan, Maida, Suji, Poha, Mag, Chana, Chole, Rajma, Vatana, Chana Dal |
| Masalas & Spices | Turmeric, Red Chilli Powder, Coriander Powder, Cumin Powder, Garam Masala, Mustard Seeds, Cumin Seeds, Hing, Ajwain |
| Oils & Cooking Essentials | Cooking Oil, Ghee, Coconut Oil, Vinegar |
| Dairy & Refrigerated | Milk, Curd, Paneer, Cheese, Butter, Cream |
| Other Kitchen Essentials | Salt, Sugar, Jaggery, Tea, Coffee, Papad, Pickles, Dry Fruits |

Butter is listed in both Oils and Dairy in the brief. An item belongs to exactly one category, so it is seeded once, under Dairy & Refrigerated. "Sauces" and "other dals" are left for the household to add by name rather than guessed. Inclusion of items such as onions and potatoes follows the brief; no dietary filtering is assumed.

**Ingredient requirements:** only Jamrukh Sabzi → Jamrukh, Kacha Kela Sabzi → Kacha Kela and Pakka Kela Sabzi → Pakka Kela, all with **null quantity**. Everything else is configured by the household.

---

## 11. Database tests (pgTAP)

- Constraints and lunch trigger: second primary rejected; multiple accompaniments accepted; accompaniment from a non-accompaniment category rejected.
- Overwrite protection; delete-restrict on referenced dishes and items.
- **RLS isolation** for every table across two households. Cook link sessions can't read anything except `cook_get_menu` output, and `anon` has no table access.
- Stock ledger: RPC-only writes, negative-stock rejection, concurrency (two parallel consumes serialise correctly), ledger/quantity invariant, append-only enforcement.
- Low-stock auto-add: added once, no duplicates, not-counted items skipped, the toggle is respected.
- `confirm_purchases` atomicity (all or nothing).
- No stock transactions are created by any plan insert/update/delete.

---

## Implementation log

| Migration | Milestone | Contents |
|---|---|---|
| `20261202000100_foundation.sql` | M1 | Privilege baseline (anon gets nothing), `set_updated_at()`, enums `member_role` and `paksha`, `households`, `household_members` (+ last-admin guard), `household_preferences` (initial columns: Jain convention/pakshas, sunrise convention, holiday regions, inventory edit flag, confirmation lookback), `is_member()` / `has_role()`, RLS policies, column-scoped UPDATE grants |
| `20261202000200_auth_households.sql` | M2 | `profiles` (1:1 with `auth.users`, display name only — no email copy; `last_household_id`), `handle_new_user()` trigger + backfill, FK `household_members → profiles`, `shares_household_with()`, profile RLS (see self + co-members; update self only; `last_household_id` must be one of your households), `create_household()` RPC (atomic: household + admin membership + preferences + selection; max 20 memberships) |
| `20261202000300_dish_catalogue.sql` | M3 | Enum `category_role`; `can_edit_inventory()` (admin, or member when `members_can_edit_inventory`); `categories` (role fixed after creation, trigger-generated stable `slug`, unique name per household), `dishes` (composite FK to same-household category, unique name per category ignoring case, archive with `archived_at`, may only move between categories of the same role, not into archived categories, `created_by` = caller), `tags` (household-defined, colours neutral/sage/amber/info), `dish_tags`, `favourites` (per member, private); RLS + column-scoped grants; `seed_dish_catalogue()` (internal, idempotent) called by `create_household` and backfilled for existing households |
| `20261203000100_category_reorder.sql` | M3 (owner addition) | `reorder_categories(household, ids[])`: stores the household's complete category order atomically (`sort_order` = position × 10). Security invoker, so RLS applies; requires `can_edit_inventory`; rejects incomplete, duplicated or foreign lists |
| `20261203000200_menu_planner.sql` | M4 | Enums `meal_slot`, `meal_status`, `plan_approval`, `plan_source`, `item_role`; `meal_plans` (unique household/date/slot; trigger refuses `planned` on cook-holiday weekdays), `meal_plan_items` (dish xor custom name; one primary; unique dish per plan), `saved_combinations` + `saved_combination_items`; shared `validate_meal_item()` trigger (lunch primary only from `lunch_primary` categories, accompaniments only from `accompaniment`, dinner from `dinner`/`general` or custom, dishes only on planned/special); deferred completeness check (approved lunch = exactly one primary, approved planned dinner ≥ 1 item); RPCs `upsert_meal_plan` (stale edit `MMSTL`, unconfirmed overwrite `MMOVR`), `duplicate_meal_plans` (1–14 days, dry run, keeps approved targets unless overwrite, never `planned` onto cook holidays), `save_combination`; RLS: members read, admin/member delete, no direct insert/update grants; dish FKs (and M3 `dishes → categories`) made `DEFERRABLE INITIALLY DEFERRED` |
| `20261203000300_menu_planner_lint.sql` | M4 | Recreates `duplicate_meal_plans` with typed `'[]'::jsonb` literals (live `db lint` warning); no behaviour change |
| `20261203000400_combination_dish_delete.sql` | M4 (owner decision) | `delete_combinations_with_dish()` + `BEFORE DELETE` trigger `dishes_delete_combinations`: deleting a dish deletes every saved combination containing it (not just that item). Dishes in meal plans stay protected by the deferred FK, and a refused delete rolls back the combination deletes too |
| `20261203000500_calendar.sql` | M5 | Enums `jain_parva`, `entry_source`, `verify_status`, `holiday_type`; global `jain_conventions` (3 rows, only `provisional_basic` implemented; trigger refuses selecting an unimplemented one); `household_preferences.holiday_types` (bank off by default), FK to `jain_conventions`, region check `IN`/`IN-GJ`; `jain_calendar_entries` (protected dates only: verified-calculated, imported, manual; ±3-day duplicate occurrence refused with `MMJCF`; moving a date makes it `manual`; source can only move to `manual` or `computed → imported`); `jain_observances` (imported/manual only); RPC `import_jain_calendar(household, rows, dry_run)` (admin only, ≤ 2000 rows, idempotent, conflicts reported and skipped, never overwrites); global `holiday_sources`, `public_holidays`, `holiday_coverage` (read-only to signed-in users). RLS: members read, admins write |
| `20261203000600_holidays_central_2026_2027.sql` | M5 (data) | Generated by `scripts/holidays-to-sql.ts` from `supabase/seed/holidays/202{6,7}-central-dopt.json` (DoPT OMs). Idempotent upserts |
| `20261203000700_holidays_gujarat_2026_2027.sql` | M5 (data) | Generated from `supabase/seed/holidays/202{6,7}-gujarat-gad.json` (Gujarat GAD notifications). Idempotent upserts |
| `20261209000100_holidays_central_optional_partial.sql` | M5 (audit fix 1, data) | Regenerated from `supabase/seed/holidays/202{6,7}-central-dopt.json`. Central coverage is split: national and central gazetted complete; optional **partial** (Ahmedabad's 3 locally chosen optional holidays are not in the DoPT list). Holiday rows are identical to `…000600`. Idempotent |
| `20261209000200_jain_entry_admin_guard.sql` | M5 (audit fix 2 and 6) | Replaces `jain_entry_before_write()`: it now refuses anyone but an admin of the row's household (`42501`) **before** reading protected dates, closing a leak where a non-admin, even from another household, could learn a protected date from the duplicate-date error (BEFORE triggers run ahead of RLS WITH CHECK). Calls without a user (migrations, service role) are unaffected. The duplicate-date message now reads e.g. "Sud Atham already has a protected date on 15 Jan 2027. Move or remove that date first." RLS policies and grants are unchanged |
| `20261209000300_sharing_cook_view.sql` | M6 | `pgcrypto` (already in `extensions` on the live project; `create extension if not exists`). Tables `household_invites` (role admin/member only, `expires_at`, `max_uses` 1–10, `use_count`, `revoked_at`), `cook_access_links` (label, optional bcrypt `pin_hash`, generated `has_pin`, `upcoming_days` 0–7, `show_prep_notes`, optional `expires_at`, `revoked_at`, `failed_pin_attempts`, `locked_until`, `last_used_at`), `cook_link_sessions` (hashed session, 30-day expiry), `household_sync` (one row per household, backfilled; per-area revision columns). Raw tokens: 32 bytes from `gen_random_bytes`, base64url (43 chars), returned once, stored only as SHA-256 hex. RLS: admins read invites/links of their own household; **hash columns are not granted to any client role** (column-scoped SELECT); no client INSERT/UPDATE; admins may DELETE; `cook_link_sessions` has no grants and no policies. RPCs (security definer, `search_path=''`): `create_invite`, `revoke_invite`, `invite_preview`, `accept_invite` (signed-in only; existing member = no-op, no use consumed, role never changed; limits 20 households/user, 30 members/household), `create_cook_link`, `update_cook_link`, `set_cook_link_pin` (also clears lockout and signs every device out), `revoke_cook_link` (deletes sessions), and for `anon`: `cook_open_session` (5 wrong PINs → 15-minute lock; returns status objects so failed attempts are persisted), `cook_get_menu` (approved plans only; drafts show as "not final"; household name, link label, dish names, roles, plan notes, optional prep notes; no ids, members or emails), `cook_end_session`. Deferred constraint triggers bump `household_sync` once per transaction (plans, catalogue, members, settings, sharing); only `household_sync` is added to `supabase_realtime`. Error code `MMINV` for unusable invites |
| `20261209000400_invite_preview_volatile.sql` | M6 (follow-up) | `invite_preview` marked VOLATILE instead of STABLE (flagged by `supabase db lint`: it calls a volatile helper). No behaviour change |
| `20261209000500_kitchen_stock.sql` | M7 | Prefs `members_can_edit_stock` (default true) and `default_expiry_warning_days` (default 7, 0–60); helper `can_manage_stock(hid)`. `units` (system rows kg, g, L, ml, Pieces, Packets, Containers; household custom units are count-only; `to_base_factor` only on kg/g/L/ml), `inventory_categories`, `storage_locations`, `inventory_items` (`quantity` null = Not counted; thresholds, reorder qty, expiry date + optional own warning days, location, notes, archive, `last_counted_at`, `quantity_updated_at`), `item_unit_conversions` (user-entered "1 unit = f × stock unit"; refused for the stock unit and for automatic pairs), `stock_transactions` (append-only ledger: type add/consume/adjust, reason manual/purchase/unit_change, entered qty+unit, signed delta, before (null when not counted), after ≥ 0, note, user, `clock_timestamp()`). Internal `mm_to_stock_unit`, `mm_apply_stock_change` (row lock `FOR UPDATE`, validation, conversion, no negatives, ledger insert; not executable by clients). RPCs `record_stock_transaction(item, type, qty, unit, note, expiry)` and `change_stock_unit(item, unit, new_qty)`. RLS per §9. `seed_kitchen_stock(hid)`: 6 categories, Pantry/Fridge/Freezer, the starter list (Butter once, under Dairy; plus Kacha Kela, Pakka Kela and common dals), all Not counted with no thresholds; backfilled for existing households. Error codes `MMUNT` (no conversion), `MMNEG` (below recorded / not counted) |
| `20261209000600_shopping_and_ingredients.sql` | M7 | `shopping_lists` (one default per household, extra named lists, archive), `shopping_list_items` (stock item xor custom name; qty and unit both or neither; status pending/purchased; source manual/low_stock/meal_plan with requirement dates; purchase fields; `stock_transaction_id`; partial unique indexes = no duplicate pending line per item or per name; purchased lines immutable), FK ledger → line. `dish_ingredient_requirements` (dish, stock item, **nullable** quantity+unit, notes; catalogue permission). `mm_is_low_or_out`. RPCs `add_shopping_items(list, items, source, from, to)` (skips duplicates and reports them; `low_stock` source only accepts counted low/out items) and `confirm_purchase(line, qty, unit, link_item, new_item, note, update_stock)` (locks the line; links/creates the stock item; adds stock via the ledger with reason `purchase`; marks purchased; all in one transaction; `MMPUR` if already bought). `seed_shopping_and_ingredients(hid)`: default list + fruit-sabzi links with null quantity; backfilled. `create_household` now also seeds stock and shopping. `household_sync` gains `stock_rev`, `shopping_rev`; triggers bump `stock` (items, categories, locations, units, conversions, ledger), `shopping` (lists, lines), `catalogue` (ingredient links) |
| `20261209000700_add_shopping_items_lint.sql` | M7 (follow-up) | `add_shopping_items` redefined with explicit `'[]'::jsonb` initialisers (flagged by `supabase db lint`). No behaviour change |
| `20261210000100_cooking_history.sql` | M8 | Enum `cooked_status` (4 outcomes); `cooking_history` (unique household/date/meal), `cooking_history_items` (dish xor custom name, name and category snapshots, one main, no duplicate dish; dish FK blocks deleting a dish used in history); RLS: members read, admin delete, no insert/update grants; `mm_household_today` (internal); RPC `confirm_cooking` (the only way into history: copies, filters or validates items per outcome; future dates refused; `MMHST` already confirmed; `MMSTL` stale confirmation or changed plan) |
| `20261210000200_meal_rules_suggestions.sql` | M8 | Enums `rule_trigger`, `rule_effect`, `rule_target`; `meal_rules` (admin writes, shape checks, per-type target FKs with cascade); suggestion preference columns + `default_lunch_accompaniment_ids` (admin-editable, range-checked; limit tag FK with `on delete set null (suggestion_limit_tag_id)`); `seed_suggestion_settings` (Paneer limit; backfilled; called by `create_household`); RPCs `save_suggested_plans` (drafts only; skips cook holidays, past dates, existing meals unless `replace`, approved ones also need the loaded version) and `approve_meal_plans` (version-checked; reports stale/incomplete/approved/unknown); `household_sync.history_rev` and triggers (`history` area; rules bump `settings`) |
| `20261210000300_suggestions_lint.sql` | M8 (follow-up) | `save_suggested_plans` and `approve_meal_plans` redefined with explicit `'[]'::jsonb` initialisers (flagged by `supabase db lint`). No behaviour change |
| `20261210000400_cooking_stock_deduction.sql` | M9 | Pref `offer_stock_deduction_on_confirm` (default true; admin update grant). `cooking_history.stock_deducted_at`, `stock_deducted_by`. `stock_transactions.cooking_history_id` (indexed, no FK: append-only ledger), reason check now `manual/purchase/unit_change/cooking`, check `stock_transactions_cooking_link_check` (cooking ⇔ linked, and cooking rows are consume). `mm_apply_stock_change` 9-argument version with the history link; the 8-argument signature delegates (callers unchanged; neither executable by clients). RPC `deduct_cooking_ingredients(history, lines, expected_updated_at)` (see §4); error code `MMDED` (already deducted) |
| `20261210000500_deduction_lint.sql` | M9 (follow-up) | `deduct_cooking_ingredients` redefined with a typed `'{}'::uuid[]` initialiser (flagged by `supabase db lint`). No behaviour change |
| *(none)* | M10 | No schema changes. Added `tests/db/isolation.test.ts`: every public table with `household_id` (discovered from the catalogue) is checked for cross-household reads by another household's admin and member, and for anon reads |

**M3 notes:** catalogue FKs use `NO ACTION` (checked at statement end) rather than `RESTRICT`, so deleting a household can cascade while deleting a referenced row is still refused. `dish_ingredient_requirements` moves to M7 (needs `inventory_items`); `saved_combinations` to M4.

**M4 notes:** dish references from plans are deferred (checked at commit) so household deletes cascade; deleting a dish used in a plan is refused, while every saved combination containing the dish is deleted with it. Planning never writes stock tables. Realtime publication of `meal_plans` is added in M6 (in the end via the `household_sync` change signal; see M6 notes).

`household_preferences` columns listed in §1 that belong to later modules (stock, shopping, suggestions, requirements) are added by those milestones' migrations. The FK from `jain_convention_code` to `jain_conventions` is added in M5.

**M5 notes (deviation from §7, decision D21):** calculated (provisional) Jain dates are **not stored**. They are recomputed on the device from the household's location, timezone, sunrise convention and convention code, so a settings change can never leave stale rows behind. `jain_calendar_entries` holds only protected dates (an admin-verified calculated date, an import from the printed calendar, or a manual entry); a protected date supersedes the calculated date of the same paksha + parva within ±3 days, and the app shows the calculated date beside it when they differ. Consequently `tithi`, `adjustment`, `sunrise_at`, `tithi_start_at/_end_at` columns and the regeneration-on-convention-change step are not needed; `computation_version`, `convention_code` and `computed_for` record what a verified calculated date was based on. `gujarati_month` / `vikram_samvat` are not implemented (pending owner decision). `calendar_events` (household events) is not built in M5. Holiday tables gained `holiday_coverage` so the app can tell "not loaded" from "no holidays".

**M6 notes (deviation from ARCHITECTURE §9):** clients do not subscribe to `meal_plans` / `meal_plan_items` directly. Supabase Realtime cannot RLS-check or filter DELETE events, so publishing those tables would send deleted-row ids of every household to every subscriber. Instead each household has one `household_sync` row; deferred constraint triggers (run at commit, after all other locks, so they cannot deadlock concurrent planners) store the writing transaction's id in the changed area's `*_rev` column. Clients subscribe to UPDATEs of their own row (RLS: members only; filter `household_id=eq.<id>`) and refetch only the affected queries. The cook view uses polling (focus + every 5 minutes), as anon sessions have no RLS identity. `activity_log` is **not** built in M6 (not in the owner's M6 scope). The `cook` member role stays reserved: invites and the members list offer only Admin and Member. `anon` can execute exactly three functions: `cook_open_session`, `cook_get_menu`, `cook_end_session` (the third only deletes the caller's own session).

**M7 notes (deviations from §5–§6, all additive):**
- **No automatic low-stock trigger.** The M7 brief requires low/out-of-stock items to be *reviewed and editable before adding*, so the `AFTER UPDATE` auto-add trigger and the `auto_add_low_stock` preference were not built. The app computes suggestions with the same rule as `mm_is_low_or_out`; the `low_stock` source of `add_shopping_items` re-checks it on the server. Not-counted items are never suggested.
- **Status is derived in one client module** (`src/domain/stock/status.ts`) instead of a `kitchen_stock_status` view, so the dashboard, stock list, shopping suggestions and ingredient check use identical rules (including "today" in the household timezone). The server-side guard for suggestions is `mm_is_low_or_out`.
- **Quantity protection uses column privileges** instead of a guard trigger with a transaction flag: clients are never granted `quantity` or `stock_unit_id`; only the security-definer RPCs write them.
- **Transaction reasons** are `manual`, `purchase`, `unit_change` (types add/consume/adjust). The finer reason list, `unit_price`, `supplier`/`preferred_supplier_id` and `cooking_history_id` were not built: no prices or suppliers in M7 (brief), and cooking deduction is M9 (renumbered 10 Dec 2026; was M10).
- **Purchases** are confirmed one line at a time (`confirm_purchase`) rather than `confirm_purchases(lines[])`; each confirmation is atomic. Shopping line status has no `skipped` (remove a pending line instead).
- **Separate stock permission** `members_can_edit_stock` (default on) so the dish-catalogue permission (`members_can_edit_inventory`, default off) does not lock members out of stock. Dish ingredient links follow the catalogue permission.
- **Expiry warning default is 7 days** (brief), not 3. An item can override it.
- **Ingredient links** live in `dish_ingredient_requirements` (planned in M3 notes). Quantities are optional and never invented; the seed links Jamrukh Sabzi → Jamrukh, Kacha Kela Sabzi → Kacha Kela, Pakka Kela Sabzi → Pakka Kela with no quantity. Planning writes nothing to stock tables (tested: plan RPCs, triggers and the sync bump write only plan and `household_sync` tables).
- **Concurrency:** every stock write locks the item row (`FOR UPDATE`) and applies relative changes to the locked value; a purchase locks its shopping line. PGlite is single-connection, so DB tests prove sequential interleavings and the presence of the lock, not true parallel sessions.

**M8 notes (deviations from §1, §4 and §8, all additive):**
- `cooked_status` has only the four confirmation outcomes; eating out, skipping and cook holidays are plan statuses, and *Didn't cook* covers them in history.
- Suggestion preferences are typed columns (database-checked, real FK for the limit tag) rather than one `suggestion_settings jsonb`.
- History items keep `category_name_snapshot` and `position` as well, so analytics and the history list never depend on the current catalogue.
- `meal_rules` uses one nullable FK column per target type instead of a polymorphic `target_id`, so deleting a tag, category or dish removes the rules that target it. Rule writes are admin-only.
- The suggestion engine runs in the app (the Jain dates are calculated on the device, decision D21). The database still enforces what matters for safety: drafts only, no cook-holiday or past dates, no overwrite without an explicit per-meal request and the loaded version, and the usual lunch rules on every item.
- Confirming cooking writes no stock rows (tested). The optional deduction step and `stock_transactions.cooking_history_id` were added in M9.
- `activity_log` is still not built.

**M9 notes (deviations from §4–§5, all additive):**
- Reasons stay a `text` check rather than the planned `stock_txn_reason` enum; `cooking` was added to it.
- `stock_transactions.cooking_history_id` has **no foreign key**: the ledger is append-only (a `SET NULL` would be an UPDATE) and keeps its rows when a confirmation is removed.
- Deduction is once per confirmation via `cooking_history.stock_deducted_at` (row lock + check), not a unique index on the ledger, so a multi-line deduction stays one decision. Corrections through `confirm_cooking` keep the mark and never touch stock; removing a confirmation removes the mark with the row (its ledger rows stay).
- No automatic reversal of a deduction; fixes are made with Adjust/Add.
- Requirements with a null quantity are never deducted by themselves: the RPC takes only the lines the person approved and refuses any without a quantity and unit.
