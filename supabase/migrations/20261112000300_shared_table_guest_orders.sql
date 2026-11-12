-- Guests at one valid table visit can follow every ticket from that visit.
-- Per-device guest tokens still limit private ticket history and cancellation rights.
create or replace function public.gebeta_sv_service_json(
  p_branch bigint,
  p_staff boolean,
  p_table bigint default null,
  p_tickets bigint[] default '{}'
) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when p_staff then jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, false) order by t.id) from public.tickets t
                           where t.branch_id = p_branch and (t.status in ('pending', 'accepted', 'preparing', 'ready') or t.created_at >= now() - interval '24 hours')), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, false) order by b.id) from public.bills b
                         where b.branch_id = p_branch and (b.status = 'open' or b.updated_at >= now() - interval '24 hours')), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where r.branch_id = p_branch and (not r.done or r.created_at >= now() - interval '24 hours')), '[]'::jsonb))
  else jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, true) || jsonb_build_object(
                             'shared', p_table is not null and t.table_id = p_table and t.visit_id = (
                               select v.id from public.visits v where v.table_id = p_table and v.ended_at is null limit 1
                             )) order by t.id) from public.tickets t
                           where t.branch_id = p_branch
                             and (t.id = any(coalesce(p_tickets, '{}'))
                                  or (p_table is not null and t.table_id = p_table and t.visit_id = (
                                    select v.id from public.visits v where v.table_id = p_table and v.ended_at is null limit 1
                                  )))), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, true) order by b.id) from public.bills b
                         where p_table is not null and b.branch_id = p_branch and b.table_id = p_table and b.status = 'open'), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where p_table is not null and r.branch_id = p_branch and r.table_id = p_table and not r.done), '[]'::jsonb))
  end;
$$;
