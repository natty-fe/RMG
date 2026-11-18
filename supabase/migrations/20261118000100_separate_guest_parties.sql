-- Separate guest parties share a physical table but have private orders and bills.
-- The primary visit remains the code-join visit; separate scans get numbered seat visits.

alter table public.visits
  add column if not exists party_label text,
  add column if not exists device_hash text;

drop index if exists public.visits_one_open;
create index if not exists visits_open_table on public.visits (table_id, started_at) where ended_at is null;
create unique index if not exists visits_active_device on public.visits (table_id, device_hash)
  where ended_at is null and device_hash is not null;
create index if not exists visits_active_party on public.visits (table_id, party_label) where ended_at is null;

-- Keep bills and kitchen tickets created before this migration attached to the existing visit.
update public.bills b set visit_id = v.id
from public.visits v
where b.table_id = v.table_id and b.visit_id is null and v.ended_at is null and b.opened_at >= v.started_at;
update public.tickets t set visit_id = v.id
from public.visits v
where t.table_id = v.table_id and t.visit_id is null and v.ended_at is null and t.created_at >= v.started_at;
update public.requests r set visit_id = v.id
from public.visits v
where r.table_id = v.table_id and r.visit_id is null and v.ended_at is null and r.created_at >= v.started_at;

-- Keep the family/code visit as the primary visit for old routes and staff displays.
create or replace function public.gebeta_sv_visit_of(p_table bigint) returns public.visits
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v public.visits;
  v_scope bigint := nullif(current_setting('gebeta.visit_id', true), '')::bigint;
begin
  -- Guest RPCs bind their validated visit for the transaction. Staff and table-level
  -- operations have no bound visit and continue to use the primary party.
  if v_scope is not null then
    select * into v from public.visits where id = v_scope and table_id = p_table and ended_at is null;
  end if;
  if v.id is null then
    select * into v from public.visits
    where table_id = p_table and ended_at is null
    order by (party_label is not null), started_at, id
    limit 1;
  end if;
  return v;
end;
$$;

create or replace function public.gebeta_sv_visit_ok(p_table bigint, p_visit text) returns boolean
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  v public.visits;
begin
  select * into v from public.visits
  where table_id = p_table and ended_at is null and public.gebeta_sv_same(token, p_visit)
  limit 1;
  if v.id is null then
    perform set_config('gebeta.visit_id', '', true);
    return false;
  end if;
  perform set_config('gebeta.visit_id', v.id::text, true);
  return true;
end;
$$;

-- Start or recover the table's primary, shareable visit. It does not create a seat visit.
create or replace function public.gebeta_sv_visit_ensure(p_table public.tables) returns public.visits
language plpgsql set search_path = public, pg_temp as $$
declare
  v public.visits;
begin
  select * into v from public.visits
  where table_id = p_table.id and ended_at is null and party_label is null
  order by started_at, id limit 1;
  if v.id is not null and v.started_at < now() - interval '6 hours'
     and not exists (select 1 from public.bills where visit_id = v.id and status = 'open')
     and not exists (select 1 from public.tickets where visit_id = v.id and status in ('pending','accepted','preparing','ready')) then
    update public.visits set ended_at = now() where id = v.id;
    v := null;
  end if;
  if v.id is null then
    insert into public.visits (branch_id, table_id) values (p_table.branch_id, p_table.id)
    returning * into v;
  end if;
  return v;
end;
$$;

-- Validate the supplied visit and bind its id to this transaction. Guest readers and bill helpers
-- use that transaction-local id so one party cannot read or pay another party's bill.
create or replace function public.gebeta_sv_guest_table(p_branch bigint, p_key text, p_visit text) returns public.tables
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  t public.tables := public.gebeta_sv_table_of(p_branch, p_key, false);
begin
  if not public.gebeta_sv_visit_ok(t.id, p_visit) then
    perform public.gebeta_error('Scan the QR code on your table again.', 'access_denied');
  end if;
  return t;
end;
$$;

-- Bills are opened and looked up within the guest's party when a guest RPC has validated a visit.
create or replace function public.gebeta_sv_open_bill(p_table bigint, p_lock boolean default false) returns public.bills
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
  v_scope bigint := coalesce(
    nullif(current_setting('gebeta.visit_id', true), '')::bigint,
    (select v.id from public.visits v where v.table_id = p_table and v.ended_at is null and v.party_label is null order by v.id limit 1)
  );
begin
  if v_scope is not null then
    if p_lock then
      select * into b from public.bills where table_id = p_table and visit_id = v_scope and status = 'open' order by id limit 1 for update;
    else
      select * into b from public.bills where table_id = p_table and visit_id = v_scope and status = 'open' order by id limit 1;
    end if;
  elsif p_lock then
    select * into b from public.bills where table_id = p_table and status = 'open' order by id limit 1 for update;
  else
    select * into b from public.bills where table_id = p_table and status = 'open' order by id limit 1;
  end if;
  return b;
end;
$$;

-- New dine-in bills inherit the validated guest visit. Staff requests have no visit scope and keep
-- the existing table-level behavior.
create or replace function public.gebeta_sv_new_bill(p_branch bigint, p_table public.tables, p_kind text) returns public.bills
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
  v_scope bigint := coalesce(
    nullif(current_setting('gebeta.visit_id', true), '')::bigint,
    (select v.id from public.visits v where v.table_id = p_table.id and v.ended_at is null and v.party_label is null order by v.id limit 1)
  );
begin
  insert into public.bills (branch_id, number, type, table_id, visit_id, waiter_id)
  values (p_branch, public.gebeta_next_number(p_branch, 'B'), p_kind, p_table.id, v_scope, p_table.waiter_id)
  returning * into b;
  return b;
end;
$$;

-- The internal order placement routine writes a ticket visit after inserting it. Preserve the
-- validated party visit on both insert and update while a guest RPC is running.
create or replace function public.gebeta_party_ticket_visit() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_scope bigint := nullif(current_setting('gebeta.visit_id', true), '')::bigint;
begin
  if v_scope is not null and new.table_id is not null
     and exists (select 1 from public.visits v where v.id = v_scope and v.table_id = new.table_id and v.ended_at is null) then
    new.visit_id := v_scope;
  end if;
  return new;
end;
$$;
drop trigger if exists gebeta_party_ticket_visit on public.tickets;
create trigger gebeta_party_ticket_visit before insert or update of visit_id on public.tickets
for each row execute function public.gebeta_party_ticket_visit();

-- Guests receive only tickets, bills and waiter requests for their party. Ticket-token history
-- remains available for takeaway and previously submitted orders.
create or replace function public.gebeta_sv_service_json(
  p_branch bigint, p_staff boolean, p_table bigint default null, p_tickets bigint[] default '{}'
) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when p_staff then jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, false) order by t.id) from public.tickets t
                           where t.branch_id = p_branch and (t.status in ('pending','accepted','preparing','ready') or t.created_at >= now() - interval '24 hours')), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, false) order by b.id) from public.bills b
                         where b.branch_id = p_branch and (b.status = 'open' or b.updated_at >= now() - interval '24 hours')), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where r.branch_id = p_branch and (not r.done or r.created_at >= now() - interval '24 hours')), '[]'::jsonb))
  else jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, true) order by t.id) from public.tickets t
                           where t.branch_id = p_branch and (t.id = any(coalesce(p_tickets, '{}'))
                             or (p_table is not null and t.table_id = p_table and t.visit_id = nullif(current_setting('gebeta.visit_id', true), '')::bigint
                                 and (t.status in ('pending','accepted','preparing','ready') or t.created_at >= now() - interval '24 hours')))), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, true) order by b.id) from public.bills b
                         where p_table is not null and b.branch_id = p_branch and b.table_id = p_table
                           and b.visit_id = nullif(current_setting('gebeta.visit_id', true), '')::bigint and b.status in ('open', 'paid')), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where p_table is not null and r.branch_id = p_branch and r.table_id = p_table
                              and r.visit_id = nullif(current_setting('gebeta.visit_id', true), '')::bigint and not r.done), '[]'::jsonb))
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

  -- A saved seat token resumes the same private visit after navigation or a reload.
  if v_visit is not null then
    select * into v from public.visits where table_id = t.id and ended_at is null
      and public.gebeta_sv_same(token, v_visit) limit 1;
    if v.id is not null then
      return jsonb_build_object('visit', v.token, 'code', (select pv.code from public.visits pv where pv.table_id=t.id and pv.ended_at is null and pv.party_label is null order by pv.id limit 1), 'partyLabel', v.party_label);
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
    return jsonb_build_object('visit', v.token, 'code', (select pv.code from public.visits pv where pv.table_id=t.id and pv.ended_at is null and pv.party_label is null order by pv.id limit 1), 'partyLabel', v.party_label);
  end if;

  -- The first guest belongs to the primary party. Later guests must enter its share code.
  if public.gebeta_sv_same(v.token, v_visit) then
    return jsonb_build_object('visit', v.token, 'code', v.code);
  end if;
  if v_had_primary then
    if v_code is null then return '{"needCode":true}'::jsonb; end if;
    perform public.gebeta_hit('code:' || t.id || ':' || v_ip, 8, 600);
    perform public.gebeta_hit('code:' || t.id, 30, 600);
    if not public.gebeta_sv_same(v.code, v_code) then return '{"needCode":true,"wrong":true}'::jsonb; end if;
  end if;
  if auth.uid() is not null then
    insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', v.code);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;

-- Include seat identity in kitchen, waiter and cashier cards.
create or replace function public.gebeta_sv_ticket_json(t public.tickets, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', t.number, 'type', t.type,
      'table', case when tb.id is not null then 'T' || tb.name end,
      'tableId', tb.key,
      'partyLabel', (select v.party_label from public.visits v where v.id=t.visit_id),
      'restaurantId', case when t.taken_by is null then br.key end,
      'status', t.status, 'createdAt', public.gebeta_ms(t.created_at),
      'items', coalesce(t.items, '[]'::jsonb), 'used', coalesce(t.used_stock, t.used, '{}'::jsonb))
    || case when t.note is not null then jsonb_build_object('note', t.note) else '{}'::jsonb end
    || case when t.customer is not null and not p_guest then jsonb_build_object('customer', t.customer) else '{}'::jsonb end
    || case when not p_guest then jsonb_build_object('by', (select s.staff_id from public.staff s where s.id = t.taken_by)) else '{}'::jsonb end
  from public.branches br left join public.tables tb on tb.id=t.table_id where br.id=t.branch_id;
$$;

create or replace function public.gebeta_sv_bill_json(b public.bills, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', b.number, 'tableId', tb.key,
      'label', case when tb.id is not null then 'T' || tb.name || coalesce((select ' · ' || v.party_label from public.visits v where v.id=b.visit_id), '') else initcap(b.type) || ' ' || b.number end,
      'partyLabel', (select v.party_label from public.visits v where v.id=b.visit_id),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', l.key, 'name', l.label, 'price', public.gebeta_birr(l.total))
                          || case when l.comp_reason is not null then jsonb_build_object('comped', l.comp_reason) else '{}'::jsonb end
                          || case when l.kind <> 'item' then '{"fixed":true}'::jsonb else '{}'::jsonb end order by l.id)
                         from public.bill_lines l where l.bill_id=b.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(public.gebeta_sv_payment_json(pa,p_guest) order by pa.id) from public.payments pa where pa.bill_id=b.id), '[]'::jsonb),
      'closed', b.status <> 'open',
      'tax', (select jsonb_build_object('net',public.gebeta_birr(coalesce(sum(l.net) filter(where l.kind<>'service'),0)::bigint),
        'service',public.gebeta_birr(coalesce(sum(l.net) filter(where l.kind='service'),0)::bigint),
        'vat',public.gebeta_birr((coalesce(sum(l.total),0)-coalesce(sum(l.net),0))::bigint),
        'total',public.gebeta_birr(coalesce(sum(l.total),0)::bigint)) from public.bill_lines l where l.bill_id=b.id))
    || case when b.discount is not null then jsonb_build_object('discount',b.discount) else '{}'::jsonb end
    || case when b.merged is not null then jsonb_build_object('merged',b.merged) else '{}'::jsonb end
    || case when b.invoice_buyer is not null then jsonb_build_object('invoiceBuyer',b.invoice_buyer) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('receipt',r.doc) from (select public.gebeta_sv_bill_receipt(b.id) doc) r where r.doc is not null),'{}'::jsonb)
  from (select 1) one left join public.tables tb on tb.id=b.table_id;
$$;

-- Keep table-code lookup on the primary visit, not on a separately seated party.
create or replace function public.gebeta_floor_json(p_branch bigint, p_viewer bigint default null) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare s public.staff; v_staff boolean := false; v_manager boolean := false; v_data jsonb;
begin
  if p_viewer is not null then
    select * into s from public.staff where id=p_viewer and branch_id=p_branch and active;
    v_staff := s.id is not null; v_manager := v_staff and public.gebeta_has_role(s,array['manager']);
  end if;
  v_data := jsonb_build_object(
    'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.key,'name',a.name) order by a.sequence,a.id) from public.areas a where a.branch_id=p_branch and a.active),'[]'::jsonb),
    'tables',coalesce((select jsonb_agg(jsonb_build_object('id',t.key,'name',t.name,'area',a.key,'seats',t.seats,'shape',t.shape,'x',t.x,'y',t.y,'w',t.w,'h',t.h,
      'service',case when t.service='available' then null else t.service end,
      'occupied',exists(select 1 from public.visits v where v.table_id=t.id and v.ended_at is null))
      || case when v_staff then jsonb_build_object('code',(select v.code from public.visits v where v.table_id=t.id and v.ended_at is null and v.party_label is null order by v.id limit 1)) else '{}'::jsonb end
      || case when v_manager then jsonb_build_object('secret',t.qr_secret) else '{}'::jsonb end order by a.sequence,t.sequence,t.id)
      from public.tables t join public.areas a on a.id=t.area_id and a.active where t.branch_id=p_branch and t.active),'[]'::jsonb),
    'assignments',case when v_staff then coalesce((select jsonb_object_agg(x.staff_id,x.tables) from (select w.staff_id,jsonb_agg(t.key order by a.sequence,t.sequence,t.id) tables from public.tables t join public.areas a on a.id=t.area_id and a.active join public.staff w on w.id=t.waiter_id where t.branch_id=p_branch and t.active group by w.staff_id)x),'{}'::jsonb) else '{}'::jsonb end,
    'staff',case when v_staff then coalesce((select jsonb_agg(jsonb_build_object('id',m.staff_id,'name',m.name,'roles',public.gebeta_role_list(m.roles)) order by m.id) from public.staff m where m.branch_id=p_branch and m.active),'[]'::jsonb) end);
  if v_staff then
    v_data := v_data || jsonb_build_object('stations',coalesce((select jsonb_object_agg(x.staff_id,x.stations) from (select m.staff_id,jsonb_agg(st.key order by st.sequence,st.id) stations from public.station_members sm join public.staff m on m.id=sm.staff_id join public.stations st on st.id=sm.station_id where sm.branch_id=p_branch group by m.staff_id)x),'{}'::jsonb));
  end if;
  return v_data || jsonb_build_object('stamp',public.gebeta_sv_stamp(v_data));
end;
$$;
