-- =============================================================================
-- MealMate — Milestone 8 (part 1): confirmed cooking history.
--
-- Rules
--   * Plans are intent; history is confirmed fact. A history row exists ONLY after
--     someone explicitly confirms what happened (confirm_cooking). Nothing creates
--     history from a plan by itself, and unconfirmed past plans are never "cooked".
--   * Four outcomes: cooked as planned (items copied from the plan), partially cooked
--     (only the plan items the user ticks), menu changed (what the user picks, same
--     lunch rules as planning), didn't cook (no items).
--   * Future dates can't be confirmed (today in the household's timezone is allowed).
--   * Replacing a confirmation needs the version the user loaded (stale edit: MMSTL);
--     confirming a meal that is already confirmed without it is refused (MMHST).
--   * Items keep a snapshot of the dish and category names, so renaming or archiving
--     a dish never rewrites history. A dish used in history can't be deleted.
--   * Confirming cooking never changes kitchen stock (optional deduction is M9).
-- =============================================================================

create type public.cooked_status as enum
  ('cooked_as_planned', 'partially_cooked', 'menu_changed', 'not_cooked');

-- -----------------------------------------------------------------------------
-- cooking_history
-- -----------------------------------------------------------------------------
create table public.cooking_history (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  cooked_date  date not null,
  slot         public.meal_slot not null,
  status       public.cooked_status not null,
  -- The plan that was confirmed (if any). Clearing the plan later keeps the history.
  meal_plan_id uuid references public.meal_plans (id) on delete set null,
  notes        text check (notes is null or char_length(notes) <= 500),
  recorded_by  uuid references public.profiles (id) on delete set null,
  recorded_at  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, cooked_date, slot),
  unique (household_id, id)
);

create index cooking_history_household_date_idx
  on public.cooking_history (household_id, cooked_date desc);
create index cooking_history_plan_idx on public.cooking_history (meal_plan_id);

create trigger cooking_history_updated_at
  before update on public.cooking_history
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- cooking_history_items: only what was ACTUALLY cooked
-- -----------------------------------------------------------------------------
create table public.cooking_history_items (
  id                     uuid primary key default gen_random_uuid(),
  history_id             uuid not null,
  household_id           uuid not null,
  dish_id                uuid,
  custom_name            text check (custom_name is null
                                     or (char_length(custom_name) between 1 and 80
                                         and custom_name = btrim(custom_name))),
  dish_name_snapshot     text not null check (char_length(dish_name_snapshot) between 1 and 80),
  category_id_snapshot   uuid,
  category_name_snapshot text,
  role                   public.item_role not null,
  position               smallint not null default 0,
  foreign key (household_id, history_id)
    references public.cooking_history (household_id, id) on delete cascade,
  -- A dish that appears in history can't be deleted (archive it instead).
  foreign key (household_id, dish_id)
    references public.dishes (household_id, id) on delete no action
    deferrable initially deferred,
  check ((dish_id is null) <> (custom_name is null))
);

create unique index cooking_history_items_one_primary
  on public.cooking_history_items (history_id) where role = 'primary';
create unique index cooking_history_items_unique_dish
  on public.cooking_history_items (history_id, dish_id) where dish_id is not null;
create unique index cooking_history_items_unique_custom
  on public.cooking_history_items (history_id, lower(custom_name)) where custom_name is not null;
create index cooking_history_items_dish_idx on public.cooking_history_items (dish_id);
create index cooking_history_items_household_idx on public.cooking_history_items (household_id);

-- -----------------------------------------------------------------------------
-- RLS: members read; writes only through confirm_cooking; admins delete.
-- -----------------------------------------------------------------------------
alter table public.cooking_history       enable row level security;
alter table public.cooking_history_items enable row level security;

create policy cooking_history_select on public.cooking_history for select to authenticated
  using ((select public.is_member(household_id)));
create policy cooking_history_delete on public.cooking_history for delete to authenticated
  using ((select public.has_role(household_id, '{admin}')));
create policy cooking_history_items_select on public.cooking_history_items
  for select to authenticated
  using ((select public.is_member(household_id)));

revoke all on public.cooking_history, public.cooking_history_items from public, anon, authenticated;
grant select, delete on public.cooking_history to authenticated;
grant select on public.cooking_history_items to authenticated;

-- -----------------------------------------------------------------------------
-- Internal: today's date in the household's timezone.
-- -----------------------------------------------------------------------------
create or replace function public.mm_household_today(p_household uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(
            (select timezone from public.households where id = p_household), 'Asia/Kolkata'))::date;
$$;

revoke all on function public.mm_household_today(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- confirm_cooking: the ONLY way into history.
--   p_items (partially_cooked, menu_changed):
--     [{ "dish_id": uuid | null, "custom_name": text | null, "role": item_role }]
--   partially_cooked: every item must be one of the plan's items (role from the plan).
--   menu_changed: lunch = exactly one main dish (lunch-main category) + optional
--     accompaniments; dinner = one or more dinner/other dishes or custom names.
--   p_expected_updated_at: updated_at of the confirmation being corrected (null = new).
--   p_plan_updated_at: optional; the plan version the user saw (stale plan: MMSTL).
-- Returns { id, updated_at }.
-- -----------------------------------------------------------------------------
create or replace function public.confirm_cooking(
  p_household           uuid,
  p_date                date,
  p_slot                public.meal_slot,
  p_outcome             public.cooked_status,
  p_items               jsonb default '[]',
  p_notes               text default null,
  p_expected_updated_at timestamptz default null,
  p_plan_updated_at     timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_existing public.cooking_history;
  v_plan     public.meal_plans;
  v_id       uuid;
  v_updated  timestamptz;
  v_items    jsonb := coalesce(p_items, '[]');
  v_e        jsonb;
  v_ord      bigint;
  v_dish     uuid;
  v_custom   text;
  v_role     public.item_role;
  v_name     text;
  v_cat_id   uuid;
  v_cat_name text;
  v_cat_role public.category_role;
  v_primary  int := 0;
  v_count    int := 0;
begin
  if not (select public.has_role(p_household, '{admin,member}')) then
    raise exception 'You do not have permission to confirm cooking for this household'
      using errcode = 'insufficient_privilege';
  end if;
  if p_date is null or p_slot is null or p_outcome is null then
    raise exception 'Date, meal and outcome are required' using errcode = 'check_violation';
  end if;
  if p_date > public.mm_household_today(p_household) then
    raise exception 'Only meals up to today can be confirmed' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(v_items) <> 'array' then
    raise exception 'Items must be a list' using errcode = 'check_violation';
  end if;

  select * into v_existing from public.cooking_history
  where household_id = p_household and cooked_date = p_date and slot = p_slot
  for update;

  if found then
    if p_expected_updated_at is null then
      raise exception 'This meal has already been confirmed.' using errcode = 'MMHST';
    end if;
    if v_existing.updated_at <> p_expected_updated_at then
      raise exception 'This confirmation was changed by someone else. Reload to see the latest version.'
        using errcode = 'MMSTL';
    end if;
  elsif p_expected_updated_at is not null then
    raise exception 'This confirmation was changed by someone else. Reload to see the latest version.'
      using errcode = 'MMSTL';
  end if;

  select * into v_plan from public.meal_plans
  where household_id = p_household and plan_date = p_date and slot = p_slot;

  if p_plan_updated_at is not null and (v_plan.id is null or v_plan.updated_at <> p_plan_updated_at) then
    raise exception 'The planned meal was changed by someone else. Reload to see the latest version.'
      using errcode = 'MMSTL';
  end if;

  if p_outcome in ('cooked_as_planned', 'partially_cooked') then
    if v_plan.id is null or v_plan.status not in ('planned', 'special')
       or not exists (select 1 from public.meal_plan_items where meal_plan_id = v_plan.id) then
      raise exception 'There is no planned meal with dishes to confirm. Choose "Menu changed" instead.'
        using errcode = 'check_violation';
    end if;
  end if;

  if p_outcome in ('cooked_as_planned', 'not_cooked') and jsonb_array_length(v_items) > 0 then
    raise exception 'This outcome does not take a list of dishes' using errcode = 'check_violation';
  end if;
  if p_outcome in ('partially_cooked', 'menu_changed') and jsonb_array_length(v_items) = 0 then
    raise exception 'Choose at least one dish that was cooked' using errcode = 'check_violation';
  end if;

  -- Write the header.
  if v_existing.id is null then
    insert into public.cooking_history
      (household_id, cooked_date, slot, status, meal_plan_id, notes, recorded_by)
    values (p_household, p_date, p_slot, p_outcome, v_plan.id, nullif(btrim(p_notes), ''), v_uid)
    returning id into v_id;
  else
    v_id := v_existing.id;
    update public.cooking_history
    set status = p_outcome, meal_plan_id = v_plan.id, notes = nullif(btrim(p_notes), ''),
        recorded_by = v_uid, recorded_at = now()
    where id = v_id;
    delete from public.cooking_history_items where history_id = v_id;
  end if;

  -- Items.
  if p_outcome = 'cooked_as_planned' then
    insert into public.cooking_history_items
      (history_id, household_id, dish_id, custom_name, dish_name_snapshot,
       category_id_snapshot, category_name_snapshot, role, position)
    select v_id, p_household, i.dish_id, i.custom_name,
           coalesce(d.name, i.custom_name), c.id, c.name, i.role, i.position
    from public.meal_plan_items i
    left join public.dishes d on d.id = i.dish_id
    left join public.categories c on c.id = d.category_id
    where i.meal_plan_id = v_plan.id;

  elsif p_outcome in ('partially_cooked', 'menu_changed') then
    for v_e, v_ord in select e, ord from jsonb_array_elements(v_items) with ordinality as x (e, ord)
    loop
      v_dish := nullif(v_e ->> 'dish_id', '')::uuid;
      v_custom := nullif(btrim(v_e ->> 'custom_name'), '');
      v_role := nullif(v_e ->> 'role', '')::public.item_role;
      v_name := null; v_cat_id := null; v_cat_name := null; v_cat_role := null;

      if (v_dish is null) = (v_custom is null) then
        raise exception 'Each cooked item needs a dish or a custom name' using errcode = 'check_violation';
      end if;

      if p_outcome = 'partially_cooked' then
        -- Must be one of the plan's items; the plan decides the role.
        select i.role into v_role
        from public.meal_plan_items i
        where i.meal_plan_id = v_plan.id
          and ((v_dish is not null and i.dish_id = v_dish)
               or (v_custom is not null and lower(i.custom_name) = lower(v_custom)))
        limit 1;
        if v_role is null then
          raise exception 'Partially cooked can only include dishes from the plan'
            using errcode = 'check_violation';
        end if;
      end if;

      if v_dish is not null then
        select d.name, c.id, c.name, c.role into v_name, v_cat_id, v_cat_name, v_cat_role
        from public.dishes d join public.categories c on c.id = d.category_id
        where d.id = v_dish and d.household_id = p_household;
        if v_name is null then
          raise exception 'Unknown dish' using errcode = 'foreign_key_violation';
        end if;
      else
        v_name := v_custom;
      end if;

      if p_slot = 'lunch' then
        if v_role = 'primary' then
          if v_dish is null or v_cat_role <> 'lunch_primary' then
            raise exception 'The lunch main dish must come from a lunch main category'
              using errcode = 'check_violation';
          end if;
          v_primary := v_primary + 1;
        elsif v_role = 'accompaniment' then
          if v_dish is null or v_cat_role <> 'accompaniment' then
            raise exception 'Lunch accompaniments must come from an accompaniment category'
              using errcode = 'check_violation';
          end if;
        else
          raise exception 'Lunch has one main dish and optional accompaniments only'
            using errcode = 'check_violation';
        end if;
      else
        if v_role is distinct from 'dinner_dish' then
          raise exception 'Dinner items must be dinner dishes' using errcode = 'check_violation';
        end if;
        if v_dish is not null and v_cat_role not in ('dinner', 'general') then
          raise exception 'Dinner dishes must come from a dinner or other category, or be a custom dish'
            using errcode = 'check_violation';
        end if;
      end if;

      insert into public.cooking_history_items
        (history_id, household_id, dish_id, custom_name, dish_name_snapshot,
         category_id_snapshot, category_name_snapshot, role, position)
      values (v_id, p_household, v_dish, case when v_dish is null then v_custom end, v_name,
              v_cat_id, v_cat_name, v_role, (v_ord - 1)::smallint);
      v_count := v_count + 1;
    end loop;

    if p_slot = 'lunch' and p_outcome = 'menu_changed' and v_primary <> 1 then
      raise exception 'A cooked lunch needs exactly one main dish' using errcode = 'check_violation';
    end if;
    if v_primary > 1 then
      raise exception 'Lunch has exactly one main dish' using errcode = 'check_violation';
    end if;
  end if;

  select updated_at into v_updated from public.cooking_history where id = v_id;
  return jsonb_build_object('id', v_id, 'updated_at', v_updated);
end;
$$;

revoke all on function public.confirm_cooking(uuid, date, public.meal_slot, public.cooked_status,
  jsonb, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.confirm_cooking(uuid, date, public.meal_slot, public.cooked_status,
  jsonb, text, timestamptz, timestamptz) to authenticated;
