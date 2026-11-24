-- Family-join availability is determined by live visits, not the table's
-- cleaning/availability flag. A live visit must remain discoverable so a
-- concurrent scanner can choose to join the family party.
create or replace function public.gebeta_table_status(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches;
  t public.tables;
  v_active boolean := false;
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code is not valid. Ask your waiter.', 'access_denied');
  end if;

  select exists (
    select 1 from public.visits pv
    where pv.table_id = t.id and pv.ended_at is null
      and (
        pv.party_label is not null
        or not (
          pv.started_at < now() - interval '6 hours'
          and not exists (select 1 from public.bills b where b.visit_id = pv.id and b.status = 'open')
          and not exists (select 1 from public.tickets tk where tk.visit_id = pv.id and tk.status in ('pending', 'accepted', 'preparing', 'ready'))
        )
      )
  ) into v_active;

  return jsonb_build_object('hasActiveVisit', v_active);
end;
$$;

revoke all on function public.gebeta_table_status(jsonb) from public;
grant execute on function public.gebeta_table_status(jsonb) to anon, authenticated;
