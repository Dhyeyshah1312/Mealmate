-- =============================================================================
-- MealMate — Milestone 3: dish catalogue ("Food Inventory")
-- categories (with roles), dishes, tags, favourites; archive/restore; safe delete;
-- per-household seed data, also backfilled for households created before M3.
--
-- Deferred on purpose:
--   * dish_ingredient_requirements -> M7 (needs inventory_items)
--   * saved_combinations           -> M4 (part of the planner)
-- =============================================================================

create type public.category_role as enum ('lunch_primary', 'accompaniment', 'dinner', 'general');

-- -----------------------------------------------------------------------------
-- Who may edit the catalogue: admins always; members when the household allows
-- it (household_preferences.members_can_edit_inventory). Cooks never.
-- -----------------------------------------------------------------------------
create or replace function public.can_edit_inventory(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members m
    left join public.household_preferences p on p.household_id = m.household_id
    where m.household_id = hid
      and m.user_id = (select auth.uid())
      and (m.role = 'admin'
           or (m.role = 'member' and coalesce(p.members_can_edit_inventory, false)))
  );
$$;

revoke all on function public.can_edit_inventory(uuid) from public, anon;
grant execute on function public.can_edit_inventory(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- categories
-- `role` is fixed at creation: the planner's lunch rule depends on it, so a
-- category can never silently change from "lunch main" to something else.
-- `slug` is a stable code generated on insert (used by seeds/tests), never renamed.
-- -----------------------------------------------------------------------------
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  role         public.category_role not null,
  sort_order   integer not null default 0,
  icon         text check (icon is null or char_length(icon) <= 40),
  is_archived  boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, slug),
  unique (household_id, id)
);

create unique index categories_unique_name on public.categories (household_id, lower(name));
create index categories_household_idx on public.categories (household_id, sort_order);

create or replace function public.categories_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_base text;
  v_slug text;
  n int := 1;
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' and new.slug is null then
    v_base := btrim(regexp_replace(lower(new.name), '[^a-z0-9]+', '-', 'g'), '-');
    if v_base = '' then v_base := 'category'; end if;
    v_slug := v_base;
    while exists (select 1 from public.categories
                  where household_id = new.household_id and slug = v_slug) loop
      n := n + 1;
      v_slug := v_base || '-' || n;
    end loop;
    new.slug := v_slug;
  end if;
  return new;
end;
$$;

create trigger categories_before_write
  before insert or update on public.categories
  for each row execute function public.categories_before_write();

create trigger categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- dishes
-- The composite FK guarantees a dish's category belongs to the same household.
-- NO ACTION (checked at end of statement) rather than RESTRICT so that deleting
-- a whole household can cascade through categories and dishes together, while
-- deleting a category that still has dishes is refused.
-- -----------------------------------------------------------------------------
create table public.dishes (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  category_id  uuid not null,
  name         text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  description  text check (description is null or char_length(description) <= 500),
  prep_notes   text check (prep_notes is null or char_length(prep_notes) <= 2000),
  is_archived  boolean not null default false,
  archived_at  timestamptz,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (household_id, category_id)
    references public.categories (household_id, id) on delete no action,
  unique (household_id, id),
  check (is_archived = (archived_at is not null))
);

create unique index dishes_unique_name
  on public.dishes (household_id, category_id, lower(name));
create index dishes_category_idx on public.dishes (category_id);

create or replace function public.dishes_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role     public.category_role;
  v_archived boolean;
  v_old_role public.category_role;
begin
  new.name := btrim(new.name);
  new.description := nullif(btrim(new.description), '');
  new.prep_notes := nullif(btrim(new.prep_notes), '');

  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id then
    select role, is_archived into v_role, v_archived
    from public.categories
    where id = new.category_id and household_id = new.household_id;

    -- Unknown / other-household category: leave it to the foreign key to reject.
    if found then
      if v_archived then
        raise exception 'Dishes cannot be added to an archived category'
          using errcode = 'check_violation';
      end if;
      if tg_op = 'UPDATE' then
        select role into v_old_role from public.categories where id = old.category_id;
        if v_old_role is distinct from v_role then
          raise exception 'A dish can only move to a category of the same type'
            using errcode = 'check_violation';
        end if;
      end if;
    end if;
  end if;

  -- archived_at follows is_archived.
  if new.is_archived then
    new.archived_at := coalesce(case when tg_op = 'UPDATE' then old.archived_at end, now());
  else
    new.archived_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.dishes_before_write() from public, anon, authenticated;

create trigger dishes_before_write
  before insert or update on public.dishes
  for each row execute function public.dishes_before_write();

create trigger dishes_updated_at
  before update on public.dishes
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- tags (household-defined; nothing about Jain dietary rules is assumed)
-- -----------------------------------------------------------------------------
create table public.tags (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 30 and name = btrim(name)),
  color        text not null default 'neutral'
                 check (color in ('neutral', 'sage', 'amber', 'info')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, id)
);

create unique index tags_unique_name on public.tags (household_id, lower(name));

create trigger tags_updated_at
  before update on public.tags
  for each row execute function public.set_updated_at();

create table public.dish_tags (
  household_id uuid not null,
  dish_id      uuid not null,
  tag_id       uuid not null,
  created_at   timestamptz not null default now(),
  primary key (dish_id, tag_id),
  foreign key (household_id, dish_id) references public.dishes (household_id, id) on delete cascade,
  foreign key (household_id, tag_id) references public.tags (household_id, id) on delete cascade
);

create index dish_tags_tag_idx on public.dish_tags (tag_id);
create index dish_tags_household_idx on public.dish_tags (household_id);

-- -----------------------------------------------------------------------------
-- favourites (per member)
-- -----------------------------------------------------------------------------
create table public.favourites (
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  household_id uuid not null,
  dish_id      uuid not null,
  created_at   timestamptz not null default now(),
  primary key (user_id, dish_id),
  foreign key (household_id, dish_id) references public.dishes (household_id, id) on delete cascade
);

create index favourites_household_idx on public.favourites (household_id, user_id);
create index favourites_dish_idx on public.favourites (dish_id);

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.dishes     enable row level security;
alter table public.tags       enable row level security;
alter table public.dish_tags  enable row level security;
alter table public.favourites enable row level security;

-- Catalogue tables: every member reads; editors write.
create policy categories_select on public.categories for select to authenticated
  using ((select public.is_member(household_id)));
create policy categories_insert on public.categories for insert to authenticated
  with check ((select public.can_edit_inventory(household_id)));
create policy categories_update on public.categories for update to authenticated
  using ((select public.can_edit_inventory(household_id)))
  with check ((select public.can_edit_inventory(household_id)));
create policy categories_delete on public.categories for delete to authenticated
  using ((select public.can_edit_inventory(household_id)));

create policy dishes_select on public.dishes for select to authenticated
  using ((select public.is_member(household_id)));
create policy dishes_insert on public.dishes for insert to authenticated
  with check ((select public.can_edit_inventory(household_id)));
create policy dishes_update on public.dishes for update to authenticated
  using ((select public.can_edit_inventory(household_id)))
  with check ((select public.can_edit_inventory(household_id)));
create policy dishes_delete on public.dishes for delete to authenticated
  using ((select public.can_edit_inventory(household_id)));

create policy tags_select on public.tags for select to authenticated
  using ((select public.is_member(household_id)));
create policy tags_insert on public.tags for insert to authenticated
  with check ((select public.can_edit_inventory(household_id)));
create policy tags_update on public.tags for update to authenticated
  using ((select public.can_edit_inventory(household_id)))
  with check ((select public.can_edit_inventory(household_id)));
create policy tags_delete on public.tags for delete to authenticated
  using ((select public.can_edit_inventory(household_id)));

create policy dish_tags_select on public.dish_tags for select to authenticated
  using ((select public.is_member(household_id)));
create policy dish_tags_insert on public.dish_tags for insert to authenticated
  with check ((select public.can_edit_inventory(household_id)));
create policy dish_tags_delete on public.dish_tags for delete to authenticated
  using ((select public.can_edit_inventory(household_id)));

-- Favourites: your own, in households you belong to.
create policy favourites_select on public.favourites for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_member(household_id)));
create policy favourites_insert on public.favourites for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_member(household_id)));
create policy favourites_delete on public.favourites for delete to authenticated
  using (user_id = (select auth.uid()));

-- Column-scoped privileges: ids, household_id, slug, role, created_by and
-- timestamps can never be written by clients.
revoke all on public.categories, public.dishes, public.tags, public.dish_tags, public.favourites
  from authenticated;

grant select, delete on public.categories to authenticated;
grant insert (household_id, name, role, sort_order, icon) on public.categories to authenticated;
grant update (name, sort_order, icon, is_archived) on public.categories to authenticated;

grant select, delete on public.dishes to authenticated;
grant insert (household_id, category_id, name, description, prep_notes) on public.dishes to authenticated;
grant update (category_id, name, description, prep_notes, is_archived) on public.dishes to authenticated;

grant select, delete on public.tags to authenticated;
grant insert (household_id, name, color) on public.tags to authenticated;
grant update (name, color) on public.tags to authenticated;

grant select, delete on public.dish_tags to authenticated;
grant insert (household_id, dish_id, tag_id) on public.dish_tags to authenticated;

grant select, delete on public.favourites to authenticated;
grant insert (household_id, dish_id) on public.favourites to authenticated;

-- -----------------------------------------------------------------------------
-- Seed: the starter catalogue (DATABASE_SCHEMA.md §10). Idempotent.
-- Fruit Sabzi holds *dishes* ("Jamrukh Sabzi"); the fruits themselves
-- (Jamrukh, Kacha Kela, Pakka Kela) become kitchen-stock items in M7.
-- Lunch accompaniments are separate and multi-select; Dal is a general
-- category and is never part of the lunch rule.
-- -----------------------------------------------------------------------------
create or replace function public.seed_dish_catalogue(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.categories (household_id, name, slug, role, sort_order, icon) values
    (p_household, 'Regular Sabzi',       'regular-sabzi',       'lunch_primary', 10, 'leaf'),
    (p_household, 'Kathol',              'kathol',              'lunch_primary', 20, 'bean'),
    (p_household, 'Fruit Sabzi',         'fruit-sabzi',         'lunch_primary', 30, 'banana'),
    (p_household, 'Main Accompaniments', 'main-accompaniments', 'accompaniment', 40, 'wheat'),
    (p_household, 'Dal',                 'dal',                 'general',       50, 'soup'),
    (p_household, 'Dinner Options',      'dinner-options',      'dinner',        60, 'utensils')
  on conflict (household_id, slug) do nothing;

  insert into public.dishes (household_id, category_id, name, created_by)
  select p_household, c.id, d.name, null
  from (values
    ('regular-sabzi', 'Kobi'), ('regular-sabzi', 'Capsicum'), ('regular-sabzi', 'Palak'),
    ('regular-sabzi', 'Tindora'), ('regular-sabzi', 'Bhindi'),
    ('regular-sabzi', 'Flower (Cauliflower)'), ('regular-sabzi', 'Dudhi'),
    ('regular-sabzi', 'Tomato'), ('regular-sabzi', 'Choli'),
    ('kathol', 'Mag'), ('kathol', 'Chana'), ('kathol', 'Chole'), ('kathol', 'Rajma'),
    ('kathol', 'Vatana'), ('kathol', 'Chana Dal'),
    ('fruit-sabzi', 'Jamrukh Sabzi'), ('fruit-sabzi', 'Kacha Kela Sabzi'),
    ('fruit-sabzi', 'Pakka Kela Sabzi'),
    ('main-accompaniments', 'Roti'), ('main-accompaniments', 'Paratha'),
    ('main-accompaniments', 'Bhakri'), ('main-accompaniments', 'Rice'),
    ('dal', 'Dal Fry'), ('dal', 'Dal Tadka'), ('dal', 'Dal Makhani'),
    ('dinner-options', 'Paneer Punjabi Sabzi'), ('dinner-options', 'Palak Paneer'),
    ('dinner-options', 'Paneer Paratha'), ('dinner-options', 'Dal Fry + Jeera Rice'),
    ('dinner-options', 'Pav Bhaji'), ('dinner-options', 'Pulao'),
    ('dinner-options', 'Fried Rice'), ('dinner-options', 'Manchurian'),
    ('dinner-options', 'Noodles'), ('dinner-options', 'Pasta'), ('dinner-options', 'Thepla'),
    ('dinner-options', 'Bhakri'), ('dinner-options', 'Poha'), ('dinner-options', 'Sev Tameta'),
    ('dinner-options', 'Gathiya'), ('dinner-options', 'Rasam Vada'),
    ('dinner-options', 'Bread Pakoda'), ('dinner-options', 'Samosa'),
    ('dinner-options', 'Puri + Sukibhaji')
  ) as d (slug, name)
  join public.categories c on c.household_id = p_household and c.slug = d.slug
  on conflict (household_id, category_id, lower(name)) do nothing;

  insert into public.tags (household_id, name, color)
  values (p_household, 'Paneer', 'amber')
  on conflict (household_id, lower(name)) do nothing;

  insert into public.dish_tags (household_id, dish_id, tag_id)
  select p_household, d.id, t.id
  from public.dishes d
  join public.categories c on c.id = d.category_id and c.slug = 'dinner-options'
  join public.tags t on t.household_id = p_household and lower(t.name) = 'paneer'
  where d.household_id = p_household
    and d.name in ('Paneer Punjabi Sabzi', 'Palak Paneer', 'Paneer Paratha')
  on conflict do nothing;
end;
$$;

revoke all on function public.seed_dish_catalogue(uuid) from public, anon, authenticated;

-- Households created before M3 (e.g. during M2 testing) get the catalogue too,
-- but only if they have no categories yet.
select public.seed_dish_catalogue(h.id)
from public.households h
where not exists (select 1 from public.categories c where c.household_id = h.id);

-- -----------------------------------------------------------------------------
-- create_household now also seeds the dish catalogue (M7 will add stock seeds).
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

  perform public.seed_dish_catalogue(v_household_id);

  update public.profiles set last_household_id = v_household_id where id = v_uid;

  return v_household_id;
end;
$$;
