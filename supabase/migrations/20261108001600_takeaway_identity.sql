-- Takeaway orders require a signed-in customer. Their ticket identity is taken from the
-- authenticated customer's profile, never from the request JSON.
create or replace function public.gebeta_order_place(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  v_flags jsonb := public.gebeta_sv_flags(br.id);
  v_kind text := coalesce(public.gebeta_sv_str(p -> 'type', 20), 'dinein');
  t public.tables;
  c public.customer_profiles;
  v_profile bigint;
  v_customer jsonb;
  v_result jsonb;
  v_ticket public.tickets;
  v_phone text;
begin
  if not public.gebeta_sv_flag(v_flags, 'open') then
    perform public.gebeta_error('This restaurant isn’t taking orders right now.', 'access_denied');
  end if;
  if v_kind not in ('dinein', 'takeaway') then
    perform public.gebeta_error('Orders are dine-in or takeaway.', 'access_denied');
  end if;

  if v_kind = 'takeaway' then
    if not public.gebeta_sv_flag(v_flags, 'takeaway') then
      perform public.gebeta_error('This restaurant isn’t taking takeaway orders.', 'access_denied');
    end if;
    if auth.uid() is null then
      perform public.gebeta_error('Sign in to place a takeaway order.', 'access_denied');
    end if;
    select * into c from public.customer_profiles where user_id = auth.uid();
    if c.id is null then
      perform public.gebeta_error('Complete your customer profile before ordering takeaway.', 'access_denied');
    end if;
    v_phone := public.gebeta_mp_digits(c.phone);
    if length(v_phone) < 7 then
      perform public.gebeta_error('Add a phone number to your account before ordering takeaway.', 'access_denied');
    end if;
    v_profile := c.id;
    v_customer := jsonb_build_object('name', c.name, 'phone', v_phone);
  elsif auth.uid() is not null then
    select id into v_profile from public.customer_profiles where user_id = auth.uid();
    v_customer := p -> 'customer';
  else
    v_customer := p -> 'customer';
  end if;

  -- Apply the shared per-address limits after rejecting unauthenticated takeaway attempts.
  perform public.gebeta_hit('order:' || v_ip, 60, 600);
  if v_kind = 'takeaway' then
    perform public.gebeta_hit('takeaway:' || v_ip, 10, 600);
  else
    if public.gebeta_sv_str(p -> 'table', 40) is null then
      perform public.gebeta_error('Dine-in orders need a table.', 'access_denied');
    end if;
    t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
    perform public.gebeta_hit('order:table:' || t.id, 40, 600);
    if (select count(*) from public.tickets where table_id = t.id and status = 'pending' and guest_token_hash is not null)
       >= public.gebeta_sv_flag_int(v_flags, 'maxWaiting') then
      perform public.gebeta_error('Your table has several orders waiting for the kitchen. Please wait a moment.', 'access_denied');
    end if;
  end if;

  v_result := public.gebeta_sv_place(br, v_kind, t, p -> 'lines', public.gebeta_sv_str(p -> 'note', 200), v_customer, true,
                                     public.gebeta_sv_str(p -> 'key', 80), null, v_profile);
  if v_result ? 'missing' then
    return public.gebeta_sv_answer(br.id, false, t.id) || jsonb_build_object('missing', v_result -> 'missing');
  end if;
  select * into v_ticket from public.tickets where id = (v_result ->> 'ticket')::bigint;
  return public.gebeta_sv_answer(br.id, false, t.id, array[v_ticket.id])
    || jsonb_build_object('ticket', v_ticket.number, 'token', v_result -> 'token');
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- The AI Edge Function calls this server-side report after authenticating the manager and
-- selecting that manager's active branch. Keep it unavailable to anon/authenticated clients.
grant execute on function public.gebeta_mp_report(bigint, integer, uuid) to service_role;
