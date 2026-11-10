-- A QR table session ends once the whole bill is confirmed paid and every ticket is finished.
-- The table moves to cleaning (rather than becoming available) so staff can reset it safely.
create or replace function public.gebeta_sv_close_if_done(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill for update;
  if b.id is null or b.status <> 'open' then
    return;
  end if;
  if exists (select 1 from public.bill_lines where bill_id = b.id)
     and not exists (select 1 from public.tickets where bill_id = b.id and status in ('pending', 'accepted', 'preparing', 'ready'))
     and not exists (select 1 from public.payments where bill_id = b.id and status = 'initiated')
     and public.gebeta_sv_bill_paid(b.id) >= public.gebeta_sv_bill_due(b.id) then
    perform public.gebeta_sv_close_bill(b.id);
    if b.table_id is not null then
      update public.tables set service = 'cleaning' where id = b.table_id and service = 'available';
      perform public.gebeta_sv_visit_end(b.table_id);
    end if;
  end if;
end;
$$;
