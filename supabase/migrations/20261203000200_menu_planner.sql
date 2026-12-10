-- =============================================================================
-- MealMate — Milestone 4: Menu Planner
-- meal_plans + meal_plan_items (intended meals), saved_combinations (+ items).
--
-- Rules enforced here (mirrored in src/domain/meals.ts for instant UI feedback):
--   * Lunch: at most ONE primary, from a `lunch_primary` category (Regular Sabzi,
--     Kathol, Fruit Sabzi, or a household-added lunch category). Zero or more
--     accompaniments, from `accompaniment` categories. Nothing else — so no Dal,
--     no second category, no custom lunch items.
--   * An approved lunch that is planned/special must have exactly one primary
--     (checked at commit); drafts may be incomplete.
--   * Dinner: any number of dishes from dinner/other categories, or custom names.
--   * Cook-holiday weekdays (Sunday by default) can't hold a `planned` meal; a
--     `special` / `outside_food` row is allowed.
--   * An approved plan is only replaced with explicit confirmation.
--   * Planning NEVER touches stock: no trigger here writes anywhere else.
-- Clients write plans only through the RPCs below (no INSERT/UPDATE grants).
-- =============================================================================

create type public.meal_slot     as enum ('lunch', 'dinner');
create type public.meal_status   as enum ('planned', 'unplanned', 'cook_holiday', 'outside_food',
                                          'skipped', 'fasting', 'special');
create type public.plan_approval as enum ('draft', 'approved');
create type public.plan_source   as enum ('manual', 'quick_suggestion', 'fill_week', 'random',
                                          'duplicated');
create type public.item_role     as enum ('primary', 'accompaniment', 'dinner_dish');

-- -----------------------------------------------------------------------------
-- meal_plans
-- -----------------------------------------------------------------------------
create table public.meal_plans (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date    date not null,
  slot         public.meal_slot not null,
  status       public.meal_status not null default 'planned',
  approval     public.plan_approval not null default 'approved',
  source       public.plan_source not null default 'manual',
  notes        text check (notes is null or char_length(notes) <= 500),
  created_by   uuid references public.profiles (id) on delete set null,
  updated_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, plan_date, slot),
  unique (household_id, id)
);

create index meal_plans_household_date_idx on public.meal_plans (household_id, plan_date);

create trigger meal_plans_updated_at
  before update on public.meal_plans
  for each row execute function public.set_updated_at();

create or replace function public.meal_plans_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days smallint[];
begin
  new.notes := nullif(btrim(new.notes), '');
  select cook_holiday_weekdays into v_days from public.households where id = new.household_id;
  if new.status = 'planned' and extract(dow from new.plan_date)::smallint = any (v_days) then
    raise exception 'This day is a cook holiday. Plan a special meal instead.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.meal_plans_before_write() from public, anon, authenticated;

create trigger meal_plans_before_write
  before insert or update on public.meal_plans
  for each row execute function public.meal_plans_before_write();

-- -----------------------------------------------------------------------------
-- meal_plan_items
-- A dish used in a plan can't be deleted (NO ACTION FK); archive it instead.
-- -----------------------------------------------------------------------------
create table public.meal_plan_items (
  id           uuid primary key default gen_random_uuid(),
  meal_plan_id uuid not null,
  household_id uuid not null,
  dish_id      uuid,
  custom_name  text check (custom_name is null
                           or (char_length(custom_name) between 1 and 80
                               and custom_name = btrim(custom_name))),
  role         public.item_role not null,
  position     smallint not null default 0,
  created_at   timestamptz not null default now(),
  foreign key (household_id, meal_plan_id)
    references public.meal_plans (household_id, id) on delete cascade,
  -- Deferred to commit: deleting a whole household cascades through dishes and
  -- plans together, while deleting one dish that a plan uses is still refused.
  foreign key (household_id, dish_id)
    references public.dishes (household_id, id) on delete no action
    deferrable initially deferred,
  check ((dish_id is null) <> (custom_name is null))
);

-- Same reasoning for the M3 dish -> category reference.
alter table public.dishes
  alter constraint dishes_household_id_category_id_fkey deferrable initially deferred;

-- Exactly-one-primary, part 1: never two.
create unique index meal_plan_items_one_primary
  on public.meal_plan_items (meal_plan_id) where role = 'primary';
create unique index meal_plan_items_unique_dish
  on public.meal_plan_items (meal_plan_id, dish_id) where dish_id is not null;
create index meal_plan_items_dish_idx on public.meal_plan_items (dish_id);
create index meal_plan_items_household_idx on public.meal_plan_items (household_id);

-- -----------------------------------------------------------------------------
-- saved_combinations (+ items)
-- Templates, not plans: deleting a dish just removes it from combinations.
-- -----------------------------------------------------------------------------
create table public.saved_combinations (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  slot         public.meal_slot not null,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, id)
);

create unique index saved_combinations_unique_name
  on public.saved_combinations (household_id, slot, lower(name));

create trigger saved_combinations_updated_at
  before update on public.saved_combinations
  for each row execute function public.set_updated_at();

create table public.saved_combination_items (
  id             uuid primary key default gen_random_uuid(),
  combination_id uuid not null,
  household_id   uuid not null,
  dish_id        uuid,
  custom_name    text check (custom_name is null
                             or (char_length(custom_name) between 1 and 80
                                 and custom_name = btrim(custom_name))),
  role           public.item_role not null,
  position       smallint not null default 0,
  foreign key (household_id, combination_id)
    references public.saved_combinations (household_id, id) on delete cascade,
  foreign key (household_id, dish_id)
    references public.dishes (household_id, id) on delete cascade,
  check ((dish_id is null) <> (custom_name is null))
);

create unique index saved_combination_items_one_primary
  on public.saved_combination_items (combination_id) where role = 'primary';
create unique index saved_combination_items_unique_dish
  on public.saved_combination_items (combination_id, dish_id) where dish_id is not null;
create index saved_combination_items_dish_idx on public.saved_combination_items (dish_id);

-- -----------------------------------------------------------------------------
-- Shared item validation (plans and combinations)
-- -----------------------------------------------------------------------------
create or replace function public.validate_meal_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slot   public.meal_slot;
  v_status public.meal_status;
  v_role   public.category_role;
begin
  if tg_table_name = 'meal_plan_items' then
    select slot, status into v_slot, v_status
    from public.meal_plans where id = new.meal_plan_id and household_id = new.household_id;
    if v_status is not null and v_status not in ('planned', 'special') then
      raise exception 'Only planned or special meals can have dishes'
        using errcode = 'check_violation';
    end if;
  else
    select slot into v_slot
    from public.saved_combinations
    where id = new.combination_id and household_id = new.household_id;
  end if;

  -- Unknown parent / other household: the foreign key rejects it.
  if v_slot is null then
    return new;
  end if;

  new.custom_name := nullif(btrim(new.custom_name), '');

  if new.dish_id is not null then
    select c.role into v_role
    from public.dishes d
    join public.categories c on c.id = d.category_id
    where d.id = new.dish_id and d.household_id = new.household_id;
  end if;

  if v_slot = 'lunch' then
    if new.role = 'primary' then
      if new.dish_id is null then
        raise exception 'The lunch main dish must be chosen from the dish catalogue'
          using errcode = 'check_violation';
      end if;
      if v_role is not null and v_role <> 'lunch_primary' then
        raise exception 'The lunch main dish must come from a lunch main category'
          using errcode = 'check_violation';
      end if;
    elsif new.role = 'accompaniment' then
      if new.dish_id is null then
        raise exception 'Lunch accompaniments must be chosen from the dish catalogue'
          using errcode = 'check_violation';
      end if;
      if v_role is not null and v_role <> 'accompaniment' then
        raise exception 'Lunch accompaniments must come from an accompaniment category'
          using errcode = 'check_violation';
      end if;
    else
      raise exception 'Lunch has one main dish and optional accompaniments only'
        using errcode = 'check_violation';
    end if;
  else
    if new.role <> 'dinner_dish' then
      raise exception 'Dinner items must be dinner dishes' using errcode = 'check_violation';
    end if;
    if v_role is not null and v_role not in ('dinner', 'general') then
      raise exception 'Dinner dishes must come from a dinner or other category, or be a custom dish'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.validate_meal_item() from public, anon, authenticated;

create trigger meal_plan_items_validate
  before insert or update on public.meal_plan_items
  for each row execute function public.validate_meal_item();

create trigger saved_combination_items_validate
  before insert or update on public.saved_combination_items
  for each row execute function public.validate_meal_item();

-- -----------------------------------------------------------------------------
-- Exactly-one-primary, part 2 (and non-empty dinner): checked at commit, so a
-- plan and its items can be replaced inside one transaction.
-- -----------------------------------------------------------------------------
create or replace function public.check_meal_plan_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_id uuid;
  v_plan    public.meal_plans;
  v_primary int;
  v_items   int;
begin
  if tg_table_name = 'meal_plans' then
    v_plan_id := new.id;
  elsif tg_op = 'DELETE' then
    v_plan_id := old.meal_plan_id;
  else
    v_plan_id := new.meal_plan_id;
  end if;

  select * into v_plan from public.meal_plans where id = v_plan_id;
  if not found or v_plan.approval <> 'approved' or v_plan.status not in ('planned', 'special') then
    return null;
  end if;

  select count(*) filter (where role = 'primary'), count(*)
    into v_primary, v_items
  from public.meal_plan_items where meal_plan_id = v_plan_id;

  if v_plan.slot = 'lunch' and v_primary <> 1 then
    raise exception 'A planned lunch needs exactly one main dish (save it as a draft until you choose one)'
      using errcode = 'check_violation';
  end if;
  if v_plan.slot = 'dinner' and v_items = 0 then
    raise exception 'A planned dinner needs at least one dish'
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

revoke all on function public.check_meal_plan_complete() from public, anon, authenticated;

create constraint trigger meal_plans_complete
  after insert or update on public.meal_plans
  deferrable initially deferred
  for each row execute function public.check_meal_plan_complete();

create constraint trigger meal_plan_items_complete
  after insert or update or delete on public.meal_plan_items
  deferrable initially deferred
  for each row execute function public.check_meal_plan_complete();

-- -----------------------------------------------------------------------------
-- RLS: every member reads; admins and members delete; writes go through RPCs.
-- -----------------------------------------------------------------------------
alter table public.meal_plans              enable row level security;
alter table public.meal_plan_items         enable row level security;
alter table public.saved_combinations      enable row level security;
alter table public.saved_combination_items enable row level security;

create policy meal_plans_select on public.meal_plans for select to authenticated
  using ((select public.is_member(household_id)));
create policy meal_plans_delete on public.meal_plans for delete to authenticated
  using ((select public.has_role(household_id, '{admin,member}')));

create policy meal_plan_items_select on public.meal_plan_items for select to authenticated
  using ((select public.is_member(household_id)));

create policy saved_combinations_select on public.saved_combinations for select to authenticated
  using ((select public.is_member(household_id)));
create policy saved_combinations_delete on public.saved_combinations for delete to authenticated
  using ((select public.has_role(household_id, '{admin,member}')));

create policy saved_combination_items_select on public.saved_combination_items
  for select to authenticated
  using ((select public.is_member(household_id)));

revoke all on public.meal_plans, public.meal_plan_items,
              public.saved_combinations, public.saved_combination_items
  from authenticated;
grant select, delete on public.meal_plans to authenticated;
grant select on public.meal_plan_items to authenticated;
grant select, delete on public.saved_combinations to authenticated;
grant select on public.saved_combination_items to authenticated;

-- -----------------------------------------------------------------------------
-- Internal: write a plan row + its items (no permission checks; callers check).
-- p_items: [{ "dish_id": uuid | null, "custom_name": text | null, "role": item_role }]
-- -----------------------------------------------------------------------------
create or replace function public.write_meal_plan(
  p_household uuid, p_date date, p_slot public.meal_slot, p_status public.meal_status,
  p_items jsonb, p_notes text, p_approval public.plan_approval, p_source public.plan_source,
  p_existing_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_existing_id;
  v_uid uuid := (select auth.uid());
begin
  if p_status not in ('planned', 'special') and jsonb_array_length(coalesce(p_items, '[]')) > 0 then
    raise exception 'Only planned or special meals can have dishes'
      using errcode = 'check_violation';
  end if;

  if v_id is null then
    insert into public.meal_plans
      (household_id, plan_date, slot, status, approval, source, notes, created_by, updated_by)
    values (p_household, p_date, p_slot, p_status, p_approval, p_source, p_notes, v_uid, v_uid)
    returning id into v_id;
  else
    update public.meal_plans
    set status = p_status, approval = p_approval, source = p_source, notes = p_notes,
        updated_by = v_uid
    where id = v_id;
    delete from public.meal_plan_items where meal_plan_id = v_id;
  end if;

  insert into public.meal_plan_items (meal_plan_id, household_id, dish_id, custom_name, role, position)
  select v_id, p_household,
         nullif(e ->> 'dish_id', '')::uuid,
         nullif(btrim(e ->> 'custom_name'), ''),
         (e ->> 'role')::public.item_role,
         (ord - 1)::smallint
  from jsonb_array_elements(coalesce(p_items, '[]')) with ordinality as x (e, ord);

  return v_id;
end;
$$;

revoke all on function public.write_meal_plan(uuid, date, public.meal_slot, public.meal_status,
  jsonb, text, public.plan_approval, public.plan_source, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- upsert_meal_plan: create or replace one meal.
--   * Replacing an APPROVED plan requires either p_expected_updated_at (you are
--     editing the version you loaded) or p_confirm_overwrite = true.
--   * If p_expected_updated_at no longer matches, someone else changed it: refuse.
-- -----------------------------------------------------------------------------
create or replace function public.upsert_meal_plan(
  p_household           uuid,
  p_date                date,
  p_slot                public.meal_slot,
  p_status              public.meal_status,
  p_items               jsonb default '[]',
  p_notes               text default null,
  p_approval            public.plan_approval default 'approved',
  p_expected_updated_at timestamptz default null,
  p_confirm_overwrite   boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.meal_plans;
begin
  if not (select public.has_role(p_household, '{admin,member}')) then
    raise exception 'You do not have permission to plan meals for this household'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_existing from public.meal_plans
  where household_id = p_household and plan_date = p_date and slot = p_slot
  for update;

  if found then
    if p_expected_updated_at is not null and v_existing.updated_at <> p_expected_updated_at then
      raise exception 'This meal was changed by someone else. Reload to see the latest version.'
        using errcode = 'MMSTL';
    end if;
    if v_existing.approval = 'approved' and p_expected_updated_at is null
       and not coalesce(p_confirm_overwrite, false) then
      raise exception 'An approved meal is already planned for this slot.'
        using errcode = 'MMOVR';
    end if;
  elsif p_expected_updated_at is not null then
    raise exception 'This meal was changed by someone else. Reload to see the latest version.'
      using errcode = 'MMSTL';
  end if;

  return public.write_meal_plan(p_household, p_date, p_slot, p_status, p_items, p_notes,
                                p_approval, 'manual', v_existing.id);
end;
$$;

revoke all on function public.upsert_meal_plan(uuid, date, public.meal_slot, public.meal_status,
  jsonb, text, public.plan_approval, timestamptz, boolean) from public, anon;
grant execute on function public.upsert_meal_plan(uuid, date, public.meal_slot, public.meal_status,
  jsonb, text, public.plan_approval, timestamptz, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- duplicate_meal_plans: copy p_days days starting at p_from to p_to (day or week).
-- Approved targets are kept unless p_overwrite; drafts are replaced.
-- A `planned` meal is never copied onto a cook-holiday weekday.
-- p_dry_run reports what would happen without writing anything.
-- Returns { copied: [...], conflicts: [...], skipped_cook_holiday: [...] }
-- where each entry is { date, slot }.
-- -----------------------------------------------------------------------------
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
  v_copied   jsonb := '[]';
  v_conflict jsonb := '[]';
  v_holiday  jsonb := '[]';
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

revoke all on function public.duplicate_meal_plans(uuid, date, date, int, boolean, boolean)
  from public, anon;
grant execute on function public.duplicate_meal_plans(uuid, date, date, int, boolean, boolean)
  to authenticated;

-- -----------------------------------------------------------------------------
-- save_combination: create (p_id null) or replace a saved combination atomically.
-- -----------------------------------------------------------------------------
create or replace function public.save_combination(
  p_household uuid,
  p_name      text,
  p_slot      public.meal_slot,
  p_items     jsonb,
  p_id        uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  if not (select public.has_role(p_household, '{admin,member}')) then
    raise exception 'You do not have permission to save combinations for this household'
      using errcode = 'insufficient_privilege';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then
    raise exception 'A combination needs at least one dish' using errcode = 'check_violation';
  end if;

  if v_id is null then
    insert into public.saved_combinations (household_id, name, slot, created_by)
    values (p_household, btrim(p_name), p_slot, (select auth.uid()))
    returning id into v_id;
  else
    update public.saved_combinations set name = btrim(p_name)
    where id = v_id and household_id = p_household and slot = p_slot;
    if not found then
      raise exception 'Combination not found' using errcode = 'no_data_found';
    end if;
    delete from public.saved_combination_items where combination_id = v_id;
  end if;

  insert into public.saved_combination_items
    (combination_id, household_id, dish_id, custom_name, role, position)
  select v_id, p_household,
         nullif(e ->> 'dish_id', '')::uuid,
         nullif(btrim(e ->> 'custom_name'), ''),
         (e ->> 'role')::public.item_role,
         (ord - 1)::smallint
  from jsonb_array_elements(p_items) with ordinality as x (e, ord);

  return v_id;
end;
$$;

revoke all on function public.save_combination(uuid, text, public.meal_slot, jsonb, uuid)
  from public, anon;
grant execute on function public.save_combination(uuid, text, public.meal_slot, jsonb, uuid)
  to authenticated;
