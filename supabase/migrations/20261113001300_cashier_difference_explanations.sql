-- Preserve a cashier's explanation when the physical drawer does not match expected cash.
alter table public.shifts
  add column if not exists difference_reason text;

create or replace function public.gebeta_mp_shift_summary(s public.shifts) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with bl as (select * from public.bills where shift_id = s.id),
  taken as (
    select coalesce(sum(p.amount) filter (where p.method = 'cash'), 0)::bigint as cash,
           coalesce(sum(p.amount) filter (where p.method = 'digital'), 0)::bigint as digital
    from public.payments p join bl on bl.id = p.bill_id
    where bl.status <> 'cancelled' and p.status = 'confirmed')
  select jsonb_build_object(
    'id', s.number, 'state', s.state,
    'openedAt', public.gebeta_ms(s.opened_at), 'closedAt', public.gebeta_ms(s.closed_at),
    'openingCash', public.gebeta_birr(s.opening_cash),
    'cashTaken', public.gebeta_birr(taken.cash), 'digitalTaken', public.gebeta_birr(taken.digital),
    'expectedCash', public.gebeta_birr(case when s.state = 'closed' and s.expected_cash is not null then s.expected_cash else s.opening_cash + taken.cash end),
    'countedCash', case when s.state = 'closed' then public.gebeta_birr(s.counted_cash) end,
    'difference', case when s.state = 'closed' then public.gebeta_birr(s.difference) end,
    'differenceReason', case when s.state = 'closed' then s.difference_reason end,
    'bills', (select count(*) from bl where bl.status = 'paid'),
    'sales', public.gebeta_birr((select coalesce(sum(bl.total), 0) from bl where bl.status = 'paid')::bigint),
    'tax', public.gebeta_birr((select coalesce(sum(bl.tax), 0) from bl where bl.status = 'paid')::bigint),
    'openBills', coalesce((select jsonb_agg(bl.number order by bl.id) from bl
      where bl.status = 'open' and exists (select 1 from public.bill_lines l where l.bill_id = bl.id)), '[]'::jsonb),
    'waitingPayments', (select count(*) from public.payments p join bl on bl.id = p.bill_id where p.status = 'initiated'),
    'unregisteredReceipts', (select count(*) from public.fiscal_documents d join bl on bl.id = d.bill_id where d.state in ('local', 'pending', 'failed')),
    'accountingEntry', null)
  from taken;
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
  if v_counted is null then perform public.gebeta_error('Enter the cash you counted.', 'access_denied'); end if;
  if v_counted < 0 or v_counted > 10000000 then perform public.gebeta_error('Enter a valid counted cash amount.', 'access_denied'); end if;
  perform 1 from public.bills where shift_id = cur.id for update;
  v_summary := public.gebeta_mp_shift_summary(cur);
  if jsonb_array_length(v_summary -> 'openBills') > 0 then
    perform public.gebeta_error('Settle or clear these bills first: ' ||
      (select string_agg(x, ', ') from jsonb_array_elements_text(v_summary -> 'openBills') x), 'access_denied');
  end if;
  if (v_summary ->> 'waitingPayments')::int > 0 then perform public.gebeta_error('Confirm or void the phone payments that are still waiting.', 'access_denied'); end if;
  update public.bills b set status = 'cancelled', closed_at = now()
    where b.shift_id = cur.id and b.status = 'open' and not exists (select 1 from public.bill_lines l where l.bill_id = b.id);
  v_expected := public.gebeta_santim((v_summary ->> 'expectedCash')::numeric);
  v_difference := public.gebeta_santim(v_counted) - v_expected;
  if v_difference <> 0 and length(coalesce(v_reason, '')) < 8 then
    perform public.gebeta_error('Explain the cash difference in at least 8 characters before closing.', 'access_denied');
  end if;
  update public.shifts set state = 'closed', counted_cash = public.gebeta_santim(v_counted), expected_cash = v_expected,
    difference = v_difference, difference_reason = case when v_difference = 0 then null else v_reason end,
    closed_by = s.id, closed_at = now()
    where id = cur.id returning * into cur;
  perform public.gebeta_audit('shift closed', cur.number, s.branch_id, jsonb_build_object(
    'expected', public.gebeta_birr(cur.expected_cash), 'counted', public.gebeta_birr(cur.counted_cash),
    'difference', public.gebeta_birr(cur.difference), 'differenceReason', cur.difference_reason));
  return jsonb_build_object('closed', public.gebeta_mp_shift_summary(cur));
end;
$$;

-- Include the explanation in manager's selected-day reconciliation review.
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
      coalesce((select sum(bi.total) from public.bills bi where bi.shift_id = sh.id and bi.status = 'paid'), 0)::bigint as sales,
      coalesce((select count(*) from public.bills bi where bi.shift_id = sh.id and bi.status = 'paid'), 0)::integer as bills,
      coalesce((select sum(pa.amount) from public.payments pa where pa.shift_id = sh.id and pa.status = 'confirmed' and pa.method = 'cash'), 0)::bigint as cash,
      coalesce((select sum(pa.amount) from public.payments pa where pa.shift_id = sh.id and pa.status = 'confirmed' and pa.method = 'digital'), 0)::bigint as digital,
      coalesce((select sum(pa.tip) from public.payments pa where pa.shift_id = sh.id and pa.status = 'confirmed'), 0)::bigint as tips
    from public.shifts sh left join public.staff st on st.id = coalesce(sh.closed_by, sh.opened_by)
    where sh.branch_id = s.branch_id and sh.state = 'closed' and sh.closed_at >= v_from and sh.closed_at < v_until
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', number, 'cashier', cashier, 'closedAt', public.gebeta_ms(closed_at),
      'opening', public.gebeta_birr(opening_cash), 'sales', public.gebeta_birr(sales), 'bills', bills,
      'cash', public.gebeta_birr(cash), 'digital', public.gebeta_birr(digital), 'tips', public.gebeta_birr(tips),
      'expected', public.gebeta_birr(expected_cash), 'counted', public.gebeta_birr(counted_cash),
      'difference', public.gebeta_birr(difference), 'differenceReason', difference_reason
    ) order by closed_at desc), '[]'::jsonb),
    jsonb_build_object('sales', public.gebeta_birr(coalesce(sum(sales), 0)::bigint), 'bills', coalesce(sum(bills), 0),
      'cash', public.gebeta_birr(coalesce(sum(cash), 0)::bigint), 'digital', public.gebeta_birr(coalesce(sum(digital), 0)::bigint),
      'tips', public.gebeta_birr(coalesce(sum(tips), 0)::bigint), 'opening', public.gebeta_birr(coalesce(sum(opening_cash), 0)::bigint),
      'expected', public.gebeta_birr(coalesce(sum(expected_cash), 0)::bigint), 'counted', public.gebeta_birr(coalesce(sum(counted_cash), 0)::bigint),
      'difference', public.gebeta_birr(coalesce(sum(difference), 0)::bigint))
    into v_closings, v_totals from closing_rows;
  return jsonb_build_object('date', v_date, 'closings', v_closings, 'totals', v_totals);
end;
$$;

revoke all on function public.gebeta_manager_cashier_closing(jsonb) from public;
grant execute on function public.gebeta_manager_cashier_closing(jsonb) to anon, authenticated;
