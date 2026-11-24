-- Preserve visit labels when staff changes whether a table is shared.
-- Labels are referenced by guest sessions and displayed with their orders and bills.
create or replace function public.gebeta_table_shared(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  t public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), true);
  v_shared boolean;
  v_visit public.visits;
  v_number integer;
begin
  if jsonb_typeof(p -> 'shared') is distinct from 'boolean' then
    perform public.gebeta_error('Choose whether this table is shared.', 'access_denied');
  end if;
  v_shared := (p ->> 'shared')::boolean;

  perform 1 from public.tables where id = t.id for update;
  update public.tables set shared = v_shared, updated_at = now()
   where id = t.id and branch_id = br.id;

  -- Label only visits that have not received a seat yet. Existing guests keep
  -- the same seat identity when sharing is enabled again.
  if v_shared then
    for v_visit in
      select * from public.visits
       where table_id = t.id and ended_at is null and party_label is null
       order by started_at, id
    loop
      select candidate into v_number
        from generate_series(1, (select count(*)::integer + 1 from public.visits
          where table_id = t.id and ended_at is null)) as candidates(candidate)
       where not exists (
         select 1 from public.visits
          where table_id = t.id and ended_at is null
            and party_label = 'Seat ' || candidate::text
       )
       order by candidate limit 1;

      update public.visits
         set party_label = 'Seat ' || v_number::text
       where id = v_visit.id;
    end loop;
  end if;

  perform public.gebeta_audit('table.shared', t.key, br.id, jsonb_build_object('shared', v_shared));
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_table_shared(jsonb) from public;
grant execute on function public.gebeta_table_shared(jsonb) to authenticated;
