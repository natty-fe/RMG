-- Manager-owned, one-off shift plans. Work sessions remain the actual clock-in record.
create table public.staff_schedules (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  staff_id bigint not null references public.staff(id) on delete cascade,
  replaces_staff_id bigint references public.staff(id) on delete set null,
  role text not null check (role in ('waiter','kitchen','barista','cashier')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  state text not null default 'scheduled' check (state in ('scheduled','cancelled','completed')),
  created_by bigint not null references public.staff(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (replaces_staff_id is null or replaces_staff_id <> staff_id)
);
create index staff_schedules_branch_start on public.staff_schedules(branch_id, starts_at) where state='scheduled';
create index staff_schedules_staff_start on public.staff_schedules(staff_id, starts_at) where state='scheduled';
alter table public.staff_schedules enable row level security;
revoke all on public.staff_schedules from anon, authenticated;

create or replace function public.gebeta_staff_schedule(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp set statement_timeout='8s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_action text := coalesce(p->>'action','list');
  v_staff public.staff;
  v_replacement public.staff;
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
    select * into v_staff from public.staff where id=(p->>'staffId')::bigint and branch_id=s.branch_id and active and v_role=any(roles);
    if v_staff.id is null then raise exception 'Choose an active staff member with that role.'; end if;
    if nullif(p->>'replacesStaffId','') is not null then
      select * into v_replacement from public.staff where id=(p->>'replacesStaffId')::bigint and branch_id=s.branch_id and active and v_role=any(roles);
      if v_replacement.id is null then raise exception 'The staff member being replaced must be active and have the same role.'; end if;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(s.branch_id::text||':'||v_staff.id::text,0));
    if exists(select 1 from public.staff_schedules x where x.branch_id=s.branch_id and x.staff_id=v_staff.id and x.state='scheduled' and tstzrange(x.starts_at,x.ends_at,'[)') && tstzrange(v_start,v_end,'[)')) then
      raise exception 'This staff member already has a scheduled shift during that time.';
    end if;
    insert into public.staff_schedules(branch_id,staff_id,replaces_staff_id,role,starts_at,ends_at,created_by)
    values(s.branch_id,v_staff.id,v_replacement.id,v_role,v_start,v_end,s.id) returning * into v_schedule;
  elsif v_action='cancel' then
    update public.staff_schedules set state='cancelled' where id=(p->>'id')::bigint and branch_id=s.branch_id and state='scheduled' returning * into v_schedule;
    if v_schedule.id is null then raise exception 'That scheduled shift is no longer active.'; end if;
  elsif v_action<>'list' then
    raise exception 'Unknown schedule action.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,'staffId',x.staff_id,'staffName',st.name,'staffPhoto',st.photo,
    'replacesStaffId',x.replaces_staff_id,'replacesName',rep.name,'role',x.role,
    'startsAt',public.gebeta_ms(x.starts_at),'endsAt',public.gebeta_ms(x.ends_at),
    'state',x.state,'createdAt',public.gebeta_ms(x.created_at)
  ) order by x.starts_at),'[]'::jsonb) into v_rows
  from public.staff_schedules x join public.staff st on st.id=x.staff_id
  left join public.staff rep on rep.id=x.replaces_staff_id
  where x.branch_id=s.branch_id and x.starts_at >= now()-interval '1 day' and x.starts_at < now()+interval '31 days';
  return jsonb_build_object('schedules',v_rows,'saved',case when v_schedule.id is null then null else v_schedule.id end);
end;
$$;
revoke all on function public.gebeta_staff_schedule(jsonb) from public;
grant execute on function public.gebeta_staff_schedule(jsonb) to authenticated;
