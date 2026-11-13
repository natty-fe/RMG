-- Close a cashier session with unpaid bills carried forward, and attribute later
-- receipts and drawer movements to the shift in which the cash actually moved.
create table if not exists public.shift_cash_movements (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  shift_id bigint not null references public.shifts(id) on delete restrict,
  kind text not null check (kind in ('in', 'out')),
  amount bigint not null check (amount > 0),
  note text not null,
  reference text,
  created_by bigint references public.staff(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists shift_cash_movements_shift on public.shift_cash_movements(shift_id, created_at);
alter table public.shift_cash_movements enable row level security;

create table if not exists public.shift_bill_carryovers (
  shift_id bigint not null references public.shifts(id) on delete cascade,
  bill_id bigint not null references public.bills(id) on delete restrict,
  due_at_close bigint not null check (due_at_close > 0),
  primary key (shift_id, bill_id)
);
alter table public.shift_bill_carryovers enable row level security;
alter table public.shifts add column if not exists closed_sales bigint;
alter table public.shifts add column if not exists closed_bills integer;
alter table public.shifts add column if not exists closed_tax bigint;

create or replace function public.gebeta_mp_payment_shift() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_branch bigint;
begin
  if new.shift_id is null then
    select branch_id into v_branch from public.bills where id = new.bill_id;
    if v_branch is not null then new.shift_id := public.gebeta_current_shift(v_branch); end if;
  end if;
  return new;
end;
$$;

create or replace function public.gebeta_mp_shift_summary(s public.shifts) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with bl as (select * from public.bills where shift_id = s.id),
  taken as (
    select coalesce(sum(p.amount) filter (where p.method = 'cash'), 0)::bigint as cash,
           coalesce(sum(p.amount) filter (where p.method = 'digital'), 0)::bigint as digital
    from public.payments p join public.bills b on b.id = p.bill_id
    where p.shift_id = s.id and b.status <> 'cancelled' and p.status = 'confirmed'),
  movement as (
    select coalesce(sum(amount) filter (where kind = 'in'), 0)::bigint as cash_in,
           coalesce(sum(amount) filter (where kind = 'out'), 0)::bigint as cash_out
    from public.shift_cash_movements where shift_id = s.id),
  open_balance as (
    select b.number, coalesce('T' || tb.name, b.type) as table_label,
           greatest(b.total - coalesce((select sum(p.amount - p.tip) from public.payments p
             where p.bill_id = b.id and p.status = 'confirmed'), 0), 0)::bigint as due
    from public.bills b left join public.tables tb on tb.id = b.table_id
    where b.shift_id = s.id and b.status = 'open'
      and exists (select 1 from public.bill_lines l where l.bill_id = b.id)
      and b.total > coalesce((select sum(p.amount - p.tip) from public.payments p
        where p.bill_id = b.id and p.status = 'confirmed'), 0))
  select jsonb_build_object(
    'id', s.number, 'state', s.state, 'openingSet', s.opening_set,
    'openedAt', public.gebeta_ms(s.opened_at), 'closedAt', public.gebeta_ms(s.closed_at),
    'openingCash', public.gebeta_birr(s.opening_cash),
    'cashTaken', public.gebeta_birr(taken.cash), 'digitalTaken', public.gebeta_birr(taken.digital),
    'cashIn', public.gebeta_birr(movement.cash_in), 'cashOut', public.gebeta_birr(movement.cash_out),
    'expectedCash', public.gebeta_birr(case when s.state = 'closed' and s.expected_cash is not null then s.expected_cash else s.opening_cash + taken.cash + movement.cash_in - movement.cash_out end),
    'countedCash', case when s.state = 'closed' then public.gebeta_birr(s.counted_cash) end,
    'difference', case when s.state = 'closed' then public.gebeta_birr(s.difference) end,
    'differenceReason', case when s.state = 'closed' then s.difference_reason end,
    'bills', coalesce(s.closed_bills, (select count(*) from bl where bl.status = 'paid')),
    'sales', public.gebeta_birr(coalesce(s.closed_sales, (select coalesce(sum(bl.total), 0) from bl where bl.status = 'paid')::bigint)),
    'tax', public.gebeta_birr(coalesce(s.closed_tax, (select coalesce(sum(bl.tax), 0) from bl where bl.status = 'paid')::bigint)),
    'openBills', coalesce((select jsonb_agg(number order by number) from open_balance), '[]'::jsonb),
    'openBalances', coalesce((select jsonb_agg(jsonb_build_object('bill', number, 'table', table_label, 'due', public.gebeta_birr(due)) order by number) from open_balance), '[]'::jsonb),
    'openBalanceTotal', public.gebeta_birr(coalesce((select sum(due) from open_balance), 0)::bigint),
    'cashMovements', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'amount', public.gebeta_birr(amount), 'note', note, 'reference', reference, 'at', public.gebeta_ms(created_at)) order by created_at) from public.shift_cash_movements where shift_id = s.id), '[]'::jsonb),
    'waitingPayments', (select count(*) from public.payments p join bl on bl.id = p.bill_id where p.status = 'initiated'),
    'unregisteredReceipts', (select count(*) from public.fiscal_documents d join bl on bl.id = d.bill_id where d.state in ('local', 'pending', 'failed')),
    'accountingEntry', null)
  from taken cross join movement;
$$;

create or replace function public.gebeta_shift_close(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_counted numeric := public.gebeta_mp_num(p -> 'countedCash');
  v_reason text := nullif(left(btrim(coalesce(p ->> 'differenceReason', '')), 500), '');
  cur public.shifts;
  v_summary jsonb;
  v_expected bigint;
  v_difference bigint;
begin
  perform pg_advisory_xact_lock(hashtext('gebeta-shift'), s.branch_id::integer);
  select * into cur from public.shifts where branch_id = s.branch_id and state = 'open' for update;
  if cur.id is null then perform public.gebeta_error('There is no open shift.', 'access_denied'); end if;
  perform public.gebeta_need(s, array['cashier']);
  if not cur.opening_set then perform public.gebeta_error('Set the starting cash before closing the till.', 'access_denied'); end if;
  if v_counted is null then perform public.gebeta_error('Enter the cash you counted.', 'access_denied'); end if;
  if v_counted < 0 or v_counted > 10000000 then perform public.gebeta_error('Enter a valid counted cash amount.', 'access_denied'); end if;
  perform 1 from public.bills where shift_id = cur.id for update;
  v_summary := public.gebeta_mp_shift_summary(cur);
  if (v_summary ->> 'waitingPayments')::int > 0 then perform public.gebeta_error('Confirm or void the phone payments that are still waiting.', 'access_denied'); end if;
  insert into public.shift_bill_carryovers(shift_id, bill_id, due_at_close)
    select cur.id, b.id, greatest(b.total - coalesce((select sum(p.amount - p.tip) from public.payments p where p.bill_id = b.id and p.status = 'confirmed'), 0), 0)
    from public.bills b where b.shift_id = cur.id and b.status = 'open'
      and exists(select 1 from public.bill_lines l where l.bill_id = b.id)
      and b.total > coalesce((select sum(p.amount - p.tip) from public.payments p where p.bill_id = b.id and p.status = 'confirmed'), 0)
    on conflict (shift_id, bill_id) do nothing;
  update public.bills b set status = 'cancelled', closed_at = now()
    where b.shift_id = cur.id and b.status = 'open' and not exists (select 1 from public.bill_lines l where l.bill_id = b.id);
  v_expected := public.gebeta_santim((v_summary ->> 'expectedCash')::numeric);
  v_difference := public.gebeta_santim(v_counted) - v_expected;
  if v_difference <> 0 and length(coalesce(v_reason, '')) < 8 then
    perform public.gebeta_error('Explain the cash difference in at least 8 characters before closing.', 'access_denied');
  end if;
  update public.shifts set state = 'closed', counted_cash = public.gebeta_santim(v_counted), expected_cash = v_expected,
    difference = v_difference, difference_reason = case when v_difference = 0 then null else v_reason end,
    closed_sales = public.gebeta_santim((v_summary ->> 'sales')::numeric), closed_bills = (v_summary ->> 'bills')::integer,
    closed_tax = public.gebeta_santim((v_summary ->> 'tax')::numeric),
    closed_by = s.id, closed_at = now() where id = cur.id returning * into cur;
  perform public.gebeta_audit('shift closed', cur.number, s.branch_id, jsonb_build_object(
    'expected', public.gebeta_birr(cur.expected_cash), 'counted', public.gebeta_birr(cur.counted_cash),
    'difference', public.gebeta_birr(cur.difference), 'differenceReason', cur.difference_reason,
    'carriedOpenBills', v_summary -> 'openBalances'));
  return jsonb_build_object('closed', public.gebeta_mp_shift_summary(cur));
end;
$$;

create or replace function public.gebeta_shift_open(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_amount numeric := coalesce(public.gebeta_mp_num(p -> 'openingCash'), 0);
  cur public.shifts;
begin
  perform public.gebeta_need(s, array['cashier']);
  if p ? 'openingCash' and jsonb_typeof(p -> 'openingCash') not in ('null') and public.gebeta_mp_num(p -> 'openingCash') is null then
    perform public.gebeta_error('Enter the opening cash as a number.', 'access_denied');
  end if;
  if v_amount < 0 or v_amount > 10000000 then perform public.gebeta_error('Enter a valid opening cash amount.', 'access_denied'); end if;
  perform pg_advisory_xact_lock(hashtext('gebeta-shift'), s.branch_id::integer);
  select * into cur from public.shifts where branch_id = s.branch_id and state = 'open' for update;
  if cur.id is not null and cur.opening_set then perform public.gebeta_error('The shift is already open.', 'access_denied'); end if;
  if cur.id is null then
    insert into public.shifts (branch_id, number, state, opening_cash, opened_by, opening_set)
      values (s.branch_id, public.gebeta_next_number(s.branch_id, 'S'), 'open', public.gebeta_santim(v_amount), s.id, true)
      returning * into cur;
  else
    update public.shifts set opening_cash = public.gebeta_santim(v_amount), opening_set = true, opened_by = coalesce(opened_by, s.id)
      where id = cur.id returning * into cur;
  end if;
  perform public.gebeta_audit('shift opened', cur.number, s.branch_id, jsonb_build_object('openingCash', public.gebeta_birr(cur.opening_cash)));
  return public.gebeta_shift('{}');
end;
$$;

create or replace function public.gebeta_shift_cash_movement(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  cur public.shifts;
  v_kind text := p ->> 'kind';
  v_amount numeric := public.gebeta_mp_num(p -> 'amount');
  v_note text := public.gebeta_mp_text(p ->> 'note', 200);
  v_reference text := public.gebeta_mp_text(p ->> 'reference', 80);
begin
  perform public.gebeta_need(s, array['cashier']);
  if v_kind not in ('in', 'out') then perform public.gebeta_error('Choose cash in or cash out.', 'access_denied'); end if;
  if v_amount is null or v_amount <= 0 or v_amount > 10000000 then perform public.gebeta_error('Enter a valid cash movement amount.', 'access_denied'); end if;
  if length(btrim(coalesce(v_note, ''))) < 3 then perform public.gebeta_error('Add a short reason for this cash movement.', 'access_denied'); end if;
  perform pg_advisory_xact_lock(hashtext('gebeta-shift'), s.branch_id::integer);
  select * into cur from public.shifts where branch_id = s.branch_id and state = 'open' for update;
  if cur.id is null then perform public.gebeta_error('Open the till before recording a cash movement.', 'access_denied'); end if;
  if not cur.opening_set then perform public.gebeta_error('Set the starting cash before recording a cash movement.', 'access_denied'); end if;
  insert into public.shift_cash_movements(branch_id, shift_id, kind, amount, note, reference, created_by)
    values (s.branch_id, cur.id, v_kind, public.gebeta_santim(v_amount), btrim(v_note), nullif(btrim(coalesce(v_reference, '')), ''), s.id);
  perform public.gebeta_audit('cash movement recorded', cur.number, s.branch_id, jsonb_build_object('kind', v_kind, 'amount', v_amount, 'note', v_note, 'reference', v_reference));
  return public.gebeta_shift('{}');
end;
$$;

create or replace function public.gebeta_manager_cashier_closing(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '8s' as $$
declare
  s public.staff := public.gebeta_me_staff(); b public.branches;
  v_date date; v_tz text; v_from timestamptz; v_until timestamptz;
  v_closings jsonb; v_totals jsonb;
begin
  perform public.gebeta_need(s, array['manager']);
  select * into b from public.branches where id = s.branch_id;
  v_tz := coalesce(nullif(b.timezone, ''), 'Africa/Addis_Ababa');
  if jsonb_typeof(p -> 'date') is distinct from 'string' or (p ->> 'date') !~ '^\d{4}-\d{2}-\d{2}$' then
    perform public.gebeta_error('Choose a valid calendar day.', 'access_denied');
  end if;
  begin v_date := (p ->> 'date')::date; exception when others then perform public.gebeta_error('Choose a valid calendar day.', 'access_denied'); end;
  v_from := v_date::timestamp at time zone v_tz; v_until := (v_date + 1)::timestamp at time zone v_tz;
  with closing_rows as (
    select sh.id, sh.number, sh.closed_at, sh.opening_cash, sh.expected_cash, sh.counted_cash, sh.difference, sh.difference_reason,
      coalesce(st.name, '—') as cashier,
      coalesce(sh.closed_sales, (select sum(bi.total) from public.bills bi where bi.shift_id = sh.id and bi.status = 'paid'), 0)::bigint as sales,
      coalesce(sh.closed_bills, (select count(*) from public.bills bi where bi.shift_id = sh.id and bi.status = 'paid'), 0)::integer as bills,
      coalesce((select sum(pa.amount) from public.payments pa join public.bills bi on bi.id = pa.bill_id where pa.shift_id = sh.id and bi.status <> 'cancelled' and pa.status = 'confirmed' and pa.method = 'cash'), 0)::bigint as cash,
      coalesce((select sum(pa.amount) from public.payments pa join public.bills bi on bi.id = pa.bill_id where pa.shift_id = sh.id and bi.status <> 'cancelled' and pa.status = 'confirmed' and pa.method = 'digital'), 0)::bigint as digital,
      coalesce((select sum(pa.tip) from public.payments pa where pa.shift_id = sh.id and pa.status = 'confirmed'), 0)::bigint as tips,
      coalesce((select sum(m.amount) from public.shift_cash_movements m where m.shift_id = sh.id and m.kind = 'in'), 0)::bigint as cash_in,
      coalesce((select sum(m.amount) from public.shift_cash_movements m where m.shift_id = sh.id and m.kind = 'out'), 0)::bigint as cash_out,
      coalesce((select jsonb_agg(jsonb_build_object('bill', bi.number, 'table', coalesce('T' || tb.name, bi.type),
        'due', public.gebeta_birr(co.due_at_close),
        'currentDue', public.gebeta_birr(case when bi.status = 'open' then greatest(bi.total - coalesce((select sum(pa.amount - pa.tip) from public.payments pa where pa.bill_id = bi.id and pa.status = 'confirmed'), 0), 0) else 0 end),
        'status', bi.status) order by bi.number)
        from public.shift_bill_carryovers co join public.bills bi on bi.id = co.bill_id left join public.tables tb on tb.id = bi.table_id where co.shift_id = sh.id), '[]'::jsonb) as open_balances,
      coalesce((select jsonb_agg(jsonb_build_object('bill', bi.number, 'table', coalesce('T' || tb.name, bi.type), 'method', pa.method,
        'status', pa.status, 'reason', pa.reason, 'payer', pa.payer, 'amount', public.gebeta_birr(pa.amount), 'tip', public.gebeta_birr(pa.tip), 'reference', pa.ref,
        'paidAt', public.gebeta_ms(coalesce(pa.confirmed_at, pa.reversed_at, pa.created_at))) order by coalesce(pa.confirmed_at, pa.reversed_at, pa.created_at) desc)
        from public.payments pa join public.bills bi on bi.id = pa.bill_id left join public.tables tb on tb.id = bi.table_id
        where pa.shift_id = sh.id), '[]'::jsonb) as payments,
      coalesce((select jsonb_agg(jsonb_build_object('kind', m.kind, 'amount', public.gebeta_birr(m.amount), 'note', m.note, 'reference', m.reference, 'at', public.gebeta_ms(m.created_at)) order by m.created_at desc)
        from public.shift_cash_movements m where m.shift_id = sh.id), '[]'::jsonb) as movements
    from public.shifts sh left join public.staff st on st.id = coalesce(sh.closed_by, sh.opened_by)
    where sh.branch_id = s.branch_id and sh.state = 'closed' and sh.closed_at >= v_from and sh.closed_at < v_until
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', number, 'cashier', cashier, 'closedAt', public.gebeta_ms(closed_at),
      'opening', public.gebeta_birr(opening_cash), 'sales', public.gebeta_birr(sales), 'bills', bills,
      'cash', public.gebeta_birr(cash), 'digital', public.gebeta_birr(digital), 'tips', public.gebeta_birr(tips),
      'cashIn', public.gebeta_birr(cash_in), 'cashOut', public.gebeta_birr(cash_out),
      'expected', public.gebeta_birr(expected_cash), 'counted', public.gebeta_birr(counted_cash),
      'difference', public.gebeta_birr(difference), 'differenceReason', difference_reason,
      'openBalances', open_balances, 'payments', payments, 'movements', movements
    ) order by closed_at desc), '[]'::jsonb),
    jsonb_build_object('sales', public.gebeta_birr(coalesce(sum(sales), 0)::bigint), 'bills', coalesce(sum(bills), 0),
      'cash', public.gebeta_birr(coalesce(sum(cash), 0)::bigint), 'digital', public.gebeta_birr(coalesce(sum(digital), 0)::bigint),
      'tips', public.gebeta_birr(coalesce(sum(tips), 0)::bigint), 'opening', public.gebeta_birr(coalesce(sum(opening_cash), 0)::bigint),
      'cashIn', public.gebeta_birr(coalesce(sum(cash_in), 0)::bigint), 'cashOut', public.gebeta_birr(coalesce(sum(cash_out), 0)::bigint),
      'expected', public.gebeta_birr(coalesce(sum(expected_cash), 0)::bigint), 'counted', public.gebeta_birr(coalesce(sum(counted_cash), 0)::bigint),
      'difference', public.gebeta_birr(coalesce(sum(difference), 0)::bigint))
    into v_closings, v_totals from closing_rows;
  return jsonb_build_object('date', v_date, 'closings', v_closings, 'totals', v_totals);
end;
$$;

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
  select roles into v_roles from public.staff where user_id = auth.uid() and branch_id = v_branch and active;
  if coalesce('cashier' = any(v_roles), false) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'INSERT' and new.payer = 'guest' and new.method = 'digital'
     and new.status = 'initiated' and new.taken_by is null then return new; end if;
  if tg_op = 'UPDATE' and old.payer = 'guest' and old.taken_by is null
     and old.status = 'initiated' and new.status = 'void'
     and new.reason = 'Taken back by the guest' then return new; end if;
  raise exception using message = 'Only a cashier can verify a payment.', errcode = '42501';
end;
$$;
revoke all on function public.gebeta_cashier_payment_guard() from public, anon, authenticated;

revoke all on function public.gebeta_shift_cash_movement(jsonb) from public;
grant execute on function public.gebeta_shift_cash_movement(jsonb) to anon, authenticated;
revoke all on function public.gebeta_manager_cashier_closing(jsonb) from public;
grant execute on function public.gebeta_manager_cashier_closing(jsonb) to anon, authenticated;
revoke all on function public.gebeta_shift_close(jsonb) from public;
grant execute on function public.gebeta_shift_close(jsonb) to anon, authenticated;
