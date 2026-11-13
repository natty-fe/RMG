-- Compact, branch-scoped history for Gursha AI. This function is callable only by the
-- service-role Edge Function after it has authenticated an active manager/owner.
create or replace function public.gebeta_ai_business_history(p_branch bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_timezone text;
  v_today date;
  v_all_sales bigint := 0;
  v_all_tax bigint := 0;
  v_all_bills bigint := 0;
  v_today_sales bigint := 0;
  v_today_bills bigint := 0;
  v_today_tax bigint := 0;
  v_yesterday_sales bigint := 0;
  v_yesterday_bills bigint := 0;
  v_yesterday_tax bigint := 0;
  v_tickets bigint := 0;
  v_rejected bigint := 0;
  v_ready_minutes numeric;
begin
  select coalesce(timezone, 'Africa/Addis_Ababa') into v_timezone
  from public.branches where id = p_branch and active;
  if not found then raise exception 'Branch unavailable'; end if;
  v_today := (now() at time zone v_timezone)::date;

  select coalesce(sum(total), 0)::bigint, coalesce(sum(tax), 0)::bigint, count(*)::bigint
    into v_all_sales, v_all_tax, v_all_bills
  from public.bills
  where branch_id = p_branch and status = 'paid' and closed_at is not null;

  select coalesce(sum(total) filter (where (closed_at at time zone v_timezone)::date = v_today), 0)::bigint,
         count(*) filter (where (closed_at at time zone v_timezone)::date = v_today),
         coalesce(sum(tax) filter (where (closed_at at time zone v_timezone)::date = v_today), 0)::bigint,
         coalesce(sum(total) filter (where (closed_at at time zone v_timezone)::date = v_today - 1), 0)::bigint,
         count(*) filter (where (closed_at at time zone v_timezone)::date = v_today - 1),
         coalesce(sum(tax) filter (where (closed_at at time zone v_timezone)::date = v_today - 1), 0)::bigint
    into v_today_sales, v_today_bills, v_today_tax, v_yesterday_sales, v_yesterday_bills, v_yesterday_tax
  from public.bills
  where branch_id = p_branch and status = 'paid'
    and closed_at >= ((v_today - 1)::timestamp at time zone v_timezone)
    and closed_at < ((v_today + 1)::timestamp at time zone v_timezone);

  select count(*)::bigint,
         count(*) filter (where status in ('rejected', 'cancelled'))::bigint,
         round(avg(extract(epoch from ready_at - created_at) / 60)::numeric, 1)
    into v_tickets, v_rejected, v_ready_minutes
  from public.tickets where branch_id = p_branch;

  return jsonb_build_object(
    'timezone', v_timezone,
    'today', jsonb_build_object(
      'date', v_today::text, 'sales', public.gebeta_birr(v_today_sales), 'bills', v_today_bills,
      'tax', public.gebeta_birr(v_today_tax),
      'average_bill', case when v_today_bills > 0 then round(v_today_sales / 100.0 / v_today_bills, 2) else 0 end),
    'yesterday', jsonb_build_object(
      'date', (v_today - 1)::text, 'sales', public.gebeta_birr(v_yesterday_sales), 'bills', v_yesterday_bills,
      'tax', public.gebeta_birr(v_yesterday_tax),
      'average_bill', case when v_yesterday_bills > 0 then round(v_yesterday_sales / 100.0 / v_yesterday_bills, 2) else 0 end),
    'all_time', jsonb_build_object(
      'sales', public.gebeta_birr(v_all_sales), 'bills', v_all_bills,
      'tax', public.gebeta_birr(v_all_tax),
      'average_bill', case when v_all_bills > 0 then round(v_all_sales / 100.0 / v_all_bills, 2) else 0 end,
      'cash', public.gebeta_birr(coalesce((select sum(p.amount) from public.payments p join public.bills b on b.id = p.bill_id
        where p.branch_id = p_branch and b.status = 'paid' and p.status = 'confirmed' and p.method = 'cash'), 0)::bigint),
      'digital', public.gebeta_birr(coalesce((select sum(p.amount) from public.payments p join public.bills b on b.id = p.bill_id
        where p.branch_id = p_branch and b.status = 'paid' and p.status = 'confirmed' and p.method = 'digital'), 0)::bigint)),
    'daily_sales_last_30_days', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.day::text, 'sales', public.gebeta_birr(coalesce(s.sales, 0)::bigint),
        'bills', coalesce(s.bills, 0), 'tax', public.gebeta_birr(coalesce(s.tax, 0)::bigint)) order by d.day)
      from generate_series(v_today - 29, v_today, interval '1 day') as d(day)
      left join (
        select (closed_at at time zone v_timezone)::date as day, sum(total)::bigint as sales,
               count(*)::bigint as bills, sum(tax)::bigint as tax
        from public.bills where branch_id = p_branch and status = 'paid'
          and closed_at >= ((v_today - 29)::timestamp at time zone v_timezone)
          and closed_at < ((v_today + 1)::timestamp at time zone v_timezone)
        group by 1
      ) s on s.day = d.day::date
    ), '[]'::jsonb),
    'best_sellers_all_time', coalesce((
      select jsonb_agg(jsonb_build_object('dish', coalesce(l.label ->> 'en', l.label ->> 'am', 'Item'),
        'quantity', l.quantity, 'sales', public.gebeta_birr(l.sales)) order by l.sales desc)
      from (
        select bl.dish_id, (array_agg(bl.label order by bl.id desc))[1] as label,
               sum(bl.qty)::numeric(12,3) as quantity, sum(bl.total)::bigint as sales
        from public.bill_lines bl join public.bills b on b.id = bl.bill_id
        where bl.branch_id = p_branch and b.status = 'paid' and bl.kind = 'item'
        group by bl.dish_id having sum(bl.qty) > 0
        order by sum(bl.total) desc limit 10
      ) l
    ), '[]'::jsonb),
    'operations_all_time', jsonb_build_object('orders', v_tickets, 'rejected_or_cancelled_orders', v_rejected,
      'average_kitchen_ready_minutes', v_ready_minutes)
  );
end;
$$;

revoke all on function public.gebeta_ai_business_history(bigint) from public, anon, authenticated;
grant execute on function public.gebeta_ai_business_history(bigint) to service_role;
