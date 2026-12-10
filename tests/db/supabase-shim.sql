-- -----------------------------------------------------------------------------
-- Minimal reproduction of the Supabase platform pieces our migrations rely on,
-- so they can be tested in PGlite (real Postgres compiled to WASM) without Docker.
--   * roles: anon, authenticated, service_role (BYPASSRLS)
--   * auth schema: auth.users, auth.uid(), auth.role(), auth.jwt()
--   * Supabase's permissive DEFAULT PRIVILEGES on schema public, so our migrations'
--     explicit REVOKEs are genuinely exercised by the tests.
-- This is a test double; the real platform is verified against a Supabase project.
-- -----------------------------------------------------------------------------
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create function auth.role() returns text language sql stable as $$
  select auth.jwt() ->> 'role'
$$;

grant execute on all functions in schema auth to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create publication supabase_realtime;

-- Supabase installs extensions such as pgcrypto into the `extensions` schema.
create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
