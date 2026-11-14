-- A table transfer follows the guests, orders, bill and open calls to the destination.
-- The source table is immediately available again; it is not a checkout/cleaning action.
create or replace function public.gebeta_sv_retarget(src public.tables, dst public.tables) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  update public.tickets
     set table_id = dst.id
   where table_id = src.id and status in ('pending', 'accepted', 'preparing', 'ready');
  update public.requests set table_id = dst.id where table_id = src.id and not done;
  update public.tables
     set waiter_id = coalesce(waiter_id, src.waiter_id), service = 'available'
   where id = dst.id;
  update public.tables set service = 'available' where id = src.id;
  if (public.gebeta_sv_visit_of(dst.id)).id is null then
    update public.visits set table_id = dst.id where table_id = src.id and ended_at is null;
  end if;
  perform public.gebeta_sv_visit_end(src.id);
end;
$$;
