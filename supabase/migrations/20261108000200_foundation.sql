-- RMG on Supabase, part 1 (Foundation): shared helpers and the sign-in routes
-- (/gebeta/login, /gebeta/me, /gebeta/logout). See docs/SUPABASE_BUILD.md.
--
-- Helpers are for the route functions only: nobody can call them through the API.
-- Route functions are `public.gebeta_<route>(p jsonb default '{}') returns jsonb`, security
-- definer, granted to anon and authenticated; they check who is calling themselves.
--
-- Errors: gebeta_error(message, code) raises P0001 with the code as the hint. The app's adapter
-- turns that into BackendError(message, { code }). Codes: access_denied, not_found,
-- session_expired, server. (Odoo answered every UserError as access_denied; screens only show the
-- message, and sign the person out on session_expired.)

-- ============================================================================================
-- Small helpers
-- ============================================================================================

create or replace function public.gebeta_error(message text, code text default 'server') returns void
language plpgsql set search_path = public as $$
begin
  raise exception '%', message using errcode = 'P0001', hint = coalesce(code, 'server');
end;
$$;

-- Santim (stored) <-> birr (what Odoo's JSON carried)
create or replace function public.gebeta_birr(santim bigint) returns numeric
language sql immutable set search_path = public as $$
  select round(coalesce(santim, 0) / 100.0, 2);
$$;

create or replace function public.gebeta_santim(birr numeric) returns bigint
language sql immutable set search_path = public as $$
  select round(coalesce(birr, 0) * 100)::bigint;
$$;

-- JavaScript milliseconds, as Odoo's ms()
create or replace function public.gebeta_ms(at timestamptz) returns bigint
language sql immutable set search_path = public as $$
  select (extract(epoch from at) * 1000)::bigint;
$$;

-- The address the request came from (the last x-forwarded-for entry is the one Supabase saw)
create or replace function public.gebeta_client_ip() returns text
language sql stable set search_path = public as $$
  select coalesce(
    nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', -1)), ''),
    'unknown');
$$;

-- ============================================================================================
-- Settings: Odoo's SETTINGS defaults, overlaid with the branch's own, plus its lists
-- ============================================================================================

create or replace function public.gebeta_default_settings() returns jsonb
language sql immutable set search_path = public as $$
  select '{"cash": true, "digital": true, "guestPay": true, "guestCall": true, "cancelMinutes": 5, "siteUrl": "",
           "open": true, "takeaway": true, "lateMinutes": 10, "undoMinutes": 10, "maxWaiting": 8, "maxQty": 50}'::jsonb;
$$;

-- The same object as Odoo's gebeta_get_settings(): scalars plus categories, stations, providers
create or replace function public.gebeta_settings(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.gebeta_default_settings()
    || coalesce((select b.settings - 'categories' - 'stations' - 'providers' from public.branches b where b.id = p_branch), '{}'::jsonb)
    || jsonb_build_object(
      'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.key, 'name', c.name, 'drink', c.drink) order by c.sequence, c.id)
                              from public.categories c where c.branch_id = p_branch), '[]'::jsonb),
      'stations', coalesce((select jsonb_agg(jsonb_build_object('id', s.key, 'name', s.name, 'categories',
                                coalesce((select jsonb_agg(c.key order by c.sequence, c.id)
                                          from public.station_categories sc join public.categories c on c.id = sc.category_id
                                          where sc.station_id = s.id), '[]'::jsonb)) order by s.sequence, s.id)
                            from public.stations s where s.branch_id = p_branch), '[]'::jsonb),
      'providers', coalesce((select jsonb_agg(jsonb_build_object('id', pp.key, 'name', pp.name, 'account', pp.account) order by pp.sequence, pp.id)
                             from public.payment_providers pp where pp.branch_id = p_branch), '[]'::jsonb));
$$;

-- ============================================================================================
-- Branches and staff
-- ============================================================================================

-- An active branch by its key, or not_found
create or replace function public.gebeta_branch(p_key text) returns public.branches
language plpgsql stable security definer set search_path = public as $$
declare
  b public.branches;
begin
  select * into b from public.branches where key = p_key and active;
  if not found then
    perform public.gebeta_error('Unknown branch.', 'not_found');
  end if;
  return b;
end;
$$;

-- Roles in the app's order. An owner is also a manager (Odoo's owner group implied manager).
create or replace function public.gebeta_role_list(roles text[]) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(r order by n), '[]'::jsonb)
  from unnest(array['waiter', 'kitchen', 'barista', 'cashier', 'manager', 'owner']) with ordinality as o(r, n)
  where r = any(roles) or (r = 'manager' and 'owner' = any(roles));
$$;

create or replace function public.gebeta_has_role(s public.staff, wanted text[]) returns boolean
language sql immutable set search_path = public as $$
  select exists (select 1 from jsonb_array_elements_text(public.gebeta_role_list(s.roles)) r where r = any(wanted));
$$;

-- Raises access_denied unless the staff member has one of the roles (Odoo's _need)
create or replace function public.gebeta_need(s public.staff, wanted text[]) returns void
language plpgsql set search_path = public as $$
begin
  if not public.gebeta_has_role(s, wanted) then
    perform public.gebeta_error('Your role can’t do this.', 'access_denied');
  end if;
end;
$$;

-- The active staff row of an auth user (optionally at a given branch), or null.
-- Someone working at several branches gets their first one unless a branch key is given.
create or replace function public.gebeta_staff_of(p_user uuid, p_branch text default null) returns public.staff
language sql stable security definer set search_path = public as $$
  select s.* from public.staff s join public.branches b on b.id = s.branch_id
  where s.user_id = p_user and s.active and b.active and cardinality(s.roles) > 0
    and (p_branch is null or b.key = p_branch)
  order by s.id
  limit 1;
$$;

-- The signed-in staff member, or session_expired
create or replace function public.gebeta_me_staff(p_branch text default null) returns public.staff
language plpgsql stable security definer set search_path = public as $$
declare
  s public.staff;
begin
  if auth.uid() is not null then
    s := public.gebeta_staff_of(auth.uid(), p_branch);
  end if;
  if s.id is null then
    perform public.gebeta_error('Your session has ended. Sign in again.', 'session_expired');
  end if;
  return s;
end;
$$;

-- What the app keeps about the signed-in person (Odoo's gebeta_profile)
create or replace function public.gebeta_profile(s public.staff) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'staff_id', s.staff_id,
    'name', s.name,
    'roles', public.gebeta_role_list(s.roles),
    'branch', b.key,
    'branch_name', b.name ->> 'en')
  from public.branches b where b.id = s.branch_id;
$$;

-- ============================================================================================
-- Numbering: A- tickets, B- bills, FS- receipts, PO- purchase orders, S- shifts, per branch
-- ============================================================================================

-- The next raw number of a series. The counter row stays locked until the transaction ends, so
-- numbers never clash, and a rolled-back transaction gives its number back (no gaps).
create or replace function public.gebeta_next_counter(p_branch bigint, p_series text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_start bigint := case p_series when 'A' then 1045 when 'B' then 2201 else 1 end;
  v_number bigint;
begin
  insert into public.counters as c (branch_id, name, next) values (p_branch, p_series, v_start + 1)
  on conflict (branch_id, name) do update set next = c.next + 1
  returning c.next - 1 into v_number;
  return v_number;
end;
$$;

-- The next number formatted as Odoo did: A-1045, B-2201, FS-00000001, PO-0001, S-0001
create or replace function public.gebeta_next_number(p_branch bigint, p_series text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_number bigint := public.gebeta_next_counter(p_branch, p_series);
  v_pad integer := case p_series when 'FS' then 8 else 4 end;
begin
  return p_series || '-' || case when length(v_number::text) >= v_pad then v_number::text else lpad(v_number::text, v_pad, '0') end;
end;
$$;

-- ============================================================================================
-- Rate limits and the audit log
-- ============================================================================================

-- Counts one attempt for `key` in the current window and refuses when over `limit`. With
-- p_count false it only refuses if one more would be over. Note: unlike Odoo's separate cursor,
-- the count is rolled back if the calling function later raises, so a function that must count
-- a failure (a wrong PIN) should return its refusal rather than raise it.
create or replace function public.gebeta_hit(p_key text, p_limit integer, p_seconds integer, p_count boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_bucket bigint := (floor(extract(epoch from now()) / p_seconds) * p_seconds)::bigint;
  v_hits integer;
begin
  if p_count then
    insert into public.rate_limits as r (key, bucket, hits) values (left(p_key, 200), v_bucket, 1)
    on conflict (key, bucket) do update set hits = r.hits + 1
    returning hits into v_hits;
  else
    select coalesce(max(hits), 0) + 1 into v_hits from public.rate_limits where key = left(p_key, 200) and bucket = v_bucket;
  end if;
  if v_hits > p_limit then
    perform public.gebeta_error('Too many tries. Please wait a few minutes.', 'access_denied');
  end if;
end;
$$;

-- Old windows: windows are at most an hour, so anything that started over two hours ago is done
create or replace function public.gebeta_prune_rate_limits() returns void
language sql security definer set search_path = public as $$
  delete from public.rate_limits where bucket < extract(epoch from now())::bigint - 7200;
$$;

-- Writes one audit line for whoever is calling (staff or platform team)
create or replace function public.gebeta_audit(p_action text, p_target text default null, p_branch bigint default null, p_details jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_who text;
  v_role text;
  v_branch bigint := p_branch;
  s public.staff;
begin
  select name, role into v_who, v_role from public.platform_team where user_id = auth.uid() and active;
  if v_who is null and auth.uid() is not null then
    s := public.gebeta_staff_of(auth.uid());
    if s.id is not null then
      v_who := s.name;
      v_role := case when 'owner' = any(s.roles) then 'owner' when 'manager' = any(s.roles) then 'manager' else s.roles[1] end;
      v_branch := coalesce(v_branch, s.branch_id);
    end if;
  end if;
  insert into public.audit_log (user_id, branch_id, who, role, action, target, details)
  values (auth.uid(), v_branch, v_who, v_role, left(p_action, 120), left(coalesce(p_target, ''), 120), p_details);
end;
$$;

-- ============================================================================================
-- Routes: /gebeta/login, /gebeta/me, /gebeta/logout
-- ============================================================================================

-- /gebeta/login. The adapter signs in with Supabase Auth first (staff ID -> w-4001@staff.rmg.app),
-- then calls this with the new token. Answers the profile, or null when the account is not
-- (or no longer) RMG staff, as Odoo did. p.branch optionally picks one of several branches.
create or replace function public.gebeta_login_info(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.staff;
begin
  if auth.uid() is null then
    return null;
  end if;
  s := public.gebeta_staff_of(auth.uid(), nullif(p ->> 'branch', ''));
  if s.id is null then
    return null;
  end if;
  return public.gebeta_profile(s);
end;
$$;

-- /gebeta/me: the signed-in staff member's profile, or session_expired
create or replace function public.gebeta_me(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return public.gebeta_profile(public.gebeta_me_staff(nullif(p ->> 'branch', '')));
end;
$$;

-- /gebeta/logout. The adapter also ends the Supabase Auth session and forgets the tokens.
create or replace function public.gebeta_logout(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return 'true'::jsonb;
end;
$$;

-- ============================================================================================
-- Grants: helpers are internal; routes are callable by the API roles
-- ============================================================================================
revoke all on function public.gebeta_error(text, text) from public, anon, authenticated;
revoke all on function public.gebeta_birr(bigint) from public, anon, authenticated;
revoke all on function public.gebeta_santim(numeric) from public, anon, authenticated;
revoke all on function public.gebeta_ms(timestamptz) from public, anon, authenticated;
revoke all on function public.gebeta_client_ip() from public, anon, authenticated;
revoke all on function public.gebeta_default_settings() from public, anon, authenticated;
revoke all on function public.gebeta_settings(bigint) from public, anon, authenticated;
revoke all on function public.gebeta_branch(text) from public, anon, authenticated;
revoke all on function public.gebeta_role_list(text[]) from public, anon, authenticated;
revoke all on function public.gebeta_has_role(public.staff, text[]) from public, anon, authenticated;
revoke all on function public.gebeta_need(public.staff, text[]) from public, anon, authenticated;
revoke all on function public.gebeta_staff_of(uuid, text) from public, anon, authenticated;
revoke all on function public.gebeta_me_staff(text) from public, anon, authenticated;
revoke all on function public.gebeta_profile(public.staff) from public, anon, authenticated;
revoke all on function public.gebeta_next_counter(bigint, text) from public, anon, authenticated;
revoke all on function public.gebeta_next_number(bigint, text) from public, anon, authenticated;
revoke all on function public.gebeta_hit(text, integer, integer, boolean) from public, anon, authenticated;
revoke all on function public.gebeta_prune_rate_limits() from public, anon, authenticated;
revoke all on function public.gebeta_audit(text, text, bigint, jsonb) from public, anon, authenticated;

revoke all on function public.gebeta_login_info(jsonb) from public;
revoke all on function public.gebeta_me(jsonb) from public;
revoke all on function public.gebeta_logout(jsonb) from public;
grant execute on function public.gebeta_login_info(jsonb) to anon, authenticated;
grant execute on function public.gebeta_me(jsonb) to anon, authenticated;
grant execute on function public.gebeta_logout(jsonb) to anon, authenticated;
