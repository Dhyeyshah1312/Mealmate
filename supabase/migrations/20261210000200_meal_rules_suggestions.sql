-- =============================================================================
-- MealMate — Milestone 8 (part 2): meal rules, suggestion preferences, saving
-- suggestions as drafts, explicit approval, realtime for history.
--
-- Rules
--   * Meal rules are created by the household; none are preloaded. No Jain dietary
--     restriction is assumed.
--   * Suggestions are saved ONLY as drafts (approval = 'draft'). They become real
--     plans only when someone approves them (approve_meal_plans).
--   * Suggestions are never saved on a cook-holiday weekday (Sunday) or a past date.
--   * An existing meal (approved or draft) is never replaced unless the caller asks
--     for that specific meal (replace = true); an approved one also needs the version
--     the user saw. Everything skipped is reported back.
-- =============================================================================

create type public.rule_trigger as enum ('always', 'jain_parva', 'weekday', 'calendar_event');
create type public.rule_effect  as enum ('exclude', 'prefer', 'set_status');
create type public.rule_target  as enum ('tag', 'category', 'dish');

-- -----------------------------------------------------------------------------
-- meal_rules
-- -----------------------------------------------------------------------------
create table public.meal_rules (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households (id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  is_active          boolean not null default true,
  trigger            public.rule_trigger not null,
  parva              public.jain_parva,
  paksha             public.paksha,
  weekday            smallint check (weekday between 0 and 6),
  event_type         public.holiday_type,
  slot               public.meal_slot,
  effect             public.rule_effect not null,
  target_type        public.rule_target,
  target_tag_id      uuid,
  target_category_id uuid,
  target_dish_id     uuid,
  status_value       public.meal_status,
  weight             smallint not null default 2 check (weight between 1 and 5),
  created_by         uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Deleting the tag, category or dish deletes the rule that targets it.
  foreign key (household_id, target_tag_id)
    references public.tags (household_id, id) on delete cascade,
  foreign key (household_id, target_category_id)
    references public.categories (household_id, id) on delete cascade,
  foreign key (household_id, target_dish_id)
    references public.dishes (household_id, id) on delete cascade,
  -- Trigger fields match the trigger.
  check ((trigger = 'jain_parva') = (parva is not null)),
  check (paksha is null or trigger = 'jain_parva'),
  check ((trigger = 'weekday') = (weekday is not null)),
  check ((trigger = 'calendar_event') = (event_type is not null)),
  -- Effect fields match the effect.
  check (
    case effect
      when 'set_status' then
        status_value in ('fasting', 'skipped', 'outside_food')
        and target_type is null
        and num_nonnulls(target_tag_id, target_category_id, target_dish_id) = 0
      else
        status_value is null
        and target_type is not null
        and num_nonnulls(target_tag_id, target_category_id, target_dish_id) = 1
        and (target_type <> 'tag' or target_tag_id is not null)
        and (target_type <> 'category' or target_category_id is not null)
        and (target_type <> 'dish' or target_dish_id is not null)
    end
  )
);

create index meal_rules_household_idx on public.meal_rules (household_id);
create index meal_rules_tag_idx on public.meal_rules (target_tag_id);
create index meal_rules_category_idx on public.meal_rules (target_category_id);
create index meal_rules_dish_idx on public.meal_rules (target_dish_id);

create trigger meal_rules_updated_at
  before update on public.meal_rules
  for each row execute function public.set_updated_at();

alter table public.meal_rules enable row level security;

create policy meal_rules_select on public.meal_rules for select to authenticated
  using ((select public.is_member(household_id)));
create policy meal_rules_insert on public.meal_rules for insert to authenticated
  with check ((select public.has_role(household_id, '{admin}')));
create policy meal_rules_update on public.meal_rules for update to authenticated
  using ((select public.has_role(household_id, '{admin}')))
  with check ((select public.has_role(household_id, '{admin}')));
create policy meal_rules_delete on public.meal_rules for delete to authenticated
  using ((select public.has_role(household_id, '{admin}')));

revoke all on public.meal_rules from public, anon, authenticated;
grant select, delete on public.meal_rules to authenticated;
grant insert (household_id, name, is_active, trigger, parva, paksha, weekday, event_type, slot,
              effect, target_type, target_tag_id, target_category_id, target_dish_id,
              status_value, weight)
  on public.meal_rules to authenticated;
grant update (name, is_active, trigger, parva, paksha, weekday, event_type, slot, effect,
              target_type, target_tag_id, target_category_id, target_dish_id, status_value,
              weight)
  on public.meal_rules to authenticated;

-- -----------------------------------------------------------------------------
-- Suggestion preferences (admin-editable through the existing preferences policy)
-- -----------------------------------------------------------------------------
alter table public.household_preferences
  add column suggestion_lunch_repeat_days  smallint not null default 7
    check (suggestion_lunch_repeat_days between 0 and 30),
  add column suggestion_dinner_repeat_days smallint not null default 7
    check (suggestion_dinner_repeat_days between 0 and 30),
  add column suggestion_limit_tag_id       uuid,
  add column suggestion_limit_per_week     smallint not null default 2
    check (suggestion_limit_per_week between 0 and 14),
  add column suggestion_avoid_same_lunch_category boolean not null default true,
  add column default_lunch_accompaniment_ids uuid[] not null default '{}'
    check (cardinality(default_lunch_accompaniment_ids) <= 6),
  add constraint household_preferences_limit_tag_fkey
    foreign key (household_id, suggestion_limit_tag_id)
    references public.tags (household_id, id) on delete set null (suggestion_limit_tag_id);

grant update (suggestion_lunch_repeat_days, suggestion_dinner_repeat_days, suggestion_limit_tag_id,
              suggestion_limit_per_week, suggestion_avoid_same_lunch_category,
              default_lunch_accompaniment_ids, confirmation_lookback_days)
  on public.household_preferences to authenticated;

-- Default "limited" tag = the seeded Paneer tag (max 2 a week), if the household has it.
create or replace function public.seed_suggestion_settings(p_household uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.household_preferences p
  set suggestion_limit_tag_id = (
    select t.id from public.tags t
    where t.household_id = p_household and lower(t.name) = 'paneer'
    limit 1)
  where p.household_id = p_household and p.suggestion_limit_tag_id is null;
$$;

revoke all on function public.seed_suggestion_settings(uuid) from public, anon, authenticated;

select public.seed_suggestion_settings(id) from public.households;

create or replace function public.create_household(
  p_name          text,
  p_timezone      text default 'Asia/Kolkata',
  p_location_name text default null,
  p_latitude      numeric default null,
  p_longitude     numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'You must be signed in to create a household'
      using errcode = 'insufficient_privilege';
  end if;

  if (select count(*) from public.household_members where user_id = v_uid) >= 20 then
    raise exception 'You already belong to the maximum number of households (20)'
      using errcode = 'check_violation';
  end if;

  insert into public.households (name, timezone, location_name, latitude, longitude, created_by)
  values (p_name, coalesce(p_timezone, 'Asia/Kolkata'), nullif(btrim(p_location_name), ''),
          p_latitude, p_longitude, v_uid)
  returning id into v_household_id;

  insert into public.household_members (household_id, user_id, role)
  values (v_household_id, v_uid, 'admin');

  insert into public.household_preferences (household_id)
  values (v_household_id);

  perform public.seed_dish_catalogue(v_household_id);
  perform public.seed_kitchen_stock(v_household_id);
  perform public.seed_shopping_and_ingredients(v_household_id);
  perform public.seed_suggestion_settings(v_household_id);

  update public.profiles set last_household_id = v_household_id where id = v_uid;

  return v_household_id;
end;
$$;

revoke all on function public.create_household(text, text, text, numeric, numeric) from public, anon;
grant execute on function public.create_household(text, text, text, numeric, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- save_suggested_plans: write suggestions as DRAFTS.
--   p_source: quick_suggestion | fill_week | random
--   p_plans: [{ date, slot, status, items: [...], notes?, replace?: bool,
--               expected_updated_at?: timestamptz }]
--   Skips (and reports) cook-holiday weekdays, past dates, and existing meals unless
--   replace = true; replacing an approved meal also needs expected_updated_at.
-- Returns { saved: [{ date, slot, id }], skipped: [{ date, slot, reason }] }
--   reason: cook_holiday | past | approved_exists | draft_exists | changed
-- -----------------------------------------------------------------------------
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
  v_saved    jsonb := '[]';
  v_skipped  jsonb := '[]';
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

-- -----------------------------------------------------------------------------
-- approve_meal_plans: explicit approval of drafts.
--   p_plans: [{ id, expected_updated_at }]
-- Returns { approved: [id], skipped: [{ id, reason }] }
--   reason: not_found | already_approved | changed | incomplete
-- -----------------------------------------------------------------------------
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
  v_approved jsonb := '[]';
  v_skipped  jsonb := '[]';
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

-- -----------------------------------------------------------------------------
-- Realtime: a history area; rules travel with settings.
-- -----------------------------------------------------------------------------
alter table public.household_sync
  add column history_rev bigint not null default 0;

create or replace function public.household_sync_bump()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hid  uuid;
  v_area text := tg_argv[0];
  v_txid bigint := txid_current();
begin
  if tg_op = 'DELETE' then
    v_hid := old.household_id;
  else
    v_hid := new.household_id;
  end if;
  if v_hid is null then
    return null;
  end if;
  if v_area = 'plans' then
    update public.household_sync set plans_rev = v_txid, updated_at = now()
    where household_id = v_hid and plans_rev <> v_txid;
  elsif v_area = 'catalogue' then
    update public.household_sync set catalogue_rev = v_txid, updated_at = now()
    where household_id = v_hid and catalogue_rev <> v_txid;
  elsif v_area = 'members' then
    update public.household_sync set members_rev = v_txid, updated_at = now()
    where household_id = v_hid and members_rev <> v_txid;
  elsif v_area = 'settings' then
    update public.household_sync set settings_rev = v_txid, updated_at = now()
    where household_id = v_hid and settings_rev <> v_txid;
  elsif v_area = 'sharing' then
    update public.household_sync set sharing_rev = v_txid, updated_at = now()
    where household_id = v_hid and sharing_rev <> v_txid;
  elsif v_area = 'stock' then
    update public.household_sync set stock_rev = v_txid, updated_at = now()
    where household_id = v_hid and stock_rev <> v_txid;
  elsif v_area = 'shopping' then
    update public.household_sync set shopping_rev = v_txid, updated_at = now()
    where household_id = v_hid and shopping_rev <> v_txid;
  elsif v_area = 'history' then
    update public.household_sync set history_rev = v_txid, updated_at = now()
    where household_id = v_hid and history_rev <> v_txid;
  end if;
  return null;
end;
$$;

revoke all on function public.household_sync_bump() from public, anon, authenticated;

create constraint trigger cooking_history_sync after insert or update or delete on public.cooking_history
  deferrable initially deferred for each row execute function public.household_sync_bump('history');
create constraint trigger cooking_history_items_sync after insert or update or delete on public.cooking_history_items
  deferrable initially deferred for each row execute function public.household_sync_bump('history');
create constraint trigger meal_rules_sync after insert or update or delete on public.meal_rules
  deferrable initially deferred for each row execute function public.household_sync_bump('settings');
