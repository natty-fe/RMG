-- Role-scoped history for waiters and cashiers. Managers already have branch-wide reports.
-- All event dates are returned as epoch milliseconds, matching the staff app's ticket/payment data.

create or replace function public.gebeta_shift_history(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_limit integer := least(greatest(coalesce(public.gebeta_mp_id(p -> 'limit'), 10), 1), 50);
begin
  return jsonb_build_object('shifts', coalesce((
    select jsonb_agg(public.gebeta_mp_shift_summary(x) order by x.closed_at desc)
    from (select * from public.shifts where branch_id = s.branch_id and state = 'closed'
      and (('cashier' = any(s.roles) and not ('manager' = any(s.roles) or 'owner' = any(s.roles))) is false
           or opened_by = s.id or closed_by = s.id)
      order by closed_at desc limit v_limit) x), '[]'::jsonb));
end;
$$;

-- Waiters see tickets from their tables or ones they sent; cashiers see payments they took or confirmed.
create or replace function public.gebeta_staff_history(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '8s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_days integer := least(greatest(coalesce(public.gebeta_mp_id(p -> 'days'), 30), 1), 90)::integer;
begin
  if 'waiter' = any(s.roles) and not ('cashier' = any(s.roles)) then
    perform public.gebeta_need(s, array['waiter']);
    return jsonb_build_object('kind', 'waiter', 'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.number,
        'table', case when tb.id is null then null else 'T' || tb.name end,
        'tableId', tb.key,
        'type', t.type,
        'status', t.status,
        'createdAt', public.gebeta_ms(t.created_at),
        'updatedAt', public.gebeta_ms(t.updated_at),
        'acceptedAt', public.gebeta_ms(t.accepted_at),
        'readyAt', public.gebeta_ms(t.ready_at),
        'completedAt', public.gebeta_ms(t.completed_at),
        'items', t.items,
        'note', t.note,
        'rejectedFromStatus', t.rejected_from_status
      ) order by t.created_at desc)
      from (select * from public.tickets t0 where t0.branch_id = s.branch_id
        and (t0.taken_by = s.id or exists (select 1 from public.bills b0 where b0.id = t0.bill_id and b0.waiter_id = s.id))
        and t0.created_at >= now() - make_interval(days => v_days) order by t0.created_at desc limit 200) t
      left join public.tables tb on tb.id = t.table_id), '[]'::jsonb));
  end if;

  perform public.gebeta_need(s, array['cashier']);
  return jsonb_build_object('kind', 'cashier', 'payments', coalesce((
    select jsonb_agg(jsonb_build_object(
      'key', pmt.key,
      'payer', pmt.payer,
      'amount', pmt.amount,
      'method', pmt.method,
      'provider', pmt.provider,
      'ref', pmt.ref,
      'status', pmt.status,
      'reason', pmt.reason,
      'createdAt', public.gebeta_ms(pmt.created_at),
      'confirmedAt', public.gebeta_ms(pmt.confirmed_at),
      'reversedAt', public.gebeta_ms(pmt.reversed_at),
      'at', public.gebeta_ms(coalesce(pmt.confirmed_at, pmt.reversed_at, pmt.created_at)),
      'bill', b.number,
      'table', case when tb.id is null then null else 'T' || tb.name end
    ) order by coalesce(pmt.confirmed_at, pmt.reversed_at, pmt.created_at) desc)
    from (select * from public.payments where branch_id = s.branch_id
      and (taken_by = s.id or confirmed_by = s.id)
      and coalesce(confirmed_at, reversed_at, created_at) >= now() - make_interval(days => v_days)
      order by coalesce(confirmed_at, reversed_at, created_at) desc limit 200) pmt
    join public.bills b on b.id = pmt.bill_id
    left join public.tables tb on tb.id = b.table_id), '[]'::jsonb));
end;
$$;

revoke all on function public.gebeta_staff_history(jsonb) from public;
grant execute on function public.gebeta_staff_history(jsonb) to anon, authenticated;
