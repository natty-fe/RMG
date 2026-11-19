-- Keep every guest group distinct on a shared table, with a party-specific code.
-- Turning shared mode off stops automatic new seats; it does not merge active parties.

-- Every active party code is unique within its physical table. Repair any accidental
-- collisions before creating the index (the table code remains the primary party code).
do $$
declare
  v_table record;
  v_primary bigint;
  v_row record;
  v_code text;
begin
  for v_table in
    select t.id, t.party_code from public.tables t
  loop
    select v.id into v_primary from public.visits v
    where v.table_id = v_table.id and v.ended_at is null
    order by (v.party_label is not null), v.started_at, v.id limit 1;
    if v_primary is not null then
      update public.visits set code = v_table.party_code where id = v_primary;
    end if;
    for v_row in
      select v.id, v.code from public.visits v
      where v.table_id = v_table.id and v.ended_at is null and v.id <> coalesce(v_primary, -1)
      order by v.started_at, v.id
    loop
      if v_row.code is null or v_row.code = v_table.party_code or exists (
        select 1 from public.visits earlier
        where earlier.table_id = v_table.id and earlier.ended_at is null
          and earlier.id <> v_row.id and earlier.code = v_row.code
          and (earlier.id = v_primary or (earlier.started_at, earlier.id) < (
            select current.started_at, current.id from public.visits current where current.id = v_row.id
          ))
      ) then
        loop
          v_code := lpad(floor(random() * 10000)::int::text, 4, '0');
          exit when v_code <> v_table.party_code and not exists (
            select 1 from public.visits other
            where other.table_id = v_table.id and other.ended_at is null and other.id <> v_row.id and other.code = v_code
          );
        end loop;
        update public.visits set code = v_code where id = v_row.id;
      end if;
    end loop;
    v_primary := null;
  end loop;
end;
$$;

create unique index if not exists visits_active_table_code
  on public.visits (table_id, code) where ended_at is null;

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

  -- Assign stable seat labels when sharing starts. Keep them when it is turned off so
  -- existing guests, orders, requests, and bills remain associated with their group.
  if v_shared then
    with active_visits as (
      select id, row_number() over (order by started_at, id) as seat_number
      from public.visits where table_id = t.id and ended_at is null
    )
    update public.visits v
       set party_label = 'Seat ' || active_visits.seat_number::text
      from active_visits where v.id = active_visits.id;
  end if;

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
      || case when v_staff then jsonb_build_object(
        'code', (select v.code from public.visits v where v.table_id = t.id and v.ended_at is null order by (v.party_label is not null), v.id limit 1),
        'parties', coalesce((select jsonb_agg(jsonb_build_object('label', coalesce(v.party_label, 'Main party'), 'code', v.code) order by v.id)
          from public.visits v where v.table_id = t.id and v.ended_at is null), '[]'::jsonb)
      ) else '{}'::jsonb end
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
  v_had_visits boolean;
  v_label text;
  v_new_code text;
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
    if v.id is not null then v_existing := v; end if;
    -- A visitor can explicitly switch to a friend's party by entering that party's code.
    if v.id is not null and (v_code is null or public.gebeta_sv_same(v.code, v_code)) then
      return jsonb_build_object('visit', v.token, 'code', v.code, 'partyLabel', v.party_label);
    end if;
  end if;

  select exists (select 1 from public.visits pv
    where pv.table_id = t.id and pv.ended_at is null
      and (pv.party_label is not null or not (pv.started_at < now() - interval '6 hours'
        and not exists (select 1 from public.bills b where b.visit_id = pv.id and b.status = 'open')
        and not exists (select 1 from public.tickets tk where tk.visit_id = pv.id and tk.status in ('pending','accepted','preparing','ready')))))
    into v_had_visits;

  -- A code always joins its matching group, including a seat group after shared mode is off.
  if v_code is not null then
    select * into v from public.visits where table_id = t.id and ended_at is null
      and public.gebeta_sv_same(code, v_code) limit 1;
    if v.id is null and public.gebeta_sv_same(t.party_code, v_code) then
      select * into v from public.visits where table_id = t.id and ended_at is null and party_label is null order by id limit 1;
    end if;
    if v.id is null then return '{"needCode":true,"wrong":true}'::jsonb; end if;
    -- If a guest was auto-seated on this device and then chooses to join another
    -- party, retire the unused auto-created seat. Never retire a visit with activity.
    if v_existing.id is not null and v_existing.id <> v.id then
      update public.visits source set ended_at = now()
      where source.id = v_existing.id
        and not exists (select 1 from public.tickets tk where tk.visit_id = source.id)
        and not exists (select 1 from public.bills b where b.visit_id = source.id)
        and not exists (select 1 from public.requests r where r.visit_id = source.id);
    end if;
  else
    if t.shared and v_had_visits then
      if v_device is null or length(v_device) < 16 then
        perform public.gebeta_error('Could not identify this device. Please scan the table QR code again.', 'access_denied');
      end if;
      v_device_hash := public.gebeta_hash(v_device);
      select * into v_existing from public.visits
        where table_id = t.id and ended_at is null and device_hash = v_device_hash limit 1;
      if v_existing.id is not null then v := v_existing;
      else
        select 'Seat ' || (coalesce(max((substring(party_label from '^Seat ([0-9]+)$'))::int), 0) + 1)
          into v_label from public.visits where table_id = t.id and ended_at is null and party_label is not null;
        loop
          v_new_code := lpad(floor(random() * 10000)::int::text, 4, '0');
          exit when v_new_code <> t.party_code and not exists (
            select 1 from public.visits where table_id = t.id and ended_at is null and code = v_new_code
          );
        end loop;
        insert into public.visits (branch_id, table_id, party_label, device_hash, code)
        values (br.id, t.id, v_label, v_device_hash, v_new_code) returning * into v;
      end if;
    elsif t.shared then
      v := public.gebeta_sv_visit_ensure(t);
      update public.visits set party_label = 'Seat 1', code = t.party_code where id = v.id returning * into v;
    elsif v_had_visits then
      return '{"needCode":true}'::jsonb;
    else
      v := public.gebeta_sv_visit_ensure(t);
      update public.visits set code = t.party_code where id = v.id returning * into v;
    end if;
  end if;

  if auth.uid() is not null then
    insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', v.code, 'partyLabel', v.party_label);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- Let a waiter send a staff-entered order to a specific active guest seat.
-- The visit scope is transaction-local and the existing ticket trigger binds the
-- new ticket to that party, so kitchen cards and bills retain the correct seat.
create or replace function public.gebeta_order_send(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  v_key text := public.gebeta_sv_str(p -> 'table', 40);
  v_party text := public.gebeta_sv_str(p -> 'party', 80);
  t public.tables;
  v_party_visit public.visits;
  v_result jsonb;
begin
  if v_key is not null then
    select * into t from public.tables where branch_id = br.id and active and key = v_key;
    if t.id is null then
      select * into t from public.tables where branch_id = br.id and active and lower(name) = lower(v_key);
    end if;
  end if;
  if t.id is null then
    perform public.gebeta_error('Unknown table.', 'not_found');
  end if;
  if v_party is not null then
    select * into v_party_visit from public.visits v
    where v.table_id = t.id and v.ended_at is null
      and coalesce(v.party_label, 'Main party') = v_party
    order by v.started_at, v.id limit 1;
    if v_party_visit.id is null then
      perform public.gebeta_error('That guest seat is no longer active. Refresh the table and choose again.', 'not_found');
    end if;
    perform set_config('gebeta.visit_id', v_party_visit.id::text, true);
  end if;
  v_result := public.gebeta_sv_place(br, 'dinein', t, p -> 'lines', null, null, false, public.gebeta_sv_str(p -> 'key', 80), s.id);
  if v_result ? 'missing' then
    return public.gebeta_sv_answer(br.id, true) || jsonb_build_object('missing', v_result -> 'missing');
  end if;
  return public.gebeta_sv_answer(br.id, true) || jsonb_build_object('ticket', (select number from public.tickets where id = (v_result ->> 'ticket')::bigint));
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_table_shared(jsonb) from public;
grant execute on function public.gebeta_table_shared(jsonb) to authenticated;
grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;
revoke all on function public.gebeta_order_send(jsonb) from public;
grant execute on function public.gebeta_order_send(jsonb) to authenticated;
