-- Fix guest order placement when creating a party-scoped bill.
-- p_table is a composite public.tables row; compare visits.table_id to its bigint id.
create or replace function public.gebeta_sv_new_bill(p_branch bigint, p_table public.tables, p_kind text) returns public.bills
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
  v_scope bigint := coalesce(
    nullif(current_setting('gebeta.visit_id', true), '')::bigint,
    (select v.id from public.visits v where v.table_id = p_table.id and v.ended_at is null and v.party_label is null order by v.id limit 1)
  );
begin
  insert into public.bills (branch_id, number, type, table_id, visit_id, waiter_id)
  values (p_branch, public.gebeta_next_number(p_branch, 'B'), p_kind, p_table.id, v_scope, p_table.waiter_id)
  returning * into b;
  return b;
end;
$$;

notify pgrst, 'reload schema';
