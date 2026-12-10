-- =============================================================================
-- MealMate — Milestone 3 addition: category reordering (owner request, 3 Dec 2026)
-- One atomic call stores the household's complete category order, so the order
-- is shared by every member and can never be left half-applied.
-- =============================================================================

create or replace function public.reorder_categories(p_household uuid, p_category_ids uuid[])
returns void
language plpgsql
security invoker  -- RLS still applies to the update below
set search_path = ''
as $$
declare
  v_total   int;
  v_given   int := coalesce(cardinality(p_category_ids), 0);
begin
  if not (select public.can_edit_inventory(p_household)) then
    raise exception 'You do not have permission to reorder categories'
      using errcode = 'insufficient_privilege';
  end if;

  if v_given <> (select count(distinct x) from unnest(p_category_ids) as x) then
    raise exception 'Category order contains duplicates' using errcode = 'check_violation';
  end if;

  select count(*) into v_total from public.categories where household_id = p_household;
  if v_given <> v_total
     or exists (
       select 1 from unnest(p_category_ids) as x
       where not exists (select 1 from public.categories c
                         where c.id = x and c.household_id = p_household)
     ) then
    raise exception 'Category order must list every category of the household exactly once'
      using errcode = 'check_violation';
  end if;

  update public.categories c
  set sort_order = o.ord * 10
  from unnest(p_category_ids) with ordinality as o (id, ord)
  where c.id = o.id
    and c.household_id = p_household
    and c.sort_order is distinct from o.ord * 10;
end;
$$;

revoke all on function public.reorder_categories(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_categories(uuid, uuid[]) to authenticated;
