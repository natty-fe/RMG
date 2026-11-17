-- Give each table a replacement party code as soon as staff finish cleaning it.
alter table public.tables
  add column if not exists party_code text not null default lpad((floor(random() * 10000))::int::text, 4, '0');
alter table public.tables drop constraint if exists tables_party_code_check;
alter table public.tables add constraint tables_party_code_check check (party_code ~ '^[0-9]{4}$');

create or replace function public.gebeta_rotate_cleaned_table_code() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_code text;
begin
  if old.service = 'cleaning' and new.service = 'available'
     and not exists (select 1 from public.visits v where v.table_id = new.id and v.ended_at is null) then
    v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
    while v_code = old.party_code loop
      v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
    end loop;
    new.party_code := v_code;
  end if;
  return new;
end;
$$;

drop trigger if exists gebeta_rotate_cleaned_table_code on public.tables;
create trigger gebeta_rotate_cleaned_table_code
before update of service on public.tables
for each row execute function public.gebeta_rotate_cleaned_table_code();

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
        'occupied', exists(select 1 from public.visits v where v.table_id = t.id and v.ended_at is null))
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

create or replace function public.gebeta_table_join(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches;
  t public.tables;
  v public.visits;
  v_code text := public.gebeta_sv_str(p -> 'code', 10);
  v_visit text := public.gebeta_sv_str(p -> 'visit', 100);
  v_old_visit_id bigint;
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  perform 1 from public.tables tb where tb.id = t.id for update;
  select tb.* into t from public.tables tb where tb.id = t.id;
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code is not valid. Ask your waiter.', 'access_denied');
  end if;
  v := public.gebeta_sv_visit_of(t.id);
  if v.id is not null and public.gebeta_sv_same(v.token, v_visit) then
    return jsonb_build_object('visit', v.token, 'code', t.party_code);
  end if;
  v_old_visit_id := v.id;
  v := public.gebeta_sv_visit_ensure(t);
  if v_old_visit_id is not null and v.id = v_old_visit_id then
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

grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;
