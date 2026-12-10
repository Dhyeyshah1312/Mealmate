-- =============================================================================
-- MealMate — Milestone 7 (part 1): Kitchen Stock
--   units, inventory_categories, storage_locations, inventory_items,
--   item_unit_conversions, stock_transactions (append-only ledger),
--   record_stock_transaction / change_stock_unit RPCs, starter data.
--
-- Rules
--   * Kitchen stock is separate from the dish catalogue: a dish is what can be
--     cooked, a stock item is what physically exists.
--   * inventory_items.quantity NULL means "Not counted". Nothing is ever
--     treated as out of stock just because it has no recorded quantity.
--   * The ONLY way to change a quantity is record_stock_transaction (or
--     confirm_purchase / change_stock_unit, which use the same internal
--     function). Clients have no privilege on quantity / stock_unit_id, the
--     item row is locked FOR UPDATE, and every change writes one ledger row
--     with before/after values in the same transaction.
--   * Automatic conversion only kg <-> g and L <-> ml. Packets, containers,
--     pieces and custom units convert only through a per-item conversion that
--     the household entered itself (item_unit_conversions). Never guessed.
--   * Planned meals never touch stock: nothing in the planner calls these RPCs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Preferences
-- members_can_edit_inventory (M3) stays the DISH CATALOGUE permission. Kitchen
-- stock gets its own switch, on by default (stock is a whole-family job).
-- -----------------------------------------------------------------------------
alter table public.household_preferences
  add column members_can_edit_stock boolean not null default true,
  add column default_expiry_warning_days smallint not null default 7
    check (default_expiry_warning_days between 0 and 60);

grant update (members_can_edit_stock, default_expiry_warning_days)
  on public.household_preferences to authenticated;

create or replace function public.can_manage_stock(hid uuid)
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
           or (m.role = 'member' and coalesce(p.members_can_edit_stock, true)))
  );
$$;

revoke all on function public.can_manage_stock(uuid) from public, anon;
grant execute on function public.can_manage_stock(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- units: system units (household_id null) + household custom units
-- -----------------------------------------------------------------------------
create table public.units (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid references public.households (id) on delete cascade,
  code           text check (code is null or code ~ '^[a-z][a-z_]{0,15}$'),
  name           text not null check (char_length(name) between 1 and 30 and name = btrim(name)),
  dimension      text not null default 'count' check (dimension in ('mass', 'volume', 'count')),
  to_base_factor numeric(12, 3) check (to_base_factor is null or to_base_factor > 0),
  sort_order     integer not null default 100,
  created_at     timestamptz not null default now(),
  -- System units have a code; household units do not.
  check ((household_id is null) = (code is not null)),
  -- Only system mass/volume units convert automatically. Custom units never do.
  check ((to_base_factor is not null) = (household_id is null and dimension in ('mass', 'volume'))),
  check (household_id is null or dimension = 'count')
);

create unique index units_system_code on public.units (code) where household_id is null;
create unique index units_household_name on public.units (household_id, lower(name))
  where household_id is not null;

insert into public.units (household_id, code, name, dimension, to_base_factor, sort_order) values
  (null, 'kg',        'kg',         'mass',   1000, 10),
  (null, 'g',         'g',          'mass',   1,    20),
  (null, 'l',         'L',          'volume', 1000, 30),
  (null, 'ml',        'ml',         'volume', 1,    40),
  (null, 'piece',     'Pieces',     'count',  null, 50),
  (null, 'packet',    'Packets',    'count',  null, 60),
  (null, 'container', 'Containers', 'count',  null, 70);

-- A unit may be used by a household if it is a system unit or its own.
create or replace function public.mm_unit_usable(hid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.units u
                 where u.id = uid and (u.household_id is null or u.household_id = hid));
$$;

revoke all on function public.mm_unit_usable(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- inventory_categories, storage_locations
-- -----------------------------------------------------------------------------
create table public.inventory_categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (household_id, id)
);
create unique index inventory_categories_name on public.inventory_categories (household_id, lower(name));

create table public.storage_locations (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (household_id, id)
);
create unique index storage_locations_name on public.storage_locations (household_id, lower(name));

-- -----------------------------------------------------------------------------
-- inventory_items
-- -----------------------------------------------------------------------------
create table public.inventory_items (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  category_id         uuid not null,
  name                text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  stock_unit_id       uuid not null references public.units (id),
  quantity            numeric(12, 3) check (quantity is null or quantity >= 0),
  min_threshold       numeric(12, 3) check (min_threshold is null or min_threshold >= 0),
  reorder_quantity    numeric(12, 3) check (reorder_quantity is null or reorder_quantity > 0),
  expiry_date         date,
  expiry_warning_days smallint check (expiry_warning_days is null or expiry_warning_days between 0 and 60),
  storage_location_id uuid,
  notes               text check (notes is null or char_length(notes) <= 500),
  is_archived         boolean not null default false,
  last_counted_at     timestamptz,
  quantity_updated_at timestamptz,
  created_by          uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, category_id)
    references public.inventory_categories (household_id, id) deferrable initially deferred,
  foreign key (household_id, storage_location_id)
    references public.storage_locations (household_id, id) deferrable initially deferred
);

create unique index inventory_items_name on public.inventory_items (household_id, lower(name));
create index inventory_items_category_idx on public.inventory_items (category_id);

create trigger inventory_items_updated_at
  before update on public.inventory_items
  for each row execute function public.set_updated_at();

create or replace function public.inventory_items_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.notes := nullif(btrim(new.notes), '');
  if not public.mm_unit_usable(new.household_id, new.stock_unit_id) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.inventory_items_before_write() from public, anon, authenticated;

create trigger inventory_items_before_write
  before insert or update on public.inventory_items
  for each row execute function public.inventory_items_before_write();

-- -----------------------------------------------------------------------------
-- item_unit_conversions: "1 Packet of Besan = 0.5 kg", entered by the household.
-- factor_to_stock_unit is in the item's CURRENT stock unit.
-- -----------------------------------------------------------------------------
create table public.item_unit_conversions (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  inventory_item_id    uuid not null,
  unit_id              uuid not null references public.units (id),
  factor_to_stock_unit numeric(14, 6) not null check (factor_to_stock_unit > 0),
  created_at           timestamptz not null default now(),
  unique (inventory_item_id, unit_id),
  foreign key (household_id, inventory_item_id)
    references public.inventory_items (household_id, id) on delete cascade
);

create or replace function public.item_unit_conversions_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stock uuid;
  a public.units;
  b public.units;
begin
  if not public.mm_unit_usable(new.household_id, new.unit_id) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;
  select stock_unit_id into v_stock from public.inventory_items where id = new.inventory_item_id;
  if v_stock = new.unit_id then
    raise exception 'That is already the item''s stock unit' using errcode = 'check_violation';
  end if;
  select * into a from public.units where id = new.unit_id;
  select * into b from public.units where id = v_stock;
  if a.to_base_factor is not null and b.to_base_factor is not null and a.dimension = b.dimension then
    raise exception '% and % already convert automatically', a.name, b.name
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.item_unit_conversions_before_write() from public, anon, authenticated;

create trigger item_unit_conversions_before_write
  before insert or update on public.item_unit_conversions
  for each row execute function public.item_unit_conversions_before_write();

-- -----------------------------------------------------------------------------
-- stock_transactions: append-only ledger
-- quantity_before / quantity_after / quantity_delta are in stock_unit_id (the
-- item's stock unit at the time). quantity_entered / unit_entered_id are what
-- the person typed. quantity_before is null when the item was not counted.
-- -----------------------------------------------------------------------------
create table public.stock_transactions (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households (id) on delete cascade,
  inventory_item_id     uuid not null,
  type                  text not null check (type in ('add', 'consume', 'adjust')),
  reason                text not null default 'manual'
                        check (reason in ('manual', 'purchase', 'unit_change')),
  quantity_entered      numeric(12, 3),
  unit_entered_id       uuid references public.units (id),
  quantity_delta        numeric(12, 3) not null,
  quantity_before       numeric(12, 3),
  quantity_after        numeric(12, 3) not null check (quantity_after >= 0),
  stock_unit_id         uuid not null references public.units (id),
  expiry_date_set       date,
  shopping_list_item_id uuid,
  note                  text check (note is null or char_length(note) <= 300),
  created_by            uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at            timestamptz not null default clock_timestamp(),
  foreign key (household_id, inventory_item_id)
    references public.inventory_items (household_id, id) deferrable initially deferred
);

create index stock_transactions_item_idx on public.stock_transactions (inventory_item_id, created_at desc);
create index stock_transactions_household_idx on public.stock_transactions (household_id, created_at desc);

-- Append-only, even for security-definer code. Rows only disappear when their
-- whole household is deleted (cascade).
create or replace function public.stock_transactions_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     and not exists (select 1 from public.households h where h.id = old.household_id) then
    return old;
  end if;
  raise exception 'Stock history cannot be changed or deleted' using errcode = 'insufficient_privilege';
end;
$$;

revoke all on function public.stock_transactions_append_only() from public, anon, authenticated;

create trigger stock_transactions_append_only
  before update or delete on public.stock_transactions
  for each row execute function public.stock_transactions_append_only();

-- -----------------------------------------------------------------------------
-- RLS + privileges
-- -----------------------------------------------------------------------------
alter table public.units enable row level security;
alter table public.inventory_categories enable row level security;
alter table public.storage_locations enable row level security;
alter table public.inventory_items enable row level security;
alter table public.item_unit_conversions enable row level security;
alter table public.stock_transactions enable row level security;

create policy units_select on public.units for select to authenticated
  using (household_id is null or (select public.is_member(household_id)));
create policy units_insert on public.units for insert to authenticated
  with check (household_id is not null and (select public.can_manage_stock(household_id)));
create policy units_update on public.units for update to authenticated
  using (household_id is not null and (select public.can_manage_stock(household_id)))
  with check (household_id is not null and (select public.can_manage_stock(household_id)));
create policy units_delete on public.units for delete to authenticated
  using (household_id is not null and (select public.can_manage_stock(household_id)));

create policy inventory_categories_select on public.inventory_categories for select to authenticated
  using ((select public.is_member(household_id)));
create policy inventory_categories_insert on public.inventory_categories for insert to authenticated
  with check ((select public.can_manage_stock(household_id)));
create policy inventory_categories_update on public.inventory_categories for update to authenticated
  using ((select public.can_manage_stock(household_id)))
  with check ((select public.can_manage_stock(household_id)));
create policy inventory_categories_delete on public.inventory_categories for delete to authenticated
  using ((select public.can_manage_stock(household_id)));

create policy storage_locations_select on public.storage_locations for select to authenticated
  using ((select public.is_member(household_id)));
create policy storage_locations_insert on public.storage_locations for insert to authenticated
  with check ((select public.can_manage_stock(household_id)));
create policy storage_locations_update on public.storage_locations for update to authenticated
  using ((select public.can_manage_stock(household_id)))
  with check ((select public.can_manage_stock(household_id)));
create policy storage_locations_delete on public.storage_locations for delete to authenticated
  using ((select public.can_manage_stock(household_id)));

create policy inventory_items_select on public.inventory_items for select to authenticated
  using ((select public.is_member(household_id)));
create policy inventory_items_insert on public.inventory_items for insert to authenticated
  with check ((select public.can_manage_stock(household_id)));
create policy inventory_items_update on public.inventory_items for update to authenticated
  using ((select public.can_manage_stock(household_id)))
  with check ((select public.can_manage_stock(household_id)));
-- Delete only by admins, and only items with no history (ledger FK refuses
-- otherwise). Archiving is the normal way to retire an item.
create policy inventory_items_delete on public.inventory_items for delete to authenticated
  using ((select public.has_role(household_id, '{admin}')));

create policy item_unit_conversions_select on public.item_unit_conversions for select to authenticated
  using ((select public.is_member(household_id)));
create policy item_unit_conversions_insert on public.item_unit_conversions for insert to authenticated
  with check ((select public.can_manage_stock(household_id)));
create policy item_unit_conversions_update on public.item_unit_conversions for update to authenticated
  using ((select public.can_manage_stock(household_id)))
  with check ((select public.can_manage_stock(household_id)));
create policy item_unit_conversions_delete on public.item_unit_conversions for delete to authenticated
  using ((select public.can_manage_stock(household_id)));

create policy stock_transactions_select on public.stock_transactions for select to authenticated
  using ((select public.is_member(household_id)));

revoke all on public.units, public.inventory_categories, public.storage_locations,
  public.inventory_items, public.item_unit_conversions, public.stock_transactions
  from public, anon, authenticated;

grant select, delete on public.units to authenticated;
grant insert (household_id, name) on public.units to authenticated;
grant update (name) on public.units to authenticated;

grant select, delete on public.inventory_categories to authenticated;
grant insert (household_id, name, sort_order) on public.inventory_categories to authenticated;
grant update (name, sort_order) on public.inventory_categories to authenticated;

grant select, delete on public.storage_locations to authenticated;
grant insert (household_id, name, sort_order) on public.storage_locations to authenticated;
grant update (name, sort_order) on public.storage_locations to authenticated;

-- quantity and stock_unit_id are deliberately NOT insertable/updatable by clients.
grant select, delete on public.inventory_items to authenticated;
grant insert (household_id, category_id, name, stock_unit_id, min_threshold, reorder_quantity,
              expiry_date, expiry_warning_days, storage_location_id, notes)
  on public.inventory_items to authenticated;
grant update (category_id, name, min_threshold, reorder_quantity, expiry_date,
              expiry_warning_days, storage_location_id, notes, is_archived)
  on public.inventory_items to authenticated;

grant select, delete on public.item_unit_conversions to authenticated;
grant insert (household_id, inventory_item_id, unit_id, factor_to_stock_unit)
  on public.item_unit_conversions to authenticated;
grant update (factor_to_stock_unit) on public.item_unit_conversions to authenticated;

-- The ledger: read only. Written exclusively by the functions below.
grant select on public.stock_transactions to authenticated;

-- -----------------------------------------------------------------------------
-- Conversion: a quantity in p_unit expressed in the item's stock unit, or NULL
-- when no conversion is known (callers refuse; nothing is guessed).
-- -----------------------------------------------------------------------------
create or replace function public.mm_to_stock_unit(p_item uuid, p_quantity numeric, p_unit uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_stock uuid;
  a public.units;
  b public.units;
  v_factor numeric;
begin
  select stock_unit_id into v_stock from public.inventory_items where id = p_item;
  if v_stock is null or p_quantity is null or p_unit is null then
    return null;
  end if;
  if p_unit = v_stock then
    return p_quantity;
  end if;
  select * into a from public.units where id = p_unit;
  select * into b from public.units where id = v_stock;
  if a.to_base_factor is not null and b.to_base_factor is not null and a.dimension = b.dimension then
    return round(p_quantity * a.to_base_factor / b.to_base_factor, 3);
  end if;
  select factor_to_stock_unit into v_factor from public.item_unit_conversions
  where inventory_item_id = p_item and unit_id = p_unit;
  if v_factor is not null then
    return round(p_quantity * v_factor, 3);
  end if;
  return null;
end;
$$;

revoke all on function public.mm_to_stock_unit(uuid, numeric, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- The single internal write path. Callers have already checked permissions.
-- Locks the item row, so concurrent changes are applied one after the other
-- against the latest quantity (no lost updates).
-- -----------------------------------------------------------------------------
create or replace function public.mm_apply_stock_change(
  p_item      uuid,
  p_type      text,
  p_quantity  numeric,
  p_unit      uuid,
  p_note      text,
  p_reason    text,
  p_line      uuid,
  p_expiry    date
)
returns public.stock_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item   public.inventory_items;
  v_qty    numeric;
  v_after  numeric;
  v_unit   public.units;
  v_txn    public.stock_transactions;
begin
  select * into v_item from public.inventory_items where id = p_item for update;
  if not found then
    raise exception 'Stock item not found' using errcode = 'insufficient_privilege';
  end if;
  if v_item.is_archived then
    raise exception 'This item is archived. Restore it before changing its stock.'
      using errcode = 'check_violation';
  end if;
  if p_type not in ('add', 'consume', 'adjust') then
    raise exception 'Unknown stock operation' using errcode = 'check_violation';
  end if;
  if p_quantity is null or p_quantity < 0 or p_quantity > 1000000
     or (p_type in ('add', 'consume') and p_quantity = 0) then
    raise exception 'Enter a quantity greater than zero' using errcode = 'check_violation';
  end if;
  if p_unit is null or not public.mm_unit_usable(v_item.household_id, p_unit) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;

  v_qty := public.mm_to_stock_unit(p_item, p_quantity, p_unit);
  select * into v_unit from public.units where id = v_item.stock_unit_id;
  if v_qty is null then
    raise exception 'Can''t convert % to %. Add a conversion for this item first (for example 1 packet = 500 g).',
      (select name from public.units where id = p_unit), v_unit.name
      using errcode = 'MMUNT';
  end if;
  if p_type <> 'adjust' and v_qty = 0 then
    raise exception 'That quantity is too small to record in %', v_unit.name
      using errcode = 'check_violation';
  end if;

  if p_type = 'add' then
    -- Adding to a not-counted item: the stock becomes what was added (the person
    -- can Adjust if there was more). The ledger keeps quantity_before = null.
    v_after := coalesce(v_item.quantity, 0) + v_qty;
  elsif p_type = 'consume' then
    if v_item.quantity is null then
      raise exception 'This item has not been counted yet. Use Adjust to record how much you have.'
        using errcode = 'MMNEG';
    end if;
    v_after := v_item.quantity - v_qty;
    if v_after < 0 then
      raise exception 'Only % % recorded. Adjust the stock if the real amount is different.',
        trim(trailing '.' from trim(trailing '0' from v_item.quantity::text)), v_unit.name
        using errcode = 'MMNEG';
    end if;
  else
    v_after := v_qty;
  end if;

  update public.inventory_items
  set quantity = v_after,
      quantity_updated_at = now(),
      last_counted_at = case when p_type = 'adjust' then now() else last_counted_at end,
      expiry_date = coalesce(p_expiry, expiry_date)
  where id = p_item;

  insert into public.stock_transactions
    (household_id, inventory_item_id, type, reason, quantity_entered, unit_entered_id,
     quantity_delta, quantity_before, quantity_after, stock_unit_id, expiry_date_set,
     shopping_list_item_id, note)
  values
    (v_item.household_id, p_item, p_type, coalesce(p_reason, 'manual'), p_quantity, p_unit,
     v_after - coalesce(v_item.quantity, 0), v_item.quantity, v_after, v_item.stock_unit_id,
     p_expiry, p_line, nullif(btrim(p_note), ''))
  returning * into v_txn;

  return v_txn;
end;
$$;

revoke all on function public.mm_apply_stock_change(uuid, text, numeric, uuid, text, text, uuid, date)
  from public, anon, authenticated;

-- Public RPC: Add / Consume / Adjust.
create or replace function public.record_stock_transaction(
  p_item        uuid,
  p_type        text,
  p_quantity    numeric,
  p_unit        uuid,
  p_note        text default null,
  p_expiry_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hid uuid;
  v_txn public.stock_transactions;
begin
  select household_id into v_hid from public.inventory_items where id = p_item;
  if v_hid is null or not (select public.can_manage_stock(v_hid)) then
    raise exception 'You don''t have permission to change this household''s stock'
      using errcode = 'insufficient_privilege';
  end if;
  if p_expiry_date is not null and p_type <> 'add' then
    raise exception 'An expiry date can only be set when adding stock' using errcode = 'check_violation';
  end if;
  v_txn := public.mm_apply_stock_change(p_item, p_type, p_quantity, p_unit, p_note, 'manual',
                                        null, p_expiry_date);
  return jsonb_build_object('transaction_id', v_txn.id, 'quantity_before', v_txn.quantity_before,
                            'quantity_after', v_txn.quantity_after, 'stock_unit_id', v_txn.stock_unit_id);
end;
$$;

revoke all on function public.record_stock_transaction(uuid, text, numeric, uuid, text, date) from public, anon;
grant execute on function public.record_stock_transaction(uuid, text, numeric, uuid, text, date) to authenticated;

-- -----------------------------------------------------------------------------
-- change_stock_unit: kg <-> g and L <-> ml convert the quantity, thresholds and
-- item conversions automatically. Any other change needs a recount
-- (p_new_quantity, in the new unit) when the item is counted, and clears the
-- thresholds and per-item conversions, whose meaning would otherwise change.
-- -----------------------------------------------------------------------------
create or replace function public.change_stock_unit(
  p_item         uuid,
  p_unit         uuid,
  p_new_quantity numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.inventory_items;
  a public.units;
  b public.units;
  v_factor numeric;
  v_after numeric;
begin
  select * into v_item from public.inventory_items where id = p_item for update;
  if not found or not (select public.can_manage_stock(v_item.household_id)) then
    raise exception 'You don''t have permission to change this household''s stock'
      using errcode = 'insufficient_privilege';
  end if;
  if p_unit is null or not public.mm_unit_usable(v_item.household_id, p_unit) then
    raise exception 'That unit is not available in this household' using errcode = 'check_violation';
  end if;
  if p_unit = v_item.stock_unit_id then
    return;
  end if;
  select * into a from public.units where id = v_item.stock_unit_id;
  select * into b from public.units where id = p_unit;

  if a.to_base_factor is not null and b.to_base_factor is not null and a.dimension = b.dimension then
    v_factor := a.to_base_factor / b.to_base_factor;
    delete from public.item_unit_conversions where inventory_item_id = p_item and unit_id = p_unit;
    update public.item_unit_conversions set factor_to_stock_unit = factor_to_stock_unit * v_factor
    where inventory_item_id = p_item;
    update public.inventory_items
    set stock_unit_id = p_unit,
        quantity = round(quantity * v_factor, 3),
        min_threshold = round(min_threshold * v_factor, 3),
        reorder_quantity = round(reorder_quantity * v_factor, 3)
    where id = p_item;
    if v_item.quantity is not null then
      insert into public.stock_transactions
        (household_id, inventory_item_id, type, reason, quantity_delta, quantity_before,
         quantity_after, stock_unit_id, note)
      values (v_item.household_id, p_item, 'adjust', 'unit_change', 0,
              round(v_item.quantity * v_factor, 3), round(v_item.quantity * v_factor, 3), p_unit,
              format('Unit changed from %s to %s', a.name, b.name));
    end if;
    return;
  end if;

  if v_item.quantity is not null and (p_new_quantity is null or p_new_quantity < 0) then
    raise exception '% and % don''t convert automatically. Enter the current amount in %.',
      a.name, b.name, b.name using errcode = 'MMUNT';
  end if;
  delete from public.item_unit_conversions where inventory_item_id = p_item;
  v_after := round(p_new_quantity, 3);
  update public.inventory_items
  set stock_unit_id = p_unit,
      quantity = case when v_item.quantity is null then null else v_after end,
      min_threshold = null,
      reorder_quantity = null,
      last_counted_at = case when v_item.quantity is null then last_counted_at else now() end,
      quantity_updated_at = case when v_item.quantity is null then quantity_updated_at else now() end
  where id = p_item;
  if v_item.quantity is not null then
    insert into public.stock_transactions
      (household_id, inventory_item_id, type, reason, quantity_entered, unit_entered_id,
       quantity_delta, quantity_before, quantity_after, stock_unit_id, note)
    values (v_item.household_id, p_item, 'adjust', 'unit_change', p_new_quantity, p_unit, 0, null,
            v_after, p_unit,
            format('Unit changed from %s to %s; recounted', a.name, b.name));
  end if;
end;
$$;

revoke all on function public.change_stock_unit(uuid, uuid, numeric) from public, anon;
grant execute on function public.change_stock_unit(uuid, uuid, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- Starter data: 6 categories, 3 storage locations, starter items (Not counted,
-- no thresholds, so nothing looks low or out). Idempotent per household.
-- -----------------------------------------------------------------------------
create or replace function public.seed_kitchen_stock(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.inventory_categories (household_id, name, sort_order)
  select p_household, c.name, c.ord
  from (values ('Vegetables & Fruits', 10), ('Grains, Flour & Pulses', 20),
               ('Masalas & Spices', 30), ('Oils & Cooking Essentials', 40),
               ('Dairy & Refrigerated', 50), ('Other Kitchen Essentials', 60)) as c (name, ord)
  on conflict do nothing;

  insert into public.storage_locations (household_id, name, sort_order)
  select p_household, l.name, l.ord
  from (values ('Pantry', 10), ('Fridge', 20), ('Freezer', 30)) as l (name, ord)
  on conflict do nothing;

  insert into public.inventory_items (household_id, category_id, name, stock_unit_id, created_by)
  select p_household, c.id, s.name, u.id, null
  from (values
    -- Butter appears once, under Dairy & Refrigerated.
    ('Vegetables & Fruits', 'Potato', 'kg'), ('Vegetables & Fruits', 'Tomato', 'kg'),
    ('Vegetables & Fruits', 'Onion', 'kg'), ('Vegetables & Fruits', 'Capsicum', 'kg'),
    ('Vegetables & Fruits', 'Cabbage', 'kg'), ('Vegetables & Fruits', 'Spinach', 'kg'),
    ('Vegetables & Fruits', 'Cauliflower', 'kg'), ('Vegetables & Fruits', 'Bhindi', 'kg'),
    ('Vegetables & Fruits', 'Dudhi', 'kg'), ('Vegetables & Fruits', 'Tindora', 'kg'),
    ('Vegetables & Fruits', 'Lemon', 'piece'), ('Vegetables & Fruits', 'Banana', 'piece'),
    ('Vegetables & Fruits', 'Kacha Kela', 'piece'), ('Vegetables & Fruits', 'Pakka Kela', 'piece'),
    ('Vegetables & Fruits', 'Jamrukh', 'kg'),
    ('Grains, Flour & Pulses', 'Rice', 'kg'), ('Grains, Flour & Pulses', 'Atta', 'kg'),
    ('Grains, Flour & Pulses', 'Besan', 'kg'), ('Grains, Flour & Pulses', 'Maida', 'kg'),
    ('Grains, Flour & Pulses', 'Suji', 'kg'), ('Grains, Flour & Pulses', 'Poha', 'kg'),
    ('Grains, Flour & Pulses', 'Mag', 'kg'), ('Grains, Flour & Pulses', 'Chana', 'kg'),
    ('Grains, Flour & Pulses', 'Chole', 'kg'), ('Grains, Flour & Pulses', 'Rajma', 'kg'),
    ('Grains, Flour & Pulses', 'Vatana', 'kg'), ('Grains, Flour & Pulses', 'Chana Dal', 'kg'),
    ('Grains, Flour & Pulses', 'Toor Dal', 'kg'), ('Grains, Flour & Pulses', 'Moong Dal', 'kg'),
    ('Grains, Flour & Pulses', 'Masoor Dal', 'kg'), ('Grains, Flour & Pulses', 'Urad Dal', 'kg'),
    ('Masalas & Spices', 'Turmeric', 'g'), ('Masalas & Spices', 'Red Chilli Powder', 'g'),
    ('Masalas & Spices', 'Dhaniya-Jeera Powder', 'g'), ('Masalas & Spices', 'Garam Masala', 'g'),
    ('Masalas & Spices', 'Mustard Seeds', 'g'), ('Masalas & Spices', 'Cumin Seeds', 'g'),
    ('Masalas & Spices', 'Hing', 'g'), ('Masalas & Spices', 'Ajwain', 'g'),
    ('Oils & Cooking Essentials', 'Cooking Oil', 'l'), ('Oils & Cooking Essentials', 'Ghee', 'kg'),
    ('Oils & Cooking Essentials', 'Coconut Oil', 'l'), ('Oils & Cooking Essentials', 'Vinegar', 'ml'),
    ('Oils & Cooking Essentials', 'Sauces', 'container'),
    ('Dairy & Refrigerated', 'Milk', 'l'), ('Dairy & Refrigerated', 'Curd', 'kg'),
    ('Dairy & Refrigerated', 'Paneer', 'g'), ('Dairy & Refrigerated', 'Cheese', 'g'),
    ('Dairy & Refrigerated', 'Butter', 'g'), ('Dairy & Refrigerated', 'Cream', 'ml'),
    ('Other Kitchen Essentials', 'Salt', 'kg'), ('Other Kitchen Essentials', 'Sugar', 'kg'),
    ('Other Kitchen Essentials', 'Jaggery', 'kg'), ('Other Kitchen Essentials', 'Tea', 'g'),
    ('Other Kitchen Essentials', 'Coffee', 'g'), ('Other Kitchen Essentials', 'Papad', 'packet'),
    ('Other Kitchen Essentials', 'Pickle', 'container'), ('Other Kitchen Essentials', 'Dry Fruits', 'g')
  ) as s (category, name, unit)
  join public.inventory_categories c on c.household_id = p_household and c.name = s.category
  join public.units u on u.household_id is null and u.code = s.unit
  on conflict do nothing;
end;
$$;

revoke all on function public.seed_kitchen_stock(uuid) from public, anon, authenticated;

-- Existing households get the starter data too (only if they have none yet).
select public.seed_kitchen_stock(h.id)
from public.households h
where not exists (select 1 from public.inventory_categories c where c.household_id = h.id);
