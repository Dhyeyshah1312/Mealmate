-- =============================================================================
-- MealMate — Milestone 1 foundation
-- Households, membership, preferences, RLS helper functions and base policies.
-- See DATABASE_SCHEMA.md §1 and §9.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Privileges: the anon role gets nothing by default. Only explicitly granted
-- RPCs (e.g. the Cook View in M6) are ever exposed to anon.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current.
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.member_role as enum ('admin', 'member', 'cook');
comment on type public.member_role is
  '''cook'' is reserved for future cook accounts; v1 cook access uses secure links (M6).';

create type public.paksha as enum ('sud', 'vad');

-- -----------------------------------------------------------------------------
-- households
-- -----------------------------------------------------------------------------
create table public.households (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(btrim(name)) between 1 and 80),
  timezone              text not null default 'Asia/Kolkata',
  location_name         text check (location_name is null or char_length(location_name) <= 120),
  latitude              numeric(8, 5) check (latitude between -90 and 90),
  longitude             numeric(8, 5) check (longitude between -180 and 180),
  -- 0 = Sunday. Sunday is the permanent cook holiday (owner requirement).
  cook_holiday_weekdays smallint[] not null default '{0}'
                        check (cook_holiday_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  week_starts_on        smallint not null default 1 check (week_starts_on between 0 and 6),
  created_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint households_location_pair check ((latitude is null) = (longitude is null))
);

comment on column public.households.timezone is
  'IANA timezone. All plan/history dates are calendar dates in this timezone.';

create or replace function public.validate_household()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Rejects unknown IANA timezone names (raises invalid_parameter_value).
  perform now() at time zone new.timezone;
  new.name := btrim(new.name);
  return new;
end;
$$;

create trigger households_validate
  before insert or update of timezone, name on public.households
  for each row execute function public.validate_household();

create trigger households_updated_at
  before update on public.households
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- household_members
-- -----------------------------------------------------------------------------
create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         public.member_role not null default 'member',
  display_name text check (display_name is null or char_length(display_name) <= 60),
  joined_at    timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index household_members_user_idx on public.household_members (user_id);

create trigger household_members_updated_at
  before update on public.household_members
  for each row execute function public.set_updated_at();

-- A household must always keep at least one admin.
create or replace function public.ensure_household_has_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role <> 'admin' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.role = 'admin' then
    return new;
  end if;
  -- Allow cascades when the whole household is being deleted.
  if not exists (select 1 from public.households h where h.id = old.household_id) then
    return coalesce(new, old);
  end if;
  if not exists (
    select 1 from public.household_members m
    where m.household_id = old.household_id
      and m.role = 'admin'
      and m.user_id <> old.user_id
  ) then
    raise exception 'A household must keep at least one admin'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger household_members_keep_admin
  before update of role or delete on public.household_members
  for each row execute function public.ensure_household_has_admin();

-- -----------------------------------------------------------------------------
-- household_preferences (1:1). Later milestones add their own columns.
-- -----------------------------------------------------------------------------
create table public.household_preferences (
  household_id               uuid primary key references public.households (id) on delete cascade,
  -- Jain calendar: convention is configurable data, never hardcoded (owner decision).
  -- The FK to jain_conventions is added in M5 when that reference table is created.
  jain_convention_code       text not null default 'provisional_basic',
  -- Pacham, Atham and Chovdas are highlighted in BOTH pakshas (owner decision).
  jain_pakshas               public.paksha[] not null default '{sud,vad}',
  sunrise_convention         text not null default 'upper_limb_refraction'
                             check (sunrise_convention in ('upper_limb_refraction', 'disc_centre')),
  holiday_regions            text[] not null default '{IN,IN-GJ}',
  members_can_edit_inventory boolean not null default false,
  confirmation_lookback_days smallint not null default 3
                             check (confirmation_lookback_days between 1 and 14),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  constraint jain_pakshas_not_empty check (cardinality(jain_pakshas) >= 1)
);

create trigger household_preferences_updated_at
  before update on public.household_preferences
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- RLS helper functions.
-- SECURITY DEFINER so policies on household_members don't recurse; search_path
-- is empty and every reference is schema-qualified.
-- -----------------------------------------------------------------------------
create or replace function public.is_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_role(hid uuid, roles public.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid
      and m.user_id = (select auth.uid())
      and m.role = any (roles)
  );
$$;

revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.has_role(uuid, public.member_role[]) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- Inserts into households/members happen only through SECURITY DEFINER RPCs
-- (create_household, accept_invite — Milestone 2), so there are no INSERT policies.
-- -----------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_preferences enable row level security;

create policy households_select on public.households
  for select to authenticated
  using ((select public.is_member(id)));

create policy households_update on public.households
  for update to authenticated
  using ((select public.has_role(id, '{admin}')))
  with check ((select public.has_role(id, '{admin}')));

create policy members_select on public.household_members
  for select to authenticated
  using ((select public.is_member(household_id)));

create policy members_update_admin on public.household_members
  for update to authenticated
  using ((select public.has_role(household_id, '{admin}')))
  with check ((select public.has_role(household_id, '{admin}')));

create policy members_delete on public.household_members
  for delete to authenticated
  using (
    user_id = (select auth.uid())                          -- leave a household
    or (select public.has_role(household_id, '{admin}'))  -- admin removes a member
  );

create policy preferences_select on public.household_preferences
  for select to authenticated
  using ((select public.is_member(household_id)));

create policy preferences_update on public.household_preferences
  for update to authenticated
  using ((select public.has_role(household_id, '{admin}')))
  with check ((select public.has_role(household_id, '{admin}')));

-- Explicit table privileges (RLS still applies on top of these).
revoke all on public.households, public.household_members, public.household_preferences
  from authenticated;
-- UPDATE is column-scoped so ids, ownership and timestamps can never be rewritten by clients.
grant select on public.households to authenticated;
grant update (name, timezone, location_name, latitude, longitude, cook_holiday_weekdays,
              week_starts_on)
  on public.households to authenticated;

grant select, delete on public.household_members to authenticated;
grant update (role, display_name) on public.household_members to authenticated;

grant select on public.household_preferences to authenticated;
grant update (jain_convention_code, jain_pakshas, sunrise_convention, holiday_regions,
              members_can_edit_inventory, confirmation_lookback_days)
  on public.household_preferences to authenticated;
