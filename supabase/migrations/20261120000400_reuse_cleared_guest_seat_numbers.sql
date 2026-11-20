-- Reuse a seat number after its visit has ended. Locking the table serializes
-- concurrent QR scans so two guests cannot receive the same active seat number.
create or replace function public.gebeta_allocate_guest_seat()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number integer;
begin
  if new.party_label is null then
    return new;
  end if;

  perform 1 from public.tables where id = new.table_id for update;
  update public.tables set shared = true, updated_at = now() where id = new.table_id;

  select candidate
    into v_number
    from generate_series(
      1,
      (select count(*)::integer + 1 from public.visits
       where table_id = new.table_id and ended_at is null
         and party_label ~ '^Seat [0-9]+$')
    ) as candidates(candidate)
   where not exists (
     select 1 from public.visits
      where table_id = new.table_id and ended_at is null
        and party_label = 'Seat ' || candidate::text
   )
   order by candidate
   limit 1;

  new.party_label := 'Seat ' || v_number::text;
  return new;
end;
$$;

revoke all on function public.gebeta_allocate_guest_seat() from public, anon, authenticated;
