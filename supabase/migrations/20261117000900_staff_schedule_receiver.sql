-- An optional person can be recorded as receiving the shift at its end.
alter table public.staff_schedules
  add column if not exists receiver_staff_id bigint references public.staff(id) on delete set null;

create or replace function public.gebeta_staff_schedule(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp set statement_timeout='8s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_action text := coalesce(p->>'action','list');
  v_staff public.staff;
  v_replacement public.staff;
  v_receiver public.staff;
  v_schedule public.staff_schedules;
  v_start timestamptz;
  v_end timestamptz;
  v_role text := p->>'role';
  v_rows jsonb;
begin
  perform public.gebeta_need(s,array['manager']);
  if v_action='create' then
    begin
      v_start := (p->>'startsAt')::timestamptz;
      v_end := (p->>'endsAt')::timestamptz;
    exception when others then
      raise exception 'Enter a valid shift start and end time.';
    end;
    if v_role not in ('waiter','kitchen','barista','cashier') or v_end<=v_start or v_end-v_start>interval '18 hours' then
      raise exception 'Choose a valid staff role and a shift no longer than 18 hours.';
    end if;
    select * into v_staff from public.staff
    where (staff_id=p->>'staffId' or id::text=p->>'staffId')
      and branch_id=s.branch_id and active and v_role=any(roles);
    if v_staff.id is null then raise exception 'Choose an active staff member with that role.'; end if;
    if nullif(p->>'replacesStaffId','') is not null then
      select * into v_replacement from public.staff
      where (staff_id=p->>'replacesStaffId' or id::text=p->>'replacesStaffId')
        and branch_id=s.branch_id and active and v_role=any(roles);
      if v_replacement.id is null then raise exception 'The staff member being replaced must be active and have the same role.'; end if;
    end if;
    if nullif(p->>'receiverStaffId','') is not null then
      select * into v_receiver from public.staff
      where (staff_id=p->>'receiverStaffId' or id::text=p->>'receiverStaffId')
        and branch_id=s.branch_id and active and v_role=any(roles) and id<>v_staff.id;
      if v_receiver.id is null then raise exception 'Choose an active shift receiver with the same role.'; end if;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(s.branch_id::text||':'||v_staff.id::text,0));
    if exists(select 1 from public.staff_schedules x where x.branch_id=s.branch_id and x.staff_id=v_staff.id and x.state='scheduled' and tstzrange(x.starts_at,x.ends_at,'[)') && tstzrange(v_start,v_end,'[)')) then
      raise exception 'This staff member already has a scheduled shift during that time.';
    end if;
    insert into public.staff_schedules(branch_id,staff_id,replaces_staff_id,receiver_staff_id,role,starts_at,ends_at,created_by)
    values(s.branch_id,v_staff.id,v_replacement.id,v_receiver.id,v_role,v_start,v_end,s.id) returning * into v_schedule;
  elsif v_action='cancel' then
    update public.staff_schedules set state='cancelled' where id=(p->>'id')::bigint and branch_id=s.branch_id and state='scheduled' returning * into v_schedule;
    if v_schedule.id is null then raise exception 'That scheduled shift is no longer active.'; end if;
  elsif v_action<>'list' then
    raise exception 'Unknown schedule action.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,'staffId',st.staff_id,'staffName',st.name,'staffPhoto',st.photo,
    'replacesStaffId',rep.staff_id,'replacesName',rep.name,
    'receiverStaffId',recv.staff_id,'receiverName',recv.name,'role',x.role,
    'startsAt',public.gebeta_ms(x.starts_at),'endsAt',public.gebeta_ms(x.ends_at),
    'state',x.state,'createdAt',public.gebeta_ms(x.created_at)
  ) order by x.starts_at),'[]'::jsonb) into v_rows
  from public.staff_schedules x join public.staff st on st.id=x.staff_id
  left join public.staff rep on rep.id=x.replaces_staff_id
  left join public.staff recv on recv.id=x.receiver_staff_id
  where x.branch_id=s.branch_id and x.starts_at >= now()-interval '1 day' and x.starts_at < now()+interval '31 days';
  return jsonb_build_object('schedules',v_rows,'saved',case when v_schedule.id is null then null else v_schedule.id end);
end;
$$;
revoke all on function public.gebeta_staff_schedule(jsonb) from public;
grant execute on function public.gebeta_staff_schedule(jsonb) to authenticated;
