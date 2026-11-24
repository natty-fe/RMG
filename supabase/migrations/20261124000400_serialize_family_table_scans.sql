-- Serialize simultaneous first scans into one family visit. A second scanner
-- must choose family join or explicitly request a separate seat. The shared
-- family visit has no seat label; numbered seats are only separate parties.
update public.visits v
set party_label = null
from public.tables t
where v.table_id = t.id
  and t.shared
  and v.ended_at is null
  and v.code = t.party_code
  and v.party_label = 'Seat 1';

create or replace function public.gebeta_table_join(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches;
  t public.tables;
  v public.visits;
  v_existing public.visits;
  v_code text := public.gebeta_sv_str(p -> 'code', 10);
  v_visit text := public.gebeta_sv_str(p -> 'visit', 100);
  v_device text := public.gebeta_sv_str(p -> 'device_key', 200);
  v_device_hash text;
  v_separate boolean := coalesce((p ->> 'separate')::boolean, false);
  v_had_visits boolean;
  v_label text;
  v_new_code text;
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  -- This row lock makes the first-visit decision atomic across concurrent scans.
  perform 1 from public.tables tb where tb.id = t.id for update;
  select * into t from public.tables tb where tb.id = t.id;
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code is not valid. Ask your waiter.', 'access_denied');
  end if;

  if v_visit is not null then
    select * into v from public.visits where table_id = t.id and ended_at is null
      and public.gebeta_sv_same(token, v_visit) limit 1;
    if v.id is not null then v_existing := v; end if;
    -- Reopening the current visit with its code leaves the guest in that party.
    if v.id is not null and (v_code is null or public.gebeta_sv_same(v.code, v_code)) then
      return jsonb_build_object('visit', v.token, 'code', v.code, 'partyLabel', v.party_label);
    end if;
  end if;

  select exists (select 1 from public.visits pv
    where pv.table_id = t.id and pv.ended_at is null
      and (pv.party_label is not null or not (pv.started_at < now() - interval '6 hours'
        and not exists (select 1 from public.bills b where b.visit_id = pv.id and b.status = 'open')
        and not exists (select 1 from public.tickets tk where tk.visit_id = pv.id and tk.status in ('pending','accepted','preparing','ready')))))
    into v_had_visits;

  -- A matching family code always reuses the existing family visit.
  if v_code is not null then
    select * into v from public.visits where table_id = t.id and ended_at is null
      and public.gebeta_sv_same(code, v_code) limit 1;
    if v.id is null and public.gebeta_sv_same(t.party_code, v_code) then
      select * into v from public.visits where table_id = t.id and ended_at is null and party_label is null order by id limit 1;
    end if;
    if v.id is null then return '{"needCode":true,"wrong":true}'::jsonb; end if;

    -- Retire a temporary, untouched private visit if this same device switches
    -- to the family visit. Keep any visit that has orders, bills, or requests.
    if v_existing.id is not null and v_existing.id <> v.id
       and not exists (select 1 from public.tickets tk where tk.visit_id = v_existing.id)
       and not exists (select 1 from public.bills b where b.visit_id = v_existing.id)
       and not exists (select 1 from public.requests r where r.visit_id = v_existing.id and r.kind <> 'seat') then
      update public.requests set done = true, resolved_at = now()
       where visit_id = v_existing.id and kind = 'seat' and not done;
      update public.visits set ended_at = now()
       where id = v_existing.id and table_id = t.id and ended_at is null;
    end if;
  else
    -- Do not silently create a new seat for a concurrent scan. Return the
    -- family-choice screen; only its explicit separate-seat action may create
    -- another party.
    if v_had_visits and not v_separate then
      return '{"needCode":true,"hasActiveVisit":true}'::jsonb;
    end if;

    if v_had_visits or v_separate then
      if v_device is null or length(v_device) < 16 then
        perform public.gebeta_error('Could not identify this device. Please scan the table QR code again.', 'access_denied');
      end if;
      v_device_hash := public.gebeta_hash(v_device);
      select * into v_existing from public.visits
        where table_id = t.id and ended_at is null and device_hash = v_device_hash limit 1;
      if v_existing.id is not null then v := v_existing;
      else
        select 'Seat ' || (coalesce(max((substring(party_label from '^Seat ([0-9]+)$'))::int), 0) + 1)
          into v_label from public.visits where table_id = t.id and ended_at is null and party_label is not null;
        loop
          v_new_code := lpad(floor(random() * 10000)::int::text, 4, '0');
          exit when v_new_code <> t.party_code and not exists (
            select 1 from public.visits where table_id = t.id and ended_at is null and code = v_new_code
          );
        end loop;
        insert into public.visits (branch_id, table_id, party_label, device_hash, code)
        values (br.id, t.id, v_label, v_device_hash, v_new_code) returning * into v;
      end if;
    elsif t.shared then
      v := public.gebeta_sv_visit_ensure(t);
      update public.visits set party_label = null, code = t.party_code where id = v.id returning * into v;
    else
      v := public.gebeta_sv_visit_ensure(t);
      update public.visits set code = t.party_code where id = v.id returning * into v;
    end if;
  end if;

  if auth.uid() is not null then
    insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', v.code, 'partyLabel', v.party_label);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

revoke all on function public.gebeta_table_join(jsonb) from public;
grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;
