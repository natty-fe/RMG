-- Keep rejected kitchen tickets recoverable without losing their bill lines or stock history.
alter table public.tickets
  add column if not exists rejected_from_status text,
  add column if not exists rejected_bill_lines jsonb,
  add column if not exists rejected_stock jsonb;

create or replace function public.gebeta_sv_ticket_json(t public.tickets, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', t.number, 'type', t.type,
      'table', case when tb.id is not null then 'T' || tb.name end,
      'tableId', tb.key,
      'restaurantId', case when t.taken_by is null then br.key end,
      'status', t.status, 'createdAt', public.gebeta_ms(t.created_at),
      'updatedAt', public.gebeta_ms(t.updated_at),
      'items', coalesce(t.items, '[]'::jsonb),
      'used', coalesce(t.used_stock, t.used, '{}'::jsonb))
    || case when t.note is not null then jsonb_build_object('note', t.note) else '{}'::jsonb end
    || case when t.customer is not null and not p_guest then jsonb_build_object('customer', t.customer) else '{}'::jsonb end
    || case when not p_guest then jsonb_build_object('by', (select s.staff_id from public.staff s where s.id = t.taken_by)) else '{}'::jsonb end
    || case when not p_guest and t.status = 'rejected' and t.rejected_from_status is not null
      then jsonb_build_object('rejectedFromStatus', t.rejected_from_status) else '{}'::jsonb end
  from public.branches br left join public.tables tb on tb.id = t.table_id where br.id = t.branch_id;
$$;

create or replace function public.gebeta_ticket_move(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager', 'kitchen', 'barista']);
  br public.branches := public.gebeta_sv_branch_of(s);
  v_status text := public.gebeta_sv_str(p -> 'status', 20);
  t public.tickets;
  b public.bills;
  v_kitchen boolean := public.gebeta_has_role(s, array['kitchen', 'barista']);
  v_manager boolean := public.gebeta_has_role(s, array['manager']);
  v_missing jsonb;
begin
  select * into t from public.tickets where branch_id = br.id and number = public.gebeta_sv_str(p -> 'ticket', 20) for update;
  if t.id is null then perform public.gebeta_error('Unknown ticket.', 'not_found'); end if;
  if t.status = v_status then return public.gebeta_sv_answer(br.id, true); end if;

  -- Restore only the exact state that the kitchen ticket had before rejection.
  if t.status = 'rejected' and v_status = t.rejected_from_status then
    if not v_kitchen then perform public.gebeta_error('Only kitchen staff can restore a rejected ticket.', 'access_denied'); end if;
    if t.rejected_from_status is null
       or coalesce(jsonb_typeof(t.rejected_bill_lines) <> 'array', true)
       or coalesce(jsonb_array_length(case when jsonb_typeof(t.rejected_bill_lines) = 'array' then t.rejected_bill_lines else '[]'::jsonb end), 0) = 0 then
      perform public.gebeta_error('This older rejected ticket cannot be restored. Ask a manager to resend the dishes.', 'access_denied');
    end if;
    select * into b from public.bills where id = t.bill_id for update;
    if b.id is null or b.status not in ('open', 'cancelled') then
      perform public.gebeta_error('This bill can no longer be reopened. Ask a manager to resend the dishes.', 'access_denied');
    end if;
    if b.status = 'cancelled' and exists (select 1 from public.bills other where other.table_id = b.table_id and other.status = 'open' and other.id <> b.id) then
      perform public.gebeta_error('A new bill is already open for this table. Ask a manager to resend the dishes.', 'access_denied');
    end if;
    if exists (select 1 from public.payments where bill_id = b.id and status not in ('void', 'reversed')) then
      perform public.gebeta_error('This bill has a payment recorded. Ask a manager to restore the dishes.', 'access_denied');
    end if;
    v_missing := public.gebeta_sv_shortages(br.id, coalesce(t.rejected_stock, '{}'::jsonb));
    if jsonb_array_length(coalesce(v_missing, '[]'::jsonb)) > 0 then
      perform public.gebeta_error('There is not enough stock to restore this order. Ask a manager for help.', 'access_denied');
    end if;
    if b.status = 'cancelled' then update public.bills set status = 'open', closed_at = null where id = b.id; end if;
    insert into public.bill_lines (branch_id, bill_id, ticket_id, key, kind, dish_id, label, qty, unit_price, net, vat, total, vat_rate, comp_price, comp_reason, created_at)
      select x.branch_id, x.bill_id, x.ticket_id, x.key, x.kind, x.dish_id, x.label, x.qty, x.unit_price, x.net, x.vat, x.total, x.vat_rate, x.comp_price, x.comp_reason, x.created_at
      from jsonb_populate_recordset(null::public.bill_lines, t.rejected_bill_lines) as x;
    perform public.gebeta_sv_move_stock(br.id, coalesce(t.rejected_stock, '{}'::jsonb), t.number || ' restored', t.id, s.id, false);
    update public.tickets set status = v_status, used_stock = coalesce(rejected_stock, '{}'::jsonb),
      rejected_from_status = null, rejected_bill_lines = null, rejected_stock = null where id = t.id;
    perform public.gebeta_sv_bill_refresh(b.id);
    perform public.gebeta_audit('ticket.reinstated', t.number, br.id, jsonb_build_object('from', 'rejected', 'to', v_status));
    return public.gebeta_sv_answer(br.id, true);
  end if;

  if v_status is null or not (v_status = any(case t.status
        when 'pending' then array['accepted', 'rejected', 'cancelled']
        when 'accepted' then array['preparing', 'ready', 'rejected']
        when 'preparing' then array['ready'] when 'ready' then array['completed']
        else array[]::text[] end)) then
    perform public.gebeta_error(format('This ticket is already %s.', t.status), 'access_denied');
  end if;
  if v_status in ('accepted', 'rejected', 'preparing', 'ready') and not (v_kitchen or (v_manager and t.taken_by is not null)) then
    perform public.gebeta_error('Only the kitchen can do this.', 'access_denied');
  end if;
  if v_status = 'cancelled' then
    if not v_manager then perform public.gebeta_error('Only a manager can cancel an order.', 'access_denied'); end if;
    if t.taken_by is null then perform public.gebeta_error('A guest order can only be cancelled by the guest or turned down by the kitchen.', 'access_denied'); end if;
  end if;
  if v_status = 'rejected' then
    update public.tickets set rejected_from_status = t.status,
      rejected_bill_lines = coalesce((select jsonb_agg(to_jsonb(bl) - 'id' order by bl.id) from public.bill_lines bl where bl.ticket_id = t.id), '[]'::jsonb),
      rejected_stock = coalesce(t.used_stock, '{}'::jsonb), status = v_status where id = t.id;
  else
    update public.tickets set status = v_status, accepted_by = case when v_status = 'accepted' then s.id else accepted_by end where id = t.id;
  end if;
  if v_status in ('rejected', 'cancelled') then
    perform public.gebeta_sv_drop_ticket(t.id, s.id);
    perform public.gebeta_audit('ticket.' || v_status, t.number, br.id, jsonb_build_object('from', t.status));
  end if;
  perform public.gebeta_sv_close_if_done(t.bill_id);
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then perform public.gebeta_sv_bad_input();
end;
$$;
