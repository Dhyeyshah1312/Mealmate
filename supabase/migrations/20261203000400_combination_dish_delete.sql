-- M4 owner decision (3 Dec 2026): deleting a dish removes every saved combination
-- that contains it, rather than leaving a combination with a dish missing
-- (which could leave a lunch combination without its main dish).
--
-- Dishes used in actual meal plans stay protected: that FK is checked at commit,
-- so if the dish delete is refused the whole transaction, including these
-- combination deletes, rolls back.

create or replace function public.delete_combinations_with_dish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.saved_combinations c
  where c.household_id = old.household_id
    and exists (
      select 1 from public.saved_combination_items i
      where i.combination_id = c.id
        and i.household_id = old.household_id
        and i.dish_id = old.id
    );
  return old;
end;
$$;

revoke all on function public.delete_combinations_with_dish() from public, anon, authenticated;

create trigger dishes_delete_combinations
  before delete on public.dishes
  for each row execute function public.delete_combinations_with_dish();
