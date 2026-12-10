-- =============================================================================
-- MealMate — Milestone 8: lint fix. `plpgsql_check` warned that the '[]' defaults of
-- the result lists were untyped text. Same functions, typed defaults; no behaviour change.
-- =============================================================================

create or replace function public.save_suggested_plans(
  p_household uuid,
  p_source    public.plan_source,
  p_plans     jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days     smallint[];
  v_today    date;
  v_e        jsonb;
  v_date     date;
  v_slot     public.meal_slot;
  v_status   public.meal_status;
  v_replace  boolean;
  v_expected timestamptz;
  v_existing public.meal_plans;
  v_id       uuid;
  v_saved    jsonb := '[]'::jsonb;
  v_skipped  jsonb := '[]'::jsonb;
begin
  if not (select public.has_role(p_household, '{admin,member}')) then
    raise exception 'You do not have permission to plan meals for this household'
      using errcode = 'insufficient_privilege';
  end if;
  if p_source not in ('quick_suggestion', 'fill_week', 'random') then
    raise exception 'Unknown suggestion source' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_plans) <> 'array' or jsonb_array_length(p_plans) > 28 then
    raise exception 'Send between 0 and 28 meals' using errcode = 'check_violation';
  end if;

  select cook_holiday_weekdays into v_days from public.households where id = p_household;
  v_today := public.mm_household_today(p_household);

  for v_e in select e from jsonb_array_elements(p_plans) as x (e)
  loop
    v_date := (v_e ->> 'date')::date;
    v_slot := (v_e ->> 'slot')::public.meal_slot;
    v_status := coalesce(nullif(v_e ->> 'status', ''), 'planned')::public.meal_status;
    v_replace := coalesce((v_e ->> 'replace')::boolean, false);
    v_expected := nullif(v_e ->> 'expected_updated_at', '')::timestamptz;

    if v_status = 'cook_holiday' then
      raise exception 'Suggestions cannot set a cook holiday' using errcode = 'check_violation';
    end if;

    if extract(dow from v_date)::smallint = any (v_days) then
      v_skipped := v_skipped || jsonb_build_object('date', v_date, 'slot', v_slot, 'reason', 'cook_holiday');
      continue;
    end if;
    if v_date < v_today then
      v_skipped := v_skipped || jsonb_build_object('date', v_date, 'slot', v_slot, 'reason', 'past');
      continue;
    end if;

    select * into v_existing from public.meal_plans
    where household_id = p_household and plan_date = v_date and slot = v_slot
    for update;

    if found then
      if not v_replace then
        v_skipped := v_skipped || jsonb_build_object('date', v_date, 'slot', v_slot, 'reason',
          case when v_existing.approval = 'approved' then 'approved_exists' else 'draft_exists' end);
        continue;
      end if;
      if (v_existing.approval = 'approved' and v_expected is null)
         or (v_expected is not null and v_existing.updated_at <> v_expected) then
        v_skipped := v_skipped || jsonb_build_object('date', v_date, 'slot', v_slot, 'reason', 'changed');
        continue;
      end if;
    end if;

    v_id := public.write_meal_plan(p_household, v_date, v_slot, v_status,
                                   coalesce(v_e -> 'items', '[]'), nullif(btrim(v_e ->> 'notes'), ''),
                                   'draft', p_source, v_existing.id);
    v_saved := v_saved || jsonb_build_object('date', v_date, 'slot', v_slot, 'id', v_id);
  end loop;

  return jsonb_build_object('saved', v_saved, 'skipped', v_skipped);
end;
$$;

revoke all on function public.save_suggested_plans(uuid, public.plan_source, jsonb) from public, anon;
grant execute on function public.save_suggested_plans(uuid, public.plan_source, jsonb) to authenticated;

create or replace function public.approve_meal_plans(p_household uuid, p_plans jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e        jsonb;
  v_id       uuid;
  v_expected timestamptz;
  v_plan     public.meal_plans;
  v_primary  int;
  v_items    int;
  v_approved jsonb := '[]'::jsonb;
  v_skipped  jsonb := '[]'::jsonb;
begin
  if not (select public.has_role(p_household, '{admin,member}')) then
    raise exception 'You do not have permission to plan meals for this household'
      using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_plans) <> 'array' or jsonb_array_length(p_plans) > 60 then
    raise exception 'Send between 0 and 60 meals' using errcode = 'check_violation';
  end if;

  for v_e in select e from jsonb_array_elements(p_plans) as x (e)
  loop
    v_id := (v_e ->> 'id')::uuid;
    v_expected := nullif(v_e ->> 'expected_updated_at', '')::timestamptz;

    select * into v_plan from public.meal_plans
    where id = v_id and household_id = p_household
    for update;

    if not found then
      v_skipped := v_skipped || jsonb_build_object('id', v_id, 'reason', 'not_found');
      continue;
    end if;
    if v_plan.approval = 'approved' then
      v_skipped := v_skipped || jsonb_build_object('id', v_id, 'reason', 'already_approved');
      continue;
    end if;
    if v_expected is null or v_plan.updated_at <> v_expected then
      v_skipped := v_skipped || jsonb_build_object('id', v_id, 'reason', 'changed');
      continue;
    end if;

    select count(*) filter (where role = 'primary'), count(*) into v_primary, v_items
    from public.meal_plan_items where meal_plan_id = v_id;
    if v_plan.status in ('planned', 'special')
       and ((v_plan.slot = 'lunch' and v_primary <> 1) or (v_plan.slot = 'dinner' and v_items = 0)) then
      v_skipped := v_skipped || jsonb_build_object('id', v_id, 'reason', 'incomplete');
      continue;
    end if;

    update public.meal_plans
    set approval = 'approved', updated_by = (select auth.uid())
    where id = v_id;
    v_approved := v_approved || to_jsonb(v_id);
  end loop;

  return jsonb_build_object('approved', v_approved, 'skipped', v_skipped);
end;
$$;

revoke all on function public.approve_meal_plans(uuid, jsonb) from public, anon;
grant execute on function public.approve_meal_plans(uuid, jsonb) to authenticated;
