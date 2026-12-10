-- =============================================================================
-- MealMate — Milestone 9 follow-up: typed initialiser in deduct_cooking_ingredients
-- (db lint 42804: v_seen uuid[] := '{}'). Behaviour is unchanged.
-- =============================================================================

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
  v_seen  uuid[] := '{}'::uuid[];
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
