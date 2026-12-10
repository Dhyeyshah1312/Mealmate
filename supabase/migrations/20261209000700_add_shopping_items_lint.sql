-- M7 follow-up: db lint flagged the untyped '[]' initialisers in add_shopping_items
-- (text → jsonb assignment). Same function, explicit casts. No behaviour change.

create or replace function public.add_shopping_items(
  p_list   uuid,
  p_items  jsonb,
  p_source text default 'manual',
  p_from   date default null,
  p_to     date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list    public.shopping_lists;
  e         jsonb;
  v_item    public.inventory_items;
  v_name    text;
  v_item_id uuid;
  v_custom  text;
  v_qty     numeric;
  v_unit    uuid;
  v_id      uuid;
  v_added   jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
begin
  select * into v_list from public.shopping_lists where id = p_list;
  if not found or not (select public.has_role(v_list.household_id, '{admin,member}')) then
    raise exception 'You don''t have permission to change this shopping list'
      using errcode = 'insufficient_privilege';
  end if;
  if v_list.archived_at is not null then
    raise exception 'This list is archived' using errcode = 'check_violation';
  end if;
  if p_source not in ('manual', 'low_stock', 'meal_plan') then
    raise exception 'Unknown source' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 200 then
    raise exception 'Add between 1 and 200 items at a time' using errcode = 'check_violation';
  end if;

  for e in select * from jsonb_array_elements(p_items) loop
    v_item_id := nullif(e ->> 'inventory_item_id', '')::uuid;
    v_custom := nullif(btrim(e ->> 'custom_name'), '');
    v_qty := nullif(e ->> 'quantity', '')::numeric;
    v_unit := nullif(e ->> 'unit_id', '')::uuid;

    if v_item_id is not null then
      select * into v_item from public.inventory_items
      where id = v_item_id and household_id = v_list.household_id;
      if not found then
        raise exception 'Stock item not found' using errcode = 'insufficient_privilege';
      end if;
      v_name := v_item.name;
      v_custom := null;
      if p_source = 'low_stock' and not public.mm_is_low_or_out(v_item.quantity, v_item.min_threshold) then
        raise exception '% is not low or out of stock (Not-counted items are never suggested)', v_item.name
          using errcode = 'check_violation';
      end if;
    elsif v_custom is not null then
      if p_source = 'low_stock' then
        raise exception 'Low-stock suggestions must be stock items' using errcode = 'check_violation';
      end if;
      v_name := v_custom;
    else
      raise exception 'Each line needs a stock item or a name' using errcode = 'check_violation';
    end if;

    if (v_qty is null) <> (v_unit is null) then
      raise exception 'Give a quantity with its unit, or neither' using errcode = 'check_violation';
    end if;

    if exists (select 1 from public.shopping_list_items l
               where l.list_id = p_list and l.status = 'pending'
                 and ((v_item_id is not null and l.inventory_item_id = v_item_id)
                      or (v_custom is not null and lower(l.custom_name) = lower(v_custom)))) then
      v_skipped := v_skipped || jsonb_build_object('name', v_name, 'reason', 'already_on_list');
      continue;
    end if;

    insert into public.shopping_list_items
      (household_id, list_id, inventory_item_id, custom_name, quantity, unit_id, source,
       requirement_from, requirement_to, notes)
    values (v_list.household_id, p_list, v_item_id, v_custom, v_qty, v_unit, p_source,
            case when p_source = 'meal_plan' then p_from end,
            case when p_source = 'meal_plan' then p_to end,
            e ->> 'notes')
    returning id into v_id;
    v_added := v_added || jsonb_build_object('id', v_id, 'name', v_name);
  end loop;

  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;
