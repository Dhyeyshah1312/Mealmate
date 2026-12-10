-- =============================================================================
-- MealMate — Milestone 7 (part 2): Shopping lists, purchase confirmation,
-- dish ingredient requirements, realtime areas, household seeding.
--
-- Rules
--   * One default list per household (shared); more lists can be added.
--   * No duplicate PENDING line for the same stock item on a list.
--   * Low-stock suggestions are reviewed by a person before they are added:
--     there is no trigger that adds lines by itself, and Not-counted items are
--     refused as "low stock" suggestions.
--   * Buying never happens by itself. confirm_purchase marks the line purchased
--     AND adds the stock (with its ledger row) in one transaction, or neither.
--   * Ingredient quantities are only what the household enters; a null
--     quantity means "needed, amount not set". Nothing is invented.
--   * Planned meals never change stock.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- shopping_lists
-- -----------------------------------------------------------------------------
create table public.shopping_lists (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  is_default   boolean not null default false,
  archived_at  timestamptz,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (household_id, id),
  check (not (is_default and archived_at is not null))
);

create unique index shopping_lists_one_default on public.shopping_lists (household_id) where is_default;
create unique index shopping_lists_name on public.shopping_lists (household_id, lower(name))
  where archived_at is null;

-- -----------------------------------------------------------------------------
-- shopping_list_items
-- -----------------------------------------------------------------------------
create table public.shopping_list_items (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  list_id              uuid not null,
  inventory_item_id    uuid,
  custom_name          text check (custom_name is null
                                   or (char_length(custom_name) between 1 and 80
                                       and custom_name = btrim(custom_name))),
  quantity             numeric(12, 3) check (quantity is null or quantity > 0),
  unit_id              uuid references public.units (id),
  status               text not null default 'pending' check (status in ('pending', 'purchased')),
  source               text not null default 'manual' check (source in ('manual', 'low_stock', 'meal_plan')),
  requirement_from     date,
  requirement_to       date,
  notes                text check (notes is null or char_length(notes) <= 200),
  added_by             uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  purchased_by         uuid references public.profiles (id) on delete set null,
  purchased_at         timestamptz,
  purchased_quantity   numeric(12, 3) check (purchased_quantity is null or purchased_quantity > 0),
  purchased_unit_id    uuid references public.units (id),
  stock_transaction_id uuid references public.stock_transactions (id) deferrable initially deferred,
  foreign key (household_id, list_id)
    references public.shopping_lists (household_id, id) on delete cascade,
  foreign key (household_id, inventory_item_id)
    references public.inventory_items (household_id, id) deferrable initially deferred,
  check ((inventory_item_id is null) <> (custom_name is null)),
  check ((quantity is null) = (unit_id is null)),
  check ((status = 'purchased') = (purchased_at is not null)),
  check (requirement_from is null or requirement_to >= requirement_from)
);

create unique index shopping_list_items_pending_item
  on public.shopping_list_items (list_id, inventory_item_id)
  where status = 'pending' and inventory_item_id is not null;
create unique index shopping_list_items_pending_name
  on public.shopping_list_items (list_id, lower(custom_name))
  where status = 'pending' and custom_name is not null;
create index shopping_list_items_list_idx on public.shopping_list_items (list_id, status);
create index shopping_list_items_item_idx on public.shopping_list_items (inventory_item_id);

create trigger shopping_list_items_updated_at
  before update on public.shopping_list_items
  for each row execute function public.set_updated_at();

alter table public.stock_transactions
  add constraint stock_transactions_shopping_line_fk
  foreign key (shopping_list_item_id) references public.shopping_list_items (id)
  deferrable initially deferred;

create or replace function public.shopping_list_items_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.notes := nullif(btrim(new.notes), '');
  if new.unit_id is not null and not public.mm_unit_usable(new.household_id, new.unit_id) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and old.status = 'purchased' then
    raise exception 'A purchased line can''t be changed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.shopping_list_items_before_write() from public, anon, authenticated;

create trigger shopping_list_items_before_write
  before insert or update on public.shopping_list_items
  for each row execute function public.shopping_list_items_before_write();

-- -----------------------------------------------------------------------------
-- dish_ingredient_requirements (catalogue permission, like dishes)
-- quantity is per single preparation for the household; null = amount not set.
-- -----------------------------------------------------------------------------
create table public.dish_ingredient_requirements (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  dish_id           uuid not null,
  inventory_item_id uuid not null,
  quantity          numeric(12, 3) check (quantity is null or quantity > 0),
  unit_id           uuid references public.units (id),
  notes             text check (notes is null or char_length(notes) <= 200),
  created_at        timestamptz not null default now(),
  unique (dish_id, inventory_item_id),
  check ((quantity is null) = (unit_id is null)),
  foreign key (household_id, dish_id)
    references public.dishes (household_id, id) on delete cascade,
  foreign key (household_id, inventory_item_id)
    references public.inventory_items (household_id, id) deferrable initially deferred
);

create index dish_ingredient_requirements_item_idx on public.dish_ingredient_requirements (inventory_item_id);

create or replace function public.dish_ingredient_requirements_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.notes := nullif(btrim(new.notes), '');
  if new.unit_id is not null and not public.mm_unit_usable(new.household_id, new.unit_id) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.dish_ingredient_requirements_before_write() from public, anon, authenticated;

create trigger dish_ingredient_requirements_before_write
  before insert or update on public.dish_ingredient_requirements
  for each row execute function public.dish_ingredient_requirements_before_write();

-- -----------------------------------------------------------------------------
-- RLS + privileges
-- Shopping is collaborative: admins and members (not the reserved cook role).
-- -----------------------------------------------------------------------------
alter table public.shopping_lists enable row level security;
alter table public.shopping_list_items enable row level security;
alter table public.dish_ingredient_requirements enable row level security;

create policy shopping_lists_select on public.shopping_lists for select to authenticated
  using ((select public.is_member(household_id)));
create policy shopping_lists_insert on public.shopping_lists for insert to authenticated
  with check ((select public.has_role(household_id, '{admin,member}')));
create policy shopping_lists_update on public.shopping_lists for update to authenticated
  using ((select public.has_role(household_id, '{admin,member}')))
  with check ((select public.has_role(household_id, '{admin,member}')));

create policy shopping_list_items_select on public.shopping_list_items for select to authenticated
  using ((select public.is_member(household_id)));
create policy shopping_list_items_update on public.shopping_list_items for update to authenticated
  using (status = 'pending' and (select public.has_role(household_id, '{admin,member}')))
  with check (status = 'pending' and (select public.has_role(household_id, '{admin,member}')));
create policy shopping_list_items_delete on public.shopping_list_items for delete to authenticated
  using (status = 'pending' and (select public.has_role(household_id, '{admin,member}')));

create policy dish_ingredient_requirements_select on public.dish_ingredient_requirements
  for select to authenticated using ((select public.is_member(household_id)));
create policy dish_ingredient_requirements_insert on public.dish_ingredient_requirements
  for insert to authenticated with check ((select public.can_edit_inventory(household_id)));
create policy dish_ingredient_requirements_update on public.dish_ingredient_requirements
  for update to authenticated
  using ((select public.can_edit_inventory(household_id)))
  with check ((select public.can_edit_inventory(household_id)));
create policy dish_ingredient_requirements_delete on public.dish_ingredient_requirements
  for delete to authenticated using ((select public.can_edit_inventory(household_id)));

revoke all on public.shopping_lists, public.shopping_list_items, public.dish_ingredient_requirements
  from public, anon, authenticated;

grant select on public.shopping_lists to authenticated;
grant insert (household_id, name) on public.shopping_lists to authenticated;
grant update (name, archived_at) on public.shopping_lists to authenticated;

-- Lines are added by add_shopping_items and purchased by confirm_purchase.
-- Pending lines may be edited (name/quantity/unit/notes) or removed directly.
grant select, delete on public.shopping_list_items to authenticated;
grant update (custom_name, quantity, unit_id, notes) on public.shopping_list_items to authenticated;

grant select, delete on public.dish_ingredient_requirements to authenticated;
grant insert (household_id, dish_id, inventory_item_id, quantity, unit_id, notes)
  on public.dish_ingredient_requirements to authenticated;
grant update (quantity, unit_id, notes) on public.dish_ingredient_requirements to authenticated;

-- -----------------------------------------------------------------------------
-- Is a counted item low or out of stock? (Not counted => false, always.)
-- Mirrors src/domain/stock/status.ts.
-- -----------------------------------------------------------------------------
create or replace function public.mm_is_low_or_out(p_quantity numeric, p_min numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_quantity is not null
     and (p_quantity = 0 or (p_min is not null and p_quantity <= p_min));
$$;

revoke all on function public.mm_is_low_or_out(numeric, numeric) from public, anon;
grant execute on function public.mm_is_low_or_out(numeric, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- add_shopping_items(list, items[], source, from, to)
-- items: [{ inventory_item_id | custom_name, quantity?, unit_id?, notes? }]
-- Returns { added: [{id, name}], skipped: [{name, reason}] } — a line already
-- pending on the list is skipped (reported), never duplicated.
-- -----------------------------------------------------------------------------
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
  v_added   jsonb := '[]';
  v_skipped jsonb := '[]';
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

revoke all on function public.add_shopping_items(uuid, jsonb, text, date, date) from public, anon;
grant execute on function public.add_shopping_items(uuid, jsonb, text, date, date) to authenticated;

-- -----------------------------------------------------------------------------
-- confirm_purchase(line, quantity, unit, ...)
-- One transaction: (optionally link or create the stock item), add the stock
-- through the ledger, and mark the line purchased. Any failure undoes all of it.
--   p_link_item  — link a custom line to an existing stock item
--   p_new_item   — {name, category_id, unit_id} create a stock item for it
--   p_update_stock = false — only for lines with no stock item ("not tracked")
-- -----------------------------------------------------------------------------
create or replace function public.confirm_purchase(
  p_line         uuid,
  p_quantity     numeric default null,
  p_unit         uuid default null,
  p_link_item    uuid default null,
  p_new_item     jsonb default null,
  p_note         text default null,
  p_update_stock boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.shopping_list_items;
  v_item uuid;
  v_txn  public.stock_transactions;
begin
  select * into v_line from public.shopping_list_items where id = p_line for update;
  if not found or not (select public.has_role(v_line.household_id, '{admin,member}')) then
    raise exception 'You don''t have permission to change this shopping list'
      using errcode = 'insufficient_privilege';
  end if;
  if v_line.status <> 'pending' then
    raise exception 'This item has already been marked as bought' using errcode = 'MMPUR';
  end if;

  v_item := v_line.inventory_item_id;
  if v_item is null and p_link_item is not null then
    if not exists (select 1 from public.inventory_items
                   where id = p_link_item and household_id = v_line.household_id) then
      raise exception 'Stock item not found' using errcode = 'insufficient_privilege';
    end if;
    v_item := p_link_item;
  elsif v_item is null and p_new_item is not null then
    if not (select public.can_manage_stock(v_line.household_id)) then
      raise exception 'You don''t have permission to change this household''s stock'
        using errcode = 'insufficient_privilege';
    end if;
    if not exists (select 1 from public.inventory_categories
                   where id = nullif(p_new_item ->> 'category_id', '')::uuid
                     and household_id = v_line.household_id) then
      raise exception 'Choose a stock category' using errcode = 'check_violation';
    end if;
    insert into public.inventory_items (household_id, category_id, name, stock_unit_id)
    values (v_line.household_id, (p_new_item ->> 'category_id')::uuid,
            btrim(p_new_item ->> 'name'), (p_new_item ->> 'unit_id')::uuid)
    returning id into v_item;
  end if;

  if v_item is not null and p_update_stock then
    if not (select public.can_manage_stock(v_line.household_id)) then
      raise exception 'You don''t have permission to change this household''s stock'
        using errcode = 'insufficient_privilege';
    end if;
    v_txn := public.mm_apply_stock_change(v_item, 'add', p_quantity, p_unit, p_note, 'purchase',
                                          p_line, null);
  elsif v_item is not null then
    raise exception 'A stock item''s purchase always updates its stock' using errcode = 'check_violation';
  elsif p_quantity is not null and p_quantity <= 0 then
    raise exception 'Enter a quantity greater than zero' using errcode = 'check_violation';
  end if;

  update public.shopping_list_items
  set status = 'purchased',
      inventory_item_id = v_item,
      custom_name = case when v_item is null then custom_name end,
      purchased_by = (select auth.uid()),
      purchased_at = now(),
      purchased_quantity = p_quantity,
      purchased_unit_id = case when p_quantity is null then null else p_unit end,
      stock_transaction_id = v_txn.id
  where id = p_line;

  return jsonb_build_object('line_id', p_line, 'inventory_item_id', v_item,
                            'transaction_id', v_txn.id, 'quantity_after', v_txn.quantity_after);
end;
$$;

revoke all on function public.confirm_purchase(uuid, numeric, uuid, uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.confirm_purchase(uuid, numeric, uuid, uuid, jsonb, text, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Seeds: default list; fruit-sabzi ingredient links with NULL quantity.
-- -----------------------------------------------------------------------------
create or replace function public.seed_shopping_and_ingredients(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.shopping_lists (household_id, name, is_default, created_by)
  select p_household, 'Shopping list', true, null
  where not exists (select 1 from public.shopping_lists where household_id = p_household and is_default);

  insert into public.dish_ingredient_requirements (household_id, dish_id, inventory_item_id)
  select p_household, d.id, i.id
  from (values ('Jamrukh Sabzi', 'Jamrukh'), ('Kacha Kela Sabzi', 'Kacha Kela'),
               ('Pakka Kela Sabzi', 'Pakka Kela')) as s (dish, item)
  join public.dishes d on d.household_id = p_household and d.name = s.dish
  join public.inventory_items i on i.household_id = p_household and i.name = s.item
  on conflict do nothing;
end;
$$;

revoke all on function public.seed_shopping_and_ingredients(uuid) from public, anon, authenticated;

select public.seed_shopping_and_ingredients(h.id) from public.households h;

-- -----------------------------------------------------------------------------
-- create_household also seeds kitchen stock and the default shopping list
-- (D18). Body otherwise identical to the M3 version.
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
  perform public.seed_kitchen_stock(v_household_id);
  perform public.seed_shopping_and_ingredients(v_household_id);

  update public.profiles set last_household_id = v_household_id where id = v_uid;

  return v_household_id;
end;
$$;

revoke all on function public.create_household(text, text, text, numeric, numeric) from public, anon;
grant execute on function public.create_household(text, text, text, numeric, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- Realtime: two more areas on the M6 change signal.
-- -----------------------------------------------------------------------------
alter table public.household_sync
  add column stock_rev bigint not null default 0,
  add column shopping_rev bigint not null default 0;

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
  end if;
  return null;
end;
$$;

revoke all on function public.household_sync_bump() from public, anon, authenticated;

create constraint trigger inventory_items_sync after insert or update or delete on public.inventory_items
  deferrable initially deferred for each row execute function public.household_sync_bump('stock');
create constraint trigger inventory_categories_sync after insert or update or delete on public.inventory_categories
  deferrable initially deferred for each row execute function public.household_sync_bump('stock');
create constraint trigger storage_locations_sync after insert or update or delete on public.storage_locations
  deferrable initially deferred for each row execute function public.household_sync_bump('stock');
create constraint trigger units_sync after insert or update or delete on public.units
  deferrable initially deferred for each row execute function public.household_sync_bump('stock');
create constraint trigger item_unit_conversions_sync after insert or update or delete on public.item_unit_conversions
  deferrable initially deferred for each row execute function public.household_sync_bump('stock');
create constraint trigger stock_transactions_sync after insert on public.stock_transactions
  deferrable initially deferred for each row execute function public.household_sync_bump('stock');
create constraint trigger shopping_lists_sync after insert or update or delete on public.shopping_lists
  deferrable initially deferred for each row execute function public.household_sync_bump('shopping');
create constraint trigger shopping_list_items_sync after insert or update or delete on public.shopping_list_items
  deferrable initially deferred for each row execute function public.household_sync_bump('shopping');
create constraint trigger dish_ingredient_requirements_sync after insert or update or delete on public.dish_ingredient_requirements
  deferrable initially deferred for each row execute function public.household_sync_bump('catalogue');
