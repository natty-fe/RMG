-- RMG on Supabase: security fixes found in the pre-production review of parts 1-4
-- (20261108000100 ... 20261108001200). Earlier files are left as they are; everything here is
-- `create or replace` / idempotent, and every route keeps the answer shape the app relies on.
--
-- What changes
--  1. Grants: no table sequence is usable by the API roles (branch_posts_id_seq still was), the old
--     marketing helper prune_ai_requests() is no longer callable by anon/authenticated, and new
--     functions, tables and sequences made by `postgres` in public are no longer exposed to the API
--     roles by default (each route already grants itself explicitly).
--  2. Order retries (request keys): a key only counts as a retry from where the order came from
--     (same table and visit, same takeaway phone, or staff at the same table). Before, a guest at
--     any table, or a takeaway caller with no QR code at all, who knew another order's key got that
--     order back with a fresh token: they could follow and cancel it, and the real guest lost theirs.
--  3. PIN sign-in: wrong PINs also count per person across all devices (10 per 10 minutes, 30 a
--     day), so a manager who trusts many tablets can't guess the owner's 4-digit PIN; an unknown
--     device gets the same answer for every staff ID (no enumeration, no lock-out of real people);
--     a banned login never gets a PIN session; a new PIN clears the count. The daily count survives
--     the rate-limit cleanup.
--  4. Shared logins: a manager can no longer reset the password of an account that also works at
--     another restaurant or on the platform team (that took over the other account), and switching
--     someone off no longer bans a login that is still on the platform team. A reset password ends
--     the person's sessions.
--  5. Passwords made in SQL (team add/reset, platform team, new restaurant owners) are bcrypt cost
--     10 like Supabase Auth's own (was 6), and platform-made logins follow the staff password rules
--     (they accepted "password").
--  6. Sign-up squatting: Supabase Auth (sign-up, email change, dashboard) can no longer create or
--     move an account onto a ...@staff.rmg.app address; only RMG's own functions make those.
--  7. Visit codes come from the cryptographic random generator instead of random().
--  8. /gebeta/report: a huge `days` no longer fails with "integer out of range".
--  9. Old rate-limit rows are cleaned up every 30 minutes when pg_cron is installed.
-- 10. gebeta_disable_demo_logins(): one call, from the SQL editor, switches off the demo staff and
--     the demo platform admin (password demo1234) before the project goes live. Not callable
--     through the API.

-- ============================================================================================
-- 1. Grants
-- ============================================================================================
revoke all on all sequences in schema public from anon, authenticated, public;

do $$
begin
  if to_regprocedure('public.prune_ai_requests()') is not null then
    revoke all on function public.prune_ai_requests() from public, anon, authenticated;
  end if;
end;
$$;

-- Nothing new in public is reachable through the API unless a migration grants it on purpose
do $$
begin
  alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
  alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
  alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
exception when others then
  raise warning 'Default privileges were not changed (%). Revoke new helpers by hand.', sqlerrm;
end;
$$;

-- ============================================================================================
-- Helpers (internal)
-- ============================================================================================

-- True when the login of a staff row is also used by another staff row (any branch) or by the
-- platform team, so changing the login itself would reach beyond this branch
create or replace function public.gebeta_sec_shared_login(p_user uuid, p_staff bigint) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null
     and (exists (select 1 from public.staff where user_id = p_user and id <> p_staff)
          or exists (select 1 from public.platform_team where user_id = p_user));
$$;

-- ============================================================================================
-- 2. Orders: a request key is a retry only from where the order came from
-- ============================================================================================
create or replace function public.gebeta_sv_place(
  br public.branches, p_kind text, p_table public.tables, p_lines jsonb, p_note text, p_customer jsonb,
  p_guest boolean, p_key text, p_staff bigint, p_profile bigint default null
) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  v_flags jsonb := public.gebeta_sv_flags(br.id);
  v_max integer := public.gebeta_sv_flag_int(v_flags, 'maxQty');
  v_line jsonb;
  v_n integer;
  v_qty integer;
  v_portions integer := 0;
  d public.dishes;
  v_choice jsonb;
  v_up jsonb;
  v_up_id text;
  v_price bigint;
  v_priced jsonb := '[]'::jsonb;
  v_keys text[] := '{}';
  v_line_key text;
  v_needs jsonb;
  v_missing jsonb;
  b public.bills;
  t public.tickets;
  v public.visits;
  v_token text;
  v_customer jsonb;
  v_customer_id bigint;
  v_phone text;
  v_label jsonb;
  v_full jsonb;
  v_amt bigint[];
  v_rate numeric := public.gebeta_sv_vat_rate(br);
  i integer;
begin
  if p_lines is null or jsonb_typeof(p_lines) = 'null' or (jsonb_typeof(p_lines) = 'array' and jsonb_array_length(p_lines) = 0) then
    perform public.gebeta_error('The order is empty.', 'access_denied');
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    perform public.gebeta_error('Check the order and try again.', 'access_denied');
  end if;
  -- The order is checked under the branch's lock, so a huge one would hold up everyone else
  if jsonb_array_length(p_lines) > 30 then
    perform public.gebeta_error('An order can have at most 30 different dishes. Send the rest as another order.', 'access_denied');
  end if;
  for v_line, v_n in select e, n from jsonb_array_elements(p_lines) with ordinality as x(e, n) loop
    if jsonb_typeof(v_line) <> 'object'
       or jsonb_typeof(v_line -> 'itemId') is distinct from 'string' or char_length(v_line ->> 'itemId') > 60
       or not (v_line -> 'optionId' is null or jsonb_typeof(v_line -> 'optionId') = 'null'
               or (jsonb_typeof(v_line -> 'optionId') = 'string' and char_length(v_line ->> 'optionId') <= 60))
       or not public.gebeta_sv_names_ok(v_line -> 'upgradeIds', 50, 60)
       or not public.gebeta_sv_names_ok(v_line -> 'removed', 50, 60)
       or not (v_line -> 'qty' is null or public.gebeta_sv_int(v_line -> 'qty') is not null) then
      perform public.gebeta_error('Check the order and try again.', 'access_denied');
    end if;
    v_portions := v_portions + coalesce(public.gebeta_sv_int(v_line -> 'qty'), 0)::integer;
  end loop;
  if v_portions > 100 then
    perform public.gebeta_error('An order can have at most 100 portions. Send the rest as another order.', 'access_denied');
  end if;

  -- Priced on the server from the branch's own menu: a browser can't choose its own prices
  for v_line, v_n in select e, n from jsonb_array_elements(p_lines) with ordinality as x(e, n) loop
    select * into d from public.dishes where branch_id = br.id and key = v_line ->> 'itemId' and not archived;
    if d.id is null or not d.available then
      perform public.gebeta_error('A dish in this order is no longer on the menu.', 'access_denied');
    end if;
    v_qty := coalesce(public.gebeta_sv_int(v_line -> 'qty'), 0)::integer;
    if v_qty < 1 or v_qty > v_max then
      perform public.gebeta_error(format('Order between 1 and %s of each dish.', v_max), 'access_denied');
    end if;
    v_price := d.price;
    if coalesce(v_line ->> 'optionId', '') <> '' then
      v_choice := null;
      select c into v_choice from jsonb_array_elements(case when jsonb_typeof(d.options -> 'choices') = 'array' then d.options -> 'choices' else '[]'::jsonb end) c
      where c ->> 'id' = v_line ->> 'optionId' limit 1;
      if v_choice is null then
        perform public.gebeta_error('That choice is not on the menu.', 'access_denied');
      end if;
      v_price := v_price + public.gebeta_santim(coalesce(public.gebeta_sv_num(v_choice -> 'price'), 0));
    end if;
    if exists (select 1 from jsonb_array_elements_text(coalesce(case when jsonb_typeof(v_line -> 'upgradeIds') = 'array' then v_line -> 'upgradeIds' end, '[]'::jsonb)) u
               group by u having count(*) > 10) then
      perform public.gebeta_error('At most 10 of each extra.', 'access_denied');
    end if;
    for v_up_id in select u from jsonb_array_elements_text(coalesce(case when jsonb_typeof(v_line -> 'upgradeIds') = 'array' then v_line -> 'upgradeIds' end, '[]'::jsonb)) u loop
      v_up := null;
      select x into v_up from jsonb_array_elements(case when jsonb_typeof(d.upgrades) = 'array' then d.upgrades else '[]'::jsonb end) x
      where x ->> 'id' = v_up_id limit 1;
      if v_up is null then
        perform public.gebeta_error('That extra is not on the menu.', 'access_denied');
      end if;
      v_price := v_price + public.gebeta_santim(coalesce(public.gebeta_sv_num(v_up -> 'price'), 0));
    end loop;
    -- The app's own key for the line, else one made from the dish
    v_line_key := case when jsonb_typeof(v_line -> 'key') = 'string' and (v_line ->> 'key') ~ '^[\w|:."\s-]{1,160}$' then v_line ->> 'key'
                       else d.key || '#' || v_n end;
    if v_line_key = any(v_keys) then
      perform public.gebeta_error('Check the order and try again.', 'access_denied');
    end if;
    v_keys := v_keys || v_line_key;
    v_label := case when v_line -> 'option' is not null and jsonb_typeof(v_line -> 'option') <> 'null' then public.gebeta_sv_label(v_line -> 'option') end;
    v_priced := v_priced || jsonb_build_array(jsonb_build_object(
      'dish', d.id, 'price', greatest(v_price, 0), 'names', coalesce(d.name, jsonb_build_object('en', d.key, 'am', d.key)), 'qty', v_qty,
      'key', v_line_key, 'option', v_label, 'note', public.gebeta_sv_str(v_line -> 'note', 200)));
  end loop;

  -- From here to the end of the action, one order at a time on this branch
  perform public.gebeta_sv_lock_branch(br.id);
  if p_key is not null then
    select * into t from public.tickets where branch_id = br.id and request_key = p_key;
    if t.id is not null then
      -- A retry only counts from where the order came from: the same staff-entered table, or the same
      -- guest table and visit, or the same takeaway phone. A key seen anywhere else is refused, so a
      -- leaked or guessed key can't take over (or re-token) someone else's order.
      if (p_guest and (t.guest_token_hash is null or t.taken_by is not null
                       or t.table_id is distinct from p_table.id
                       or (p_table.id is not null and t.visit_id is distinct from (public.gebeta_sv_visit_of(p_table.id)).id)
                       or (p_table.id is null and coalesce(t.customer ->> 'phone', '') is distinct from
                                                  coalesce(case when jsonb_typeof(p_customer) = 'object' then public.gebeta_sv_str(p_customer -> 'phone', 30) end, ''))))
         or (not p_guest and (t.taken_by is null or t.table_id is distinct from p_table.id)) then
        perform public.gebeta_error('Check the order and try again.', 'access_denied');
      end if;
      -- A retry after a lost answer: a guest's phone gets a fresh token for its own order
      if p_guest and t.guest_token_hash is not null then
        v_token := public.gebeta_token(16);
        update public.tickets set guest_token_hash = public.gebeta_hash(v_token) where id = t.id;
        return jsonb_build_object('ticket', t.id, 'token', v_token, 'again', true);
      end if;
      return jsonb_build_object('ticket', t.id, 'again', true);
    end if;
  end if;
  v_needs := public.gebeta_sv_order_needs(br.id, p_lines);
  v_missing := public.gebeta_sv_shortages(br.id, v_needs);
  if jsonb_array_length(v_missing) > 0 then
    return jsonb_build_object('missing', v_missing);
  end if;

  if p_table.id is not null then
    b := public.gebeta_sv_open_bill(p_table.id, true);
  end if;
  if b.id is null then
    b := public.gebeta_sv_new_bill(br.id, p_table, p_kind);
  end if;

  -- Who it is for: a takeaway guest's name, phone and address
  if jsonb_typeof(p_customer) = 'object' then
    v_customer := jsonb_build_object('name', public.gebeta_sv_str(p_customer -> 'name', 80), 'phone', public.gebeta_sv_str(p_customer -> 'phone', 30),
                                     'address', public.gebeta_sv_str(p_customer -> 'address', 200));
    v_phone := left(regexp_replace(coalesce(public.gebeta_sv_str(p_customer -> 'phone', 30), ''), '[^0-9]', '', 'g'), 20);
    if char_length(v_phone) >= 7 then
      insert into public.walk_in_customers as c (branch_id, phone, name) values (br.id, v_phone, v_customer ->> 'name')
      on conflict (branch_id, phone) do update set name = coalesce(excluded.name, c.name)
      returning id into v_customer_id;
    end if;
  elsif public.gebeta_sv_str(p_customer, 80) is not null then
    v_customer := jsonb_build_object('name', public.gebeta_sv_str(p_customer, 80));
  end if;

  if p_guest then
    v_token := public.gebeta_token(16);
  end if;
  insert into public.tickets (branch_id, number, bill_id, table_id, type, items, note, customer, customer_id, customer_profile_id,
                              used, used_stock, guest_token_hash, request_key, taken_by)
  values (br.id, public.gebeta_next_number(br.id, 'A'), b.id, p_table.id, p_kind,
          (select jsonb_agg(jsonb_build_object('name', x -> 'names', 'qty', x -> 'qty')
                            || case when x -> 'option' <> 'null'::jsonb then jsonb_build_object('option', x -> 'option') else '{}'::jsonb end
                            || case when x -> 'note' <> 'null'::jsonb then jsonb_build_object('note', x -> 'note') else '{}'::jsonb end
                            order by n)
           from jsonb_array_elements(v_priced) with ordinality as y(x, n)),
          p_note, v_customer, v_customer_id, p_profile, v_needs, v_needs,
          case when p_guest then public.gebeta_hash(v_token) end, p_key, p_staff)
  returning * into t;

  -- One bill line per portion, so splitting by item and moving dishes are simple
  for v_line in select x from jsonb_array_elements(v_priced) x loop
    v_full := case when v_line -> 'option' <> 'null'::jsonb
                   then jsonb_build_object('en', (v_line #>> '{names,en}') || ' (' || (v_line #>> '{option,en}') || ')',
                                           'am', coalesce(v_line #>> '{names,am}', v_line #>> '{names,en}') || ' (' || (v_line #>> '{option,am}') || ')')
                   else v_line -> 'names' end;
    v_amt := public.gebeta_sv_amounts(br, (v_line ->> 'price')::bigint);
    for i in 0 .. (v_line ->> 'qty')::integer - 1 loop
      insert into public.bill_lines (branch_id, bill_id, ticket_id, key, kind, dish_id, label, qty, unit_price, net, vat, total, vat_rate)
      values (br.id, b.id, t.id, t.number || '-' || (v_line ->> 'key') || '-' || i, 'item', (v_line ->> 'dish')::bigint, v_full, 1,
              (v_line ->> 'price')::bigint, v_amt[1], v_amt[2], v_amt[3], v_rate);
    end loop;
  end loop;
  perform public.gebeta_sv_bill_refresh(b.id);
  perform public.gebeta_sv_move_stock(br.id, v_needs, t.number, t.id, p_staff);

  if p_table.id is not null then
    -- So guests a waiter ordered for can join with the table's code
    v := public.gebeta_sv_visit_ensure(p_table);
    update public.tickets set visit_id = v.id where id = t.id;
    update public.bills set visit_id = coalesce(visit_id, v.id) where id = b.id;
    -- New guests ordering means the table was clean after all
    update public.tables set service = 'available' where id = p_table.id and service = 'cleaning';
  end if;
  return jsonb_build_object('ticket', t.id) || case when p_guest then jsonb_build_object('token', v_token) else '{}'::jsonb end;
end;
$$;

-- ============================================================================================
-- 3. PIN sign-in (the staff-pin Edge Function, service role only)
-- ============================================================================================
create or replace function public.gebeta_pin_check(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_login text := upper(public.gebeta_bo_text(p -> 'staff_id', 20));
  v_pin text := case when jsonb_typeof(p -> 'pin') in ('string', 'number') then p #>> '{pin}' else '' end;
  v_token text := case when jsonb_typeof(p -> 'device') = 'string' then p ->> 'device' else '' end;
  v_ip text := public.gebeta_bo_text(p -> 'ip', 60);
  d public.devices;
  t public.staff;
  v_key text;
  v_person text;
  v_bucket bigint := (floor(extract(epoch from now()) / 600) * 600)::bigint;
  v_day bigint := (floor(extract(epoch from now()) / 86400) * 86400)::bigint;
  v_hits integer;
  ok boolean;
  v_email text;
  v_busy constant jsonb := '{"ok": false, "error": "Too many tries. Please wait a few minutes.", "code": "access_denied"}';
begin
  if v_login = '' or v_pin = '' or v_token = '' then
    return '{"ok": false}'::jsonb;
  end if;
  -- Every try counts against the address it came from (the Edge Function passes it on)
  if v_ip <> '' then
    insert into public.rate_limits as r (key, bucket, hits) values (left('pin-ip:' || v_ip, 200), v_bucket, 1)
    on conflict (key, bucket) do update set hits = r.hits + 1
    returning hits into v_hits;
    if v_hits > 60 then
      return v_busy;
    end if;
  end if;
  -- Only a trusted device can ever sign anyone in. Without one the answer is the same for every
  -- staff ID (no count, no "too many tries"), so it can't be used to find out which IDs exist, and
  -- it can't use up a real person's tries.
  d := public.gebeta_bo_find_device(v_token);
  if d.id is null then
    return '{"ok": false}'::jsonb;
  end if;
  select * into t from public.staff where branch_id = d.branch_id and staff_id = v_login and active;
  if t.id is null then
    return '{"ok": false}'::jsonb;
  end if;
  -- Wrong PINs count per person and device (5 in 10 minutes, as before) and now also per person
  -- across all devices: 10 in 10 minutes and 30 a day. Trusting more tablets no longer buys more
  -- guesses at a 4-digit PIN. Setting a new PIN clears the person's count.
  v_person := coalesce(t.user_id::text, t.id::text);
  v_key := 'pin:' || d.id || ':' || v_person;
  if coalesce((select max(hits) from public.rate_limits where key = v_key and bucket = v_bucket), 0) + 1 > 5
     or coalesce((select max(hits) from public.rate_limits where key = 'pin-user:' || v_person and bucket = v_bucket), 0) + 1 > 10
     or coalesce((select max(hits) from public.rate_limits where key = 'pin-day:' || v_person and bucket = v_day), 0) + 1 > 30 then
    return v_busy;
  end if;
  ok := t.pin_hash is not null and t.user_id is not null and cardinality(t.roles) > 0 and length(v_pin) <= 12
        and extensions.crypt(v_pin, t.pin_hash) = t.pin_hash;
  if not ok then
    insert into public.rate_limits as r (key, bucket, hits)
    values (v_key, v_bucket, 1), ('pin-user:' || v_person, v_bucket, 1), ('pin-day:' || v_person, v_day, 1)
    on conflict (key, bucket) do update set hits = r.hits + 1;
    return '{"ok": false}'::jsonb;
  end if;
  select email into v_email from auth.users where id = t.user_id and (banned_until is null or banned_until < now());
  if v_email is null then
    return '{"ok": false}'::jsonb;
  end if;
  return jsonb_build_object('ok', true, 'user_id', t.user_id, 'email', v_email, 'profile', public.gebeta_profile(t));
end;
$$;

-- /gebeta/pin/set: as before, and a new PIN clears the wrong-try counts
create or replace function public.gebeta_pin_set(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_pin text := public.gebeta_bo_text(p -> 'pin', 20);
begin
  if v_pin !~ '^([0-9]{4}|[0-9]{6})$' then
    perform public.gebeta_error('A PIN is 4 or 6 digits.', 'access_denied');
  end if;
  if v_pin ~ '^(.)\1*$' or v_pin in ('1234', '123456', '4321', '654321', '1212', '121212', '0123', '012345', '2580', '1122', '112233') then
    perform public.gebeta_error('Pick a PIN that is harder to guess.', 'access_denied');
  end if;
  perform public.gebeta_hit('pin-set:' || s.user_id, 10, 600);
  update public.staff set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf')) where user_id = s.user_id;
  -- A new PIN starts with a clean slate of wrong tries
  delete from public.rate_limits where key in ('pin-user:' || s.user_id, 'pin-day:' || s.user_id) or key like 'pin:%:' || s.user_id;
  perform public.gebeta_audit('PIN set', s.staff_id, s.branch_id);
  return 'true'::jsonb;
end;
$$;

-- ============================================================================================
-- 4 and 5. The team: shared logins, password strength, sessions
-- ============================================================================================

-- /gebeta/team/add: as before, with Supabase Auth's bcrypt cost
create or replace function public.gebeta_team_add(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  person jsonb := coalesce(nullif(p -> 'person', 'null'::jsonb), '{}'::jsonb);
  v_roles text[];
  v_id text;
  v_name text;
  v_password text;
  v_problem text;
  v_email text;
  v_user uuid := gen_random_uuid();
begin
  perform public.gebeta_need(s, array['manager']);
  if jsonb_typeof(person) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  v_roles := public.gebeta_bo_roles(s, person -> 'roles');
  v_id := upper(public.gebeta_bo_text(person -> 'id', 20));
  v_name := public.gebeta_bo_text(person -> 'name', 80);
  if v_id !~ '^[A-Z]{1,3}-[0-9]{3,6}$' then
    perform public.gebeta_error('A staff ID looks like P-1001.', 'access_denied');
  end if;
  if v_name = '' then
    perform public.gebeta_error('Give the person’s name.', 'access_denied');
  end if;
  if jsonb_typeof(person -> 'password') is distinct from 'string' then
    perform public.gebeta_error('Use a password of at least 10 characters.', 'access_denied');
  end if;
  v_password := person ->> 'password';
  v_problem := public.gebeta_bo_password_problem(v_password, v_id);
  if v_problem is not null then
    perform public.gebeta_error(v_problem, 'access_denied');
  end if;
  v_email := lower(v_id) || '@staff.rmg.app';
  if exists (select 1 from public.staff where staff_id = v_id) or exists (select 1 from public.platform_team where staff_id = v_id)
     or exists (select 1 from auth.users where lower(email) = v_email) then
    perform public.gebeta_error('Another account already has this staff ID.', 'access_denied');
  end if;
  -- A manager can't add people without end
  perform public.gebeta_hit('team-add:' || s.branch_id, 50, 3600);

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values (
    '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', v_email,
    extensions.crypt(v_password, extensions.gen_salt('bf', 10)), now(),
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_build_object('staff_id', v_id, 'name', v_name),
    now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_user, v_user, v_user::text, 'email',
          jsonb_build_object('sub', v_user::text, 'email', v_email, 'email_verified', true), null, now(), now());
  insert into public.staff (user_id, branch_id, staff_id, name, phone, roles)
  values (v_user, s.branch_id, v_id, v_name, nullif(public.gebeta_bo_text(person -> 'phone', 30), ''), v_roles);

  perform public.gebeta_audit('staff added', v_id, s.branch_id, jsonb_build_object('name', v_name, 'roles', to_jsonb(v_roles)));
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

-- /gebeta/team/update: a shared login's password is its owner's to change; a reset ends sessions
create or replace function public.gebeta_team_update(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  t public.staff;
  v jsonb := coalesce(nullif(p -> 'values', 'null'::jsonb), '{}'::jsonb);
  v_name text;
  v_phone text;
  v_roles text[];
  v_password text;
  v_problem text;
  changed text[] := '{}';
begin
  perform public.gebeta_need(s, array['manager']);
  t := public.gebeta_bo_person(s, p -> 'id');
  if jsonb_typeof(v) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  v_name := public.gebeta_bo_text(v -> 'name', 80);
  if v_name <> '' and v_name <> t.name then
    t.name := v_name;
    changed := array_append(changed, 'name');
  end if;
  if v ? 'phone' then
    v_phone := nullif(public.gebeta_bo_text(v -> 'phone', 30), '');
    if v_phone is distinct from t.phone then
      t.phone := v_phone;
      changed := array_append(changed, 'phone');
    end if;
  end if;
  if public.gebeta_bo_truthy(v -> 'roles') then
    v_roles := public.gebeta_bo_roles(s, v -> 'roles');
  end if;
  if public.gebeta_bo_truthy(v -> 'password') then
    if jsonb_typeof(v -> 'password') <> 'string' then
      perform public.gebeta_bo_bad();
    end if;
    v_password := v ->> 'password';
    v_problem := public.gebeta_bo_password_problem(v_password, t.staff_id);
    if v_problem is not null then
      perform public.gebeta_error(v_problem, 'access_denied');
    end if;
  end if;

  -- The login is the person's everywhere: resetting it here would also take over their account at
  -- another restaurant or on the platform team, so for a shared login only its owner changes it
  if v_password is not null and t.user_id is not null and public.gebeta_sec_shared_login(t.user_id, t.id) then
    perform public.gebeta_error('This person also signs in elsewhere (another restaurant or the platform team), so only they can change their password.', 'access_denied');
  end if;

  update public.staff set name = t.name, phone = t.phone where id = t.id;
  if v_roles is not null and not (v_roles @> t.roles and t.roles @> v_roles) then
    update public.staff set roles = v_roles where id = t.id;
    perform public.gebeta_audit('roles changed', t.staff_id, s.branch_id,
      jsonb_build_object('from', to_jsonb(t.roles), 'to', to_jsonb(v_roles)));
  end if;
  if 'name' = any(changed) and t.user_id is not null then
    update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('name', t.name), updated_at = now()
    where id = t.user_id;
  end if;
  if v_password is not null and t.user_id is not null then
    update auth.users set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf', 10)), updated_at = now()
    where id = t.user_id;
    -- A reset password signs the person out everywhere (a lost or stolen device loses its session)
    delete from auth.sessions where user_id = t.user_id;
    changed := array_append(changed, 'password');
  end if;
  if cardinality(changed) > 0 then
    perform public.gebeta_audit('staff changed', t.staff_id, s.branch_id, jsonb_build_object('changed', to_jsonb(changed)));
  end if;
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

-- /gebeta/team/active: a login still on the platform team is not banned
create or replace function public.gebeta_team_active(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  t public.staff;
  v_on boolean := public.gebeta_bo_truthy(p -> 'active');
begin
  perform public.gebeta_need(s, array['manager']);
  t := public.gebeta_bo_person(s, p -> 'id');
  if t.id = s.id or t.user_id = auth.uid() then
    perform public.gebeta_error('You can’t switch off your own account.', 'access_denied');
  end if;
  update public.staff set active = v_on where id = t.id;
  if t.user_id is not null then
    if v_on then
      update auth.users set banned_until = null, updated_at = now() where id = t.user_id;
    elsif not exists (select 1 from public.staff where user_id = t.user_id and active and id <> t.id)
          and not exists (select 1 from public.platform_team where user_id = t.user_id and active) then
      update auth.users set banned_until = now() + interval '100 years', updated_at = now() where id = t.user_id;
      delete from auth.sessions where user_id = t.user_id;
    end if;
  end if;
  if t.active is distinct from v_on then
    perform public.gebeta_audit(case when v_on then 'staff switched on' else 'staff switched off' end, t.staff_id, s.branch_id);
  end if;
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

-- Platform-made logins (team members, new restaurant owners): staff password rules, cost 10
create or replace function public.gebeta_mp_new_login(p_staff_id text, p_name text, p_password text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id text := upper(coalesce(btrim(p_staff_id), ''));
  v_name text := public.gebeta_mp_text(p_name, 80);
  v_email text;
  v_user uuid := gen_random_uuid();
begin
  if v_id !~ '^[A-Z]{1,3}-[0-9]{3,6}$' then
    perform public.gebeta_error('A staff ID looks like P-1001.', 'access_denied');
  end if;
  if v_name is null then
    perform public.gebeta_error('Give the person’s name.', 'access_denied');
  end if;
  -- The same rules as staff passwords (at least 10 characters, not an easy one, not the ID)
  if public.gebeta_bo_password_problem(p_password, v_id) is not null then
    perform public.gebeta_error(public.gebeta_bo_password_problem(p_password, v_id), 'access_denied');
  end if;
  v_email := lower(v_id) || '@staff.rmg.app';
  if exists (select 1 from auth.users where lower(email) = v_email)
     or exists (select 1 from public.staff where staff_id = v_id)
     or exists (select 1 from public.platform_team where staff_id = v_id) then
    perform public.gebeta_error('Another account already has this staff ID.', 'access_denied');
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
          '{"provider": "email", "providers": ["email"]}'::jsonb, jsonb_build_object('staff_id', v_id, 'name', v_name),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_user, v_user, v_user::text, 'email', jsonb_build_object('sub', v_user::text, 'email', v_email, 'email_verified', true), now(), now(), now());
  return v_user;
end;
$$;

-- ============================================================================================
-- 8. /gebeta/report: days kept in range before the cast
-- ============================================================================================
create or replace function public.gebeta_report(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '15s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['manager']);
  return public.gebeta_mp_report(s.branch_id, least(coalesce(public.gebeta_mp_id(p -> 'days'), 1), 92)::integer, s.user_id);
end;
$$;

-- ============================================================================================
-- 9. Rate-limit cleanup. Windows are at most an hour, except the daily PIN count.
-- ============================================================================================
create or replace function public.gebeta_prune_rate_limits() returns void
language sql security definer set search_path = public as $$
  delete from public.rate_limits
  where bucket < extract(epoch from now())::bigint - 172800
     or (bucket < extract(epoch from now())::bigint - 7200 and key not like 'pin-day:%');
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gebeta-prune-rate-limits', '*/30 * * * *', 'select public.gebeta_prune_rate_limits()');
  else
    raise notice 'pg_cron is not installed: enable it and schedule public.gebeta_prune_rate_limits() every 30 minutes.';
  end if;
exception when others then
  raise warning 'Could not schedule the rate-limit cleanup (%).', sqlerrm;
end;
$$;

-- ============================================================================================
-- 7. Visit codes from the cryptographic generator (random() is predictable)
-- ============================================================================================
alter table public.visits alter column code
  set default lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 10000)::text, 4, '0');

-- ============================================================================================
-- 6. Staff sign-in addresses are made only by RMG's functions, never through Supabase Auth
-- ============================================================================================
-- RMG's own functions run as `postgres` (security definer); Supabase Auth (sign-up, email change,
-- the dashboard's "add user") writes as supabase_auth_admin. Only the latter is refused, and only
-- when an address on the staff domain is new on that row.
create or replace function public.gebeta_sec_staff_email_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'supabase_auth_admin'
     and ((lower(coalesce(new.email, '')) like '%@staff.rmg.app'
           and (tg_op = 'INSERT' or lower(coalesce(old.email, '')) is distinct from lower(new.email)))
          or (lower(coalesce(new.email_change, '')) like '%@staff.rmg.app'
              and (tg_op = 'INSERT' or lower(coalesce(old.email_change, '')) is distinct from lower(new.email_change)))) then
    raise exception 'Staff sign-in addresses are made by the restaurant, not signed up for.' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
begin
  -- Only made once: dropping a trigger needs the table's owner (supabase_auth_admin), making one
  -- only the TRIGGER right; `create or replace function` above keeps its body current
  if not exists (select 1 from pg_trigger where tgname = 'gebeta_staff_email_guard' and tgrelid = 'auth.users'::regclass) then
    create trigger gebeta_staff_email_guard before insert or update of email, email_change on auth.users
      for each row execute function public.gebeta_sec_staff_email_guard();
  end if;
exception when others then
  raise warning 'Could not add the staff-address guard on auth.users (%). Turn off public sign-ups or add a before-user-created hook instead.', sqlerrm;
end;
$$;

-- ============================================================================================
-- 10. Before going live: switch off the demo logins (all with the password demo1234)
--     select public.gebeta_disable_demo_logins();
-- ============================================================================================
create or replace function public.gebeta_disable_demo_logins() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_users uuid[] := array(
    select md5('rmg-demo-staff-' || x)::uuid
    from unnest(array['M-3001', 'O-3000', 'W-4001', 'W-4002', 'K-1001', 'K-1002', 'B-5001', 'C-2001']) x
    union all select md5('rmg-demo-platform-P-0001')::uuid);
  v_count integer;
begin
  update auth.users set banned_until = 'infinity',
    encrypted_password = extensions.crypt(encode(extensions.gen_random_bytes(24), 'base64'), extensions.gen_salt('bf', 10)),
    updated_at = now()
  where id = any(v_users);
  get diagnostics v_count = row_count;
  delete from auth.sessions where user_id = any(v_users);
  update public.staff set active = false, pin_hash = null where user_id = any(v_users);
  update public.platform_team set active = false where user_id = any(v_users);
  perform public.gebeta_audit('demo logins disabled', null, null, jsonb_build_object('accounts', v_count));
  return jsonb_build_object('disabled', v_count);
end;
$$;

-- ============================================================================================
-- Grants for what this file made or replaced
-- ============================================================================================
revoke all on function public.gebeta_sec_shared_login(uuid, bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sec_staff_email_guard() from public, anon, authenticated;
revoke all on function public.gebeta_disable_demo_logins() from public, anon, authenticated, service_role;
revoke all on function public.gebeta_prune_rate_limits() from public, anon, authenticated;
revoke all on function public.gebeta_sv_place(public.branches, text, public.tables, jsonb, text, jsonb, boolean, text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.gebeta_mp_new_login(text, text, text) from public, anon, authenticated;
revoke all on function public.gebeta_pin_check(jsonb) from public, anon, authenticated;
grant execute on function public.gebeta_pin_check(jsonb) to service_role;

do $$
declare
  f text;
begin
  foreach f in array array['gebeta_team_add', 'gebeta_team_update', 'gebeta_team_active', 'gebeta_pin_set', 'gebeta_report'] loop
    execute format('revoke all on function public.%I(jsonb) from public', f);
    execute format('grant execute on function public.%I(jsonb) to anon, authenticated', f);
  end loop;
end;
$$;
