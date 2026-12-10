-- =============================================================================
-- M5 audit fix (issue 2): jain_entry_before_write runs BEFORE row-level security
-- checks and with definer rights, so its ±3-day duplicate lookup could tell a
-- non-admin (even someone from another household) that a protected date exists,
-- and on which day, before RLS refused the write.
--
-- Now the trigger refuses anyone who is not an admin of the row's household
-- before it reads any protected date. Postgres roles without a user (migrations,
-- the service role) have no auth.uid() and are not affected. RLS policies and
-- grants are unchanged.
--
-- Also (issue 6): the duplicate-date message names the parva readably
-- ("Sud Atham", not "sud atham"); it only ever reaches the household's admins.
-- =============================================================================

create or replace function public.jain_entry_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other date;
begin
  -- Authorise first: nothing below may run (or leak) for non-admins.
  if auth.uid() is not null and not public.has_role(new.household_id, '{admin}') then
    raise exception 'permission denied for table jain_calendar_entries' using errcode = '42501';
  end if;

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
    raise exception '% % already has a protected date on %. Move or remove that date first.',
      initcap(new.paksha::text), initcap(new.parva::text), to_char(v_other, 'FMDD Mon YYYY')
      using errcode = 'MMJCF';
  end if;
  return new;
end;
$$;
revoke all on function public.jain_entry_before_write() from public, anon, authenticated;
