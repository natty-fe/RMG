-- Correct restaurant-local report windows. Yesterday is [yesterday midnight, today midnight),
-- while positive ranges include today and the preceding N-1 calendar days.
create or replace function public.gebeta_mp_report(p_branch bigint, p_days integer, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  b public.branches;
  v_yesterday boolean := coalesce(p_days, 1) = 0;
  v_days integer := greatest(1, least(coalesce(nullif(p_days, 0), 1), 92));
  v_today date;
  v_from date;
  v_start timestamptz;
  v_until timestamptz;
  v_tz text;
  v_paid bigint[];
  v_sales bigint;
  v_bills integer;
  v_kitchen jsonb;
  v_sold jsonb;
begin
  select * into b from public.branches where id = p_branch;
  v_tz := coalesce(b.timezone, 'Africa/Addis_Ababa');
  v_today := (now() at time zone v_tz)::date;
  v_from := v_today - case when v_yesterday then 1 else v_days - 1 end;
  v_start := v_from::timestamp at time zone v_tz;
  if v_yesterday then
    v_until := v_today::timestamp at time zone v_tz;
  end if;

  select coalesce(array_agg(id), '{}'), coalesce(sum(total), 0), count(*) into v_paid, v_sales, v_bills
  from public.bills where branch_id = p_branch and status = 'paid' and closed_at >= v_start
    and (v_until is null or closed_at < v_until);

  -- What sold: per dish, with the recipe's estimated food cost
  with sold as (
    select l.dish_id, sum(l.qty) as qty, sum(l.total)::bigint as revenue
    from public.bill_lines l
    where l.bill_id = any(v_paid) and l.kind = 'item' and l.dish_id is not null
    group by l.dish_id having sum(l.qty) > 0),
  costed as (
    select d.key, d.name, s.qty, s.revenue,
      (select coalesce(sum(coalesce(sup.cost, 0)), 0) from jsonb_array_elements(case when jsonb_typeof(d.recipe) = 'array' then d.recipe else '[]' end) r
         left join public.ingredients i on i.branch_id = p_branch and i.key = r ->> 'ing'
         left join public.ingredient_supply sup on sup.ingredient_id = i.id) as unit_cost,
      (select count(*) > 0 and bool_and(sup.cost is not null) from jsonb_array_elements(case when jsonb_typeof(d.recipe) = 'array' then d.recipe else '[]' end) r
         left join public.ingredients i on i.branch_id = p_branch and i.key = r ->> 'ing'
         left join public.ingredient_supply sup on sup.ingredient_id = i.id) as complete
    from sold s join public.dishes d on d.id = s.dish_id)
  select jsonb_build_object(
    'best', coalesce((select jsonb_agg(x.j order by x.revenue desc, x.key) from (
        select c.key, c.revenue, jsonb_build_object('id', c.key, 'name', c.name, 'qty', c.qty, 'revenue', public.gebeta_birr(c.revenue),
          'foodCost', round(c.unit_cost * c.qty / 100.0, 2), 'costComplete', coalesce(c.complete, false)) as j
        from costed c order by c.revenue desc, c.key limit 10) x), '[]'::jsonb),
    'most', (select jsonb_build_object('id', c.key, 'name', c.name, 'qty', c.qty) from costed c order by c.qty desc, c.key desc limit 1),
    'least', (select jsonb_build_object('id', c.key, 'name', c.name, 'qty', c.qty) from costed c order by c.qty, c.key limit 1))
  into v_sold;

  select jsonb_build_object(
    'tickets', count(*),
    'timed', count(*) filter (where ready_at is not null),
    'avgReadyMinutes', round((avg(extract(epoch from ready_at - created_at) / 60) filter (where ready_at is not null))::numeric, 1),
    'slowest', round((max(extract(epoch from ready_at - created_at) / 60) filter (where ready_at is not null))::numeric, 1),
    'rejected', count(*) filter (where status = 'rejected'),
    'cancelled', count(*) filter (where status = 'cancelled'))
  into v_kitchen
  from public.tickets where branch_id = p_branch and created_at >= v_start
    and (v_until is null or created_at < v_until);

  return jsonb_build_object(
    'days', case when v_yesterday then 0 else v_days end,
    'from', v_from::text,
    'kpis', jsonb_build_object(
      'sales', public.gebeta_birr(v_sales),
      'bills', v_bills,
      'average', case when v_bills > 0 then round(v_sales / 100.0 / v_bills, 2) else 0 end,
      'tax', public.gebeta_birr((select coalesce(sum(tax), 0) from public.bills where id = any(v_paid))::bigint),
      'open', (select count(*) from public.bills x where x.branch_id = p_branch and x.status = 'open'
               and exists (select 1 from public.bill_lines l where l.bill_id = x.id)),
      'rejected', (v_kitchen ->> 'rejected')::int + (v_kitchen ->> 'cancelled')::int),
    'series', case when v_days = 1 then
        (select jsonb_agg(jsonb_build_object('key', lpad(h::text, 2, '0'), 'label', lpad(h::text, 2, '0') || ':00',
           'sales', public.gebeta_birr(coalesce(t.sales, 0)::bigint), 'bills', coalesce(t.bills, 0)) order by h)
         from generate_series(0, 23) h
         left join (select extract(hour from closed_at at time zone v_tz)::int as hr, sum(total) as sales, count(*) as bills
                    from public.bills where id = any(v_paid) group by 1) t on t.hr = h)
      else
        (select jsonb_agg(jsonb_build_object('key', dd::date::text, 'label', dd::date::text,
           'sales', public.gebeta_birr(coalesce(t.sales, 0)::bigint), 'bills', coalesce(t.bills, 0)) order by dd)
         from generate_series(v_from, v_today, interval '1 day') dd
         left join (select (closed_at at time zone v_tz)::date as dy, sum(total) as sales, count(*) as bills
                    from public.bills where id = any(v_paid) group by 1) t on t.dy = dd::date)
      end,
    'best', v_sold -> 'best',
    'mostOrdered', v_sold -> 'most',
    'leastOrdered', v_sold -> 'least',
    'methods', jsonb_build_object(
      'cash', public.gebeta_birr((select coalesce(sum(amount), 0) from public.payments where bill_id = any(v_paid) and status = 'confirmed' and method = 'cash')::bigint),
      'digital', public.gebeta_birr((select coalesce(sum(amount), 0) from public.payments where bill_id = any(v_paid) and status = 'confirmed' and method = 'digital')::bigint)),
    'waiters', coalesce((select jsonb_agg(jsonb_build_object('id', w.staff_id, 'name', w.name, 'bills', w.bills, 'sales', public.gebeta_birr(w.sales)) order by w.sales desc)
                         from (select st.staff_id, st.name, count(*) as bills, sum(x.total)::bigint as sales
                               from public.bills x join public.staff st on st.id = x.waiter_id
                               where x.id = any(v_paid) group by st.staff_id, st.name) w), '[]'::jsonb),
    'kitchen', v_kitchen,
    'corrections', coalesce((select jsonb_agg(c.j order by (c.j ->> 'at')::bigint desc) from (
        select j from (
          (select jsonb_build_object('kind', 'reversed', 'bill', x.number, 'amount', public.gebeta_birr(p.amount), 'reason', coalesce(p.reason, ''),
                    'by', coalesce(st.name, ''), 'at', public.gebeta_ms(p.reversed_at)) as j
           from public.payments p join public.bills x on x.id = p.bill_id left join public.staff st on st.id = p.reversed_by
           where p.branch_id = p_branch and p.status = 'reversed' and p.reversed_at >= v_start
             and (v_until is null or p.reversed_at < v_until) order by p.reversed_at desc limit 20)
          union all
          (select jsonb_build_object('kind', 'credit_note', 'bill', n.data -> 'bill', 'amount', coalesce(n.data -> 'totals' -> 'total', '0'::jsonb),
                    'reason', coalesce(o.cancel_reason, ''), 'by', coalesce(st.name, ''), 'at', public.gebeta_ms(n.issued_at))
           from public.fiscal_documents n left join public.fiscal_documents o on o.id = n.original_id left join public.staff st on st.id = n.created_by
           where n.branch_id = p_branch and n.kind = 'credit_note' and n.issued_at >= v_start
             and (v_until is null or n.issued_at < v_until) order by n.issued_at desc limit 20)
          union all
          (select jsonb_build_object('kind', a.kind, 'bill', x.number, 'amount', public.gebeta_birr(a.amount), 'reason', a.reason,
                    'by', coalesce(st.name, ''), 'at', public.gebeta_ms(a.created_at))
           from public.adjustments a join public.bills x on x.id = a.bill_id left join public.staff st on st.id = a.staff_id
           where a.branch_id = p_branch and a.created_at >= v_start
             and (v_until is null or a.created_at < v_until) order by a.created_at desc limit 20)
        ) u order by (j ->> 'at')::bigint desc limit 20) c), '[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id', s.number, 'closedAt', public.gebeta_ms(s.closed_at), 'by', coalesce(st.name, ''),
                          'expected', public.gebeta_birr(s.expected_cash), 'counted', public.gebeta_birr(s.counted_cash),
                          'difference', public.gebeta_birr(s.difference)) order by s.closed_at desc)
                        from (select * from public.shifts where branch_id = p_branch and state = 'closed' and closed_at >= v_start
                                and (v_until is null or closed_at < v_until)
                              order by closed_at desc limit 31) s
                        left join public.staff st on st.id = coalesce(s.closed_by, s.opened_by)), '[]'::jsonb),
    -- Stock that is low now (what is on order counts), as Odoo's purchasing suggestions
    'low', coalesce((select jsonb_agg(jsonb_build_object('ingredient', i.key, 'name', i.name, 'onHand', l.on_hand, 'coming', l.coming,
                       'qty', round(i.full_level - (l.on_hand + l.coming)), 'price', public.gebeta_birr(coalesce(sup.cost, 0)))
                       order by sup.supplier_id nulls first, i.sequence, i.id)
                     from public.ingredients i
                     left join public.ingredient_supply sup on sup.ingredient_id = i.id
                     cross join lateral (select coalesce((select on_hand from public.ingredient_stock where ingredient_id = i.id), 0) as on_hand,
                                                coalesce((select sum(greatest(pl.qty - pl.received, 0)) from public.purchase_order_lines pl
                                                          join public.purchase_orders po on po.id = pl.order_id
                                                          where pl.ingredient_id = i.id and po.state in ('draft', 'ordered', 'partial')), 0) as coming) l
                     where i.branch_id = p_branch and i.active
                       and l.on_hand + l.coming <= i.low_level and i.full_level > l.on_hand + l.coming), '[]'::jsonb),
    -- Only the branches this person manages themself, when there is more than one
    'branches', coalesce((select case when count(*) > 1 then jsonb_agg(jsonb_build_object('id', ob.key, 'name', ob.name ->> 'en',
                            'sales', public.gebeta_birr((select coalesce(sum(x.total), 0) from public.bills x
                                                         where x.branch_id = ob.id and x.status = 'paid' and x.closed_at >= v_start
                                                           and (v_until is null or x.closed_at < v_until))::bigint))
                            order by ob.name ->> 'en') end
                          from public.branches ob
                          where ob.active and exists (select 1 from public.staff ms where ms.branch_id = ob.id and ms.user_id = p_user and ms.active
                                                      and (ms.roles && array['manager', 'owner']))), '[]'::jsonb));
end;
$$;

