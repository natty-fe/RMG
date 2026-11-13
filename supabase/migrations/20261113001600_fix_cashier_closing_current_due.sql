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
      coalesce(st.name, 'â€”') as cashier,
      coalesce(sh.closed_sales, (select sum(bi.total) from public.bills bi where bi.shift_id = sh.id and bi.status = 'paid'), 0)::bigint as sales,
      coalesce(sh.closed_bills, (select count(*) from public.bills bi where bi.shift_id = sh.id and bi.status = 'paid'), 0)::integer as bills,
      coalesce((select sum(pa.amount) from public.payments pa join public.bills bi on bi.id = pa.bill_id where pa.shift_id = sh.id and bi.status <> 'cancelled' and pa.status = 'confirmed' and pa.method = 'cash'), 0)::bigint as cash,
      coalesce((select sum(pa.amount) from public.payments pa join public.bills bi on bi.id = pa.bill_id where pa.shift_id = sh.id and bi.status <> 'cancelled' and pa.status = 'confirmed' and pa.method = 'digital'), 0)::bigint as digital,
      coalesce((select sum(pa.tip) from public.payments pa where pa.shift_id = sh.id and pa.status = 'confirmed'), 0)::bigint as tips,
      coalesce((select sum(m.amount) from public.shift_cash_movements m where m.shift_id = sh.id and m.kind = 'in'), 0)::bigint as cash_in,
      coalesce((select sum(m.amount) from public.shift_cash_movements m where m.shift_id = sh.id and m.kind = 'out'), 0)::bigint as cash_out,
      coalesce((select jsonb_agg(jsonb_build_object('bill', bi.number, 'table', coalesce('T' || tb.name, bi.type),
        'due', public.gebeta_birr(co.due_at_close),
        'currentDue', public.gebeta_birr((case when bi.status = 'open' then greatest(bi.total - coalesce((select sum(pa.amount - pa.tip) from public.payments pa where pa.bill_id = bi.id and pa.status = 'confirmed'), 0), 0) else 0 end)::bigint),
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

