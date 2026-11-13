-- A visit may remain open while a bill or kitchen ticket is unresolved, but never let a QR scan
-- silently reconnect a guest to that visit a day later. The restaurant must resolve the old work.
create or replace function public.gebeta_sv_visit_ok(p_table bigint, p_visit text) returns boolean
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v public.visits;
begin
  v := public.gebeta_sv_visit_of(p_table);
  return v.id is not null
     and public.gebeta_sv_same(v.token, p_visit)
     and (v.started_at >= now() - interval '6 hours'
          or (v.started_at >= now() - interval '24 hours' and public.gebeta_sv_table_busy(p_table)));
end;
$$;

create or replace function public.gebeta_table_join(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches;
  t public.tables;
  v public.visits;
  v_busy boolean;
  v_code text := public.gebeta_sv_str(p -> 'code', 10);
  v_token text := public.gebeta_sv_str(p -> 'visit', 100);
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code isn''t valid. Ask your waiter.', 'access_denied');
  end if;

  v := public.gebeta_sv_visit_of(t.id);
  v_busy := public.gebeta_sv_table_busy(t.id);
  if v.id is not null and v.started_at < now() - interval '24 hours' and v_busy then
    return '{"sessionExpired": true}'::jsonb;
  end if;
  if v.id is not null
     and public.gebeta_sv_same(v.token, v_token)
     and (v.started_at >= now() - interval '6 hours'
          or (v.started_at >= now() - interval '24 hours' and v_busy)) then
    return jsonb_build_object('visit', v.token, 'code', v.code);
  end if;

  v := public.gebeta_sv_visit_ensure(t);
  if v_busy then
    if v_code is null then
      return '{"needCode": true}'::jsonb;
    end if;
    perform public.gebeta_hit('code:' || t.id || ':' || v_ip, 8, 600);
    perform public.gebeta_hit('code:' || t.id, 30, 600);
    if not public.gebeta_sv_same(v.code, v_code) then
      return '{"needCode": true, "wrong": true}'::jsonb;
    end if;
  end if;
  if auth.uid() is not null then
    insert into public.visit_members (branch_id, visit_id, user_id)
    values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', v.code);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;
