-- Explicit, auditable transfer of live staff work before a work session can end.
create table public.staff_work_handoffs (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  from_staff_id bigint not null references public.staff(id) on delete cascade,
  to_staff_id bigint not null references public.staff(id) on delete cascade,
  role text not null check (role in ('waiter','kitchen','barista')),
  table_ids bigint[] not null default '{}',
  ticket_ids bigint[] not null default '{}',
  state text not null default 'pending' check (state in ('pending','accepted','declined','manager_assigned')),
  manager_id bigint references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (from_staff_id <> to_staff_id)
);
create index staff_work_handoffs_recipient on public.staff_work_handoffs(to_staff_id, created_at desc) where state='pending';
create index staff_work_handoffs_sender on public.staff_work_handoffs(from_staff_id, created_at desc);
alter table public.staff_work_handoffs enable row level security;
revoke all on public.staff_work_handoffs from anon, authenticated;

create or replace function public.gebeta_work_session(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '8s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_action text := coalesce(p->>'action','current');
  v_role text := p->>'role';
  v_session public.staff_work_sessions;
  v_target_session public.staff_work_sessions;
  v_handoff public.staff_work_handoffs;
  v_target public.staff;
  v_allowed text[];
  v_tables jsonb := '[]'::jsonb;
  v_tickets jsonb := '[]'::jsonb;
  v_colleagues jsonb := '[]'::jsonb;
  v_incoming jsonb := '[]'::jsonb;
  v_manager_pending jsonb := '[]'::jsonb;
  v_till_open boolean := false;
  v_table_ids bigint[] := '{}';
  v_ticket_ids bigint[] := '{}';
  v_busy_count integer := 0;
begin
  v_allowed := array(select unnest(s.roles) intersect select unnest(array['waiter','kitchen','barista','cashier']::text[]));
  if cardinality(v_allowed) = 0 and not ('manager'=any(s.roles)) then raise exception 'This role cannot start a work shift.'; end if;
  if not (v_role = any(v_allowed)) then v_role := coalesce(v_allowed[1], case when 'manager'=any(s.roles) then 'manager' end); end if;
  select * into v_session from public.staff_work_sessions where staff_id=s.id and branch_id=s.branch_id and ended_at is null limit 1;

  if v_action = 'start' then
    if v_role='manager' then raise exception 'Managers do not start a work shift here.'; end if;
    if v_session.id is null then
      insert into public.staff_work_sessions(branch_id,staff_id,role) values(s.branch_id,s.id,v_role) returning * into v_session;
      insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,s.id,v_session.id,'shift_started');
    end if;
  elsif v_action = 'request_handoff' then
    if v_session.id is null then raise exception 'Start your shift before handing over work.'; end if;
    if v_session.role not in ('waiter','kitchen','barista') then raise exception 'This role has no transferable table or kitchen assignments.'; end if;
    select * into v_target from public.staff where id=(p->>'targetStaffId')::bigint and branch_id=s.branch_id and active;
    if v_target.id is null or not (v_session.role = any(v_target.roles)) or not (
      exists(select 1 from public.staff_work_sessions ws where ws.staff_id=v_target.id and ws.branch_id=s.branch_id and ws.role=v_session.role and ws.ended_at is null)
      or exists(select 1 from public.staff_schedules sc where sc.staff_id=v_target.id and sc.branch_id=s.branch_id and sc.role=v_session.role and sc.state='scheduled' and sc.starts_at<=now() and sc.ends_at>now())
    ) then raise exception 'Choose a colleague working now or scheduled to take over this role.'; end if;
    if v_session.role='waiter' then
      select coalesce(array_agg(tb.id), '{}') into v_table_ids from public.tables tb
       where tb.branch_id=s.branch_id and tb.waiter_id=s.id and tb.active
         and (exists(select 1 from public.bills b where b.table_id=tb.id and b.status='open')
           or exists(select 1 from public.tickets t where t.table_id=tb.id and t.status in ('pending','accepted','preparing','ready')));
      select coalesce(array_agg(tk.id), '{}') into v_ticket_ids from public.tickets tk
       where tk.branch_id=s.branch_id and tk.status in ('pending','accepted','preparing','ready')
         and (tk.taken_by=s.id or exists(select 1 from public.bills b where b.id=tk.bill_id and b.waiter_id=s.id));
    else
      select coalesce(array_agg(tk.id), '{}') into v_ticket_ids from public.tickets tk
       where tk.branch_id=s.branch_id and tk.status in ('accepted','preparing','ready') and tk.accepted_by=s.id;
    end if;
    if cardinality(v_table_ids)=0 and cardinality(v_ticket_ids)=0 then raise exception 'There is no active work to hand over.'; end if;
    if exists(select 1 from public.staff_work_handoffs h where h.branch_id=s.branch_id and h.from_staff_id=s.id and h.state='pending') then raise exception 'You already have a handoff awaiting a colleague.'; end if;
    insert into public.staff_work_handoffs(branch_id,from_staff_id,to_staff_id,role,table_ids,ticket_ids)
    values(s.branch_id,s.id,v_target.id,v_session.role,v_table_ids,v_ticket_ids) returning * into v_handoff;
    insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,s.id,v_session.id,'handoff_requested');
  elsif v_action in ('accept_handoff','decline_handoff','manager_assign_handoff') then
    select * into v_handoff from public.staff_work_handoffs where id=(p->>'handoffId')::bigint and branch_id=s.branch_id for update;
    if v_handoff.id is null or v_handoff.state <> 'pending' then raise exception 'This handoff is no longer waiting for a response.'; end if;
    if v_action='manager_assign_handoff' then
      if not ('manager'=any(s.roles)) then raise exception 'Only a manager can reassign work without colleague acceptance.'; end if;
      select * into v_target from public.staff where id=(p->>'targetStaffId')::bigint and branch_id=s.branch_id and active;
      if v_target.id is null or not (v_handoff.role=any(v_target.roles)) or not (
        exists(select 1 from public.staff_work_sessions ws where ws.staff_id=v_target.id and ws.branch_id=s.branch_id and ws.role=v_handoff.role and ws.ended_at is null)
        or exists(select 1 from public.staff_schedules sc where sc.staff_id=v_target.id and sc.branch_id=s.branch_id and sc.role=v_handoff.role and sc.state='scheduled' and sc.starts_at<=now() and sc.ends_at>now())
      ) then raise exception 'Choose a colleague working now or scheduled for the required role.'; end if;
      if not exists(select 1 from public.staff_work_sessions ws where ws.staff_id=v_target.id and ws.branch_id=s.branch_id and ws.ended_at is null) then
        insert into public.staff_work_sessions(branch_id,staff_id,role) values(s.branch_id,v_target.id,v_handoff.role) returning * into v_target_session;
        insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,v_target.id,v_target_session.id,'shift_started');
      end if;
      update public.staff_work_handoffs set to_staff_id=v_target.id, state='manager_assigned', manager_id=s.id, resolved_at=now() where id=v_handoff.id;
    else
      if v_handoff.to_staff_id<>s.id then raise exception 'This handoff is assigned to another colleague.'; end if;
      if v_action='decline_handoff' then
        update public.staff_work_handoffs set state='declined',resolved_at=now() where id=v_handoff.id;
      else
        if not (v_handoff.role=any(s.roles)) then raise exception 'You do not have the role required for this handoff.'; end if;
        if v_session.id is null then
          if not exists(select 1 from public.staff_schedules sc where sc.staff_id=s.id and sc.branch_id=s.branch_id and sc.role=v_handoff.role and sc.state='scheduled' and sc.starts_at<=now() and sc.ends_at>now()) then
            raise exception 'Start your scheduled shift before accepting this handoff.';
          end if;
          insert into public.staff_work_sessions(branch_id,staff_id,role) values(s.branch_id,s.id,v_handoff.role) returning * into v_session;
          insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,s.id,v_session.id,'shift_started');
        elsif v_session.role<>v_handoff.role then
          raise exception 'Start a shift in the required role before accepting this handoff.';
        end if;
        update public.staff_work_handoffs set state='accepted',resolved_at=now() where id=v_handoff.id;
      end if;
    end if;
    if v_action='accept_handoff' or v_action='manager_assign_handoff' then
      if v_handoff.role='waiter' then
        update public.tables set waiter_id=case when id=any(v_handoff.table_ids) then (case when v_action='manager_assign_handoff' then v_target.id else s.id end) else waiter_id end
         where branch_id=s.branch_id and id=any(v_handoff.table_ids) and waiter_id=v_handoff.from_staff_id;
        update public.bills set waiter_id=case when table_id=any(v_handoff.table_ids) then (case when v_action='manager_assign_handoff' then v_target.id else s.id end) else waiter_id end
         where branch_id=s.branch_id and status='open' and (table_id=any(v_handoff.table_ids) or id in (select bill_id from public.tickets where id=any(v_handoff.ticket_ids))) and waiter_id=v_handoff.from_staff_id;
        update public.tickets set taken_by=case when v_action='manager_assign_handoff' then v_target.id else s.id end
         where branch_id=s.branch_id and id=any(v_handoff.ticket_ids) and taken_by=v_handoff.from_staff_id;
      else
        update public.tickets set accepted_by=case when v_action='manager_assign_handoff' then v_target.id else s.id end
         where branch_id=s.branch_id and id=any(v_handoff.ticket_ids) and accepted_by=v_handoff.from_staff_id;
      end if;
      insert into public.staff_work_events(branch_id,staff_id,ticket_id,action)
      select s.branch_id,case when v_action='manager_assign_handoff' then v_target.id else s.id end,tk,'work_handed_over'
        from unnest(v_handoff.ticket_ids) tk;
    end if;
  elsif v_action = 'end' then
    if v_role='manager' then raise exception 'Managers do not end a work shift here.'; end if;
    if coalesce((p->>'acknowledged')::boolean,false) is not true then raise exception 'Review the handover and confirm before ending your work shift.'; end if;
    if v_session.id is not null then
      if v_session.role='waiter' then
        select count(*) into v_busy_count from public.tables tb where tb.branch_id=s.branch_id and tb.waiter_id=s.id and tb.active
          and (exists(select 1 from public.bills b where b.table_id=tb.id and b.status='open') or exists(select 1 from public.tickets t where t.table_id=tb.id and t.status in ('pending','accepted','preparing','ready')));
        select v_busy_count + count(*) into v_busy_count from public.staff_work_handoffs where branch_id=s.branch_id and from_staff_id=s.id and state='pending';
      elsif v_session.role in ('kitchen','barista') then
        select count(*) into v_busy_count from public.tickets where branch_id=s.branch_id and accepted_by=s.id and status in ('accepted','preparing','ready');
        select v_busy_count + count(*) into v_busy_count from public.staff_work_handoffs where branch_id=s.branch_id and from_staff_id=s.id and state='pending';
      end if;
      if v_busy_count>0 then raise exception 'Transfer your active tables or kitchen tickets and wait for acceptance before ending your shift.'; end if;
      update public.staff_work_sessions set ended_at=now() where id=v_session.id returning * into v_session;
      insert into public.staff_work_events(branch_id,staff_id,work_session_id,action) values(s.branch_id,s.id,v_session.id,'shift_ended');
    end if;
  elsif v_action <> 'current' then
    raise exception 'Unknown work shift action.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',st.id,'name',st.name,'roles',st.roles,
    'scheduled',exists(select 1 from public.staff_schedules sc where sc.staff_id=st.id and sc.branch_id=s.branch_id and sc.role=coalesce(v_session.role,v_role) and sc.state='scheduled' and sc.starts_at<=now() and sc.ends_at>now()),
    'scheduledReplacement',exists(select 1 from public.staff_schedules sc where sc.staff_id=st.id and sc.branch_id=s.branch_id and sc.replaces_staff_id=s.id and sc.role=coalesce(v_session.role,v_role) and sc.state='scheduled' and sc.starts_at<=now() and sc.ends_at>now())) order by name),'[]'::jsonb) into v_colleagues
    from public.staff st where branch_id=s.branch_id and active and id<>s.id
      and ('manager'=any(s.roles) or coalesce(v_session.role,v_role)=any(roles))
      and (exists(select 1 from public.staff_work_sessions ws where ws.staff_id=st.id and ws.branch_id=s.branch_id and ws.ended_at is null and (('manager'=any(s.roles) and ws.role=any(st.roles)) or ws.role=coalesce(v_session.role,v_role)))
        or exists(select 1 from public.staff_schedules sc where sc.staff_id=st.id and sc.branch_id=s.branch_id and (('manager'=any(s.roles) and sc.role=any(st.roles)) or sc.role=coalesce(v_session.role,v_role)) and sc.state='scheduled' and sc.starts_at<=now() and sc.ends_at>now()));
  select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'role',h.role,'fromStaffId',h.from_staff_id,
    'fromName',(select name from public.staff where id=h.from_staff_id),'tables',
    coalesce((select jsonb_agg(jsonb_build_object('id',tb.id,'name','Table '||tb.name)) from public.tables tb where tb.id=any(h.table_ids)),'[]'::jsonb),
    'tickets',coalesce((select jsonb_agg(jsonb_build_object('id',tk.number,'table',case when tb.id is null then null else 'Table '||tb.name end,'status',tk.status)) from public.tickets tk left join public.tables tb on tb.id=tk.table_id where tk.id=any(h.ticket_ids)),'[]'::jsonb)) order by h.created_at desc),'[]'::jsonb)
    into v_incoming from public.staff_work_handoffs h where h.branch_id=s.branch_id and h.to_staff_id=s.id and h.state='pending';
  if 'manager'=any(s.roles) then
    select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'role',h.role,'fromName',src.name,'fromStaffId',h.from_staff_id,
      'tables',coalesce((select jsonb_agg(jsonb_build_object('id',tb.id,'name','Table '||tb.name)) from public.tables tb where tb.id=any(h.table_ids)),'[]'::jsonb),
      'tickets',coalesce((select jsonb_agg(jsonb_build_object('id',tk.number,'table',case when tb.id is null then null else 'Table '||tb.name end,'status',tk.status)) from public.tickets tk left join public.tables tb on tb.id=tk.table_id where tk.id=any(h.ticket_ids)),'[]'::jsonb)) order by h.created_at),'[]'::jsonb)
      into v_manager_pending from public.staff_work_handoffs h join public.staff src on src.id=h.from_staff_id where h.branch_id=s.branch_id and h.state='pending';
  end if;

  if coalesce(v_session.role,v_role)='waiter' then
    select coalesce(jsonb_agg(jsonb_build_object('id',tb.id,'name','Table '||tb.name,'status','assigned') order by tb.name),'[]'::jsonb)
      into v_tables from public.tables tb where tb.branch_id=s.branch_id and tb.waiter_id=s.id and tb.active
        and (exists(select 1 from public.bills b where b.table_id=tb.id and b.status='open') or exists(select 1 from public.tickets t0 where t0.table_id=tb.id and t0.status in ('pending','accepted','preparing','ready')));
    select coalesce(jsonb_agg(jsonb_build_object('id',tk.number,'ticketId',tk.id,'table',case when tb.id is null then null else 'Table '||tb.name end,'status',tk.status) order by tk.created_at desc),'[]'::jsonb)
      into v_tickets from public.tickets tk left join public.tables tb on tb.id=tk.table_id where tk.branch_id=s.branch_id and tk.status in ('pending','accepted','preparing','ready') and (tk.taken_by=s.id or exists(select 1 from public.bills b where b.id=tk.bill_id and b.waiter_id=s.id));
  elsif coalesce(v_session.role,v_role) in ('kitchen','barista') then
    select coalesce(jsonb_agg(jsonb_build_object('id',tk.number,'ticketId',tk.id,'table',case when tb.id is null then null else 'Table '||tb.name end,'status',tk.status) order by tk.created_at desc),'[]'::jsonb)
      into v_tickets from public.tickets tk left join public.tables tb on tb.id=tk.table_id where tk.branch_id=s.branch_id and tk.status in ('accepted','preparing','ready') and tk.accepted_by=s.id;
  end if;
  if coalesce(v_session.role,v_role)='cashier' then select exists(select 1 from public.shifts where branch_id=s.branch_id and state='open') into v_till_open; end if;
  return jsonb_build_object(
    'session',case when v_session.id is not null and v_action<>'end' then jsonb_build_object('id',v_session.id,'role',v_session.role,'startedAt',public.gebeta_ms(v_session.started_at),'endedAt',public.gebeta_ms(v_session.ended_at)) else null end,
    'ended',case when v_action='end' and v_session.id is not null then jsonb_build_object('id',v_session.id,'role',v_session.role,'startedAt',public.gebeta_ms(v_session.started_at),'endedAt',public.gebeta_ms(v_session.ended_at)) else null end,
    'handover',jsonb_build_object('tables',v_tables,'tickets',v_tickets,'tillOpen',v_till_open,'colleagues',v_colleagues,'incoming',v_incoming,'managerPending',v_manager_pending),
    'handoff',case when v_handoff.id is null then null else jsonb_build_object('id',v_handoff.id,'state',v_handoff.state) end
  );
end;
$$;
revoke all on function public.gebeta_work_session(jsonb) from public;
grant execute on function public.gebeta_work_session(jsonb) to anon, authenticated;
