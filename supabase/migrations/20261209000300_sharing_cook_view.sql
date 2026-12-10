-- =============================================================================
-- MealMate — Milestone 6: Sharing & Cook View
--   * household_invites   — admin-created, single/limited-use, expiring invite links
--   * cook_access_links   — read-only Cook View links (token + optional PIN)
--   * cook_link_sessions  — device sessions for a Cook View link (RPC only)
--   * household_sync      — one row per household; a change signal for Realtime
--
-- Security model
--   * Raw invite/cook/session tokens are 32 bytes from gen_random_bytes(), returned
--     to the caller exactly once, and stored only as SHA-256 hex digests.
--   * Cook PINs are bcrypt-hashed (pgcrypto crypt/gen_salt('bf')). Five wrong PINs
--     lock the link for 15 minutes.
--   * Hash columns are never granted to any client role (column-scoped SELECT).
--   * Clients have no INSERT/UPDATE grants on these tables; every write goes through
--     the SECURITY DEFINER functions below, which check the caller's role first.
--   * anon can execute only cook_open_session, cook_get_menu and cook_end_session.
--     Cook View is read-only by construction: no write RPC accepts a cook token.
--   * Realtime: subscribers listen to household_sync (RLS: members only, filterable
--     by household_id) instead of the data tables themselves. Postgres DELETE events
--     cannot be filtered or RLS-checked by Realtime, so publishing meal_plans
--     directly would broadcast deleted-row ids to every subscriber of every
--     household. household_sync rows are only ever UPDATEd, never deleted by clients.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.mm_new_token()
returns text
language sql
volatile
set search_path = ''
as $$
  -- 32 random bytes, base64url without padding (43 characters).
  select translate(encode(extensions.gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
$$;

create or replace function public.mm_hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
$$;

revoke all on function public.mm_new_token() from public, anon, authenticated;
revoke all on function public.mm_hash_token(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- household_invites
-- -----------------------------------------------------------------------------
create table public.household_invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  role         public.member_role not null default 'member' check (role in ('admin', 'member')),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  max_uses     smallint not null default 1 check (max_uses between 1 and 10),
  use_count    smallint not null default 0 check (use_count >= 0 and use_count <= max_uses),
  last_used_at timestamptz,
  revoked_at   timestamptz,
  check (expires_at > created_at)
);

create index household_invites_household_idx on public.household_invites (household_id, created_at desc);

alter table public.household_invites enable row level security;

create policy household_invites_select_admin on public.household_invites
  for select to authenticated
  using ((select public.has_role(household_id, '{admin}')));

create policy household_invites_delete_admin on public.household_invites
  for delete to authenticated
  using ((select public.has_role(household_id, '{admin}')));

revoke all on public.household_invites from public, anon, authenticated;
-- token_hash is deliberately NOT granted.
grant select (id, household_id, role, created_by, created_at, expires_at, max_uses, use_count,
              last_used_at, revoked_at)
  on public.household_invites to authenticated;
grant delete on public.household_invites to authenticated;

-- -----------------------------------------------------------------------------
-- cook_access_links
-- -----------------------------------------------------------------------------
create table public.cook_access_links (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  label               text not null check (char_length(label) between 1 and 40 and label = btrim(label)),
  token_hash          text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  pin_hash            text,
  has_pin             boolean generated always as (pin_hash is not null) stored,
  upcoming_days       smallint not null default 0 check (upcoming_days between 0 and 7),
  show_prep_notes     boolean not null default true,
  expires_at          timestamptz,
  revoked_at          timestamptz,
  failed_pin_attempts smallint not null default 0 check (failed_pin_attempts between 0 and 5),
  locked_until        timestamptz,
  last_used_at        timestamptz,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index cook_access_links_household_idx on public.cook_access_links (household_id, created_at desc);

create trigger cook_access_links_updated_at
  before update on public.cook_access_links
  for each row execute function public.set_updated_at();

alter table public.cook_access_links enable row level security;

create policy cook_access_links_select_admin on public.cook_access_links
  for select to authenticated
  using ((select public.has_role(household_id, '{admin}')));

create policy cook_access_links_delete_admin on public.cook_access_links
  for delete to authenticated
  using ((select public.has_role(household_id, '{admin}')));

revoke all on public.cook_access_links from public, anon, authenticated;
-- token_hash and pin_hash are deliberately NOT granted; has_pin is.
grant select (id, household_id, label, has_pin, upcoming_days, show_prep_notes, expires_at,
              revoked_at, failed_pin_attempts, locked_until, last_used_at, created_by,
              created_at, updated_at)
  on public.cook_access_links to authenticated;
grant delete on public.cook_access_links to authenticated;

-- -----------------------------------------------------------------------------
-- cook_link_sessions — no client access at all
-- -----------------------------------------------------------------------------
create table public.cook_link_sessions (
  id           uuid primary key default gen_random_uuid(),
  link_id      uuid not null references public.cook_access_links (id) on delete cascade,
  session_hash text not null unique check (session_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now()
);

create index cook_link_sessions_link_idx on public.cook_link_sessions (link_id, created_at);

alter table public.cook_link_sessions enable row level security;
-- No policies: RLS denies everything to client roles even if a grant slipped in.
revoke all on public.cook_link_sessions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- household_sync — Realtime change signal (one row per household)
-- Each *_rev column holds the id of the last transaction that changed that area.
-- -----------------------------------------------------------------------------
create table public.household_sync (
  household_id  uuid primary key references public.households (id) on delete cascade,
  plans_rev     bigint not null default 0,
  catalogue_rev bigint not null default 0,
  members_rev   bigint not null default 0,
  settings_rev  bigint not null default 0,
  sharing_rev   bigint not null default 0,
  updated_at    timestamptz not null default now()
);

alter table public.household_sync enable row level security;

create policy household_sync_select on public.household_sync
  for select to authenticated
  using ((select public.is_member(household_id)));

revoke all on public.household_sync from public, anon, authenticated;
grant select on public.household_sync to authenticated;

insert into public.household_sync (household_id)
select id from public.households
on conflict (household_id) do nothing;

create or replace function public.household_sync_on_household_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.household_sync (household_id) values (new.id)
  on conflict (household_id) do nothing;
  return null;
end;
$$;

revoke all on function public.household_sync_on_household_insert() from public, anon, authenticated;

create trigger households_sync_row
  after insert on public.households
  for each row execute function public.household_sync_on_household_insert();

-- Bump one area's revision once per transaction. Runs as a DEFERRED constraint
-- trigger, i.e. at commit after every other lock the transaction needs, so it
-- cannot deadlock with concurrent planners. Skips households being deleted.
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
  end if;
  return null;
end;
$$;

revoke all on function public.household_sync_bump() from public, anon, authenticated;

-- households has no household_id column; give it its own small wrapper.
create or replace function public.household_sync_bump_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txid bigint := txid_current();
begin
  update public.household_sync set settings_rev = v_txid, updated_at = now()
  where household_id = new.id and settings_rev <> v_txid;
  return null;
end;
$$;

revoke all on function public.household_sync_bump_household() from public, anon, authenticated;

create constraint trigger meal_plans_sync after insert or update or delete on public.meal_plans
  deferrable initially deferred for each row execute function public.household_sync_bump('plans');
create constraint trigger meal_plan_items_sync after insert or update or delete on public.meal_plan_items
  deferrable initially deferred for each row execute function public.household_sync_bump('plans');
create constraint trigger saved_combinations_sync after insert or update or delete on public.saved_combinations
  deferrable initially deferred for each row execute function public.household_sync_bump('plans');
create constraint trigger dishes_sync after insert or update or delete on public.dishes
  deferrable initially deferred for each row execute function public.household_sync_bump('catalogue');
create constraint trigger categories_sync after insert or update or delete on public.categories
  deferrable initially deferred for each row execute function public.household_sync_bump('catalogue');
create constraint trigger household_members_sync after insert or update or delete on public.household_members
  deferrable initially deferred for each row execute function public.household_sync_bump('members');
create constraint trigger household_preferences_sync after insert or update on public.household_preferences
  deferrable initially deferred for each row execute function public.household_sync_bump('settings');
create constraint trigger households_sync after update on public.households
  deferrable initially deferred for each row execute function public.household_sync_bump_household();
create constraint trigger household_invites_sync after insert or update or delete on public.household_invites
  deferrable initially deferred for each row execute function public.household_sync_bump('sharing');
create constraint trigger cook_access_links_sync after insert or update or delete on public.cook_access_links
  deferrable initially deferred for each row execute function public.household_sync_bump('sharing');

alter publication supabase_realtime add table public.household_sync;

-- =============================================================================
-- Invites
-- =============================================================================

-- create_invite: admin only. Returns the raw token ONCE.
create or replace function public.create_invite(
  p_household      uuid,
  p_role           public.member_role default 'member',
  p_expires_in_days integer default 7,
  p_max_uses       integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_row   public.household_invites;
begin
  if not (select public.has_role(p_household, '{admin}')) then
    raise exception 'Only a household admin can invite people'
      using errcode = 'insufficient_privilege';
  end if;
  if p_role is null or p_role not in ('admin', 'member') then
    raise exception 'Invites can be for an admin or a member only'
      using errcode = 'check_violation';
  end if;
  if p_expires_in_days is null or p_expires_in_days not between 1 and 30 then
    raise exception 'An invite must expire in 1 to 30 days'
      using errcode = 'check_violation';
  end if;
  if p_max_uses is null or p_max_uses not between 1 and 10 then
    raise exception 'An invite can be used 1 to 10 times'
      using errcode = 'check_violation';
  end if;
  if (select count(*) from public.household_invites i
      where i.household_id = p_household and i.revoked_at is null
        and i.expires_at > now() and i.use_count < i.max_uses) >= 20 then
    raise exception 'This household already has 20 open invites. Revoke some first.'
      using errcode = 'check_violation';
  end if;

  v_token := public.mm_new_token();
  insert into public.household_invites (household_id, token_hash, role, created_by, expires_at, max_uses)
  values (p_household, public.mm_hash_token(v_token), p_role, (select auth.uid()),
          now() + make_interval(days => p_expires_in_days), p_max_uses)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'token', v_token, 'role', v_row.role,
                            'expires_at', v_row.expires_at, 'max_uses', v_row.max_uses);
end;
$$;

-- revoke_invite: admin only; unknown ids look the same as foreign ones.
create or replace function public.revoke_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hid uuid;
begin
  select household_id into v_hid from public.household_invites where id = p_invite;
  if v_hid is null or not (select public.has_role(v_hid, '{admin}')) then
    raise exception 'Only a household admin can revoke invites'
      using errcode = 'insufficient_privilege';
  end if;
  update public.household_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end;
$$;

-- Shared lookup: returns the usable invite for a raw token or raises MMINV.
create or replace function public.mm_find_invite(p_token text, p_lock boolean)
returns public.household_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.household_invites;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'This invite link is not valid. Ask a household admin for a new one.'
      using errcode = 'MMINV';
  end if;
  if p_lock then
    select * into v_row from public.household_invites
    where token_hash = public.mm_hash_token(p_token) for update;
  else
    select * into v_row from public.household_invites
    where token_hash = public.mm_hash_token(p_token);
  end if;
  if not found or v_row.revoked_at is not null then
    raise exception 'This invite link is not valid. Ask a household admin for a new one.'
      using errcode = 'MMINV';
  end if;
  if v_row.expires_at <= now() then
    raise exception 'This invite link has expired. Ask a household admin for a new one.'
      using errcode = 'MMINV';
  end if;
  return v_row;
end;
$$;

revoke all on function public.mm_find_invite(text, boolean) from public, anon, authenticated;

-- invite_preview: what a signed-in user is about to join (household name + role).
create or replace function public.invite_preview(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.household_invites;
  v_member boolean;
begin
  if v_uid is null then
    raise exception 'Sign in to accept an invite' using errcode = 'insufficient_privilege';
  end if;
  v_row := public.mm_find_invite(p_token, false);
  v_member := exists (select 1 from public.household_members m
                      where m.household_id = v_row.household_id and m.user_id = v_uid);
  if not v_member and v_row.use_count >= v_row.max_uses then
    raise exception 'This invite link has already been used. Ask a household admin for a new one.'
      using errcode = 'MMINV';
  end if;
  return jsonb_build_object(
    'household_id', v_row.household_id,
    'household_name', (select h.name from public.households h where h.id = v_row.household_id),
    'role', v_row.role,
    'already_member', v_member,
    'expires_at', v_row.expires_at);
end;
$$;

-- accept_invite: join the household with the invite's role.
--   * Already a member: no change, no use consumed, returns already_member = true.
--   * Never changes an existing member's role.
create or replace function public.accept_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.household_invites;
begin
  if v_uid is null then
    raise exception 'Sign in to accept an invite' using errcode = 'insufficient_privilege';
  end if;
  v_row := public.mm_find_invite(p_token, true);

  if exists (select 1 from public.household_members m
             where m.household_id = v_row.household_id and m.user_id = v_uid) then
    update public.profiles set last_household_id = v_row.household_id where id = v_uid;
    return jsonb_build_object('household_id', v_row.household_id, 'already_member', true);
  end if;

  if v_row.use_count >= v_row.max_uses then
    raise exception 'This invite link has already been used. Ask a household admin for a new one.'
      using errcode = 'MMINV';
  end if;
  if (select count(*) from public.household_members where user_id = v_uid) >= 20 then
    raise exception 'You already belong to the maximum number of households (20)'
      using errcode = 'check_violation';
  end if;
  if (select count(*) from public.household_members where household_id = v_row.household_id) >= 30 then
    raise exception 'This household already has the maximum number of members (30)'
      using errcode = 'check_violation';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_row.household_id, v_uid, v_row.role);
  update public.household_invites
  set use_count = use_count + 1, last_used_at = now()
  where id = v_row.id;
  update public.profiles set last_household_id = v_row.household_id where id = v_uid;

  return jsonb_build_object('household_id', v_row.household_id, 'already_member', false);
end;
$$;

revoke all on function public.create_invite(uuid, public.member_role, integer, integer) from public, anon;
revoke all on function public.revoke_invite(uuid) from public, anon;
revoke all on function public.invite_preview(text) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.create_invite(uuid, public.member_role, integer, integer) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.invite_preview(text) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;

-- =============================================================================
-- Cook View links (admin management)
-- =============================================================================

create or replace function public.mm_check_pin(p_pin text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_pin is not null and p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'The PIN must be 4 to 8 digits' using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function public.mm_check_pin(text) from public, anon, authenticated;

-- Admin of the link's household, or raise. Unknown ids look the same as foreign ones.
create or replace function public.mm_cook_link_admin(p_link uuid)
returns public.cook_access_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.cook_access_links;
begin
  select * into v_row from public.cook_access_links where id = p_link for update;
  if not found or not (select public.has_role(v_row.household_id, '{admin}')) then
    raise exception 'Only a household admin can manage Cook View links'
      using errcode = 'insufficient_privilege';
  end if;
  return v_row;
end;
$$;

revoke all on function public.mm_cook_link_admin(uuid) from public, anon, authenticated;

create or replace function public.create_cook_link(
  p_household       uuid,
  p_label           text,
  p_pin             text default null,
  p_upcoming_days   integer default 0,
  p_show_prep_notes boolean default true,
  p_expires_at      timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_pin   text := nullif(btrim(p_pin), '');
  v_id    uuid;
begin
  if not (select public.has_role(p_household, '{admin}')) then
    raise exception 'Only a household admin can manage Cook View links'
      using errcode = 'insufficient_privilege';
  end if;
  perform public.mm_check_pin(v_pin);
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'The expiry must be in the future' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.cook_access_links l
      where l.household_id = p_household and l.revoked_at is null) >= 10 then
    raise exception 'This household already has 10 active Cook View links. Revoke one first.'
      using errcode = 'check_violation';
  end if;

  v_token := public.mm_new_token();
  insert into public.cook_access_links
    (household_id, label, token_hash, pin_hash, upcoming_days, show_prep_notes, expires_at, created_by)
  values (p_household, btrim(p_label), public.mm_hash_token(v_token),
          case when v_pin is null then null else extensions.crypt(v_pin, extensions.gen_salt('bf', 8)) end,
          coalesce(p_upcoming_days, 0), coalesce(p_show_prep_notes, true), p_expires_at,
          (select auth.uid()))
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'token', v_token);
end;
$$;

-- Label, window, prep notes, expiry. Does not touch the PIN or sessions.
create or replace function public.update_cook_link(
  p_link            uuid,
  p_label           text,
  p_upcoming_days   integer,
  p_show_prep_notes boolean,
  p_expires_at      timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.cook_access_links := public.mm_cook_link_admin(p_link);
begin
  if v_row.revoked_at is not null then
    raise exception 'This Cook View link has been revoked' using errcode = 'check_violation';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'The expiry must be in the future' using errcode = 'check_violation';
  end if;
  update public.cook_access_links
  set label = btrim(p_label), upcoming_days = p_upcoming_days,
      show_prep_notes = p_show_prep_notes, expires_at = p_expires_at
  where id = p_link;
  -- Sessions never outlive their link.
  if p_expires_at is not null then
    update public.cook_link_sessions set expires_at = least(expires_at, p_expires_at)
    where link_id = p_link;
  end if;
end;
$$;

-- Set, change or clear (null) the PIN. Resets the lockout and signs out every
-- device, so a PIN change always takes effect immediately.
create or replace function public.set_cook_link_pin(p_link uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.cook_access_links := public.mm_cook_link_admin(p_link);
  v_pin text := nullif(btrim(p_pin), '');
begin
  if v_row.revoked_at is not null then
    raise exception 'This Cook View link has been revoked' using errcode = 'check_violation';
  end if;
  perform public.mm_check_pin(v_pin);
  update public.cook_access_links
  set pin_hash = case when v_pin is null then null
                      else extensions.crypt(v_pin, extensions.gen_salt('bf', 8)) end,
      failed_pin_attempts = 0, locked_until = null
  where id = p_link;
  delete from public.cook_link_sessions where link_id = p_link;
end;
$$;

-- Revoke: permanent, and every existing session stops working immediately.
create or replace function public.revoke_cook_link(p_link uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.cook_access_links := public.mm_cook_link_admin(p_link);
begin
  update public.cook_access_links set revoked_at = coalesce(v_row.revoked_at, now()) where id = p_link;
  delete from public.cook_link_sessions where link_id = p_link;
end;
$$;

revoke all on function public.create_cook_link(uuid, text, text, integer, boolean, timestamptz) from public, anon;
revoke all on function public.update_cook_link(uuid, text, integer, boolean, timestamptz) from public, anon;
revoke all on function public.set_cook_link_pin(uuid, text) from public, anon;
revoke all on function public.revoke_cook_link(uuid) from public, anon;
grant execute on function public.create_cook_link(uuid, text, text, integer, boolean, timestamptz) to authenticated;
grant execute on function public.update_cook_link(uuid, text, integer, boolean, timestamptz) to authenticated;
grant execute on function public.set_cook_link_pin(uuid, text) to authenticated;
grant execute on function public.revoke_cook_link(uuid) to authenticated;

-- =============================================================================
-- Cook View access (anon). Results are returned as status objects instead of
-- exceptions so a wrong PIN can be counted (an exception would roll it back).
-- =============================================================================

-- cook_open_session(token, pin) →
--   { status: 'ok', session, expires_at }
--   { status: 'pin_required' }                     (PIN set but none given; not counted)
--   { status: 'wrong_pin', attempts_left }
--   { status: 'locked', locked_until }
--   { status: 'invalid' }                          (unknown, revoked or expired link)
create or replace function public.cook_open_session(p_token text, p_pin text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link    public.cook_access_links;
  v_pin     text := nullif(btrim(p_pin), '');
  v_session text;
  v_expires timestamptz;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into v_link from public.cook_access_links
  where token_hash = public.mm_hash_token(p_token) for update;
  if not found or v_link.revoked_at is not null
     or (v_link.expires_at is not null and v_link.expires_at <= now()) then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_link.locked_until is not null and v_link.locked_until > now() then
    return jsonb_build_object('status', 'locked', 'locked_until', v_link.locked_until);
  end if;

  if v_link.pin_hash is not null then
    if v_pin is null then
      return jsonb_build_object('status', 'pin_required');
    end if;
    if v_pin !~ '^[0-9]{4,8}$'
       or extensions.crypt(v_pin, v_link.pin_hash) <> v_link.pin_hash then
      if v_link.failed_pin_attempts + 1 >= 5 then
        update public.cook_access_links
        set failed_pin_attempts = 0, locked_until = now() + interval '15 minutes'
        where id = v_link.id;
        return jsonb_build_object('status', 'locked', 'locked_until', now() + interval '15 minutes');
      end if;
      update public.cook_access_links
      set failed_pin_attempts = v_link.failed_pin_attempts + 1, locked_until = null
      where id = v_link.id;
      return jsonb_build_object('status', 'wrong_pin',
                                'attempts_left', 5 - (v_link.failed_pin_attempts + 1));
    end if;
  end if;

  -- Success.
  v_session := public.mm_new_token();
  v_expires := now() + interval '30 days';
  if v_link.expires_at is not null then
    v_expires := least(v_expires, v_link.expires_at);
  end if;

  update public.cook_access_links
  set failed_pin_attempts = 0, locked_until = null, last_used_at = now()
  where id = v_link.id;

  delete from public.cook_link_sessions where link_id = v_link.id and expires_at <= now();
  -- Keep at most 20 devices per link: drop the oldest.
  delete from public.cook_link_sessions
  where id in (select s.id from public.cook_link_sessions s where s.link_id = v_link.id
               order by s.created_at desc offset 19);

  insert into public.cook_link_sessions (link_id, session_hash, expires_at)
  values (v_link.id, public.mm_hash_token(v_session), v_expires);

  return jsonb_build_object('status', 'ok', 'session', v_session, 'expires_at', v_expires);
end;
$$;

-- cook_get_menu(session) → { status: 'invalid' } or the read-only menu:
-- { status: 'ok', household_name, label, today, generated_at, show_prep_notes,
--   days: [{ date, cook_holiday, meals: [{ slot, status, notes, items: [{ name, role, prep_notes }] }] }] }
-- Only APPROVED plans are shown; drafts appear as 'not_final' with no dishes.
create or replace function public.cook_get_menu(p_session text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link  public.cook_access_links;
  v_sess  public.cook_link_sessions;
  v_hh    public.households;
  v_today date;
  v_days  jsonb;
begin
  if p_session is null or p_session !~ '^[A-Za-z0-9_-]{43}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into v_sess from public.cook_link_sessions
  where session_hash = public.mm_hash_token(p_session);
  if not found or v_sess.expires_at <= now() then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into v_link from public.cook_access_links where id = v_sess.link_id;
  if not found or v_link.revoked_at is not null
     or (v_link.expires_at is not null and v_link.expires_at <= now()) then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into v_hh from public.households where id = v_link.household_id;

  -- Throttled bookkeeping (at most once a minute per session).
  if v_sess.last_seen_at < now() - interval '1 minute' then
    update public.cook_link_sessions set last_seen_at = now() where id = v_sess.id;
    update public.cook_access_links set last_used_at = now() where id = v_link.id;
  end if;

  v_today := (now() at time zone v_hh.timezone)::date;

  select coalesce(jsonb_agg(day_json order by d), '[]'::jsonb) into v_days
  from (
    select d,
           jsonb_build_object(
             'date', d,
             'cook_holiday', extract(dow from d)::smallint = any (v_hh.cook_holiday_weekdays),
             'meals', (
               select jsonb_agg(meal_json order by s)
               from (
                 select s,
                        case
                          when p.id is null then
                            jsonb_build_object('slot', s, 'status',
                              case when extract(dow from d)::smallint = any (v_hh.cook_holiday_weekdays)
                                   then 'cook_holiday' else 'unplanned' end,
                              'notes', null, 'items', '[]'::jsonb)
                          when p.approval <> 'approved' then
                            jsonb_build_object('slot', s, 'status', 'not_final', 'notes', null,
                                               'items', '[]'::jsonb)
                          else
                            jsonb_build_object(
                              'slot', s, 'status', p.status, 'notes', p.notes,
                              'items', coalesce((
                                select jsonb_agg(jsonb_build_object(
                                         'name', coalesce(di.name, i.custom_name),
                                         'role', i.role,
                                         'prep_notes', case when v_link.show_prep_notes then di.prep_notes end)
                                       order by i.position)
                                from public.meal_plan_items i
                                left join public.dishes di
                                  on di.id = i.dish_id and di.household_id = i.household_id
                                where i.meal_plan_id = p.id
                              ), '[]'::jsonb))
                        end as meal_json
                 from unnest(array['lunch', 'dinner']::public.meal_slot[]) as s
                 left join public.meal_plans p
                   on p.household_id = v_hh.id and p.plan_date = d and p.slot = s
               ) meals
             )) as day_json
    from generate_series(0, v_link.upcoming_days) as g (n)
    cross join lateral (select v_today + g.n as d) dd
  ) days;

  return jsonb_build_object(
    'status', 'ok',
    'household_name', v_hh.name,
    'label', v_link.label,
    'today', v_today,
    'generated_at', now(),
    'show_prep_notes', v_link.show_prep_notes,
    'days', v_days);
end;
$$;

-- cook_end_session: the cook signs this device out. Always succeeds.
create or replace function public.cook_end_session(p_session text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session is not null and p_session ~ '^[A-Za-z0-9_-]{43}$' then
    delete from public.cook_link_sessions where session_hash = public.mm_hash_token(p_session);
  end if;
end;
$$;

revoke all on function public.cook_open_session(text, text) from public;
revoke all on function public.cook_get_menu(text) from public;
revoke all on function public.cook_end_session(text) from public;
grant execute on function public.cook_open_session(text, text) to anon, authenticated;
grant execute on function public.cook_get_menu(text) to anon, authenticated;
grant execute on function public.cook_end_session(text) to anon, authenticated;
