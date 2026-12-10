-- =============================================================================
-- MealMate — Milestone 2: authentication & household setup
-- profiles (1:1 with auth.users), create_household RPC, household switching.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- profiles
-- Email is deliberately NOT copied here: other members only ever see display names.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  display_name      text check (display_name is null or char_length(display_name) between 1 and 60),
  last_household_id uuid references public.households (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(
      new.raw_user_meta_data ->> 'display_name',
      split_part(coalesce(new.email, ''), '@', 1)
    )), 60), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users that signed up before this migration.
insert into public.profiles (id, display_name)
select u.id, nullif(left(split_part(coalesce(u.email, ''), '@', 1), 60), '')
from auth.users u
on conflict (id) do nothing;

-- Membership rows also reference profiles, so the API can embed member names.
alter table public.household_members
  add constraint household_members_profile_fk
  foreign key (user_id) references public.profiles (id) on delete cascade;

-- -----------------------------------------------------------------------------
-- Helper: do two users share at least one household? (profile visibility)
-- -----------------------------------------------------------------------------
create or replace function public.shares_household_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs on theirs.household_id = mine.household_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = other
  );
$$;

revoke all on function public.shares_household_with(uuid) from public, anon;
grant execute on function public.shares_household_with(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- profiles RLS: see yourself and people you share a household with;
-- update only yourself, and only point last_household_id at your own households.
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.shares_household_with(id)));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and (last_household_id is null or (select public.is_member(last_household_id)))
  );

revoke all on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, last_household_id) on public.profiles to authenticated;

-- -----------------------------------------------------------------------------
-- create_household: the only way to create a household.
-- Creates the household, makes the caller its admin, creates default
-- preferences and selects it as the caller's current household — atomically.
-- Later milestones extend this function to seed the dish catalogue (M3) and
-- kitchen-stock starter data (M7).
-- -----------------------------------------------------------------------------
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

  update public.profiles set last_household_id = v_household_id where id = v_uid;

  return v_household_id;
end;
$$;

revoke all on function public.create_household(text, text, text, numeric, numeric)
  from public, anon;
grant execute on function public.create_household(text, text, text, numeric, numeric)
  to authenticated;
