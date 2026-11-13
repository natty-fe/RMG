-- Show confirmed gratuities on the assigned waiter's own history.
create or replace function public.gebeta_staff_history(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '8s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_days integer := public.gebeta_mp_id(p -> 'days');
  v_timezone text;
  v_today date;
  v_from timestamptz;
  v_until timestamptz;
begin
  select coalesce(nullif(b.timezone, ''), 'Africa/Addis_Ababa') into v_timezone
    from public.branches b where b.id = s.branch_id;
  v_timezone := coalesce(v_timezone, 'Africa/Addis_Ababa');
  v_today := (now() at time zone v_timezone)::date;
  if v_days = 0 then
    v_from := ((v_today - 1)::timestamp at time zone v_timezone);
    v_until := (v_today::timestamp at time zone v_timezone);
  else
    v_days := least(greatest(coalesce(v_days, 30), 1), 90);
    v_from := ((v_today - (v_days - 1))::timestamp at time zone v_timezone);
    v_until := ((v_today + 1)::timestamp at time zone v_timezone);
  end if;

  if 'waiter' = any(s.roles) and not ('cashier' = any(s.roles)) then
    perform public.gebeta_need(s, array['waiter']);
    return jsonb_build_object(
      'kind', 'waiter',
      'tickets', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.number, 'table', case when tb.id is null then null else 'T' || tb.name end,
          'tableId', tb.key, 'type', t.type, 'status', t.status,
          'createdAt', public.gebeta_ms(t.created_at), 'updatedAt', public.gebeta_ms(t.updated_at),
          'acceptedAt', public.gebeta_ms(t.accepted_at), 'readyAt', public.gebeta_ms(t.ready_at),
          'completedAt', public.gebeta_ms(t.completed_at), 'items', t.items, 'note', t.note,
          'rejectedFromStatus', t.rejected_from_status
        ) order by t.created_at desc)
        from (select * from public.tickets t0 where t0.branch_id = s.branch_id
          and (t0.taken_by = s.id or exists (select 1 from public.bills b0 where b0.id = t0.bill_id and b0.waiter_id = s.id))
          and t0.created_at >= v_from and t0.created_at < v_until
          order by t0.created_at desc limit 200) t
        left join public.tables tb on tb.id = t.table_id
      ), '[]'::jsonb),
      'tips', coalesce((
        select jsonb_agg(jsonb_build_object(
          'bill', b.number,
          'table', case when tb.id is null then null else 'T' || tb.name end,
          'tip', pmt.tip,
          'at', public.gebeta_ms(coalesce(pmt.confirmed_at, pmt.created_at))
        ) order by coalesce(pmt.confirmed_at, pmt.created_at) desc)
        from (select * from public.payments p0 where p0.branch_id = s.branch_id
          and p0.tip_waiter_id = s.id and p0.tip > 0 and p0.status = 'confirmed'
          and coalesce(p0.confirmed_at, p0.created_at) >= v_from
          and coalesce(p0.confirmed_at, p0.created_at) < v_until
          order by coalesce(p0.confirmed_at, p0.created_at) desc limit 200) pmt
        join public.bills b on b.id = pmt.bill_id
        left join public.tables tb on tb.id = b.table_id
      ), '[]'::jsonb)
    );
  end if;

  if ('kitchen' = any(s.roles) or 'barista' = any(s.roles)) and not ('cashier' = any(s.roles)) then
    perform public.gebeta_need(s, array['kitchen', 'barista']);
    return jsonb_build_object('kind', 'kitchen', 'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.number, 'table', case when tb.id is null then null else 'T' || tb.name end,
        'tableId', tb.key, 'type', t.type, 'status', t.status,
        'createdAt', public.gebeta_ms(t.created_at), 'updatedAt', public.gebeta_ms(t.updated_at),
        'acceptedAt', public.gebeta_ms(t.accepted_at), 'readyAt', public.gebeta_ms(t.ready_at),
        'completedAt', public.gebeta_ms(t.completed_at), 'items', t.items, 'note', t.note,
        'rejectedFromStatus', t.rejected_from_status
      ) order by t.created_at desc)
      from (select * from public.tickets t0 where t0.branch_id = s.branch_id and t0.accepted_by = s.id
        and t0.created_at >= v_from and t0.created_at < v_until
        order by t0.created_at desc limit 200) t
      left join public.tables tb on tb.id = t.table_id
    ), '[]'::jsonb));
  end if;

  perform public.gebeta_need(s, array['cashier']);
  return jsonb_build_object('kind', 'cashier', 'payments', coalesce((
    select jsonb_agg(jsonb_build_object(
      'key', pmt.key, 'payer', pmt.payer, 'amount', pmt.amount, 'tip', pmt.tip,
      'method', pmt.method, 'provider', pmt.provider, 'ref', pmt.ref, 'status', pmt.status,
      'reason', pmt.reason, 'createdAt', public.gebeta_ms(pmt.created_at),
      'confirmedAt', public.gebeta_ms(pmt.confirmed_at), 'reversedAt', public.gebeta_ms(pmt.reversed_at),
      'at', public.gebeta_ms(coalesce(pmt.confirmed_at, pmt.reversed_at, pmt.created_at)),
      'bill', b.number, 'table', case when tb.id is null then null else 'T' || tb.name end
    ) order by coalesce(pmt.confirmed_at, pmt.reversed_at, pmt.created_at) desc)
    from (select * from public.payments where branch_id = s.branch_id
      and (taken_by = s.id or confirmed_by = s.id)
      and coalesce(confirmed_at, reversed_at, created_at) >= v_from
      and coalesce(confirmed_at, reversed_at, created_at) < v_until
      order by coalesce(confirmed_at, reversed_at, created_at) desc limit 200) pmt
    join public.bills b on b.id = pmt.bill_id
    left join public.tables tb on tb.id = b.table_id
  ), '[]'::jsonb));
end;
$$;

revoke all on function public.gebeta_staff_history(jsonb) from public;
grant execute on function public.gebeta_staff_history(jsonb) to anon, authenticated;
