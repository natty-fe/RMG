-- Keep optional gratuities separate from dish revenue and assign them to the waiter
-- responsible for the bill. Payment amount remains the actual tender received.
alter table public.payments
  add column if not exists tip bigint not null default 0 check (tip >= 0 and tip <= amount),
  add column if not exists tip_waiter_id bigint references public.staff(id) on delete set null;

update public.payments p
   set tip_waiter_id = b.waiter_id
  from public.bills b
 where b.id = p.bill_id and p.tip > 0 and p.tip_waiter_id is null;

create or replace function public.gebeta_sv_bill_paid(p_bill bigint, p_status text[] default array['confirmed']) returns bigint
language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(amount - tip), 0)::bigint
    from public.payments where bill_id = p_bill and status = any(p_status);
$$;

create or replace function public.gebeta_sv_not_overpaid(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if public.gebeta_sv_bill_paid(p_bill, array['confirmed', 'initiated']) > public.gebeta_sv_bill_due(p_bill) then
    perform public.gebeta_error('More than that has already been paid on this bill.', 'access_denied');
  end if;
end;
$$;

create or replace function public.gebeta_sv_payment_json(pa public.payments, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('key', pa.key, 'payer', pa.payer, 'amount', pa.amount, 'tip', pa.tip, 'method', pa.method, 'status', pa.status,
                            'ref', pa.ref, 'provider', pa.provider)
    || case when pa.confirmed_at is not null then jsonb_build_object('confirmedAt', public.gebeta_ms(pa.confirmed_at)) else '{}'::jsonb end
    || case when not p_guest and pa.confirmed_by is not null
            then coalesce((select jsonb_build_object('confirmedBy', s.staff_id) from public.staff s where s.id = pa.confirmed_by), '{}'::jsonb)
            else '{}'::jsonb end
    || case when pa.reason is not null then jsonb_build_object('reason', pa.reason) else '{}'::jsonb end;
$$;

create or replace function public.gebeta_payment_add(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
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
  pa public.payments;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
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
    values (br.id, b.id, v_key, public.gebeta_sv_str(v_pay -> 'payer', 40), v_amount, v_tip,
            case when v_tip > 0 then b.waiter_id end, v_method, v_provider, v_ref,
            case when v_method = 'cash' then 'confirmed' else 'initiated' end, s.id,
            case when v_method = 'cash' then s.id end, case when v_method = 'cash' then now() end);
    perform public.gebeta_audit('payment.add', b.number, br.id, jsonb_build_object('key', v_key, 'amount', v_amount, 'tip', v_tip, 'tipWaiter', b.waiter_id, 'method', v_method, 'ref', v_ref));
    perform public.gebeta_sv_settle_calls(b.id);
    perform public.gebeta_sv_close_if_done(b.id);
  end if;
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then perform public.gebeta_sv_bad_input();
end;
$$;

create or replace function public.gebeta_guest_pay(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  v_flags jsonb := public.gebeta_sv_flags(br.id);
  t public.tables;
  b public.bills;
  v_room bigint;
  v_amount bigint;
  v_tip bigint;
  v_ref text;
  v_provider text := public.gebeta_sv_str(p -> 'provider', 40);
begin
  if not (public.gebeta_sv_flag(v_flags, 'guestPay') and public.gebeta_sv_flag(v_flags, 'digital')) then perform public.gebeta_error('This restaurant takes payment at the table. Ask your waiter.', 'access_denied'); end if;
  perform public.gebeta_hit('pay:' || public.gebeta_client_ip(), 30, 600);
  t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  perform public.gebeta_hit('pay:table:' || t.id, 10, 600);
  b := public.gebeta_sv_open_bill(t.id, true);
  if b.id is null then perform public.gebeta_error('This table has no open bill.', 'access_denied'); end if;
  v_room := greatest(public.gebeta_sv_bill_due(b.id) - public.gebeta_sv_bill_paid(b.id, array['confirmed', 'initiated']), 0);
  v_amount := coalesce(public.gebeta_sv_int(p -> 'amount'), 0);
  if v_amount <= 0 or v_amount > 100000000000 then perform public.gebeta_error('Check the payment amount.', 'access_denied'); end if;
  v_tip := greatest(v_amount - v_room, 0);
  if v_tip > 0 and not public.gebeta_sv_flag(p, 'tipConfirmed') then perform public.gebeta_error('Confirm that the extra amount is intended as a waiter tip.', 'access_denied'); end if;
  if v_amount - v_tip <= 0 then perform public.gebeta_error('Nothing is left to pay.', 'access_denied'); end if;
  v_ref := public.gebeta_sv_reference(br.id, public.gebeta_sv_str(p -> 'ref', 40), v_provider);
  if exists (select 1 from public.payments where bill_id = b.id and key = b.number || ':guest:' || v_ref) then perform public.gebeta_error('That transaction number has already been used.', 'access_denied'); end if;
  insert into public.payments (branch_id, bill_id, key, payer, amount, tip, tip_waiter_id, method, provider, status, ref)
  values (br.id, b.id, b.number || ':guest:' || v_ref, 'guest', v_amount, v_tip, case when v_tip > 0 then b.waiter_id end, 'digital', v_provider, 'initiated', v_ref);
  insert into public.requests (branch_id, table_id, visit_id, kind, amount) values (br.id, t.id, (public.gebeta_sv_visit_of(t.id)).id, 'paid', v_amount);
  perform public.gebeta_audit('payment.guest', b.number, br.id, jsonb_build_object('amount', v_amount, 'tip', v_tip, 'tipWaiter', b.waiter_id, 'ref', v_ref, 'provider', v_provider));
  return public.gebeta_sv_answer(br.id, false, t.id) || jsonb_build_object('ref', v_ref);
exception when data_exception then perform public.gebeta_sv_bad_input();
end;
$$;

create or replace function public.gebeta_payment_unvoid(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  pa public.payments;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  if b.status <> 'open' then perform public.gebeta_error('This bill is already closed.', 'access_denied'); end if;
  select * into pa from public.payments where bill_id = b.id and key = public.gebeta_sv_str(p -> 'key', 160) for update;
  if pa.id is null or pa.status <> 'void' then perform public.gebeta_error('Only a voided payment can be restored.', 'access_denied'); end if;
  if pa.amount - pa.tip > greatest(public.gebeta_sv_bill_due(b.id) - public.gebeta_sv_bill_paid(b.id, array['confirmed', 'initiated']), 0) then
    perform public.gebeta_error('The bill has been paid another way since, so this payment can’t come back.', 'access_denied');
  end if;
  if pa.method = 'digital' and exists (select 1 from public.payments where branch_id = br.id and ref = pa.ref and method = 'digital' and status in ('initiated', 'confirmed') and id <> pa.id) then
    perform public.gebeta_error('That transaction number has already been used.', 'access_denied');
  end if;
  update public.payments set status = 'initiated', reason = null where id = pa.id;
  perform public.gebeta_audit('payment.unvoid', b.number, br.id, jsonb_build_object('key', pa.key, 'amount', pa.amount, 'tip', pa.tip));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- Tips are a liability owed to the assigned waiter, not VAT-bearing restaurant sales.
insert into public.ledger_accounts(branch_id, code, name, category)
select id, '2070', 'Waiter tips payable', 'liability' from public.branches
on conflict (branch_id, code) do nothing;

create or replace function public.gebeta_ledger_seed_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ledger_accounts(branch_id,code,name,category) values
    (new.id,'1000','Cash on hand','asset'),(new.id,'1010','Digital payment clearing','asset'),
    (new.id,'1100','Accounts receivable','asset'),(new.id,'1300','Inventory','asset'),
    (new.id,'2000','VAT payable','liability'),(new.id,'2050','Guest payment advances','liability'),
    (new.id,'2060','Customer refunds payable','liability'),(new.id,'2070','Waiter tips payable','liability'),
    (new.id,'2100','Accounts payable','liability'),(new.id,'3000','Owner equity','equity'),
    (new.id,'4000','Food and beverage sales','revenue'),(new.id,'5000','Cost of goods sold','expense'),
    (new.id,'6000','Operating expenses','expense') on conflict (branch_id,code) do nothing;
  return new;
end;
$$;

create or replace function public.gebeta_ledger_bill_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_net bigint;
  v_vat bigint;
  v_advance bigint;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' and new.total > 0 then
    select coalesce(sum(net),0), coalesce(sum(vat),0) into v_net, v_vat from public.bill_lines where bill_id = new.id;
    select coalesce(sum(amount-tip),0) into v_advance from public.payments where bill_id=new.id and status='confirmed';
    perform public.gebeta_ledger_create(new.branch_id, (new.closed_at at time zone 'Africa/Addis_Ababa')::date,
      'bill', new.id::text, 'Sale ' || new.number,
      jsonb_build_array(
        jsonb_build_object('account','1100','debit',new.total,'credit',0,'memo',new.number),
        jsonb_build_object('account','4000','debit',0,'credit',v_net,'memo',new.number),
        jsonb_build_object('account','2000','debit',0,'credit',v_vat,'memo','VAT ' || new.number),
        jsonb_build_object('account','2050','debit',v_advance,'credit',0,'memo',new.number),
        jsonb_build_object('account','1100','debit',0,'credit',v_advance,'memo',new.number)
      ));
  end if;
  return null;
end;
$$;

create or replace function public.gebeta_ledger_payment_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_date date := (coalesce(new.confirmed_at,new.created_at) at time zone 'Africa/Addis_Ababa')::date;
  v_debit_account text := case when new.method = 'cash' then '1000' else '1010' end;
  v_bill public.bills;
  v_lines jsonb;
begin
  select * into v_bill from public.bills where id = new.bill_id;
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    v_lines := jsonb_build_array(
      jsonb_build_object('account',v_debit_account,'debit',new.amount,'credit',0,'memo',coalesce(new.ref,new.provider,new.method)),
      jsonb_build_object('account','2050','debit',0,'credit',new.amount-new.tip,'memo',coalesce(v_bill.number,'bill'))
    );
    if new.tip > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account','2070','debit',0,'credit',new.tip,'memo','Waiter tip ' || coalesce(v_bill.number,'bill'))); end if;
    perform public.gebeta_ledger_create(new.branch_id, v_date, 'payment', new.id::text,
      'Payment for ' || coalesce(v_bill.number,'bill'), v_lines, new.confirmed_by);
  elsif new.status = 'reversed' and old.status = 'confirmed' then
    v_lines := jsonb_build_array(
      jsonb_build_object('account','2050','debit',new.amount-new.tip,'credit',0,'memo',coalesce(v_bill.number,'bill')),
      jsonb_build_object('account',v_debit_account,'debit',0,'credit',new.amount,'memo',coalesce(new.ref,new.provider,new.method))
    );
    if new.tip > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account','2070','debit',new.tip,'credit',0,'memo','Reverse waiter tip ' || coalesce(v_bill.number,'bill'))); end if;
    perform public.gebeta_ledger_create(new.branch_id, (coalesce(new.reversed_at,now()) at time zone 'Africa/Addis_Ababa')::date,
      'payment_reversal', new.id::text, 'Reverse payment for ' || coalesce(v_bill.number,'bill'), v_lines, new.reversed_by);
  end if;
  return null;
end;
$$;

-- Trigger validators and ledger routines remain internal; preserve the original API grants.
revoke all on function public.gebeta_sv_bill_paid(bigint, text[]) from public, anon, authenticated;
revoke all on function public.gebeta_sv_not_overpaid(bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_payment_json(public.payments, boolean) from public, anon, authenticated;
revoke all on function public.gebeta_ledger_seed_branch() from public, anon, authenticated;
revoke all on function public.gebeta_ledger_bill_paid() from public, anon, authenticated;
revoke all on function public.gebeta_ledger_payment_changed() from public, anon, authenticated;
revoke all on function public.gebeta_payment_add(jsonb) from public;
revoke all on function public.gebeta_guest_pay(jsonb) from public;
revoke all on function public.gebeta_payment_unvoid(jsonb) from public;
grant execute on function public.gebeta_payment_add(jsonb) to anon, authenticated;
grant execute on function public.gebeta_guest_pay(jsonb) to anon, authenticated;
grant execute on function public.gebeta_payment_unvoid(jsonb) to anon, authenticated;
