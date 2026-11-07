-- A guest at a table sees who their waiter is.
--
-- Until now the floor told only staff who serves which table, so a guest who scanned a table's QR
-- code never saw their waiter. A guest whose visit to the table is valid now also gets that one
-- table's waiter: the table in `assignments` and the waiter (staff id and first name) in `staff`,
-- the shapes staff already get, so the app needs no change. Nothing about other tables or other
-- staff is sent to guests.
--
-- Same as part 2's gebeta_poll, except the guest's visit is checked before the floor is built.

create or replace function public.gebeta_poll(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff;
  v_staff boolean;
  br public.branches;
  t public.tables;
  w public.staff;
  v_stamps jsonb := case when jsonb_typeof(p -> 'stamps') = 'object' then p -> 'stamps' else '{}'::jsonb end;
  v_out jsonb;
  v_floor jsonb;
  v_service jsonb;
  v_catalogue jsonb;
  v_mine bigint[] := '{}';
  v_table text := public.gebeta_sv_str(p -> 'table', 40);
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
      if not public.gebeta_sv_visit_ok(t.id, public.gebeta_sv_str(p -> 'visit', 100)) then
        v_out := v_out || '{"visit": "ended"}'::jsonb;
        t := null;
      end if;
    end if;
  end if;

  v_floor := public.gebeta_floor_json(br.id, s.id);
  if not v_staff and t.id is not null and t.waiter_id is not null then
    select * into w from public.staff where id = t.waiter_id and branch_id = br.id and active;
    if w.id is not null then
      v_floor := v_floor - 'stamp' || jsonb_build_object(
        'assignments', jsonb_build_object(w.staff_id, jsonb_build_array(t.key)),
        'staff', jsonb_build_array(jsonb_build_object('id', w.staff_id, 'name', split_part(w.name, ' ', 1), 'roles', jsonb_build_array('waiter'))));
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
