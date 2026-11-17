-- Waiters can record payments for their assigned tables, but each payment stays
-- pending until a cashier verifies that the money arrived.

create or replace function public.gebeta_cashier_payment_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_branch bigint;
  v_roles text[];
  v_staff bigint;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then v_branch := old.branch_id; else v_branch := new.branch_id; end if;
  select id, roles into v_staff, v_roles
  from public.staff
  where user_id = auth.uid() and branch_id = v_branch and active;

  if coalesce('cashier' = any(v_roles), false) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  -- A waiter may submit an unverified payment only for a bill assigned to them.
  if tg_op = 'INSERT'
     and coalesce('waiter' = any(v_roles), false)
     and new.payer = 'waiter'
     and new.taken_by = v_staff
     and new.status = 'initiated'
     and new.confirmed_by is null
     and new.confirmed_at is null
     and exists (
       select 1 from public.bills b
       join public.tables t on t.id = b.table_id
       where b.id = new.bill_id and b.branch_id = new.branch_id
         and b.status = 'open' and t.waiter_id = v_staff
     ) then
    return new;
  end if;

  -- Guest QR claims remain pending and cannot be confirmed from the guest flow.
  if tg_op = 'INSERT' and new.payer = 'guest' and new.method = 'digital'
     and new.status = 'initiated' and new.taken_by is null then return new; end if;
  if tg_op = 'UPDATE' and old.payer = 'guest' and old.taken_by is null
     and old.status = 'initiated' and new.status = 'void'
     and new.reason = 'Taken back by the guest' then return new; end if;

  raise exception using message = 'Only a cashier can verify a payment.', errcode = '42501';
end;
$$;
revoke all on function public.gebeta_cashier_payment_guard() from public, anon, authenticated;

create or replace function public.gebeta_payment_add(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier']);
  br public.branches := public.gebeta_sv_branch_of(s);
  v_pay jsonb := case when jsonb_typeof(p -> 'payment') = 'object' then p -> 'payment' else '{}'::jsonb end;
  b public.bills;
  v_key text := public.gebeta_sv_str(v_pay -> 'key', 160);
  v_amount bigint := public.gebeta_sv_int(v_pay -> 'amount');
  v_method text := public.gebeta_sv_str(v_pay -> 'method', 20);
  v_room bigint;
  v_tip bigint;
  v_provider text;
  v_ref text;
  v_is_cashier boolean := coalesce('cashier' = any(s.roles), false);
  pa public.payments;
begin
  if public.gebeta_has_role(s, array['manager', 'owner']) then
    perform public.gebeta_error('Payment actions are available to waiters and cashiers only.', 'access_denied');
  end if;
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  if not v_is_cashier and not exists (
    select 1 from public.tables t where t.id = b.table_id and t.waiter_id = s.id
  ) then
    perform public.gebeta_error('Waiters can only record payments for their assigned tables.', 'access_denied');
  end if;
  if b.status <> 'open' then perform public.gebeta_error('This bill is already closed.', 'access_denied'); end if;
  if v_key is null or coalesce(v_amount, 0) <= 0 or v_amount > 100000000000 or v_method is null or v_method not in ('cash', 'digital') then
    perform public.gebeta_error('Check the payment amount and method.', 'access_denied');
  end if;
  if not public.gebeta_sv_flag(public.gebeta_sv_flags(br.id), v_method) then
    perform public.gebeta_error('This branch doesn’t take this kind of payment.', 'access_denied');
  end if;
  select * into pa from public.payments where bill_id = b.id and key = v_key;
  if pa.status in ('void', 'reversed') then perform public.gebeta_error('That payment was cancelled. Record the new one again.', 'access_denied'); end if;
  if pa.id is null then
    v_room := greatest(public.gebeta_sv_bill_due(b.id) - public.gebeta_sv_bill_paid(b.id, array['confirmed', 'initiated']), 0);
    v_tip := greatest(v_amount - v_room, 0);
    if v_tip > 0 and not public.gebeta_sv_flag(v_pay, 'tipConfirmed') then
      perform public.gebeta_error('Confirm that the guest intended the extra amount as a waiter tip.', 'access_denied');
    end if;
    if v_amount - v_tip <= 0 then perform public.gebeta_error('Nothing is left to pay.', 'access_denied'); end if;
    if v_method = 'digital' then
      v_provider := public.gebeta_sv_str(v_pay -> 'provider', 40);
      v_ref := public.gebeta_sv_reference(br.id, public.gebeta_sv_str(v_pay -> 'ref', 40), v_provider);
    end if;
    insert into public.payments (branch_id, bill_id, key, payer, amount, tip, tip_waiter_id, method, provider, ref, status, taken_by, confirmed_by, confirmed_at)
    values (br.id, b.id, v_key, case when v_is_cashier then coalesce(public.gebeta_sv_str(v_pay -> 'payer', 40), 'cashier') else 'waiter' end,
            v_amount, v_tip, case when v_tip > 0 then b.waiter_id end, v_method, v_provider, v_ref,
            case when v_is_cashier and v_method = 'cash' then 'confirmed' else 'initiated' end,
            s.id, case when v_is_cashier and v_method = 'cash' then s.id end,
            case when v_is_cashier and v_method = 'cash' then now() end);
    perform public.gebeta_audit('payment.add', b.number, br.id, jsonb_build_object('key', v_key, 'amount', v_amount, 'tip', v_tip, 'tipWaiter', b.waiter_id, 'method', v_method, 'ref', v_ref));
    perform public.gebeta_sv_settle_calls(b.id);
    perform public.gebeta_sv_close_if_done(b.id);
  end if;
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_payment_add(jsonb) from public;
grant execute on function public.gebeta_payment_add(jsonb) to anon, authenticated;
