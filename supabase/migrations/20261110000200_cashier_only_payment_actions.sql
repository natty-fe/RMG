-- Owners and managers can inspect payment records, but only cashiers can change them.
create or replace function public.gebeta_cashier_payment_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_branch bigint;
  v_roles text[];
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then v_branch := old.branch_id; else v_branch := new.branch_id; end if;
  select roles into v_roles
  from public.staff
  where user_id = auth.uid() and branch_id = v_branch and active;

  if coalesce('cashier' = any(v_roles), false)
     and not coalesce(v_roles && array['manager', 'owner']::text[], false) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  -- Guest QR claims remain pending and cannot be confirmed from the guest flow.
  if tg_op = 'INSERT' and new.payer = 'guest' and new.method = 'digital'
     and new.status = 'initiated' and new.taken_by is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.payer = 'guest' and old.taken_by is null
     and old.status = 'initiated' and new.status = 'void'
     and new.reason = 'Taken back by the guest' then
    return new;
  end if;
  raise exception using message = 'Payment actions are available to cashiers only.', errcode = '42501';
end;
$$;

-- A paid table can be marked ready for cleaning only by its waiter or cashier.
create or replace function public.gebeta_table_clear(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier']);
  br public.branches := public.gebeta_sv_branch_of(s);
  t public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), true);
  b public.bills := public.gebeta_sv_open_bill(t.id, true);
begin
  if public.gebeta_has_role(s, array['manager', 'owner']) then
    perform public.gebeta_error('Only waiters and cashiers can clear a table.', 'access_denied');
  end if;
  if b.id is not null then
    if public.gebeta_sv_bill_paid(b.id) < public.gebeta_sv_bill_due(b.id) then
      perform public.gebeta_error('This bill isn’t fully paid yet.', 'access_denied');
    end if;
    if exists (select 1 from public.payments where bill_id = b.id and status = 'initiated') then
      perform public.gebeta_error('Confirm or void the phone payment first.', 'access_denied');
    end if;
    perform public.gebeta_sv_close_bill(b.id);
    perform public.gebeta_sv_settle_calls(b.id);
  end if;
  update public.tables set service = 'cleaning' where id = t.id and service = 'available';
  perform public.gebeta_sv_visit_end(t.id);
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- Waiters may answer a guest's general call. A payment notice is for the cashier to verify.
create or replace function public.gebeta_request_resolve(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager', 'kitchen', 'barista']);
  v_id text := regexp_replace(coalesce(public.gebeta_sv_str(p -> 'id', 30), ''), '^R-', '');
  v_request public.requests;
begin
  if v_id ~ '^[0-9]{1,18}$' then
    select * into v_request from public.requests
    where id = v_id::bigint and branch_id = s.branch_id and not done;
    if v_request.kind = 'paid'
       and (not public.gebeta_has_role(s, array['cashier']) or public.gebeta_has_role(s, array['manager', 'owner'])) then
      perform public.gebeta_error('Only a cashier can verify a payment.', 'access_denied');
    end if;
    update public.requests set done = true, resolved_by = s.id, resolved_at = now()
    where id = v_request.id;
  end if;
  return public.gebeta_sv_answer(s.branch_id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;
