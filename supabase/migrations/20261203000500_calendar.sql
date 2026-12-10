-- =============================================================================
-- M5 Calendar: Jain convention registry, protected Jain dates (verified /
-- imported / manual), Jain observances, holiday dataset tables and calendar
-- preferences.
--
-- Design (D21): PROVISIONAL Jain dates are computed on the device from the
-- household's location and convention and are never stored. Only protected
-- dates are stored here, so recomputation can never overwrite them.
-- =============================================================================

create type public.jain_parva as enum ('pacham', 'atham', 'chovdas');   -- exactly these three
create type public.entry_source as enum ('computed', 'imported', 'manual');
create type public.verify_status as enum ('provisional', 'needs_review', 'verified');
create type public.holiday_type as enum
  ('national', 'central_gazetted', 'state_public', 'optional', 'festival', 'bank');

-- -----------------------------------------------------------------------------
-- Jain conventions (global reference data)
-- -----------------------------------------------------------------------------
create table public.jain_conventions (
  code            text primary key,
  name            text not null,
  description     text not null,
  is_implemented  boolean not null default false,
  rules_confirmed boolean not null default false,
  sort_order      smallint not null default 0
);

insert into public.jain_conventions (code, name, description, is_implemented, rules_confirmed, sort_order)
values
  ('provisional_basic', 'Provisional (basic rule)',
   'Sunrise tithi. A kshaya Pacham/Atham/Chovdas is observed on the previous day; a vriddhi one on the second day. Poonam/Amas edge cases are flagged for review.',
   true, false, 10),
  ('tapagachh_be_tithi', 'Tapagachh Be-tithi',
   'Not implemented: waiting for the family to confirm the exact rules.', false, false, 20),
  ('tapagachh_ek_tithi', 'Tapagachh Ek-tithi',
   'Not implemented: waiting for the family to confirm the exact rules.', false, false, 30)
on conflict (code) do nothing;

alter table public.jain_conventions enable row level security;
create policy jain_conventions_select on public.jain_conventions
  for select to authenticated using (true);
revoke all on public.jain_conventions from authenticated;
grant select on public.jain_conventions to authenticated;

-- -----------------------------------------------------------------------------
-- Calendar preferences
-- -----------------------------------------------------------------------------
alter table public.household_preferences
  add constraint household_preferences_jain_convention_fk
    foreign key (jain_convention_code) references public.jain_conventions (code),
  add column holiday_types public.holiday_type[] not null
    default '{national,central_gazetted,state_public,optional,festival}',
  add constraint holiday_regions_known check (holiday_regions <@ '{IN,IN-GJ}'::text[]),
  add constraint holiday_types_no_nulls check (array_position(holiday_types, null) is null);

grant update (holiday_types) on public.household_preferences to authenticated;

-- Only an implemented convention can be selected (Ek/Be-tithi wait for family confirmation).
create or replace function public.check_jain_convention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.jain_convention_code is distinct from old.jain_convention_code then
    if not exists (
      select 1 from public.jain_conventions c
      where c.code = new.jain_convention_code and c.is_implemented
    ) then
      raise exception 'This Jain calendar convention is not implemented yet'
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_jain_convention() from public, anon, authenticated;

create trigger household_preferences_jain_convention
  before insert or update on public.household_preferences
  for each row execute function public.check_jain_convention();

-- -----------------------------------------------------------------------------
-- Protected Jain dates (never written by recomputation)
--   computed  = a calculated date an admin verified against the printed calendar
--   imported  = loaded from the household's printed calendar (CSV)
--   manual    = entered or moved by an admin
-- -----------------------------------------------------------------------------
create table public.jain_calendar_entries (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  entry_date          date not null,
  paksha              public.paksha not null,
  parva               public.jain_parva not null,
  source              public.entry_source not null,
  status              public.verify_status not null default 'verified'
                      check (status = 'verified'),
  convention_code     text references public.jain_conventions (code),
  computation_version text check (char_length(computation_version) <= 40),
  computed_for        jsonb,
  notes               text check (char_length(notes) <= 500),
  verified_by         uuid references public.profiles (id) on delete set null,
  verified_at         timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint jain_entries_unique unique (household_id, entry_date, paksha, parva),
  constraint jain_entries_computed_meta
    check ((source = 'computed') = (convention_code is not null)),
  constraint jain_entries_computed_for_object
    check (computed_for is null or jsonb_typeof(computed_for) = 'object')
);

create index jain_calendar_entries_range on public.jain_calendar_entries (household_id, entry_date);

create trigger jain_calendar_entries_updated_at
  before update on public.jain_calendar_entries
  for each row execute function public.set_updated_at();

-- Stamps the verifier, turns a moved date into a manual entry, and refuses a second
-- protected date for the same parva + paksha within 3 days (one occurrence per lunar fortnight).
create or replace function public.jain_entry_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other date;
begin
  if tg_op = 'UPDATE' then
    if new.household_id <> old.household_id then
      raise exception 'household_id cannot change' using errcode = '42501';
    end if;
    if new.entry_date <> old.entry_date or new.paksha <> old.paksha or new.parva <> old.parva then
      new.source := 'manual';
    end if;
  end if;
  if new.source <> 'computed' then
    new.convention_code := null;
    new.computation_version := null;
    new.computed_for := null;
  end if;
  if tg_op = 'INSERT' or new.entry_date <> old.entry_date or new.source <> old.source then
    new.verified_by := auth.uid();
    new.verified_at := now();
  end if;

  select e.entry_date into v_other
  from public.jain_calendar_entries e
  where e.household_id = new.household_id
    and e.paksha = new.paksha
    and e.parva = new.parva
    and e.id <> new.id
    and abs(e.entry_date - new.entry_date) <= 3
  limit 1;
  if found then
    raise exception 'This % % already has a protected date on %', new.paksha, new.parva, v_other
      using errcode = 'MMJCF';
  end if;
  return new;
end;
$$;
revoke all on function public.jain_entry_before_write() from public, anon, authenticated;

create trigger jain_calendar_entries_before_write
  before insert or update on public.jain_calendar_entries
  for each row execute function public.jain_entry_before_write();

alter table public.jain_calendar_entries enable row level security;
create policy jain_entries_select on public.jain_calendar_entries
  for select to authenticated using ((select public.is_member(household_id)));
create policy jain_entries_insert on public.jain_calendar_entries
  for insert to authenticated with check ((select public.has_role(household_id, '{admin}')));
create policy jain_entries_update on public.jain_calendar_entries
  for update to authenticated
  using ((select public.has_role(household_id, '{admin}')))
  with check ((select public.has_role(household_id, '{admin}')));
create policy jain_entries_delete on public.jain_calendar_entries
  for delete to authenticated using ((select public.has_role(household_id, '{admin}')));

revoke all on public.jain_calendar_entries from authenticated;
grant select, delete on public.jain_calendar_entries to authenticated;
grant insert (household_id, entry_date, paksha, parva, source, convention_code,
              computation_version, computed_for, notes)
  on public.jain_calendar_entries to authenticated;
grant update (entry_date, paksha, parva, notes) on public.jain_calendar_entries to authenticated;

-- -----------------------------------------------------------------------------
-- Jain observances (Paryushan, Samvatsari, …): only imported or entered — never inferred.
-- -----------------------------------------------------------------------------
create table public.jain_observances (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  observance_date date not null,
  name            text not null check (char_length(name) between 1 and 120 and name = btrim(name)),
  source          public.entry_source not null check (source in ('imported', 'manual')),
  notes           text check (char_length(notes) <= 500),
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index jain_observances_unique
  on public.jain_observances (household_id, observance_date, lower(name));
create index jain_observances_range on public.jain_observances (household_id, observance_date);

create trigger jain_observances_updated_at
  before update on public.jain_observances
  for each row execute function public.set_updated_at();

alter table public.jain_observances enable row level security;
create policy jain_observances_select on public.jain_observances
  for select to authenticated using ((select public.is_member(household_id)));
create policy jain_observances_insert on public.jain_observances
  for insert to authenticated with check ((select public.has_role(household_id, '{admin}')));
create policy jain_observances_update on public.jain_observances
  for update to authenticated
  using ((select public.has_role(household_id, '{admin}')))
  with check ((select public.has_role(household_id, '{admin}')));
create policy jain_observances_delete on public.jain_observances
  for delete to authenticated using ((select public.has_role(household_id, '{admin}')));

revoke all on public.jain_observances from authenticated;
grant select, delete on public.jain_observances to authenticated;
grant insert (household_id, observance_date, name, source, notes)
  on public.jain_observances to authenticated;
grant update (observance_date, name, notes) on public.jain_observances to authenticated;

-- -----------------------------------------------------------------------------
-- import_jain_calendar: load the household's printed calendar. Safe to rerun:
--   same date already protected   → unchanged (a verified calculated date becomes "imported";
--                                   a manual entry is kept as it is)
--   another protected date for the same parva within 3 days → reported as a conflict, skipped
--   otherwise                      → inserted
-- p_rows: [{"kind":"parva","date","paksha","parva","notes"} | {"kind":"observance","date","name","notes"}]
-- -----------------------------------------------------------------------------
create or replace function public.import_jain_calendar(
  p_household uuid,
  p_rows      jsonb,
  p_dry_run   boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r          jsonb;
  i          integer := 0;
  v_date     date;
  v_paksha   public.paksha;
  v_parva    public.jain_parva;
  v_name     text;
  v_notes    text;
  v_existing public.jain_calendar_entries;
  v_inserted integer := 0;
  v_updated  integer := 0;
  v_same     integer := 0;
  v_conflicts jsonb := '[]'::jsonb;
begin
  if not (select public.has_role(p_household, '{admin}')) then
    raise exception 'Only a household admin can import the Jain calendar' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Expected a list of at most 2000 rows' using errcode = '22023';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_date := (r ->> 'date')::date;
      v_notes := nullif(btrim(coalesce(r ->> 'notes', '')), '');
    exception when others then
      raise exception 'Row %: invalid date', i using errcode = '22023';
    end;

    if r ->> 'kind' = 'observance' then
      v_name := btrim(coalesce(r ->> 'name', ''));
      if v_name = '' then
        raise exception 'Row %: observance name is required', i using errcode = '22023';
      end if;
      if exists (
        select 1 from public.jain_observances o
        where o.household_id = p_household and o.observance_date = v_date
          and lower(o.name) = lower(v_name)
      ) then
        v_same := v_same + 1;
      else
        v_inserted := v_inserted + 1;
        if not p_dry_run then
          insert into public.jain_observances (household_id, observance_date, name, source, notes)
          values (p_household, v_date, v_name, 'imported', v_notes);
        end if;
      end if;
      continue;
    elsif r ->> 'kind' is distinct from 'parva' then
      raise exception 'Row %: kind must be parva or observance', i using errcode = '22023';
    end if;

    begin
      v_paksha := (r ->> 'paksha')::public.paksha;
      v_parva := (r ->> 'parva')::public.jain_parva;
    exception when others then
      raise exception 'Row %: paksha must be sud/vad and parva pacham/atham/chovdas', i
        using errcode = '22023';
    end;

    select * into v_existing from public.jain_calendar_entries e
    where e.household_id = p_household and e.paksha = v_paksha and e.parva = v_parva
      and abs(e.entry_date - v_date) <= 3
    order by abs(e.entry_date - v_date)
    limit 1;

    if found and v_existing.entry_date = v_date then
      if v_existing.source = 'computed' then
        v_updated := v_updated + 1;
        if not p_dry_run then
          update public.jain_calendar_entries
          set source = 'imported', convention_code = null, computation_version = null,
              computed_for = null, notes = coalesce(v_notes, notes)
          where id = v_existing.id;
        end if;
      else
        v_same := v_same + 1;
      end if;
    elsif found then
      v_conflicts := v_conflicts || jsonb_build_object(
        'date', v_date, 'paksha', v_paksha, 'parva', v_parva,
        'existing_date', v_existing.entry_date, 'existing_source', v_existing.source);
    else
      v_inserted := v_inserted + 1;
      if not p_dry_run then
        insert into public.jain_calendar_entries (household_id, entry_date, paksha, parva, source, notes)
        values (p_household, v_date, v_paksha, v_parva, 'imported', v_notes);
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted, 'updated', v_updated, 'unchanged', v_same, 'conflicts', v_conflicts);
end;
$$;

revoke all on function public.import_jain_calendar(uuid, jsonb, boolean) from public, anon;
grant execute on function public.import_jain_calendar(uuid, jsonb, boolean) to authenticated;

-- The import RPC converts a verified calculated date into an imported one; that path needs
-- the source column, which clients can't update directly.
grant update (source, convention_code, computation_version, computed_for)
  on public.jain_calendar_entries to authenticated;
-- Guard the allowed source transitions.
create or replace function public.jain_entry_source_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Allowed: anything → manual (an admin correction), computed → imported (the import RPC).
  if new.source is distinct from old.source
     and not (new.source = 'manual' or (old.source = 'computed' and new.source = 'imported')) then
    raise exception 'The source of a protected Jain date cannot be changed this way'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.jain_entry_source_guard() from public, anon, authenticated;

create trigger jain_calendar_entries_source_guard
  before update on public.jain_calendar_entries
  for each row execute function public.jain_entry_source_guard();

-- -----------------------------------------------------------------------------
-- Holidays (global, source-cited). Loaded by data migrations generated from
-- supabase/seed/holidays/*.json (scripts/holidays-to-sql.mjs). No client writes.
-- -----------------------------------------------------------------------------
create table public.holiday_sources (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[a-z0-9-]{3,60}$'),
  title        text not null,
  publisher    text not null,
  reference    text,
  issued_on    date,
  url          text check (url ~ '^https://'),
  is_official  boolean not null,
  retrieved_on date,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.public_holidays (
  id           uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name         text not null check (char_length(name) between 1 and 200),
  type         public.holiday_type not null,
  region_code  text not null check (region_code in ('IN', 'IN-GJ')),
  description  text,
  source_id    uuid not null references public.holiday_sources (id) on delete cascade,
  is_verified  boolean not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create unique index public_holidays_unique
  on public.public_holidays (holiday_date, region_code, type, lower(name));
create index public_holidays_date on public.public_holidays (holiday_date);

-- Which (year, region, type) lists are loaded, from what, and whether verified/complete.
create table public.holiday_coverage (
  year         smallint not null check (year between 2000 and 2100),
  region_code  text not null check (region_code in ('IN', 'IN-GJ')),
  type         public.holiday_type not null,
  source_id    uuid not null references public.holiday_sources (id) on delete cascade,
  is_verified  boolean not null,
  is_complete  boolean not null,
  notes        text,
  updated_at   timestamptz not null default now(),
  primary key (year, region_code, type)
);

create trigger holiday_sources_updated_at before update on public.holiday_sources
  for each row execute function public.set_updated_at();
create trigger public_holidays_updated_at before update on public.public_holidays
  for each row execute function public.set_updated_at();
create trigger holiday_coverage_updated_at before update on public.holiday_coverage
  for each row execute function public.set_updated_at();

alter table public.holiday_sources enable row level security;
alter table public.public_holidays enable row level security;
alter table public.holiday_coverage enable row level security;
create policy holiday_sources_select on public.holiday_sources
  for select to authenticated using (true);
create policy public_holidays_select on public.public_holidays
  for select to authenticated using (true);
create policy holiday_coverage_select on public.holiday_coverage
  for select to authenticated using (true);

revoke all on public.holiday_sources, public.public_holidays, public.holiday_coverage
  from authenticated;
grant select on public.holiday_sources, public.public_holidays, public.holiday_coverage
  to authenticated;
