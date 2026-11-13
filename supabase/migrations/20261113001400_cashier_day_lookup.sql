-- Let a cashier or manager look up a closed till by calendar day without
-- limiting the lookup to the latest few sessions.
create or replace function public.gebeta_shift_history(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_limit integer := least(greatest(coalesce(public.gebeta_mp_id(p -> 'limit'), 10), 1), 50);
  v_day date;
begin
  if nullif(p ->> 'day', '') is not null then
    v_day := (p ->> 'day')::date;
    return jsonb_build_object('shifts', coalesce((
      select jsonb_agg(public.gebeta_mp_shift_summary(x) order by x.closed_at desc)
      from (select * from public.shifts where branch_id = s.branch_id and state in ('open', 'closed')
        and (('cashier' = any(s.roles) and not ('manager' = any(s.roles) or 'owner' = any(s.roles))) is false
             or opened_by = s.id or closed_by = s.id)
        and (coalesce(closed_at, opened_at) at time zone 'Africa/Addis_Ababa')::date = v_day
        order by coalesce(closed_at, opened_at) desc limit v_limit) x), '[]'::jsonb));
  end if;

  return jsonb_build_object('shifts', coalesce((
    select jsonb_agg(public.gebeta_mp_shift_summary(x) order by x.closed_at desc)
    from (select * from public.shifts where branch_id = s.branch_id and state = 'closed'
      and (('cashier' = any(s.roles) and not ('manager' = any(s.roles) or 'owner' = any(s.roles))) is false
           or opened_by = s.id or closed_by = s.id)
      order by closed_at desc limit v_limit) x), '[]'::jsonb));
end;
$$;

revoke all on function public.gebeta_shift_history(jsonb) from public;
grant execute on function public.gebeta_shift_history(jsonb) to anon, authenticated;
