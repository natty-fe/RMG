-- Staff work sessions are separate from cashier POS/till sessions. They do not free tables,
-- close bills, or impose a fixed shift duration.
create table public.staff_work_sessions (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  staff_id bigint not null references public.staff(id) on delete cascade,
  role text not null check (role in ('waiter','kitchen','barista','cashier','manager')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index staff_work_sessions_one_active on public.staff_work_sessions(staff_id, branch_id) where ended_at is null;
create index staff_work_sessions_staff_started on public.staff_work_sessions(staff_id, started_at desc);

create table public.staff_work_events (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  ticket_id bigint references public.tickets(id) on delete cascade,
  staff_id bigint references public.staff(id) on delete set null,
  work_session_id bigint references public.staff_work_sessions(id) on delete set null,
  action text not null,
  happened_at timestamptz not null default now()
);
create index staff_work_events_staff_time on public.staff_work_events(staff_id, happened_at desc);
create index staff_work_events_ticket_time on public.staff_work_events(ticket_id, happened_at desc);
alter table public.staff_work_sessions enable row level security;
alter table public.staff_work_events enable row level security;
revoke all on public.staff_work_sessions, public.staff_work_events from anon, authenticated;

create or replace function public.gebeta_work_ticket_event() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_staff public.staff;
  v_session public.staff_work_sessions;
begin
  if tg_op = 'INSERT' then
    if new.taken_by is not null then
      select * into v_staff from public.staff where id = new.taken_by;
      select * into v_session from public.staff_work_sessions where staff_id = new.taken_by and branch_id = new.branch_id and ended_at is null limit 1;
      insert into public.staff_work_events(branch_id,ticket_id,staff_id,work_session_id,action)
      values(new.branch_id,new.id,new.taken_by,v_session.id,'order_received');
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    select * into v_staff from public.staff where user_id = auth.uid() and branch_id = new.branch_id and active limit 1;
    if v_staff.id is not null then
      select * into v_session from public.staff_work_sessions where staff_id = v_staff.id and branch_id = new.branch_id and ended_at is null limit 1;
      insert into public.staff_work_events(branch_id,ticket_id,staff_id,work_session_id,action)
      values(new.branch_id,new.id,v_staff.id,v_session.id,'ticket_' || new.status);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists tickets_work_events on public.tickets;
create trigger tickets_work_events after insert or update of status on public.tickets
for each row execute function public.gebeta_work_ticket_event();

create or replace function public.gebeta_work_session(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '8s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_action text := coalesce(p->>'action','current');
  v_role text := p->>'role';
  v_session public.staff_work_sessions;
  v_allowed text[];
  v_tables jsonb := '[]'::jsonb;
  v_tickets jsonb := '[]'::jsonb;
  v_till_open boolean := false;
begin
  v_allowed := array(select unnest(s.roles) intersect select unnest(array['waiter','kitchen','barista','cashier','manager']::text[]));
  if cardinality(v_allowed) = 0 then raise exception 'This role cannot start a work shift.'; end if;
  if not (v_role = any(v_allowed)) then v_role := v_allowed[1]; end if;
  select * into v_session from public.staff_work_sessions where staff_id=s.id and branch_id=s.branch_id and ended_at is null limit 1;
  if v_action = 'start' then
    if v_session.id is null then
      insert into public.staff_work_sessions(branch_id,staff_id,role) values(s.branch_id,s.id,v_role) returning * into v_session;
      insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,s.id,v_session.id,'shift_started');
    end if;
  elsif v_action = 'end' then
    if coalesce((p->>'acknowledged')::boolean,false) is not true then raise exception 'Review the handover and confirm before ending your work shift.'; end if;
    if v_session.id is not null then
      update public.staff_work_sessions set ended_at=now() where id=v_session.id returning * into v_session;
      insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,s.id,v_session.id,'shift_ended');
    end if;
  elsif v_action <> 'current' then
    raise exception 'Unknown work shift action.';
  end if;

  if coalesce(v_session.role,v_role) = 'waiter' then
    select coalesce(jsonb_agg(jsonb_build_object('id',tb.id,'name','Table '||tb.name,'status','assigned') order by tb.name),'[]'::jsonb)
      into v_tables from public.tables tb where tb.branch_id=s.branch_id and tb.waiter_id=s.id and tb.active
        and (exists(select 1 from public.bills b where b.table_id=tb.id and b.status='open')
          or exists(select 1 from public.tickets t0 where t0.table_id=tb.id and t0.status in ('pending','accepted','preparing','ready')));
    select coalesce(jsonb_agg(jsonb_build_object('id',tk.number,'table',case when tb.id is null then null else 'Table '||tb.name end,'status',tk.status) order by tk.created_at desc),'[]'::jsonb)
      into v_tickets from public.tickets tk left join public.tables tb on tb.id=tk.table_id
      where tk.branch_id=s.branch_id and tk.status in ('pending','accepted','preparing','ready')
        and (tk.taken_by=s.id or exists(select 1 from public.bills b where b.id=tk.bill_id and b.waiter_id=s.id));
  elsif coalesce(v_session.role,v_role) in ('kitchen','barista') then
    select coalesce(jsonb_agg(jsonb_build_object('id',tk.number,'table',case when tb.id is null then null else 'Table '||tb.name end,'status',tk.status) order by tk.created_at desc),'[]'::jsonb)
      into v_tickets from public.tickets tk left join public.tables tb on tb.id=tk.table_id
      where tk.branch_id=s.branch_id and tk.status in ('pending','accepted','preparing','ready')
        and (tk.accepted_by=s.id or tk.status='pending');
  end if;
  if coalesce(v_session.role,v_role) = 'cashier' then
    select exists(select 1 from public.shifts where branch_id=s.branch_id and state='open') into v_till_open;
  end if;
  return jsonb_build_object(
    'session',case when v_session.id is not null and v_action <> 'end' then jsonb_build_object('id',v_session.id,'role',v_session.role,'startedAt',public.gebeta_ms(v_session.started_at),'endedAt',public.gebeta_ms(v_session.ended_at)) else null end,
    'ended',case when v_action='end' and v_session.id is not null then jsonb_build_object('id',v_session.id,'role',v_session.role,'startedAt',public.gebeta_ms(v_session.started_at),'endedAt',public.gebeta_ms(v_session.ended_at)) else null end,
    'handover',jsonb_build_object('tables',v_tables,'tickets',v_tickets,'tillOpen',v_till_open)
  );
end;
$$;
revoke all on function public.gebeta_work_session(jsonb) from public;
grant execute on function public.gebeta_work_session(jsonb) to anon, authenticated;
