-- =============================================================================
-- MealMate — Milestone 9: cooking confirmation -> optional stock deduction.
--
-- Rules
--   * Nothing here runs by itself. Planning, drafts, approving plans, confirming a
--     meal and recording "Didn't cook" never change stock. After a meal is
--     confirmed as cooked, the app OFFERS a deduction; stock changes only when a
--     person explicitly approves a list of lines (deduct_cooking_ingredients).
--   * Lines may only name stock items linked (dish_ingredient_requirements) to a
--     dish that the cooking-history record says was ACTUALLY cooked. The quantity
--     and unit are always the ones the person approved: the server never fills in
--     a quantity, so an unconfigured requirement can't be deducted by itself.
--   * Every line goes through the existing ledger write path (mm_apply_stock_change):
--     same locking, unit conversion, archived-item and no-negative-stock rules. One
--     failing line rolls the whole deduction back.
--   * A cooking-history record can be deducted once (stock_deducted_at). Correcting
--     the confirmation later keeps that mark and never deducts, reverses or
--     re-deducts by itself; a second submission is refused (MMDED).
--   * Ledger rows keep cooking_history_id (no foreign key: the ledger is
--     append-only and outlives a removed confirmation).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Household preference: show the deduction offer after confirming (default on).
-- Admin-only via the existing preferences_update policy.
-- -----------------------------------------------------------------------------
alter table public.household_preferences
  add column offer_stock_deduction_on_confirm boolean not null default true;

grant update (offer_stock_deduction_on_confirm) on public.household_preferences to authenticated;

-- -----------------------------------------------------------------------------
-- cooking_history: when (and by whom) its ingredients were deducted.
-- -----------------------------------------------------------------------------
alter table public.cooking_history
  add column stock_deducted_at timestamptz,
  add column stock_deducted_by uuid references public.profiles (id) on delete set null;

-- -----------------------------------------------------------------------------
-- stock_transactions: a 'cooking' reason linked to the history record.
-- -----------------------------------------------------------------------------
alter table public.stock_transactions
  add column cooking_history_id uuid;

alter table public.stock_transactions
  drop constraint stock_transactions_reason_check;
alter table public.stock_transactions
  add constraint stock_transactions_reason_check
    check (reason in ('manual', 'purchase', 'unit_change', 'cooking'));
alter table public.stock_transactions
  add constraint stock_transactions_cooking_link_check
    check ((reason = 'cooking') = (cooking_history_id is not null)
           and (reason <> 'cooking' or type = 'consume'));

create index stock_transactions_cooking_history_idx
  on public.stock_transactions (cooking_history_id) where cooking_history_id is not null;

-- -----------------------------------------------------------------------------
-- The single internal write path, now able to link a cooking-history record.
-- Same body as M7; the 8-argument version below delegates to it, so every
-- existing caller behaves exactly as before.
-- -----------------------------------------------------------------------------
create or replace function public.mm_apply_stock_change(
  p_item      uuid,
  p_type      text,
  p_quantity  numeric,
  p_unit      uuid,
  p_note      text,
  p_reason    text,
  p_line      uuid,
  p_expiry    date,
  p_history   uuid
)
returns public.stock_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item   public.inventory_items;
  v_qty    numeric;
  v_after  numeric;
  v_unit   public.units;
  v_txn    public.stock_transactions;
begin
  select * into v_item from public.inventory_items where id = p_item for update;
  if not found then
    raise exception 'Stock item not found' using errcode = 'insufficient_privilege';
  end if;
  if v_item.is_archived then
    raise exception 'This item is archived. Restore it before changing its stock.'
      using errcode = 'check_violation';
  end if;
  if p_type not in ('add', 'consume', 'adjust') then
    raise exception 'Unknown stock operation' using errcode = 'check_violation';
  end if;
  if p_quantity is null or p_quantity < 0 or p_quantity > 1000000
     or (p_type in ('add', 'consume') and p_quantity = 0) then
    raise exception 'Enter a quantity greater than zero' using errcode = 'check_violation';
  end if;
  if p_unit is null or not public.mm_unit_usable(v_item.household_id, p_unit) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;

  v_qty := public.mm_to_stock_unit(p_item, p_quantity, p_unit);
  select * into v_unit from public.units where id = v_item.stock_unit_id;
  if v_qty is null then
    raise exception 'Can''t convert % to %. Add a conversion for this item first (for example 1 packet = 500 g).',
      (select name from public.units where id = p_unit), v_unit.name
      using errcode = 'MMUNT';
  end if;
  if p_type <> 'adjust' and v_qty = 0 then
    raise exception 'That quantity is too small to record in %', v_unit.name
      using errcode = 'check_violation';
  end if;

  if p_type = 'add' then
    v_after := coalesce(v_item.quantity, 0) + v_qty;
  elsif p_type = 'consume' then
    if v_item.quantity is null then
      raise exception 'This item has not been counted yet. Use Adjust to record how much you have.'
        using errcode = 'MMNEG';
    end if;
    v_after := v_item.quantity - v_qty;
    if v_after < 0 then
      raise exception 'Only % % recorded. Adjust the stock if the real amount is different.',
        trim(trailing '.' from trim(trailing '0' from v_item.quantity::text)), v_unit.name
        using errcode = 'MMNEG';
    end if;
  else
    v_after := v_qty;
  end if;

  update public.inventory_items
  set quantity = v_after,
      quantity_updated_at = now(),
      last_counted_at = case when p_type = 'adjust' then now() else last_counted_at end,
      expiry_date = coalesce(p_expiry, expiry_date)
  where id = p_item;

  insert into public.stock_transactions
    (household_id, inventory_item_id, type, reason, quantity_entered, unit_entered_id,
     quantity_delta, quantity_before, quantity_after, stock_unit_id, expiry_date_set,
     shopping_list_item_id, note, cooking_history_id)
  values
    (v_item.household_id, p_item, p_type, coalesce(p_reason, 'manual'), p_quantity, p_unit,
     v_after - coalesce(v_item.quantity, 0), v_item.quantity, v_after, v_item.stock_unit_id,
     p_expiry, p_line, nullif(btrim(p_note), ''), p_history)
  returning * into v_txn;

  return v_txn;
end;
$$;

revoke all on function public.mm_apply_stock_change(uuid, text, numeric, uuid, text, text, uuid, date, uuid)
  from public, anon, authenticated;

create or replace function public.mm_apply_stock_change(
  p_item      uuid,
  p_type      text,
  p_quantity  numeric,
  p_unit      uuid,
  p_note      text,
  p_reason    text,
  p_line      uuid,
  p_expiry    date
)
returns public.stock_transactions
language sql
security definer
set search_path = ''
as $$
  select public.mm_apply_stock_change(p_item, p_type, p_quantity, p_unit, p_note, p_reason,
                                      p_line, p_expiry, null::uuid);
$$;

revoke all on function public.mm_apply_stock_change(uuid, text, numeric, uuid, text, text, uuid, date)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- deduct_cooking_ingredients: the explicit, user-approved deduction.
--   p_lines: [{ "inventory_item_id": uuid, "quantity": number, "unit_id": uuid }]
-- Returns { history_id, stock_deducted_at, transactions }.
-- -----------------------------------------------------------------------------
create or replace function public.deduct_cooking_ingredients(
  p_history             uuid,
  p_lines               jsonb,
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_entry public.cooking_history;
  v_lines jsonb := coalesce(p_lines, '[]'::jsonb);
  v_line  jsonb;
  v_item  uuid;
  v_qty   numeric;
  v_unit  uuid;
  v_seen  uuid[] := '{}';
  v_note  text;
  v_count integer := 0;
  v_now   timestamptz := now();
begin
  select * into v_entry from public.cooking_history where id = p_history for update;
  if not found or not (select public.is_member(v_entry.household_id)) then
    raise exception 'Cooking record not found' using errcode = 'insufficient_privilege';
  end if;
  if not (select public.has_role(v_entry.household_id, '{admin,member}'))
     or not (select public.can_manage_stock(v_entry.household_id)) then
    raise exception 'You don''t have permission to change this household''s stock'
      using errcode = 'insufficient_privilege';
  end if;
  if v_entry.stock_deducted_at is not null then
    raise exception 'Ingredients for this meal were already deducted from stock'
      using errcode = 'MMDED';
  end if;
  if p_expected_updated_at is not null and v_entry.updated_at <> p_expected_updated_at then
    raise exception 'This meal''s confirmation was changed by someone else. Reload and try again.'
      using errcode = 'MMSTL';
  end if;
  if v_entry.status = 'not_cooked' then
    raise exception 'Nothing was cooked for this meal, so there is nothing to deduct'
      using errcode = 'check_violation';
  end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'Choose at least one ingredient to deduct, or skip'
      using errcode = 'check_violation';
  end if;
  if jsonb_array_length(v_lines) > 100 then
    raise exception 'Too many ingredients in one deduction' using errcode = 'check_violation';
  end if;

  v_note := initcap(v_entry.slot::text) || ', ' || to_char(v_entry.cooked_date, 'YYYY-MM-DD');

  for v_line in select value from jsonb_array_elements(v_lines)
  loop
    if jsonb_typeof(v_line) <> 'object' then
      raise exception 'Invalid ingredient line' using errcode = 'check_violation';
    end if;
    begin
      v_item := (v_line ->> 'inventory_item_id')::uuid;
      v_unit := (v_line ->> 'unit_id')::uuid;
      v_qty  := (v_line ->> 'quantity')::numeric;
    exception when others then
      raise exception 'Invalid ingredient line' using errcode = 'check_violation';
    end;
    if v_item is null then
      raise exception 'Invalid ingredient line' using errcode = 'check_violation';
    end if;
    -- Never guess: a line must carry the quantity and unit the person approved.
    if v_qty is null or v_unit is null then
      raise exception 'Enter a quantity and unit for every ingredient you deduct'
        using errcode = 'check_violation';
    end if;
    if v_item = any (v_seen) then
      raise exception 'Each ingredient can appear only once' using errcode = 'check_violation';
    end if;
    v_seen := v_seen || v_item;
    -- Only ingredients of dishes this record says were actually cooked.
    if not exists (
      select 1
      from public.cooking_history_items hi
      join public.dish_ingredient_requirements r
        on r.dish_id = hi.dish_id and r.household_id = hi.household_id
      where hi.history_id = v_entry.id
        and hi.household_id = v_entry.household_id
        and r.inventory_item_id = v_item
    ) then
      raise exception 'That ingredient is not linked to a dish that was cooked for this meal'
        using errcode = 'check_violation';
    end if;

    perform public.mm_apply_stock_change(v_item, 'consume', v_qty, v_unit, v_note, 'cooking',
                                         null, null, v_entry.id);
    v_count := v_count + 1;
  end loop;

  update public.cooking_history
  set stock_deducted_at = v_now, stock_deducted_by = v_uid
  where id = v_entry.id;

  return jsonb_build_object('history_id', v_entry.id, 'stock_deducted_at', v_now,
                            'transactions', v_count);
end;
$$;

revoke all on function public.deduct_cooking_ingredients(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.deduct_cooking_ingredients(uuid, jsonb, timestamptz) to authenticated;
