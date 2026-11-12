-- Guests who scan an occupied table's QR code can call a waiter before entering the shared
-- table code. The QR secret proves they scanned that table; joined guests can still use a visit.

create or replace function public.gebeta_guest_call(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t public.tables;
  v public.visits;
begin
  if not public.gebeta_sv_flag(public.gebeta_sv_flags(br.id), 'guestCall') then
    perform public.gebeta_error('Please ask a member of staff.', 'access_denied');
  end if;
  perform public.gebeta_hit('call:' || public.gebeta_client_ip(), 60, 600);
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  if not (public.gebeta_sv_visit_ok(t.id, public.gebeta_sv_str(p -> 'visit', 100))
          or public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100))) then
    perform public.gebeta_error('Scan the QR code on your table again.', 'access_denied');
  end if;
  perform public.gebeta_hit('call:table:' || t.id, 20, 600);
  if not exists (select 1 from public.requests where table_id = t.id and kind = 'call' and not done) then
    v := public.gebeta_sv_visit_of(t.id);
    insert into public.requests (branch_id, table_id, visit_id, kind)
    values (br.id, t.id, v.id, 'call');
  end if;
  return public.gebeta_sv_answer(br.id, false, t.id);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

create or replace function public.gebeta_guest_call_cancel(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t public.tables;
begin
  perform public.gebeta_hit('call:' || public.gebeta_client_ip(), 60, 600);
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  if not (public.gebeta_sv_visit_ok(t.id, public.gebeta_sv_str(p -> 'visit', 100))
          or public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100))) then
    perform public.gebeta_error('Scan the QR code on your table again.', 'access_denied');
  end if;
  update public.requests set done = true, resolved_at = now()
  where branch_id = br.id and table_id = t.id and kind = 'call' and not done;
  return public.gebeta_sv_answer(br.id, false, t.id);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_guest_call(jsonb) from public;
grant execute on function public.gebeta_guest_call(jsonb) to anon, authenticated;
revoke all on function public.gebeta_guest_call_cancel(jsonb) from public;
grant execute on function public.gebeta_guest_call_cancel(jsonb) to anon, authenticated;
