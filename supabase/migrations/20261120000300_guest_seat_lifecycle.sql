-- A newly created private guest seat alerts the floor, and waiters can close seats
-- independently after that seat's food is served and its own bill is settled.

alter table public.requests drop constraint if exists requests_kind_check;
alter table public.requests add constraint requests_kind_check check (kind in ('call', 'paid', 'move', 'seat'));

create or replace function public.gebeta_allocate_guest_seat()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number integer;
begin
  if new.party_label is null then
    return new;
  end if;
  update public.tables set shared = true, updated_at = now() where id = new.table_id;
  select coalesce(max((substring(party_label from '^Seat ([0-9]+)$'))::integer), 0) + 1
    into v_number from public.visits where table_id = new.table_id;
  new.party_label := 'Seat ' || v_number::text;
  return new;
end;
$$;

drop trigger if exists visits_allocate_guest_seat on public.visits;
create trigger visits_allocate_guest_seat
before insert on public.visits
for each row execute function public.gebeta_allocate_guest_seat();

create or replace function public.gebeta_notify_guest_seat()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.party_label is not null and tg_op = 'INSERT' then
    update public.tables set shared = true, updated_at = now() where id = new.table_id;
    insert into public.requests (branch_id, table_id, visit_id, kind)
    values (new.branch_id, new.table_id, new.id, 'seat');
  elsif new.party_label is not null and tg_op = 'UPDATE' and old.party_label is distinct from new.party_label then
    update public.tables set shared = true, updated_at = now() where id = new.table_id;
    insert into public.requests (branch_id, table_id, visit_id, kind)
    values (new.branch_id, new.table_id, new.id, 'seat');
  end if;
  return new;
end;
$$;

drop trigger if exists visits_notify_guest_seat on public.visits;
create trigger visits_notify_guest_seat
after insert or update of party_label on public.visits
for each row execute function public.gebeta_notify_guest_seat();

-- Settle only the request made by this bill's visit; another seat's alert stays open.
create or replace function public.gebeta_sv_settle_calls(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill;
  if b.table_id is not null and public.gebeta_sv_bill_paid(b.id) >= public.gebeta_sv_bill_due(b.id) then
    update public.requests set done = true, resolved_at = now()
    where table_id = b.table_id and visit_id is not distinct from b.visit_id and not done;
  end if;
end;
$$;

create or replace function public.gebeta_table_party_clear(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter']);
  br public.branches := public.gebeta_sv_branch_of(s);
  t public.tables;
  v public.visits;
  v_label text := public.gebeta_sv_str(p -> 'party', 80);
  b public.bills;
begin
  if v_label is null then
    perform public.gebeta_error('Choose the guest seat to free.', 'access_denied');
  end if;
  if public.gebeta_has_role(s, array['manager', 'owner']) then
    perform public.gebeta_error('Only a waiter can free a guest seat.', 'access_denied');
  end if;

  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), true);
  perform 1 from public.tables where id = t.id for update;
  select * into v from public.visits
  where table_id = t.id and coalesce(party_label, 'Main party') = v_label and ended_at is null
  for update;
  if v.id is null then
    perform public.gebeta_error('That seat is no longer active. Refresh the table.', 'not_found');
  end if;
  if exists (
    select 1 from public.tickets
    where table_id = t.id and visit_id = v.id and status in ('pending', 'accepted', 'preparing', 'ready')
  ) then
    perform public.gebeta_error('Wait until this seat’s food has been served before freeing it.', 'access_denied');
  end if;

  for b in select * from public.bills where visit_id = v.id and status = 'open' for update loop
    if public.gebeta_sv_bill_paid(b.id) < public.gebeta_sv_bill_due(b.id) then
      perform public.gebeta_error('Settle this seat’s bill before freeing it.', 'access_denied');
    end if;
    if exists (select 1 from public.payments where bill_id = b.id and status = 'initiated') then
      perform public.gebeta_error('Confirm or void this seat’s pending phone payment first.', 'access_denied');
    end if;
    perform public.gebeta_sv_close_bill(b.id);
    perform public.gebeta_sv_settle_calls(b.id);
  end loop;

  update public.visits set ended_at = now() where id = v.id;
  update public.requests set done = true, resolved_by = s.id, resolved_at = now()
  where visit_id = v.id and not done;
  if not exists (select 1 from public.visits where table_id = t.id and ended_at is null) then
    update public.tables set shared = false,
      service = case when service = 'available' then 'cleaning' else service end,
      updated_at = now()
    where id = t.id;
  end if;
  perform public.gebeta_audit('table.seat.clear', t.key || ' · ' || v_label, br.id,
    jsonb_build_object('visit', v.token, 'staff', s.id));
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_allocate_guest_seat() from public, anon, authenticated;
revoke all on function public.gebeta_notify_guest_seat() from public, anon, authenticated;
revoke all on function public.gebeta_table_party_clear(jsonb) from public, anon;
grant execute on function public.gebeta_table_party_clear(jsonb) to authenticated;
