-- A guest who called their waiter can take the call back before the waiter answers it.
--
-- /gebeta/guest/call/cancel: same checks as /gebeta/guest/call (the table and the guest's visit).
-- Closes the table's open call, if there is one; answers like the call does.

create or replace function public.gebeta_guest_call_cancel(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t public.tables;
begin
  perform public.gebeta_hit('call:' || public.gebeta_client_ip(), 60, 600);
  t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  update public.requests set done = true, resolved_at = now()
  where table_id = t.id and kind = 'call' and not done;
  return public.gebeta_sv_answer(br.id, false, t.id);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_guest_call_cancel(jsonb) from public;
grant execute on function public.gebeta_guest_call_cancel(jsonb) to anon, authenticated;
