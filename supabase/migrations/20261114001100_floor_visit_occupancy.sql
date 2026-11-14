-- A confirmed QR visit occupies the table even before the first order is placed.
-- Include that fact explicitly in the shared floor payload so every open staff
-- dashboard, floor plan and table list can render the same state on its next poll.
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
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.key, 'name', a.name) order by a.sequence, a.id)
                       from public.areas a where a.branch_id = p_branch and a.active), '[]'::jsonb),
    'tables', coalesce((select jsonb_agg(
                          jsonb_build_object(
                            'id', t.key, 'name', t.name, 'area', a.key, 'seats', t.seats, 'shape', t.shape,
                            'x', t.x, 'y', t.y, 'w', t.w, 'h', t.h,
                            'service', case when t.service = 'available' then null else t.service end,
                            'occupied', exists(select 1 from public.visits v where v.table_id = t.id and v.ended_at is null)
                          )
                          || case when v_staff then jsonb_build_object('code', (select v.code from public.visits v where v.table_id = t.id and v.ended_at is null limit 1)) else '{}'::jsonb end
                          || case when v_manager then jsonb_build_object('secret', t.qr_secret) else '{}'::jsonb end
                          order by a.sequence, t.sequence, t.id)
                        from public.tables t join public.areas a on a.id = t.area_id and a.active
                        where t.branch_id = p_branch and t.active), '[]'::jsonb),
    'assignments', case when v_staff then coalesce((
                       select jsonb_object_agg(x.staff_id, x.tables) from (
                         select w.staff_id, jsonb_agg(t.key order by a.sequence, t.sequence, t.id) as tables
                         from public.tables t join public.areas a on a.id = t.area_id and a.active
                         join public.staff w on w.id = t.waiter_id
                         where t.branch_id = p_branch and t.active
                         group by w.staff_id) x), '{}'::jsonb) else '{}'::jsonb end,
    'staff', case when v_staff then coalesce((
                 select jsonb_agg(jsonb_build_object('id', m.staff_id, 'name', m.name, 'roles', public.gebeta_role_list(m.roles)) order by m.id)
                 from public.staff m where m.branch_id = p_branch and m.active), '[]'::jsonb) end);
  if v_staff then
    v_data := v_data || jsonb_build_object('stations', coalesce((
      select jsonb_object_agg(x.staff_id, x.stations) from (
        select m.staff_id, jsonb_agg(st.key order by st.sequence, st.id) as stations
        from public.station_members sm join public.staff m on m.id = sm.staff_id join public.stations st on st.id = sm.station_id
        where sm.branch_id = p_branch
        group by m.staff_id) x), '{}'::jsonb));
  end if;
  return v_data || jsonb_build_object('stamp', public.gebeta_sv_stamp(v_data));
end;
$$;

revoke all on function public.gebeta_floor_json(bigint, bigint) from public, anon, authenticated;
