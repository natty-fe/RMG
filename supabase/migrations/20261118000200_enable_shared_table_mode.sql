-- Persist the waiter's shared-table setting and expose it in staff floor data.
alter table public.tables
  add column if not exists shared boolean not null default false;

create or replace function public.gebeta_table_shared(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  t public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), true);
  v_shared boolean;
begin
  if jsonb_typeof(p -> 'shared') is distinct from 'boolean' then
    perform public.gebeta_error('Choose whether this table is shared.', 'access_denied');
  end if;
  v_shared := (p ->> 'shared')::boolean;

  update public.tables set shared = v_shared, updated_at = now()
   where id = t.id and branch_id = br.id;

  perform public.gebeta_audit('table.shared', t.key, br.id, jsonb_build_object('shared', v_shared));
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

create or replace function public.gebeta_floor_json(p_branch bigint, p_viewer bigint default null) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  s public.staff;
  v_staff boolean := false;
  v_manager boolean := false;
  v_data jsonb;
begin
  if p_viewer is not null then
    select * into s from public.staff where id = p_viewer and branch_id = p_branch and active;
    v_staff := s.id is not null;
    v_manager := v_staff and public.gebeta_has_role(s, array['manager']);
  end if;
  v_data := jsonb_build_object(
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.key, 'name', a.name) order by a.sequence, a.id) from public.areas a where a.branch_id = p_branch and a.active), '[]'::jsonb),
    'tables', coalesce((select jsonb_agg(
      jsonb_build_object('id', t.key, 'name', t.name, 'area', a.key, 'seats', t.seats, 'shape', t.shape,
        'x', t.x, 'y', t.y, 'w', t.w, 'h', t.h,
        'service', case when t.service = 'available' then null else t.service end,
        'occupied', exists(select 1 from public.visits v where v.table_id = t.id and v.ended_at is null),
        'shared', t.shared)
      || case when v_staff then jsonb_build_object('code', t.party_code) else '{}'::jsonb end
      || case when v_manager then jsonb_build_object('secret', t.qr_secret) else '{}'::jsonb end
      order by a.sequence, t.sequence, t.id)
      from public.tables t join public.areas a on a.id = t.area_id and a.active
      where t.branch_id = p_branch and t.active), '[]'::jsonb),
    'assignments', case when v_staff then coalesce((select jsonb_object_agg(x.staff_id, x.tables) from (
      select w.staff_id, jsonb_agg(t.key order by a.sequence, t.sequence, t.id) as tables
      from public.tables t join public.areas a on a.id = t.area_id and a.active
      join public.staff w on w.id = t.waiter_id where t.branch_id = p_branch and t.active group by w.staff_id) x), '{}'::jsonb) else '{}'::jsonb end,
    'staff', case when v_staff then coalesce((select jsonb_agg(jsonb_build_object('id', m.staff_id, 'name', m.name, 'roles', public.gebeta_role_list(m.roles)) order by m.id)
      from public.staff m where m.branch_id = p_branch and m.active), '[]'::jsonb) end);
  if v_staff then
    v_data := v_data || jsonb_build_object('stations', coalesce((select jsonb_object_agg(x.staff_id, x.stations) from (
      select m.staff_id, jsonb_agg(st.key order by st.sequence, st.id) as stations
      from public.station_members sm join public.staff m on m.id = sm.staff_id join public.stations st on st.id = sm.station_id
      where sm.branch_id = p_branch group by m.staff_id) x), '{}'::jsonb));
  end if;
  return v_data || jsonb_build_object('stamp', public.gebeta_sv_stamp(v_data));
end;
$$;

-- Seat labels accompany service requests, so waiters can tell which party called or reported payment.
create or replace function public.gebeta_sv_request_json(r public.requests) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', 'R-' || r.id, 'tableId', (select key from public.tables where id = r.table_id), 'kind', r.kind,
                            'at', public.gebeta_ms(r.created_at), 'done', r.done)
    || case when coalesce(r.amount, 0) <> 0 then jsonb_build_object('amount', r.amount) else '{}'::jsonb end
    || case when r.source_table_id is not null then jsonb_build_object('sourceTableId', (select key from public.tables where id = r.source_table_id)) else '{}'::jsonb end
    || case when r.visit_id is not null and (select v.party_label from public.visits v where v.id = r.visit_id) is not null
            then jsonb_build_object('partyLabel', (select v.party_label from public.visits v where v.id = r.visit_id)) else '{}'::jsonb end;
$$;

-- Separate parties are created only after the waiter marks the physical table shared.
create or replace function public.gebeta_table_join(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches;
  t public.tables;
  v public.visits;
  v_existing public.visits;
  v_code text := public.gebeta_sv_str(p -> 'code', 10);
  v_visit text := public.gebeta_sv_str(p -> 'visit', 100);
  v_device text := public.gebeta_sv_str(p -> 'device_key', 200);
  v_device_hash text;
  v_separate boolean := coalesce((p ->> 'separate')::boolean, false);
  v_had_primary boolean;
  v_label text;
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  perform 1 from public.tables tb where tb.id = t.id for update;
  select * into t from public.tables tb where tb.id = t.id;
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code is not valid. Ask your waiter.', 'access_denied');
  end if;

  if v_visit is not null then
    select * into v from public.visits where table_id = t.id and ended_at is null
      and public.gebeta_sv_same(token, v_visit) limit 1;
    if v.id is not null then
      return jsonb_build_object('visit', v.token, 'code', t.party_code, 'partyLabel', v.party_label);
    end if;
  end if;

  select exists (select 1 from public.visits pv
    where pv.table_id = t.id and pv.ended_at is null and pv.party_label is null
      and not (pv.started_at < now() - interval '6 hours'
        and not exists (select 1 from public.bills b where b.visit_id = pv.id and b.status = 'open')
        and not exists (select 1 from public.tickets tk where tk.visit_id = pv.id and tk.status in ('pending','accepted','preparing','ready'))))
    into v_had_primary;
  v := public.gebeta_sv_visit_ensure(t);
  if v_separate then
    if not t.shared then
      perform public.gebeta_error('This table is not set for separate guest parties. Ask your waiter.', 'access_denied');
    end if;
    if v_device is null or length(v_device) < 16 then
      perform public.gebeta_error('Could not identify this device. Please scan the table QR code again.', 'access_denied');
    end if;
    v_device_hash := public.gebeta_hash(v_device);
    select * into v_existing from public.visits
      where table_id = t.id and ended_at is null and device_hash = v_device_hash limit 1;
    if v_existing.id is not null then v := v_existing;
    else
      select 'Seat ' || (coalesce(max((substring(party_label from '^Seat ([0-9]+)$'))::int), 0) + 1)
        into v_label from public.visits where table_id=t.id and ended_at is null and party_label is not null;
      insert into public.visits (branch_id, table_id, party_label, device_hash)
      values (br.id, t.id, v_label, v_device_hash) returning * into v;
    end if;
    if auth.uid() is not null then
      insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
    end if;
    return jsonb_build_object('visit', v.token, 'code', t.party_code, 'partyLabel', v.party_label);
  end if;

  if public.gebeta_sv_same(v.token, v_visit) then
    return jsonb_build_object('visit', v.token, 'code', t.party_code);
  end if;
  if v_had_primary then
    if v_code is null then return '{"needCode":true}'::jsonb; end if;
    perform public.gebeta_hit('code:' || t.id || ':' || v_ip, 8, 600);
    perform public.gebeta_hit('code:' || t.id, 30, 600);
    if not public.gebeta_sv_same(t.party_code, v_code) then return '{"needCode":true,"wrong":true}'::jsonb; end if;
  end if;
  if auth.uid() is not null then
    insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', t.party_code);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_table_shared(jsonb) from public;
grant execute on function public.gebeta_table_shared(jsonb) to authenticated;
grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;
revoke all on function public.gebeta_floor_json(bigint, bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_request_json(public.requests) from public, anon, authenticated;
