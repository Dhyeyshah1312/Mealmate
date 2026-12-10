-- =============================================================================
-- MealMate — M4 follow-up: explicit jsonb casts in duplicate_meal_plans
-- (clears three `db lint` warnings; behaviour unchanged).
-- =============================================================================

create or replace function public.duplicate_meal_plans(
  p_household uuid,
  p_from      date,
  p_to        date,
  p_days      int default 1,
  p_overwrite boolean default false,
  p_dry_run   boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offset   int := p_to - p_from;
  v_days     smallint[];
  v_src      public.meal_plans;
  v_target   date;
  v_existing public.meal_plans;
  v_exists   boolean;
  v_items    jsonb;
  v_copied   jsonb := '[]'::jsonb;
  v_conflict jsonb := '[]'::jsonb;
  v_holiday  jsonb := '[]'::jsonb;
  v_entry    jsonb;
begin
  if not (select public.has_role(p_household, '{admin,member}')) then
    raise exception 'You do not have permission to plan meals for this household'
      using errcode = 'insufficient_privilege';
  end if;
  if p_days is null or p_days < 1 or p_days > 14 then
    raise exception 'You can copy between 1 and 14 days' using errcode = 'check_violation';
  end if;
  if abs(v_offset) < p_days then
    raise exception 'The source and target days overlap' using errcode = 'check_violation';
  end if;

  select cook_holiday_weekdays into v_days from public.households where id = p_household;

  for v_src in
    select * from public.meal_plans
    where household_id = p_household
      and plan_date >= p_from and plan_date < p_from + p_days
    order by plan_date, slot
  loop
    v_target := v_src.plan_date + v_offset;
    v_entry := jsonb_build_object('date', v_target, 'slot', v_src.slot);

    if v_src.status = 'planned' and extract(dow from v_target)::smallint = any (v_days) then
      v_holiday := v_holiday || v_entry;
      continue;
    end if;

    select * into v_existing from public.meal_plans
    where household_id = p_household and plan_date = v_target and slot = v_src.slot
    for update;
    v_exists := found;

    if v_exists and v_existing.approval = 'approved' and not coalesce(p_overwrite, false) then
      v_conflict := v_conflict || v_entry;
      continue;
    end if;

    v_copied := v_copied || v_entry;
    if not coalesce(p_dry_run, false) then
      select coalesce(jsonb_agg(jsonb_build_object(
               'dish_id', i.dish_id, 'custom_name', i.custom_name, 'role', i.role)
             order by i.position), '[]')
        into v_items
      from public.meal_plan_items i where i.meal_plan_id = v_src.id;

      perform public.write_meal_plan(p_household, v_target, v_src.slot, v_src.status, v_items,
                                     v_src.notes, v_src.approval, 'duplicated',
                                     case when v_exists then v_existing.id end);
    end if;
  end loop;

  return jsonb_build_object('copied', v_copied, 'conflicts', v_conflict,
                            'skipped_cook_holiday', v_holiday);
end;
$$;
