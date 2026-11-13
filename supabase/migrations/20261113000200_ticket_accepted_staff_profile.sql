-- Share the kitchen worker who accepted a ticket with the guest and floor staff.
-- Only the worker's public name, profile photo and role are exposed; customer/order-entry
-- identity remains staff-only as before.
create or replace function public.gebeta_sv_ticket_json(t public.tickets, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', t.number, 'type', t.type,
      'table', case when tb.id is not null then 'T' || tb.name end,
      'tableId', tb.key,
      'restaurantId', case when t.taken_by is null then br.key end,
      'status', t.status, 'createdAt', public.gebeta_ms(t.created_at),
      'updatedAt', public.gebeta_ms(t.updated_at),
      'items', coalesce(t.items, '[]'::jsonb),
      'used', coalesce(t.used_stock, t.used, '{}'::jsonb))
    || case when t.accepted_by is not null then jsonb_build_object('acceptedBy',
         (select jsonb_build_object('id', s.staff_id, 'name', s.name, 'photo', s.photo,
                                    'roles', public.gebeta_role_list(s.roles))
          from public.staff s where s.id = t.accepted_by)) else '{}'::jsonb end
    || case when t.note is not null then jsonb_build_object('note', t.note) else '{}'::jsonb end
    || case when t.customer is not null and not p_guest then jsonb_build_object('customer', t.customer) else '{}'::jsonb end
    || case when not p_guest then jsonb_build_object('by', (select s.staff_id from public.staff s where s.id = t.taken_by)) else '{}'::jsonb end
    || case when not p_guest and t.status = 'rejected' and t.rejected_from_status is not null
      then jsonb_build_object('rejectedFromStatus', t.rejected_from_status) else '{}'::jsonb end
  from public.branches br left join public.tables tb on tb.id = t.table_id where br.id = t.branch_id;
$$;

revoke all on function public.gebeta_sv_ticket_json(t public.tickets, p_guest boolean) from public, anon, authenticated;
