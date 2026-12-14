-- Auto-join: when a new user signs in via the profile buttons, they join the
-- first household automatically instead of going through invite links.
-- This is safe for a private family app with a fixed set of profiles.

create or replace function public.auto_join_household()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
  v_role public.member_role;
  v_meta jsonb;
begin
  if v_uid is null then
    raise exception 'You must be signed in'
      using errcode = 'insufficient_privilege';
  end if;

  -- Already a member of some household? Return that one.
  select household_id into v_household_id
  from public.household_members
  where user_id = v_uid
  limit 1;

  if v_household_id is not null then
    update public.profiles set last_household_id = v_household_id where id = v_uid;
    return v_household_id;
  end if;

  -- Find the first (oldest) household in the system.
  select id into v_household_id
  from public.households
  order by created_at asc
  limit 1;

  if v_household_id is null then
    return null; -- No household exists yet; the caller will go to onboarding.
  end if;

  -- Determine role from user metadata (set during sign-up), default to 'member'.
  select raw_user_meta_data into v_meta from auth.users where id = v_uid;
  v_role := case
    when v_meta->>'household_role' = 'cook' then 'cook'::public.member_role
    when v_meta->>'household_role' = 'admin' then 'admin'::public.member_role
    else 'member'::public.member_role
  end;

  insert into public.household_members (household_id, user_id, role)
  values (v_household_id, v_uid, v_role);

  update public.profiles set last_household_id = v_household_id where id = v_uid;

  return v_household_id;
end;
$$;

revoke all on function public.auto_join_household() from public, anon;
grant execute on function public.auto_join_household() to authenticated;
