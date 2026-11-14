-- Moving a party to another waiter's table creates a staff handoff notice and
-- lets the guests' existing visit token follow them to the destination.
alter table public.requests add column if not exists source_table_id bigint references public.tables (id) on delete set null;
alter table public.requests drop constraint if exists requests_kind_check;
alter table public.requests add constraint requests_kind_check check (kind in ('call', 'paid', 'move'));

create or replace function public.gebeta_sv_request_json(r public.requests) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', 'R-' || r.id, 'tableId', (select key from public.tables where id = r.table_id), 'kind', r.kind,
                            'at', public.gebeta_ms(r.created_at), 'done', r.done)
    || case when coalesce(r.amount, 0) <> 0 then jsonb_build_object('amount', r.amount) else '{}'::jsonb end
    || case when r.source_table_id is not null then jsonb_build_object('sourceTableId', (select key from public.tables where id = r.source_table_id)) else '{}'::jsonb end;
$$;

create or replace function public.gebeta_table_move(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  src public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'source', 40), true);
  dst public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'target', 40), true);
  v_source_id bigint;
  v_target_id bigint;
  v_target_waiter bigint;
  v_visit_id bigint;
  b public.bills;
begin
  v_source_id := src.id;
  v_target_id := dst.id;
  perform 1 from public.tables where id in (v_source_id, v_target_id) order by id for update;
  select t.* into src from public.tables t where t.id = v_source_id;
  select t.* into dst from public.tables t where t.id = v_target_id;
  v_target_waiter := dst.waiter_id;

  if src.id = dst.id
     or dst.service is distinct from 'available'
     or public.gebeta_sv_table_busy(dst.id)
     or exists (select 1 from public.visits v where v.table_id = dst.id and v.ended_at is null)
     or exists (select 1 from public.requests r where r.table_id = dst.id and not r.done) then
    perform public.gebeta_error('That table just got guests. Pick another free table.', 'access_denied');
  end if;

  b := public.gebeta_sv_open_bill(src.id, true);
  if b.id is not null then
    update public.bills set table_id = dst.id where id = b.id;
  end if;
  perform public.gebeta_sv_retarget(src, dst);

  select v.id into v_visit_id from public.visits v where v.table_id = dst.id and v.ended_at is null limit 1;
  if v_target_waiter is not null
     and v_target_waiter <> s.id
     and exists (select 1 from public.staff w where w.id = v_target_waiter and w.branch_id = br.id and w.active and 'waiter' = any(w.roles)) then
    insert into public.requests (branch_id, table_id, visit_id, kind, source_table_id)
    values (br.id, dst.id, v_visit_id, 'move', src.id);
  end if;

  perform public.gebeta_audit('table.move', src.key || ' -> ' || dst.key, br.id, jsonb_build_object('bill', b.number));
  return public.gebeta_sv_answer(br.id, true);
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
  v_visit text := public.gebeta_sv_str(p -> 'visit', 100);
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  v := public.gebeta_sv_visit_of(t.id);
  if v.id is not null and public.gebeta_sv_same(v.token, v_visit) then
    if auth.uid() is not null then
      insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
    end if;
    return jsonb_build_object('visit', v.token, 'code', v.code);
  end if;
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code isn’t valid. Ask your waiter.', 'access_denied');
  end if;
  v_busy := public.gebeta_sv_table_busy(t.id);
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
    insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', v.code);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

create or replace function public.gebeta_poll(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff;
  v_staff boolean;
  br public.branches;
  t public.tables;
  moved_to public.tables;
  w public.staff;
  v_stamps jsonb := case when jsonb_typeof(p -> 'stamps') = 'object' then p -> 'stamps' else '{}'::jsonb end;
  v_out jsonb;
  v_floor jsonb;
  v_service jsonb;
  v_catalogue jsonb;
  v_mine bigint[] := '{}';
  v_table text := public.gebeta_sv_str(p -> 'table', 40);
  v_visit text := public.gebeta_sv_str(p -> 'visit', 100);
begin
  if auth.uid() is not null then
    s := public.gebeta_staff_of(auth.uid());
  end if;
  v_staff := s.id is not null;
  if v_staff then
    br := public.gebeta_sv_branch_of(s);
  else
    perform public.gebeta_hit('poll:' || public.gebeta_client_ip(), 3000, 600);
    br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  end if;
  v_out := jsonb_build_object('who', case when v_staff then 'staff' else 'public' end, 'stamps', '{}'::jsonb);

  if not v_staff then
    v_mine := public.gebeta_sv_guest_tickets(br.id, p -> 'tickets');
    if v_table is not null then
      t := public.gebeta_sv_table_of(br.id, v_table, true);
      if not public.gebeta_sv_visit_ok(t.id, v_visit) then
        select target.* into moved_to
          from public.visits v
          join public.tables target on target.id = v.table_id
         where v.branch_id = br.id and v.token = v_visit and v.ended_at is null and target.id <> t.id
         limit 1;
        if moved_to.id is not null then
          v_out := v_out || jsonb_build_object('visit', 'moved', 'movedTo', moved_to.key);
        else
          v_out := v_out || '{"visit": "ended"}'::jsonb;
        end if;
        t := null;
      end if;
    end if;
  end if;

  v_floor := public.gebeta_floor_json(br.id, s.id);
  if not v_staff and t.id is not null and t.waiter_id is not null then
    select * into w from public.staff where id = t.waiter_id and branch_id = br.id and active;
    if w.id is not null and w.staff_id is not null and 'waiter' = any(w.roles) then
      v_floor := v_floor - 'stamp' || jsonb_build_object(
        'assignments', jsonb_build_object(w.staff_id, jsonb_build_array(t.key)),
        'staff', jsonb_build_array(jsonb_build_object(
          'id', w.staff_id,
          'name', split_part(w.name, ' ', 1),
          'roles', jsonb_build_array('waiter'),
          'photo', w.photo
        )));
      v_floor := v_floor || jsonb_build_object('stamp', public.gebeta_sv_stamp(v_floor));
    end if;
  end if;
  v_out := jsonb_set(v_out, '{stamps,floor}', to_jsonb(v_floor ->> 'stamp'));
  if (v_floor ->> 'stamp') is distinct from (v_stamps ->> 'floor') then
    v_out := v_out || jsonb_build_object('floor', v_floor);
  end if;

  if v_staff or t.id is not null or cardinality(v_mine) > 0 then
    v_service := public.gebeta_sv_answer(br.id, v_staff, t.id, v_mine) -> 'service';
    v_out := jsonb_set(v_out, '{stamps,service}', to_jsonb(public.gebeta_sv_stamp(v_service)));
    if public.gebeta_sv_stamp(v_service) is distinct from (v_stamps ->> 'service') then
      v_out := v_out || jsonb_build_object('service', v_service);
    end if;
  end if;

  v_catalogue := public.gebeta_catalogue_json(br.id);
  v_out := jsonb_set(v_out, '{stamps,catalogue}', to_jsonb(v_catalogue ->> 'stamp'));
  if (v_catalogue ->> 'stamp') is distinct from (v_stamps ->> 'catalogue') then
    v_out := v_out || jsonb_build_object('catalogue', v_catalogue);
  end if;
  return v_out;
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;
