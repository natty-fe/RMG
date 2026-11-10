-- Payment entry and verification belong to cashiers and managers. Waiters can still clear a
-- table after it is paid, but cannot change payment records. Guest QR claims remain initiated
-- until a cashier verifies the money.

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

  if coalesce(v_roles && array['cashier', 'manager', 'owner']::text[], false) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  -- Guest QR claims are not payment records staff have taken: they are digital and unverified.
  if tg_op = 'INSERT' and new.payer = 'guest' and new.method = 'digital'
     and new.status = 'initiated' and new.taken_by is null then
    return new;
  end if;
  -- A guest may take back their own unchecked claim from the QR page.
  if tg_op = 'UPDATE' and old.payer = 'guest' and old.taken_by is null
     and old.status = 'initiated' and new.status = 'void'
     and new.reason = 'Taken back by the guest' then
    return new;
  end if;
  raise exception using message = 'Only a cashier can verify a payment.', errcode = '42501';
end;
$$;

drop trigger if exists gebeta_cashier_payment_guard on public.payments;
create trigger gebeta_cashier_payment_guard
before insert or update or delete on public.payments
for each row execute function public.gebeta_cashier_payment_guard();

revoke all on function public.gebeta_cashier_payment_guard() from public, anon, authenticated;

-- A waiter may clear a service call, but only a cashier or manager may dismiss a guest's
-- "I've paid" notice. Confirming the actual payment is separately guarded above.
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
    if v_request.kind = 'paid' and not public.gebeta_has_role(s, array['cashier', 'manager', 'owner']) then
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
