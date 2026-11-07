-- RMG on Supabase, part 2 (Service): the floor read, guests joining a table, orders and kitchen
-- tickets, bills, payments, guest calls and "paid by phone", discounts and comps, table move /
-- merge / split / clear, and /gebeta/poll. See docs/SUPABASE_BUILD.md; the Odoo reference is
-- rmg-backend/addons/gebeta/controllers/{service,main,access,sync}.py and models/{service,
-- kitchen_stock,access,pos_config}.py.
--
-- Every action answers like Odoo: { service: { tickets, bills, requests, tax } }, staff get the
-- whole branch, a guest gets their own table's open bill and calls and the tickets they placed.
--
-- Security
-- * Route functions are security definer with search_path = public, pg_temp and a 5 s statement
--   timeout, granted to anon and authenticated. Helpers are plain functions (they run as the
--   route's owner) and nobody can call them through the API.
-- * Staff are found with gebeta_me_staff() (auth.uid()); everything they touch is looked up inside
--   their own branch, so an id from another branch is simply "unknown".
-- * Guests are checked exactly as Odoo checks them: the table's QR secret to join, then the visit
--   token on every action, plus the 4-digit table code for a second phone once the table has
--   ordered. Guest tickets carry a token (only its sha256 is kept) to follow and cancel them.
-- * Every guest route is rate limited per address and per table. A wrong table code is answered,
--   not raised, so the count of wrong tries is kept.
-- * Guests never get other tables' bills, other guests' names or phones, staff IDs or QR secrets.
-- * Money is santim everywhere inside; the JSON carries what Odoo's carried (bill items and tax
--   breakdown in birr, payments and requests in santim).
-- * Payments, voids, reversals, discounts, comps, cancellations, merges, splits and moves are
--   written to the audit log.
--
-- Internal helpers are named gebeta_sv_*. Shared with other parts:
--   gebeta_floor_json(bigint, bigint)   the floor; part 3's /gebeta/floor/apply answers with it
--   gebeta_bill_refresh_open(bigint)    re-prices every open bill of a branch; part 4's tax save calls it
--   gebeta_catalogue_json(bigint)       menu, ingredients, stock, settings for /gebeta/poll; part 3
--                                       replaces it with its own (same shape)
--   gebeta_branch_public(branches)      one directory entry for /gebeta/branches; part 3 replaces it
--                                       (adds the logo)
-- Part 4 owns shifts and receipts: its triggers fill bills.shift_id / payments.shift_id and issue
-- the receipt (gebeta_issue_receipt) when a bill turns 'paid', so nothing here sets or calls them.
-- Bills show a receipt through gebeta_sv_bill_receipt(), which reads fiscal_documents.

-- ============================================================================================
-- Reading what the app sent
-- ============================================================================================

-- A trimmed string (numbers are taken as their text, like Python's str()), cut to `lim`, or null
create or replace function public.gebeta_sv_str(v jsonb, lim integer default 200) returns text
language sql immutable set search_path = public, pg_temp as $$
  select nullif(left(btrim(case when jsonb_typeof(v) in ('string', 'number') then v #>> '{}' end), greatest(least(lim, 500), 0)), '');
$$;

-- A whole number, or null for anything else (fractions, words, objects, huge values)
create or replace function public.gebeta_sv_int(v jsonb) returns bigint
language sql immutable set search_path = public, pg_temp as $$
  select case
    when jsonb_typeof(v) = 'number' and abs((v #>> '{}')::numeric) < 1e12
         and (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric) then (v #>> '{}')::numeric::bigint
    when jsonb_typeof(v) = 'string' and btrim(v #>> '{}') ~ '^-?[0-9]{1,12}$' then btrim(v #>> '{}')::bigint
  end;
$$;

-- A number (up to 6 decimals), or null
create or replace function public.gebeta_sv_num(v jsonb) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when jsonb_typeof(v) = 'number' and abs((v #>> '{}')::numeric) < 1e12 then round((v #>> '{}')::numeric, 6)
    when jsonb_typeof(v) = 'string' and btrim(v #>> '{}') ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then btrim(v #>> '{}')::numeric
  end;
$$;

-- True for null / missing, or a list of at most `n` non-empty strings of at most `lim` characters
create or replace function public.gebeta_sv_names_ok(v jsonb, n integer, lim integer) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select v is null or jsonb_typeof(v) = 'null'
    or (jsonb_typeof(v) = 'array' and jsonb_array_length(v) <= n
        and not exists (select 1 from jsonb_array_elements(v) e
                        where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') not between 1 and lim));
$$;

-- A two-language label sent by the app, trimmed (Odoo's _label)
create or replace function public.gebeta_sv_label(v jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(v) = 'object' then jsonb_build_object(
    'en', coalesce(public.gebeta_sv_str(v -> 'en', 120), ''),
    'am', coalesce(public.gebeta_sv_str(v -> 'am', 120), public.gebeta_sv_str(v -> 'en', 120), '')) end;
$$;

-- Two secrets compared through their hashes, so the time taken says nothing about either
create or replace function public.gebeta_sv_same(a text, b text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(a, '') <> '' and coalesce(b, '') <> '' and public.gebeta_hash(a) = public.gebeta_hash(b);
$$;

-- 10, 12.5 (Python's %g for the labels)
create or replace function public.gebeta_sv_g(n numeric) returns text
language sql immutable set search_path = public, pg_temp as $$
  select trim_scale(n)::text;
$$;

-- A fingerprint of an answer, so the app only redraws when something really changed
create or replace function public.gebeta_sv_stamp(v jsonb) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(extensions.digest(coalesce(v, 'null'::jsonb)::text, 'sha1'), 'hex');
$$;

-- The branch's scalar settings (cash, digital, open, maxQty ...), defaults filled in
create or replace function public.gebeta_sv_flags(p_branch bigint) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select public.gebeta_default_settings()
    || coalesce((select b.settings - 'categories' - 'stations' - 'providers' from public.branches b where b.id = p_branch), '{}'::jsonb);
$$;

create or replace function public.gebeta_sv_flag(p_flags jsonb, p_name text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(case when jsonb_typeof(p_flags -> p_name) = 'boolean' then (p_flags ->> p_name)::boolean end,
                  (public.gebeta_default_settings() ->> p_name)::boolean, false);
$$;

create or replace function public.gebeta_sv_flag_int(p_flags jsonb, p_name text) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(public.gebeta_sv_int(p_flags -> p_name), (public.gebeta_default_settings() ->> p_name)::integer)::integer;
$$;

-- Orders on one branch happen one at a time (Odoo's gebeta_sv_lock_branch), so two can't take the
-- same last portion. Held until the calling route ends; routes take it as late as they can.
create or replace function public.gebeta_sv_lock_branch(p_branch bigint) returns void
language sql set search_path = public, pg_temp as $$
  select 1 from public.branches where id = p_branch for update;
$$;

-- ============================================================================================
-- Tables and visits
-- ============================================================================================

-- An active table of the branch by its key. Guests (p_staff false) can't use one out of service.
create or replace function public.gebeta_sv_table_of(p_branch bigint, p_key text, p_staff boolean default true) returns public.tables
language plpgsql stable set search_path = public, pg_temp as $$
declare
  t public.tables;
begin
  if p_key is not null and char_length(p_key) <= 40 then
    select * into t from public.tables where branch_id = p_branch and key = p_key and active;
  end if;
  if t.id is null then
    perform public.gebeta_error('Unknown table.', 'not_found');
  end if;
  if not p_staff and t.service = 'out' then
    perform public.gebeta_error('This table is out of service.', 'access_denied');
  end if;
  return t;
end;
$$;

-- The table's current visit (null fields when it has none)
create or replace function public.gebeta_sv_visit_of(p_table bigint) returns public.visits
language sql stable set search_path = public, pg_temp as $$
  select * from public.visits where table_id = p_table and ended_at is null limit 1;
$$;

create or replace function public.gebeta_sv_visit_ok(p_table bigint, p_visit text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select coalesce((select public.gebeta_sv_same(v.token, p_visit) from public.visits v where v.table_id = p_table and v.ended_at is null limit 1), false);
$$;

-- An open bill or food on its way ties guests to a table
create or replace function public.gebeta_sv_table_busy(p_table bigint) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select exists (select 1 from public.bills where table_id = p_table and status = 'open')
      or exists (select 1 from public.tickets where table_id = p_table and status in ('pending', 'accepted', 'preparing', 'ready'));
$$;

-- Makes sure the table has a visit; an idle one (6 hours, nobody ordered) is replaced
create or replace function public.gebeta_sv_visit_ensure(p_table public.tables) returns public.visits
language plpgsql set search_path = public, pg_temp as $$
declare
  v public.visits;
begin
  v := public.gebeta_sv_visit_of(p_table.id);
  if v.id is not null and v.started_at < now() - interval '6 hours' and not public.gebeta_sv_table_busy(p_table.id) then
    update public.visits set ended_at = now() where id = v.id;
    v := null;
  end if;
  if v.id is null then
    insert into public.visits (branch_id, table_id) values (p_table.branch_id, p_table.id)
    on conflict (table_id) where ended_at is null do nothing;
    v := public.gebeta_sv_visit_of(p_table.id);
  end if;
  return v;
end;
$$;

-- These guests have gone: their phones and yesterday's photo of the QR code stop working
create or replace function public.gebeta_sv_visit_end(p_table bigint) returns void
language sql set search_path = public, pg_temp as $$
  update public.visits set ended_at = now() where table_id = p_table and ended_at is null;
$$;

-- The table a guest is at. Their phone must hold the table's current visit.
create or replace function public.gebeta_sv_guest_table(p_branch bigint, p_key text, p_visit text) returns public.tables
language plpgsql stable set search_path = public, pg_temp as $$
declare
  t public.tables := public.gebeta_sv_table_of(p_branch, p_key, false);
begin
  if not public.gebeta_sv_visit_ok(t.id, p_visit) then
    perform public.gebeta_error('Scan the QR code on your table again.', 'access_denied');
  end if;
  return t;
end;
$$;

-- Ticket ids from [{id, token}], keeping only those the caller holds the token for
create or replace function public.gebeta_sv_guest_tickets(p_branch bigint, p_tickets jsonb) returns bigint[]
language sql stable set search_path = public, pg_temp as $$
  select coalesce(array_agg(t.id order by t.id), '{}')
  from (select e from jsonb_array_elements(case when jsonb_typeof(p_tickets) = 'array' then p_tickets else '[]'::jsonb end) with ordinality as x(e, n)
        where n <= 20 and jsonb_typeof(e) = 'object') w
  join public.tickets t on t.branch_id = p_branch and t.number = public.gebeta_sv_str(w.e -> 'id', 20)
  where t.guest_token_hash is not null and t.guest_token_hash = public.gebeta_hash(public.gebeta_sv_str(w.e -> 'token', 100));
$$;

-- ============================================================================================
-- Tax, bills and their totals (santim)
-- ============================================================================================

-- The VAT rate a branch charges (0 when it is not registered)
create or replace function public.gebeta_sv_vat_rate(p_branch public.branches) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case when p_branch.vat_registered and p_branch.tax_rate > 0 then p_branch.tax_rate else 0 end;
$$;

-- {net, vat, total} of one priced line, as Odoo's tax engine did. p_added: VAT goes on top even
-- when menu prices include it (the service charge is a net amount).
create or replace function public.gebeta_sv_amounts(p_branch public.branches, p_price bigint, p_added boolean default false) returns bigint[]
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_rate numeric := public.gebeta_sv_vat_rate(p_branch);
  v_net bigint;
  v_vat bigint;
begin
  if v_rate = 0 then
    return array[p_price, 0, p_price];
  end if;
  if p_branch.prices_include_vat and not p_added then
    v_net := round(p_price * 100.0 / (100 + v_rate));
    return array[v_net, p_price - v_net, p_price];
  end if;
  v_vat := round(p_price * v_rate / 100.0);
  return array[p_price, v_vat, p_price + v_vat];
end;
$$;

-- Keeps the discount and service-charge lines in step with the food, then the bill's totals.
-- The discount comes off the food before the service charge, with VAT worked out as the food's;
-- the service charge is a share of the food (after discount) before VAT, with VAT added to it.
create or replace function public.gebeta_sv_bill_refresh(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
  br public.branches;
  v_rate numeric;
  v_food integer;
  v_base bigint;
  v_off bigint;
  v_amt bigint[];
  v_label text;
  v_pct numeric;
  v_net bigint;
begin
  select * into b from public.bills where id = p_bill;
  if b.id is null then
    return;
  end if;
  select * into br from public.branches where id = b.branch_id;
  v_rate := public.gebeta_sv_vat_rate(br);
  if b.status = 'open' then
    select count(*) into v_food from public.bill_lines where bill_id = p_bill and kind = 'item';
    -- Discount
    if b.discount is null or v_food = 0 then
      delete from public.bill_lines where bill_id = p_bill and kind = 'discount';
    else
      select coalesce(sum(case when v_rate > 0 and not br.prices_include_vat then net else total end), 0) into v_base
      from public.bill_lines where bill_id = p_bill and kind = 'item';
      v_off := case when b.discount ->> 'kind' = 'percent'
                    then round(v_base * (b.discount ->> 'value')::numeric / 100)
                    else least(public.gebeta_santim((b.discount ->> 'value')::numeric), v_base) end;
      v_amt := public.gebeta_sv_amounts(br, -v_off);
      v_label := case when b.discount ->> 'kind' = 'percent' then public.gebeta_sv_g((b.discount ->> 'value')::numeric) || '%'
                      else 'ETB ' || public.gebeta_sv_g((b.discount ->> 'value')::numeric) end;
      insert into public.bill_lines (branch_id, bill_id, key, kind, label, qty, unit_price, net, vat, total, vat_rate)
      values (b.branch_id, p_bill, 'discount', 'discount', jsonb_build_object('en', 'Discount ' || v_label, 'am', 'ቅናሽ ' || v_label),
              1, -v_off, v_amt[1], v_amt[2], v_amt[3], v_rate)
      on conflict (bill_id, key) do update set label = excluded.label, unit_price = excluded.unit_price, net = excluded.net,
        vat = excluded.vat, total = excluded.total, vat_rate = excluded.vat_rate;
    end if;
    -- Service charge
    v_pct := coalesce(br.service_charge, 0);
    if v_pct = 0 or v_food = 0 then
      delete from public.bill_lines where bill_id = p_bill and kind = 'service';
    else
      select round(coalesce(sum(net), 0) * v_pct / 100) into v_net from public.bill_lines where bill_id = p_bill and kind in ('item', 'discount');
      v_amt := public.gebeta_sv_amounts(br, v_net, true);
      insert into public.bill_lines (branch_id, bill_id, key, kind, label, qty, unit_price, net, vat, total, vat_rate)
      values (b.branch_id, p_bill, 'service-charge', 'service',
              jsonb_build_object('en', 'Service charge ' || public.gebeta_sv_g(v_pct) || '%', 'am', 'የአገልግሎት ክፍያ ' || public.gebeta_sv_g(v_pct) || '%'),
              1, v_net, v_amt[1], v_amt[2], v_amt[3], v_rate)
      on conflict (bill_id, key) do update set label = excluded.label, unit_price = excluded.unit_price, net = excluded.net,
        vat = excluded.vat, total = excluded.total, vat_rate = excluded.vat_rate;
    end if;
  end if;
  update public.bills x set total = s.total, tax = s.total - s.net
  from (select coalesce(sum(total), 0) as total, coalesce(sum(net), 0) as net from public.bill_lines where bill_id = p_bill) s
  where x.id = p_bill;
end;
$$;

-- What is owed, and what has been paid (confirmed only, unless other statuses are given)
create or replace function public.gebeta_sv_bill_due(p_bill bigint) returns bigint
language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(total), 0)::bigint from public.bill_lines where bill_id = p_bill;
$$;

create or replace function public.gebeta_sv_bill_paid(p_bill bigint, p_status text[] default array['confirmed']) returns bigint
language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(amount), 0)::bigint from public.payments where bill_id = p_bill and status = any(p_status);
$$;

-- A table's open bill (null fields when none)
create or replace function public.gebeta_sv_open_bill(p_table bigint, p_lock boolean default false) returns public.bills
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  if p_lock then
    select * into b from public.bills where table_id = p_table and status = 'open' order by id limit 1 for update;
  else
    select * into b from public.bills where table_id = p_table and status = 'open' order by id limit 1;
  end if;
  return b;
end;
$$;

-- A bill of the branch by its number, locked for the rest of the action
create or replace function public.gebeta_sv_bill_of(p_branch bigint, p_ref text) returns public.bills
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  if p_ref is not null then
    select * into b from public.bills where branch_id = p_branch and number = p_ref for update;
  end if;
  if b.id is null then
    perform public.gebeta_error('Unknown bill.', 'not_found');
  end if;
  return b;
end;
$$;

create or replace function public.gebeta_sv_new_bill(p_branch bigint, p_table public.tables, p_kind text) returns public.bills
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  -- shift_id is filled by part 4's trigger
  insert into public.bills (branch_id, number, type, table_id, waiter_id)
  values (p_branch, public.gebeta_next_number(p_branch, 'B'), p_kind, p_table.id, p_table.waiter_id)
  returning * into b;
  return b;
end;
$$;

-- A bill is fully paid and closed. Its receipt is issued by part 4's bills_receipt trigger,
-- which fires when the status turns 'paid'.
create or replace function public.gebeta_sv_close_bill(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  perform public.gebeta_sv_bill_refresh(p_bill);
  update public.bills set status = 'paid', closed_at = now() where id = p_bill and status = 'open';
end;
$$;

-- Every open bill of a branch worked out again after its tax or service-charge settings changed
-- (called by part 4's gebeta_tax_save). Item lines take the new VAT; comped lines stay free.
create or replace function public.gebeta_bill_refresh_open(p_branch bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  br public.branches;
  v_id bigint;
begin
  select * into br from public.branches where id = p_branch;
  for v_id in select id from public.bills where branch_id = p_branch and status = 'open' order by id for update loop
    update public.bill_lines l set net = c.a[1], vat = c.a[2], total = c.a[3], vat_rate = public.gebeta_sv_vat_rate(br)
    from (select x.id, public.gebeta_sv_amounts(br, x.unit_price) as a from public.bill_lines x where x.bill_id = v_id and x.kind = 'item') c
    where l.id = c.id;
    perform public.gebeta_sv_bill_refresh(v_id);
  end loop;
end;
$$;

-- Once a bill is fully paid, the table's open calls are answered
create or replace function public.gebeta_sv_settle_calls(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill;
  if b.table_id is not null and public.gebeta_sv_bill_paid(b.id) >= public.gebeta_sv_bill_due(b.id) then
    update public.requests set done = true, resolved_at = now() where table_id = b.table_id and not done;
  end if;
end;
$$;

-- A takeaway bill has no table to clear: it closes once it is fully paid and its food handed over
create or replace function public.gebeta_sv_close_if_done(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill;
  if b.id is null or b.table_id is not null or b.status <> 'open' then
    return;
  end if;
  if exists (select 1 from public.bill_lines where bill_id = b.id)
     and not exists (select 1 from public.tickets where bill_id = b.id and status in ('pending', 'accepted', 'preparing', 'ready'))
     and not exists (select 1 from public.payments where bill_id = b.id and status = 'initiated')
     and public.gebeta_sv_bill_paid(b.id) >= public.gebeta_sv_bill_due(b.id) then
    perform public.gebeta_sv_close_bill(b.id);
  end if;
end;
$$;

-- Refuses a change that would leave more paid (or waiting to be checked) than is owed
create or replace function public.gebeta_sv_not_overpaid(p_bill bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if public.gebeta_sv_bill_paid(p_bill, array['confirmed', 'initiated']) > public.gebeta_sv_bill_due(p_bill) then
    perform public.gebeta_error('More than that has already been paid on this bill.', 'access_denied');
  end if;
end;
$$;

-- A digital payment needs the real transaction number, once
create or replace function public.gebeta_sv_reference(p_branch bigint, p_ref text, p_provider text) returns text
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_-]{4,40}$' then
    perform public.gebeta_error('Enter the transaction number from the payment message.', 'access_denied');
  end if;
  if p_provider is null or not exists (select 1 from public.payment_providers where branch_id = p_branch and key = p_provider) then
    perform public.gebeta_error('Choose how it was paid.', 'access_denied');
  end if;
  if exists (select 1 from public.payments where branch_id = p_branch and ref = p_ref and method = 'digital' and status in ('initiated', 'confirmed')) then
    perform public.gebeta_error('That transaction number has already been used.', 'access_denied');
  end if;
  return p_ref;
end;
$$;

-- ============================================================================================
-- Stock: taken when an order is placed, given back when it is rejected or cancelled
-- ============================================================================================

-- Portions of each ingredient a set of (already checked) order lines uses: Odoo's needs_for()
create or replace function public.gebeta_sv_order_needs(p_branch bigint, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_line jsonb;
  d public.dishes;
  v_choice jsonb;
  v_qty integer;
  v_ing text;
  v_needs jsonb := '{}'::jsonb;
  v_removed jsonb;
begin
  for v_line in select e from jsonb_array_elements(p_lines) e loop
    select * into d from public.dishes where branch_id = p_branch and key = v_line ->> 'itemId' and not archived;
    continue when d.id is null;
    v_qty := coalesce(public.gebeta_sv_int(v_line -> 'qty'), 1)::integer;
    v_removed := coalesce(case when jsonb_typeof(v_line -> 'removed') = 'array' then v_line -> 'removed' end, '[]'::jsonb);
    -- The recipe, less optional ingredients the guest left out
    for v_ing in select r ->> 'ing' from jsonb_array_elements(case when jsonb_typeof(d.recipe) = 'array' then d.recipe else '[]'::jsonb end) r
                 where r ->> 'ing' is not null
                   and not (coalesce((r ->> 'optional')::boolean, false) and v_removed ? (r ->> 'ing')) loop
      v_needs := jsonb_set(v_needs, array[v_ing], to_jsonb(coalesce((v_needs ->> v_ing)::integer, 0) + v_qty));
    end loop;
    -- A combo's choice brings that dish's own recipe
    v_choice := null;
    select c into v_choice from jsonb_array_elements(coalesce(d.options -> 'choices', '[]'::jsonb)) c
    where c ->> 'id' = v_line ->> 'optionId' limit 1;
    if v_choice ->> 'dish' is not null then
      for v_ing in select r ->> 'ing' from public.dishes cd, jsonb_array_elements(case when jsonb_typeof(cd.recipe) = 'array' then cd.recipe else '[]'::jsonb end) r
                   where cd.branch_id = p_branch and cd.key = v_choice ->> 'dish' and not cd.archived
                     and r ->> 'ing' is not null and not coalesce((r ->> 'optional')::boolean, false) loop
        v_needs := jsonb_set(v_needs, array[v_ing], to_jsonb(coalesce((v_needs ->> v_ing)::integer, 0) + v_qty));
      end loop;
    end if;
    -- Each extra counts as many times as the guest took it
    for v_ing in select u ->> 'ing'
                 from jsonb_array_elements_text(coalesce(case when jsonb_typeof(v_line -> 'upgradeIds') = 'array' then v_line -> 'upgradeIds' end, '[]'::jsonb)) up(id)
                 join lateral (select u from jsonb_array_elements(case when jsonb_typeof(d.upgrades) = 'array' then d.upgrades else '[]'::jsonb end) u
                               where u ->> 'id' = up.id limit 1) x on true
                 where u ->> 'ing' is not null loop
      v_needs := jsonb_set(v_needs, array[v_ing], to_jsonb(coalesce((v_needs ->> v_ing)::integer, 0) + v_qty));
    end loop;
  end loop;
  return v_needs;
end;
$$;

-- Ingredients the branch tracks that don't have enough on hand
create or replace function public.gebeta_sv_shortages(p_branch bigint, p_needs jsonb) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb)
  from jsonb_each_text(p_needs) n
  join public.ingredients i on i.branch_id = p_branch and i.key = n.key and i.active
  left join public.ingredient_stock s on s.ingredient_id = i.id
  where coalesce(s.on_hand, 0) < n.value::numeric;
$$;

-- Moves ingredients out to the kitchen (or `back` into stock)
create or replace function public.gebeta_sv_move_stock(p_branch bigint, p_needs jsonb, p_reference text, p_ticket bigint, p_staff bigint, p_back boolean default false) returns void
language sql set search_path = public, pg_temp as $$
  insert into public.stock_moves (branch_id, ingredient_id, kind, qty, reference, ticket_id, staff_id)
  select p_branch, i.id, case when p_back then 'return' else 'order' end,
         case when p_back then n.value::numeric else -n.value::numeric end, p_reference, p_ticket, p_staff
  from jsonb_each_text(coalesce(p_needs, '{}'::jsonb)) n
  join public.ingredients i on i.branch_id = p_branch and i.key = n.key
  where n.value::numeric <> 0
  order by i.id;
$$;

-- A rejected or cancelled ticket: its ingredients go back, its dishes leave the bill, and an empty
-- bill with nothing paid on it is cancelled
create or replace function public.gebeta_sv_drop_ticket(p_ticket bigint, p_staff bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  t public.tickets;
  b public.bills;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.used_stock is not null then
    perform public.gebeta_sv_move_stock(t.branch_id, t.used_stock, t.number || ' returned', t.id, p_staff, true);
    update public.tickets set used_stock = null where id = t.id;
  end if;
  select * into b from public.bills where id = t.bill_id for update;
  if b.id is null or b.status <> 'open' then
    return;
  end if;
  delete from public.bill_lines where bill_id = b.id and ticket_id = t.id;
  perform public.gebeta_sv_bill_refresh(b.id);
  if not exists (select 1 from public.bill_lines where bill_id = b.id)
     and not exists (select 1 from public.payments where bill_id = b.id and status <> 'void') then
    update public.bills set status = 'cancelled', closed_at = now() where id = b.id;
  end if;
end;
$$;

-- ============================================================================================
-- The answers, in the shapes the app's store uses
-- ============================================================================================

-- The branch's tax settings (Odoo's gebeta_tax_settings). Part 4 may replace it.
create or replace function public.gebeta_sv_tax_json(p_branch bigint) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'vatRegistered', b.vat_registered,
    'pricesIncludeVat', b.prices_include_vat,
    'serviceCharge', b.service_charge::float8,
    'vatRate', case when b.vat_registered then b.tax_rate::float8 else 0 end,
    'taxRate', b.tax_rate::float8,
    'provider', b.fiscal_provider,
    'seller', jsonb_build_object('name', coalesce(b.seller_name, b.name ->> 'en'), 'tin', coalesce(b.seller_tin, ''),
                                 'city', coalesce(b.seller_city, ''), 'region', coalesce(b.seller_region, ''), 'branch', b.name ->> 'en'))
  from public.branches b where b.id = p_branch;
$$;

-- The receipt shown on a closed bill (Odoo's gebeta_doc). Part 4 may replace it.
create or replace function public.gebeta_sv_bill_receipt(p_bill bigint) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'number', f.number, 'kind', f.kind, 'state', f.state, 'irn', f.irn, 'qr', f.qr,
    'issuedAt', public.gebeta_ms(f.issued_at), 'data', f.data,
    'overdue', f.state in ('pending', 'failed', 'local') and now() - f.issued_at > interval '72 hours',
    'error', f.last_error,
    'cancels', (select o.number from public.fiscal_documents o where o.id = f.original_id),
    'cancelledBy', (select c.number from public.fiscal_documents c where c.original_id = f.id order by c.id limit 1))
  from public.fiscal_documents f where f.bill_id = p_bill and f.kind = 'receipt' order by f.id limit 1;
$$;

-- One kitchen ticket. A guest's phone never gets other people's names, phones or addresses, or
-- who on the staff entered it.
create or replace function public.gebeta_sv_ticket_json(t public.tickets, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', t.number,
      'type', t.type,
      'table', case when tb.id is not null then 'T' || tb.name end,
      'tableId', tb.key,
      'restaurantId', case when t.taken_by is null then br.key end,
      'status', t.status,
      'createdAt', public.gebeta_ms(t.created_at),
      'items', coalesce(t.items, '[]'::jsonb),
      'used', coalesce(t.used_stock, t.used, '{}'::jsonb))
    || case when t.note is not null then jsonb_build_object('note', t.note) else '{}'::jsonb end
    || case when t.customer is not null and not p_guest then jsonb_build_object('customer', t.customer) else '{}'::jsonb end
    || case when not p_guest then jsonb_build_object('by', (select s.staff_id from public.staff s where s.id = t.taken_by)) else '{}'::jsonb end
  from public.branches br
  left join public.tables tb on tb.id = t.table_id
  where br.id = t.branch_id;
$$;

create or replace function public.gebeta_sv_payment_json(pa public.payments, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('key', pa.key, 'payer', pa.payer, 'amount', pa.amount, 'method', pa.method, 'status', pa.status,
                            'ref', pa.ref, 'provider', pa.provider)
    || case when pa.confirmed_at is not null then jsonb_build_object('confirmedAt', public.gebeta_ms(pa.confirmed_at)) else '{}'::jsonb end
    || case when not p_guest and pa.confirmed_by is not null
            then coalesce((select jsonb_build_object('confirmedBy', s.staff_id) from public.staff s where s.id = pa.confirmed_by), '{}'::jsonb)
            else '{}'::jsonb end
    || case when pa.reason is not null then jsonb_build_object('reason', pa.reason) else '{}'::jsonb end;
$$;

-- One bill (Odoo's gebeta_bill). Items and the tax breakdown are birr, payments santim.
create or replace function public.gebeta_sv_bill_json(b public.bills, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', b.number,
      'tableId', tb.key,
      'label', case when tb.id is not null then 'T' || tb.name else initcap(b.type) || ' ' || b.number end,
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', l.key, 'name', l.label, 'price', public.gebeta_birr(l.total))
                                            || case when l.comp_reason is not null then jsonb_build_object('comped', l.comp_reason) else '{}'::jsonb end
                                            || case when l.kind <> 'item' then '{"fixed": true}'::jsonb else '{}'::jsonb end
                                          order by l.id)
                         from public.bill_lines l where l.bill_id = b.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(public.gebeta_sv_payment_json(pa, p_guest) order by pa.id) from public.payments pa where pa.bill_id = b.id), '[]'::jsonb),
      'closed', b.status <> 'open',
      'tax', (select jsonb_build_object(
                'net', public.gebeta_birr(coalesce(sum(l.net) filter (where l.kind <> 'service'), 0)::bigint),
                'service', public.gebeta_birr(coalesce(sum(l.net) filter (where l.kind = 'service'), 0)::bigint),
                'vat', public.gebeta_birr((coalesce(sum(l.total), 0) - coalesce(sum(l.net), 0))::bigint),
                'total', public.gebeta_birr(coalesce(sum(l.total), 0)::bigint))
              from public.bill_lines l where l.bill_id = b.id))
    || case when b.discount is not null then jsonb_build_object('discount', b.discount) else '{}'::jsonb end
    || case when b.merged is not null then jsonb_build_object('merged', b.merged) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('receipt', r.doc) from (select public.gebeta_sv_bill_receipt(b.id) as doc) r where r.doc is not null), '{}'::jsonb)
  from (select 1) one
  left join public.tables tb on tb.id = b.table_id;
$$;

create or replace function public.gebeta_sv_request_json(r public.requests) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', 'R-' || r.id, 'tableId', (select key from public.tables where id = r.table_id), 'kind', r.kind,
                            'at', public.gebeta_ms(r.created_at), 'done', r.done)
    || case when coalesce(r.amount, 0) <> 0 then jsonb_build_object('amount', r.amount) else '{}'::jsonb end;
$$;

-- Orders, bills and calls (Odoo's gebeta_service). Staff: the branch's live work and the last day.
-- A guest: their table's live tickets, open bill and open calls, and the tickets in p_tickets
-- (ids whose token the caller has already shown).
create or replace function public.gebeta_sv_service_json(p_branch bigint, p_staff boolean, p_table bigint default null, p_tickets bigint[] default '{}') returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when p_staff then jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, false) order by t.id) from public.tickets t
                           where t.branch_id = p_branch and (t.status in ('pending', 'accepted', 'preparing', 'ready') or t.created_at >= now() - interval '24 hours')), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, false) order by b.id) from public.bills b
                         where b.branch_id = p_branch and (b.status = 'open' or b.updated_at >= now() - interval '24 hours')), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where r.branch_id = p_branch and (not r.done or r.created_at >= now() - interval '24 hours')), '[]'::jsonb))
  else jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, true) order by t.id) from public.tickets t
                           where t.branch_id = p_branch
                             and (t.id = any(coalesce(p_tickets, '{}'))
                                  or (p_table is not null and t.table_id = p_table and t.status in ('pending', 'accepted', 'preparing', 'ready')))), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, true) order by b.id) from public.bills b
                         where p_table is not null and b.branch_id = p_branch and b.table_id = p_table and b.status = 'open'), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where p_table is not null and r.branch_id = p_branch and r.table_id = p_table and not r.done), '[]'::jsonb))
  end;
$$;

-- What every action answers with
create or replace function public.gebeta_sv_answer(p_branch bigint, p_staff boolean, p_table bigint default null, p_tickets bigint[] default '{}') returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('service', public.gebeta_sv_service_json(p_branch, p_staff, p_table, p_tickets)
                                       || jsonb_build_object('tax', public.gebeta_sv_tax_json(p_branch)));
$$;

-- The floor (Odoo's _floor). Anyone gets the areas and tables; the branch's own staff also get
-- who serves which table, the staff list, the station map and each table's code; managers also
-- get each table's QR secret, which they print on its card.
create or replace function public.gebeta_floor_json(p_branch bigint, p_viewer bigint default null) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  s public.staff;
  v_staff boolean := false;
  v_manager boolean := false;
  v_data jsonb;
begin
  if p_viewer is not null then
    select * into s from public.staff where id = p_viewer and branch_id = p_branch and active;
    v_staff := s.id is not null;
    v_manager := v_staff and public.gebeta_has_role(s, array['manager']);
  end if;
  v_data := jsonb_build_object(
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.key, 'name', a.name) order by a.sequence, a.id)
                       from public.areas a where a.branch_id = p_branch and a.active), '[]'::jsonb),
    'tables', coalesce((select jsonb_agg(
                          jsonb_build_object('id', t.key, 'name', t.name, 'area', a.key, 'seats', t.seats, 'shape', t.shape,
                                             'x', t.x, 'y', t.y, 'w', t.w, 'h', t.h,
                                             'service', case when t.service = 'available' then null else t.service end)
                          || case when v_staff then jsonb_build_object('code', (select v.code from public.visits v where v.table_id = t.id and v.ended_at is null limit 1)) else '{}'::jsonb end
                          || case when v_manager then jsonb_build_object('secret', t.qr_secret) else '{}'::jsonb end
                          order by a.sequence, t.sequence, t.id)
                        from public.tables t join public.areas a on a.id = t.area_id and a.active
                        where t.branch_id = p_branch and t.active), '[]'::jsonb),
    'assignments', case when v_staff then coalesce((
                       select jsonb_object_agg(x.staff_id, x.tables) from (
                         select w.staff_id, jsonb_agg(t.key order by a.sequence, t.sequence, t.id) as tables
                         from public.tables t join public.areas a on a.id = t.area_id and a.active
                         join public.staff w on w.id = t.waiter_id
                         where t.branch_id = p_branch and t.active
                         group by w.staff_id) x), '{}'::jsonb) else '{}'::jsonb end,
    'staff', case when v_staff then coalesce((
                 select jsonb_agg(jsonb_build_object('id', m.staff_id, 'name', m.name, 'roles', public.gebeta_role_list(m.roles)) order by m.id)
                 from public.staff m where m.branch_id = p_branch and m.active), '[]'::jsonb) end);
  if v_staff then
    v_data := v_data || jsonb_build_object('stations', coalesce((
      select jsonb_object_agg(x.staff_id, x.stations) from (
        select m.staff_id, jsonb_agg(st.key order by st.sequence, st.id) as stations
        from public.station_members sm join public.staff m on m.id = sm.staff_id join public.stations st on st.id = sm.station_id
        where sm.branch_id = p_branch
        group by m.staff_id) x), '{}'::jsonb));
  end if;
  return v_data || jsonb_build_object('stamp', public.gebeta_sv_stamp(v_data));
end;
$$;

-- Everything a phone needs to show the branch's menu, and what the manager has set (Odoo's
-- gebeta_catalogue). Part 3 owns the menu and stock routes and may replace it.
create or replace function public.gebeta_catalogue_json(p_branch bigint) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_data jsonb;
begin
  v_data := jsonb_build_object(
    'menu', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', d.key, 'name', d.name, 'desc', d.description, 'story', d.story, 'price', public.gebeta_birr(d.price),
                         'category', d.category, 'available', d.available, 'options', d.options, 'upgrades', d.upgrades,
                         'recipe', d.recipe, 'art', d.art, 'gallery', d.gallery)
                       || case when d.photo is not null then jsonb_build_object('photo', d.photo) else '{}'::jsonb end
                       order by d.sequence, d.id)
                     from public.dishes d where d.branch_id = p_branch and not d.archived), '[]'::jsonb),
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('id', i.key, 'name', i.name, 'low', i.low_level::float8, 'full', i.full_level::float8, 'kind', i.kind)
                                    order by i.sequence, i.id)
                             from public.ingredients i where i.branch_id = p_branch and i.active), '[]'::jsonb),
    'stock', coalesce((select jsonb_object_agg(i.key, coalesce(s.on_hand, 0)::float8)
                       from public.ingredients i left join public.ingredient_stock s on s.ingredient_id = i.id
                       where i.branch_id = p_branch and i.active), '{}'::jsonb),
    'settings', public.gebeta_settings(p_branch));
  return v_data || jsonb_build_object('stamp', public.gebeta_sv_stamp(v_data));
end;
$$;

-- ============================================================================================
-- Placing an order (Odoo's _place)
-- ============================================================================================

-- Checks and prices the lines on the server, checks the stock under the branch's lock, then adds
-- a kitchen ticket and its dishes (one bill line per portion) to the table's open bill or a new
-- one, and takes the ingredients out of stock. A repeat of the request key answers with the order
-- already made. Answers {ticket: id, token?} or {missing: [ingredient keys]}.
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

-- Everything open on table `src` moves to table `dst` (Odoo's _retarget)
create or replace function public.gebeta_sv_retarget(src public.tables, dst public.tables) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  update public.tickets set table_id = dst.id where table_id = src.id and status in ('pending', 'accepted', 'preparing', 'ready');
  update public.requests set table_id = dst.id where table_id = src.id and not done;
  update public.tables set waiter_id = coalesce(waiter_id, src.waiter_id), service = 'available' where id = dst.id;
  update public.tables set service = 'cleaning' where id = src.id and service = 'available';
  -- The phones at the table come with the guests; the old table starts clean
  if (public.gebeta_sv_visit_of(dst.id)).id is null then
    update public.visits set table_id = dst.id where table_id = src.id and ended_at is null;
  end if;
  perform public.gebeta_sv_visit_end(src.id);
end;
$$;

-- The staff member's branch row
create or replace function public.gebeta_sv_branch_of(s public.staff) returns public.branches
language sql stable set search_path = public, pg_temp as $$
  select * from public.branches where id = s.branch_id;
$$;

-- The signed-in staff member, who must have one of the roles
create or replace function public.gebeta_sv_staff_need(p_roles text[]) returns public.staff
language plpgsql stable set search_path = public, pg_temp as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, p_roles);
  return s;
end;
$$;

-- Malformed input on any route answers with a plain sentence, as Odoo's public_input did
create or replace function public.gebeta_sv_bad_input() returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  perform public.gebeta_error('Check what was sent and try again.', 'access_denied');
end;
$$;

-- ============================================================================================
-- Routes: reading
-- ============================================================================================

-- The branch's logo (data URL or plain URL). Part 3 adds the same column the same way and manages it.
alter table public.branches add column if not exists logo_url text;

-- What the public directory shows about a branch (Odoo's gebeta_public). Part 3 (000400) replaces
-- it with the same answer. Cover and logo are returned exactly as stored (data URL or plain URL).
create or replace function public.gebeta_branch_public(b public.branches) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
        'id', b.key,
        'name', jsonb_build_object('en', b.name ->> 'en', 'am', coalesce(nullif(b.name ->> 'am', ''), b.name ->> 'en')),
        'open', public.gebeta_sv_flag(public.gebeta_sv_flags(b.id), 'open'),
        'takeaway', public.gebeta_sv_flag(public.gebeta_sv_flags(b.id), 'takeaway'),
        'area', coalesce(b.area, '{"en": "", "am": ""}'::jsonb),
        'cuisine', coalesce(b.cuisine, '{"en": "", "am": ""}'::jsonb),
        'address', coalesce(b.address, ''),
        'lat', nullif(b.lat, 0)::float8,
        'lng', nullif(b.lng, 0)::float8,
        'cover', b.cover_url,
        'logo', b.logo_url);
$$;

-- /gebeta/branches: the public directory of restaurants
create or replace function public.gebeta_branches(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  perform public.gebeta_hit('branches:' || public.gebeta_client_ip(), 300, 600);
  return coalesce((select jsonb_agg(public.gebeta_branch_public(b) order by b.name ->> 'en', b.id)
                   from public.branches b where b.active and b.listed), '[]'::jsonb);
end;
$$;

-- /gebeta/floor: the branch's floor. Staff get their own branch unless they name one.
create or replace function public.gebeta_floor(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_branch text := public.gebeta_sv_str(p -> 'branch', 40);
  s public.staff;
  br public.branches;
begin
  if auth.uid() is not null then
    s := public.gebeta_staff_of(auth.uid(), v_branch);
    if s.id is null and v_branch is null then
      s := public.gebeta_staff_of(auth.uid());
    end if;
  end if;
  if s.id is not null and (v_branch is null or v_branch = (public.gebeta_sv_branch_of(s)).key) then
    return public.gebeta_floor_json(s.branch_id, s.id);
  end if;
  perform public.gebeta_hit('floor:' || public.gebeta_client_ip(), 600, 600);
  br := public.gebeta_branch(coalesce(v_branch, ''));
  return public.gebeta_floor_json(br.id, null);
end;
$$;

-- /gebeta/service: the branch's service state (staff), or a guest's table and orders
create or replace function public.gebeta_service(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff;
  br public.branches;
  t public.tables;
begin
  if auth.uid() is not null then
    s := public.gebeta_staff_of(auth.uid());
  end if;
  if s.id is not null then
    return public.gebeta_sv_answer(s.branch_id, true);
  end if;
  perform public.gebeta_hit('poll:' || public.gebeta_client_ip(), 3000, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  if public.gebeta_sv_str(p -> 'table', 40) is not null then
    t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  end if;
  return public.gebeta_sv_answer(br.id, false, t.id, public.gebeta_sv_guest_tickets(br.id, p -> 'tickets'));
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/poll: what every open screen asks for every few seconds. The app says which versions it
-- has (stamps) and gets back only what changed. `who` lets a device that thinks it is signed in
-- find out that its session has ended; `visit: 'ended'` tells a guest's phone the table was cleared.
create or replace function public.gebeta_poll(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff;
  v_staff boolean;
  br public.branches;
  t public.tables;
  v_stamps jsonb := case when jsonb_typeof(p -> 'stamps') = 'object' then p -> 'stamps' else '{}'::jsonb end;
  v_out jsonb;
  v_floor jsonb;
  v_service jsonb;
  v_catalogue jsonb;
  v_mine bigint[] := '{}';
  v_table text := public.gebeta_sv_str(p -> 'table', 40);
begin
  if auth.uid() is not null then
    s := public.gebeta_staff_of(auth.uid());
  end if;
  v_staff := s.id is not null;
  if v_staff then
    br := public.gebeta_sv_branch_of(s);
  else
    perform public.gebeta_hit('poll:' || public.gebeta_client_ip(), 3000, 600);
    br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  end if;
  v_out := jsonb_build_object('who', case when v_staff then 'staff' else 'public' end, 'stamps', '{}'::jsonb);

  v_floor := public.gebeta_floor_json(br.id, s.id);
  v_out := jsonb_set(v_out, '{stamps,floor}', to_jsonb(v_floor ->> 'stamp'));
  if (v_floor ->> 'stamp') is distinct from (v_stamps ->> 'floor') then
    v_out := v_out || jsonb_build_object('floor', v_floor);
  end if;

  if not v_staff then
    v_mine := public.gebeta_sv_guest_tickets(br.id, p -> 'tickets');
    if v_table is not null then
      t := public.gebeta_sv_table_of(br.id, v_table, true);
      if not public.gebeta_sv_visit_ok(t.id, public.gebeta_sv_str(p -> 'visit', 100)) then
        v_out := v_out || '{"visit": "ended"}'::jsonb;
        t := null;
      end if;
    end if;
  end if;
  if v_staff or t.id is not null or cardinality(v_mine) > 0 then
    v_service := public.gebeta_sv_answer(br.id, v_staff, t.id, v_mine) -> 'service';
    v_out := jsonb_set(v_out, '{stamps,service}', to_jsonb(public.gebeta_sv_stamp(v_service)));
    if public.gebeta_sv_stamp(v_service) is distinct from (v_stamps ->> 'service') then
      v_out := v_out || jsonb_build_object('service', v_service);
    end if;
  end if;

  v_catalogue := public.gebeta_catalogue_json(br.id);
  v_out := jsonb_set(v_out, '{stamps,catalogue}', to_jsonb(v_catalogue ->> 'stamp'));
  if (v_catalogue ->> 'stamp') is distinct from (v_stamps ->> 'catalogue') then
    v_out := v_out || jsonb_build_object('catalogue', v_catalogue);
  end if;
  return v_out;
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- ============================================================================================
-- Routes: guests
-- ============================================================================================

-- /gebeta/table/join: a phone scanned the table's QR code. Answers with its visit, or `needCode`
-- if the table already has an order and this phone isn't part of it (`wrong` for a wrong code;
-- answered rather than raised, so wrong tries keep counting).
create or replace function public.gebeta_table_join(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches;
  t public.tables;
  v public.visits;
  v_busy boolean;
  v_code text := public.gebeta_sv_str(p -> 'code', 10);
begin
  perform public.gebeta_hit('join:' || v_ip, 120, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), false);
  if not public.gebeta_sv_same(t.qr_secret, public.gebeta_sv_str(p -> 'secret', 100)) then
    perform public.gebeta_error('This QR code isn’t valid. Ask your waiter.', 'access_denied');
  end if;
  v := public.gebeta_sv_visit_of(t.id);
  if v.id is not null and public.gebeta_sv_same(v.token, public.gebeta_sv_str(p -> 'visit', 100)) then
    return jsonb_build_object('visit', v.token, 'code', v.code);
  end if;
  v_busy := public.gebeta_sv_table_busy(t.id);
  v := public.gebeta_sv_visit_ensure(t);
  if v_busy then
    if v_code is null then
      return '{"needCode": true}'::jsonb;
    end if;
    -- Wrong codes count per phone address and per table, so 10 000 codes can't be tried
    perform public.gebeta_hit('code:' || t.id || ':' || v_ip, 8, 600);
    perform public.gebeta_hit('code:' || t.id, 30, 600);
    if not public.gebeta_sv_same(v.code, v_code) then
      return '{"needCode": true, "wrong": true}'::jsonb;
    end if;
  end if;
  if auth.uid() is not null then
    insert into public.visit_members (branch_id, visit_id, user_id) values (br.id, v.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('visit', v.token, 'code', v.code);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/order/place: a guest orders at the table they joined, or takeaway
create or replace function public.gebeta_order_place(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_ip text := public.gebeta_client_ip();
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  v_flags jsonb := public.gebeta_sv_flags(br.id);
  v_kind text := coalesce(public.gebeta_sv_str(p -> 'type', 20), 'dinein');
  t public.tables;
  v_profile bigint;
  v_result jsonb;
  v_ticket public.tickets;
begin
  if not public.gebeta_sv_flag(v_flags, 'open') then
    perform public.gebeta_error('This restaurant isn’t taking orders right now.', 'access_denied');
  end if;
  if v_kind not in ('dinein', 'takeaway') then
    perform public.gebeta_error('Orders are dine-in or takeaway.', 'access_denied');
  end if;
  -- A guest's order is unpaid and takes real stock, so there are limits on how fast they arrive.
  -- Everyone in a restaurant may share one address, so the dine-in limit is generous.
  perform public.gebeta_hit('order:' || v_ip, 60, 600);
  if v_kind = 'takeaway' then
    if not public.gebeta_sv_flag(v_flags, 'takeaway') then
      perform public.gebeta_error('This restaurant isn’t taking takeaway orders.', 'access_denied');
    end if;
    perform public.gebeta_hit('takeaway:' || v_ip, 10, 600);
    if not (jsonb_typeof(p -> 'customer') = 'object' and public.gebeta_sv_str(p #> '{customer,phone}', 30) is not null) then
      perform public.gebeta_error('A takeaway order needs a phone number.', 'access_denied');
    end if;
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
  -- A signed-in customer account keeps its orders (part 4 signs customers in)
  if auth.uid() is not null then
    select id into v_profile from public.customer_profiles where user_id = auth.uid();
  end if;
  v_result := public.gebeta_sv_place(br, v_kind, t, p -> 'lines', public.gebeta_sv_str(p -> 'note', 200), p -> 'customer', true,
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

-- /gebeta/ticket/cancel: the guest who placed an order cancels it, until the kitchen accepts it
-- and within the branch's window
create or replace function public.gebeta_ticket_cancel(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches;
  t public.tickets;
  v_number text := public.gebeta_sv_str(p -> 'ticket', 20);
begin
  perform public.gebeta_hit('cancel:' || public.gebeta_client_ip(), 30, 600);
  br := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  select * into t from public.tickets where branch_id = br.id and number = v_number for update;
  if t.id is null or t.guest_token_hash is null or t.guest_token_hash <> public.gebeta_hash(public.gebeta_sv_str(p -> 'token', 100)) then
    perform public.gebeta_error('This order can’t be cancelled from here.', 'access_denied');
  end if;
  if t.status <> 'pending' or t.created_at < now() - make_interval(mins => public.gebeta_sv_flag_int(public.gebeta_sv_flags(br.id), 'cancelMinutes')) then
    perform public.gebeta_error('The kitchen has already started, so the order can’t be cancelled. Ask your waiter.', 'access_denied');
  end if;
  update public.tickets set status = 'cancelled' where id = t.id;
  perform public.gebeta_sv_drop_ticket(t.id, null);
  perform public.gebeta_audit('ticket.cancel', t.number, br.id, jsonb_build_object('by', 'guest'));
  return public.gebeta_sv_answer(br.id, false, t.table_id, array[t.id]);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/guest/call: the guest calls their waiter (one open call per table)
create or replace function public.gebeta_guest_call(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t public.tables;
begin
  if not public.gebeta_sv_flag(public.gebeta_sv_flags(br.id), 'guestCall') then
    perform public.gebeta_error('Please ask a member of staff.', 'access_denied');
  end if;
  perform public.gebeta_hit('call:' || public.gebeta_client_ip(), 60, 600);
  t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  perform public.gebeta_hit('call:table:' || t.id, 20, 600);
  if not exists (select 1 from public.requests where table_id = t.id and kind = 'call' and not done) then
    insert into public.requests (branch_id, table_id, visit_id, kind) values (br.id, t.id, (public.gebeta_sv_visit_of(t.id)).id, 'call');
  end if;
  return public.gebeta_sv_answer(br.id, false, t.id);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/guest/pay: a guest says they paid from their phone. The waiter checks and confirms it.
create or replace function public.gebeta_guest_pay(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  v_flags jsonb := public.gebeta_sv_flags(br.id);
  t public.tables;
  b public.bills;
  v_room bigint;
  v_amount bigint;
  v_ref text;
  v_provider text := public.gebeta_sv_str(p -> 'provider', 40);
begin
  if not (public.gebeta_sv_flag(v_flags, 'guestPay') and public.gebeta_sv_flag(v_flags, 'digital')) then
    perform public.gebeta_error('This restaurant takes payment at the table. Ask your waiter.', 'access_denied');
  end if;
  perform public.gebeta_hit('pay:' || public.gebeta_client_ip(), 30, 600);
  t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  perform public.gebeta_hit('pay:table:' || t.id, 10, 600);
  b := public.gebeta_sv_open_bill(t.id, true);
  if b.id is null then
    perform public.gebeta_error('This table has no open bill.', 'access_denied');
  end if;
  v_room := public.gebeta_sv_bill_due(b.id) - public.gebeta_sv_bill_paid(b.id, array['confirmed', 'initiated']);
  v_amount := least(coalesce(public.gebeta_sv_int(p -> 'amount'), 0), v_room);
  if v_amount <= 0 then
    perform public.gebeta_error('Nothing is left to pay.', 'access_denied');
  end if;
  v_ref := public.gebeta_sv_reference(br.id, public.gebeta_sv_str(p -> 'ref', 40), v_provider);
  if exists (select 1 from public.payments where bill_id = b.id and key = b.number || ':guest:' || v_ref) then
    perform public.gebeta_error('That transaction number has already been used.', 'access_denied');
  end if;
  insert into public.payments (branch_id, bill_id, key, payer, amount, method, provider, status, ref)
  values (br.id, b.id, b.number || ':guest:' || v_ref, 'guest', v_amount, 'digital', v_provider, 'initiated', v_ref);
  insert into public.requests (branch_id, table_id, visit_id, kind, amount) values (br.id, t.id, (public.gebeta_sv_visit_of(t.id)).id, 'paid', v_amount);
  perform public.gebeta_audit('payment.guest', b.number, br.id, jsonb_build_object('amount', v_amount, 'ref', v_ref, 'provider', v_provider));
  return public.gebeta_sv_answer(br.id, false, t.id) || jsonb_build_object('ref', v_ref);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/guest/pay/cancel: the guest tapped "I've paid" by mistake and takes it back before the
-- waiter checks it
create or replace function public.gebeta_guest_pay_cancel(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t public.tables;
  b public.bills;
  pa public.payments;
  v_ref text := public.gebeta_sv_str(p -> 'ref', 40);
begin
  perform public.gebeta_hit('pay:' || public.gebeta_client_ip(), 30, 600);
  t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  b := public.gebeta_sv_open_bill(t.id, true);
  if b.id is not null and v_ref is not null then
    select * into pa from public.payments where bill_id = b.id and ref = v_ref and payer = 'guest' order by id desc limit 1 for update;
  end if;
  if pa.id is null or pa.status <> 'initiated' then
    perform public.gebeta_error('This payment has already been checked by the staff. Ask your waiter.', 'access_denied');
  end if;
  update public.payments set status = 'void', reason = 'Taken back by the guest' where id = pa.id;
  -- The "paid by phone" notice for the waiter goes too
  update public.requests set done = true, resolved_at = now()
  where id = (select id from public.requests where table_id = t.id and kind = 'paid' and amount = pa.amount and not done order by id limit 1);
  perform public.gebeta_audit('payment.guest_cancel', b.number, br.id, jsonb_build_object('amount', pa.amount, 'ref', pa.ref));
  return public.gebeta_sv_answer(br.id, false, t.id);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- ============================================================================================
-- Routes: staff
-- Roles: waiters, cashiers and managers take payments and clear tables; waiters and managers
-- send orders and move, merge and split tables; the kitchen and baristas move tickets; managers
-- give discounts and comps.
-- ============================================================================================

-- /gebeta/order/send: a waiter (or manager) sends a table's unsent dishes to the kitchen. The
-- table is its key (t4) or, failing that, its number as printed on the card (4).
create or replace function public.gebeta_order_send(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  v_key text := public.gebeta_sv_str(p -> 'table', 40);
  t public.tables;
  v_result jsonb;
begin
  if v_key is not null then
    select * into t from public.tables where branch_id = br.id and active and key = v_key;
    if t.id is null then
      select * into t from public.tables where branch_id = br.id and active and lower(name) = lower(v_key);
    end if;
  end if;
  if t.id is null then
    perform public.gebeta_error('Unknown table.', 'not_found');
  end if;
  v_result := public.gebeta_sv_place(br, 'dinein', t, p -> 'lines', null, null, false, public.gebeta_sv_str(p -> 'key', 80), s.id);
  if v_result ? 'missing' then
    return public.gebeta_sv_answer(br.id, true) || jsonb_build_object('missing', v_result -> 'missing');
  end if;
  return public.gebeta_sv_answer(br.id, true) || jsonb_build_object('ticket', (select number from public.tickets where id = (v_result ->> 'ticket')::bigint));
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/ticket/move: the kitchen accepts, starts, finishes or rejects a ticket; staff mark it
-- served (completed). Moves: pending -> accepted | rejected | cancelled, accepted -> preparing |
-- ready | rejected, preparing -> ready, ready -> completed. The kitchen's moves are the kitchen's
-- and baristas'; a manager may make them only on an order staff entered: a guest's phone order
-- goes straight to the kitchen and is view-only for the floor staff. Cancelling is a manager's,
-- on staff-entered orders only (guests cancel their own; the kitchen rejects).
create or replace function public.gebeta_ticket_move(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager', 'kitchen', 'barista']);
  br public.branches := public.gebeta_sv_branch_of(s);
  v_status text := public.gebeta_sv_str(p -> 'status', 20);
  t public.tickets;
  v_kitchen boolean := public.gebeta_has_role(s, array['kitchen', 'barista']);
  v_manager boolean := public.gebeta_has_role(s, array['manager']);
begin
  select * into t from public.tickets where branch_id = br.id and number = public.gebeta_sv_str(p -> 'ticket', 20) for update;
  if t.id is null then
    perform public.gebeta_error('Unknown ticket.', 'not_found');
  end if;
  if t.status = v_status then  -- a device that was offline sending its tap again
    return public.gebeta_sv_answer(br.id, true);
  end if;
  if v_status is null or not (v_status = any(case t.status
        when 'pending' then array['accepted', 'rejected', 'cancelled']
        when 'accepted' then array['preparing', 'ready', 'rejected']
        when 'preparing' then array['ready']
        when 'ready' then array['completed']
        else array[]::text[] end)) then
    perform public.gebeta_error(format('This ticket is already %s.', t.status), 'access_denied');
  end if;
  if v_status in ('accepted', 'rejected', 'preparing', 'ready') and not (v_kitchen or (v_manager and t.taken_by is not null)) then
    perform public.gebeta_error('Only the kitchen can do this.', 'access_denied');
  end if;
  if v_status = 'cancelled' then
    if not v_manager then
      perform public.gebeta_error('Only a manager can cancel an order.', 'access_denied');
    end if;
    if t.taken_by is null then
      perform public.gebeta_error('A guest’s own order can only be cancelled by the guest, or turned down by the kitchen.', 'access_denied');
    end if;
  end if;
  update public.tickets set status = v_status, accepted_by = case when v_status = 'accepted' then s.id else accepted_by end where id = t.id;
  if v_status in ('rejected', 'cancelled') then
    perform public.gebeta_sv_drop_ticket(t.id, s.id);
    perform public.gebeta_audit('ticket.' || v_status, t.number, br.id, jsonb_build_object('from', t.status));
  end if;
  perform public.gebeta_sv_close_if_done(t.bill_id);
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/request/resolve: a guest's call or "paid by phone" notice is dealt with
create or replace function public.gebeta_request_resolve(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager', 'kitchen', 'barista']);
  v_id text := regexp_replace(coalesce(public.gebeta_sv_str(p -> 'id', 30), ''), '^R-', '');
begin
  if v_id ~ '^[0-9]{1,18}$' then
    update public.requests set done = true, resolved_by = s.id, resolved_at = now()
    where id = v_id::bigint and branch_id = s.branch_id and not done;
  end if;
  return public.gebeta_sv_answer(s.branch_id, true);
end;
$$;

-- --- Paying ----------------------------------------------------------------------------------

-- /gebeta/payment/add: cash is confirmed at once; a digital payment waits to be checked. The same
-- key again is a retry, not a second payment.
create or replace function public.gebeta_payment_add(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  v_pay jsonb := case when jsonb_typeof(p -> 'payment') = 'object' then p -> 'payment' else '{}'::jsonb end;
  b public.bills;
  v_key text := public.gebeta_sv_str(v_pay -> 'key', 160);
  v_amount bigint := public.gebeta_sv_int(v_pay -> 'amount');
  v_method text := public.gebeta_sv_str(v_pay -> 'method', 20);
  v_provider text;
  v_ref text;
  pa public.payments;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  if b.status <> 'open' then
    perform public.gebeta_error('This bill is already closed.', 'access_denied');
  end if;
  if v_key is null or coalesce(v_amount, 0) <= 0 or v_amount > 100000000000 or v_method is null or v_method not in ('cash', 'digital') then
    perform public.gebeta_error('Check the payment amount and method.', 'access_denied');
  end if;
  if not public.gebeta_sv_flag(public.gebeta_sv_flags(br.id), v_method) then
    perform public.gebeta_error('This branch doesn’t take this kind of payment.', 'access_denied');
  end if;
  select * into pa from public.payments where bill_id = b.id and key = v_key;
  if pa.status in ('void', 'reversed') then
    -- Never swallow this: a cashier who sees nothing happen thinks the money was recorded
    perform public.gebeta_error('That payment was cancelled. Record the new one again.', 'access_denied');
  end if;
  if pa.id is null then
    if v_amount > public.gebeta_sv_bill_due(b.id) - public.gebeta_sv_bill_paid(b.id, array['confirmed', 'initiated']) then
      perform public.gebeta_error('That is more than is left to pay.', 'access_denied');
    end if;
    if v_method = 'digital' then
      v_provider := public.gebeta_sv_str(v_pay -> 'provider', 40);
      v_ref := public.gebeta_sv_reference(br.id, public.gebeta_sv_str(v_pay -> 'ref', 40), v_provider);
    end if;
    insert into public.payments (branch_id, bill_id, key, payer, amount, method, provider, ref, status, taken_by,
                                 confirmed_by, confirmed_at)
    values (br.id, b.id, v_key, public.gebeta_sv_str(v_pay -> 'payer', 40), v_amount, v_method, v_provider, v_ref,
            -- cash is counted at the till, so it is confirmed straight away
            case when v_method = 'cash' then 'confirmed' else 'initiated' end, s.id,
            case when v_method = 'cash' then s.id end, case when v_method = 'cash' then now() end);
    perform public.gebeta_audit('payment.add', b.number, br.id, jsonb_build_object('key', v_key, 'amount', v_amount, 'method', v_method, 'ref', v_ref));
    perform public.gebeta_sv_settle_calls(b.id);
    perform public.gebeta_sv_close_if_done(b.id);
  end if;
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/payment/confirm: the money of a digital payment has arrived
create or replace function public.gebeta_payment_confirm(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  v_key text := public.gebeta_sv_str(p -> 'key', 160);
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  update public.payments set status = 'confirmed', confirmed_by = s.id, confirmed_at = now()
  where bill_id = b.id and key = v_key and status = 'initiated';
  if found then
    perform public.gebeta_audit('payment.confirm', b.number, br.id, jsonb_build_object('key', v_key));
  end if;
  perform public.gebeta_sv_settle_calls(b.id);
  perform public.gebeta_sv_close_if_done(b.id);
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- /gebeta/payment/void: a phone payment that never arrived is voided, so the money can be taken
-- another way
create or replace function public.gebeta_payment_void(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  pa public.payments;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  select * into pa from public.payments where bill_id = b.id and key = public.gebeta_sv_str(p -> 'key', 160) for update;
  if pa.id is null or pa.status <> 'initiated' then
    perform public.gebeta_error('Only a payment that hasn’t been confirmed can be voided.', 'access_denied');
  end if;
  update public.payments set status = 'void', reason = public.gebeta_sv_str(p -> 'reason', 120) where id = pa.id;
  perform public.gebeta_audit('payment.void', b.number, br.id, jsonb_build_object('key', pa.key, 'amount', pa.amount, 'reason', public.gebeta_sv_str(p -> 'reason', 120)));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- /gebeta/payment/unvoid: a phone payment marked "didn't arrive" by mistake waits to be checked again
create or replace function public.gebeta_payment_unvoid(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  pa public.payments;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  if b.status <> 'open' then
    perform public.gebeta_error('This bill is already closed.', 'access_denied');
  end if;
  select * into pa from public.payments where bill_id = b.id and key = public.gebeta_sv_str(p -> 'key', 160) for update;
  if pa.id is null or pa.status <> 'void' then
    perform public.gebeta_error('Only a voided payment can be restored.', 'access_denied');
  end if;
  if pa.amount > public.gebeta_sv_bill_due(b.id) - public.gebeta_sv_bill_paid(b.id, array['confirmed', 'initiated']) then
    perform public.gebeta_error('The bill has been paid another way since, so this payment can’t come back.', 'access_denied');
  end if;
  if pa.method = 'digital' and exists (select 1 from public.payments where branch_id = br.id and ref = pa.ref and method = 'digital'
                                       and status in ('initiated', 'confirmed') and id <> pa.id) then
    perform public.gebeta_error('That transaction number has already been used.', 'access_denied');
  end if;
  update public.payments set status = 'initiated', reason = null where id = pa.id;
  perform public.gebeta_audit('payment.unvoid', b.number, br.id, jsonb_build_object('key', pa.key, 'amount', pa.amount));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- /gebeta/payment/reverse: a payment confirmed by mistake (the money never came). Whoever recorded
-- or confirmed it may undo it within the branch's undo window; after that, or for anyone else's,
-- a manager must. Nothing is deleted: it is marked reversed and the bill is owed again.
create or replace function public.gebeta_payment_reverse(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  pa public.payments;
  v_reason text := public.gebeta_sv_str(p -> 'reason', 120);
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  select * into pa from public.payments where bill_id = b.id and key = public.gebeta_sv_str(p -> 'key', 160) for update;
  if pa.id is null or pa.status <> 'confirmed' then
    perform public.gebeta_error('Only a confirmed payment can be undone.', 'access_denied');
  end if;
  if v_reason is null then
    perform public.gebeta_error('Say why the payment is being undone.', 'access_denied');
  end if;
  if b.status <> 'open' then
    perform public.gebeta_error('The bill is already closed. A manager cancels its receipt and refunds instead.', 'access_denied');
  end if;
  if not public.gebeta_has_role(s, array['manager'])
     and not (s.id in (pa.taken_by, pa.confirmed_by)
              and coalesce(pa.confirmed_at, pa.created_at) >= now() - make_interval(mins => public.gebeta_sv_flag_int(public.gebeta_sv_flags(br.id), 'undoMinutes'))) then
    perform public.gebeta_error('Only a manager can undo this payment now.', 'access_denied');
  end if;
  update public.payments set status = 'reversed', reversed_by = s.id, reversed_at = now(), reason = v_reason where id = pa.id;
  perform public.gebeta_audit('payment.reverse', b.number, br.id, jsonb_build_object('key', pa.key, 'amount', pa.amount, 'reason', v_reason));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- --- Giving something away (managers, with a reason) ------------------------------------------

-- /gebeta/bill/discount: a discount on a whole bill, in percent or birr. No `kind` takes it off.
create or replace function public.gebeta_bill_discount(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  v_reason text := public.gebeta_sv_str(p -> 'reason', 120);
  v_kind text := case when jsonb_typeof(p -> 'kind') = 'string' then nullif(btrim(p ->> 'kind'), '') end;
  v_value numeric := public.gebeta_sv_num(p -> 'value');
  v_before bigint;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  if b.status <> 'open' then
    perform public.gebeta_error('This bill is already closed.', 'access_denied');
  end if;
  if v_reason is null then
    perform public.gebeta_error('Say why.', 'access_denied');
  end if;
  if v_kind is null then
    update public.bills set discount = null where id = b.id;
    perform public.gebeta_sv_bill_refresh(b.id);
    insert into public.adjustments (branch_id, bill_id, kind, amount, reason, staff_id) values (br.id, b.id, 'undone', 0, v_reason, s.id);
    perform public.gebeta_audit('bill.discount_off', b.number, br.id, jsonb_build_object('reason', v_reason));
  else
    if v_kind not in ('percent', 'amount') or coalesce(v_value, 0) <= 0 or (v_kind = 'percent' and v_value > 100) or v_value > 10000000 then
      perform public.gebeta_error('Check the discount.', 'access_denied');
    end if;
    v_before := public.gebeta_sv_bill_due(b.id);
    update public.bills set discount = jsonb_build_object('kind', v_kind, 'value', v_value, 'reason', v_reason) where id = b.id;
    perform public.gebeta_sv_bill_refresh(b.id);
    perform public.gebeta_sv_not_overpaid(b.id);
    insert into public.adjustments (branch_id, bill_id, kind, amount, reason, staff_id)
    values (br.id, b.id, 'discount', v_before - public.gebeta_sv_bill_due(b.id), v_reason, s.id);
    perform public.gebeta_audit('bill.discount', b.number, br.id,
      jsonb_build_object('kind', v_kind, 'value', v_value, 'amount', v_before - public.gebeta_sv_bill_due(b.id), 'reason', v_reason));
  end if;
  perform public.gebeta_sv_settle_calls(b.id);
  perform public.gebeta_sv_close_if_done(b.id);
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- /gebeta/bill/comp: the house pays for one portion, or that is undone. The price is kept.
create or replace function public.gebeta_bill_comp(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  b public.bills;
  l public.bill_lines;
  v_reason text := public.gebeta_sv_str(p -> 'reason', 120);
  v_undo boolean := coalesce(case when jsonb_typeof(p -> 'undo') = 'boolean' then (p ->> 'undo')::boolean end, false);
  v_amt bigint[];
  v_kind text;
  v_amount bigint := 0;
begin
  b := public.gebeta_sv_bill_of(br.id, public.gebeta_sv_str(p -> 'bill', 40));
  if b.status <> 'open' then
    perform public.gebeta_error('This bill is already closed.', 'access_denied');
  end if;
  select * into l from public.bill_lines where bill_id = b.id and key = public.gebeta_sv_str(p -> 'item', 200) and kind = 'item' for update;
  if l.id is null then
    perform public.gebeta_error('That isn’t a dish on this bill.', 'access_denied');
  end if;
  if v_reason is null then
    perform public.gebeta_error('Say why.', 'access_denied');
  end if;
  if v_undo then
    if l.comp_reason is null then
      perform public.gebeta_error('This dish wasn’t comped.', 'access_denied');
    end if;
    v_amt := public.gebeta_sv_amounts(br, coalesce(l.comp_price, 0));
    update public.bill_lines set unit_price = coalesce(l.comp_price, 0), net = v_amt[1], vat = v_amt[2], total = v_amt[3],
                                 vat_rate = public.gebeta_sv_vat_rate(br), comp_price = null, comp_reason = null
    where id = l.id;
    v_kind := 'undone';
  else
    if l.comp_reason is not null then
      perform public.gebeta_error('This dish is already comped.', 'access_denied');
    end if;
    v_amount := l.total;
    update public.bill_lines set comp_price = l.unit_price, comp_reason = v_reason, unit_price = 0, net = 0, vat = 0, total = 0 where id = l.id;
    v_kind := 'comp';
  end if;
  perform public.gebeta_sv_bill_refresh(b.id);
  perform public.gebeta_sv_not_overpaid(b.id);
  insert into public.adjustments (branch_id, bill_id, bill_line_id, kind, amount, reason, staff_id) values (br.id, b.id, l.id, v_kind, v_amount, v_reason, s.id);
  perform public.gebeta_audit('bill.' || v_kind, b.number, br.id, jsonb_build_object('item', l.key, 'amount', v_amount, 'reason', v_reason));
  perform public.gebeta_sv_settle_calls(b.id);
  perform public.gebeta_sv_close_if_done(b.id);
  return public.gebeta_sv_answer(br.id, true);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- --- Tables ----------------------------------------------------------------------------------

-- /gebeta/table/clear: the guests have gone. A fully paid bill is closed (its receipt issued) and
-- the table waits to be cleaned; the visit ends.
create or replace function public.gebeta_table_clear(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'cashier', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  t public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'table', 40), true);
  b public.bills := public.gebeta_sv_open_bill(t.id, true);
begin
  if b.id is not null then
    if public.gebeta_sv_bill_paid(b.id) < public.gebeta_sv_bill_due(b.id) then
      perform public.gebeta_error('This bill isn’t fully paid yet.', 'access_denied');
    end if;
    if exists (select 1 from public.payments where bill_id = b.id and status = 'initiated') then
      perform public.gebeta_error('Confirm or void the phone payment first.', 'access_denied');
    end if;
    perform public.gebeta_sv_close_bill(b.id);
    perform public.gebeta_sv_settle_calls(b.id);
  end if;
  update public.tables set service = 'cleaning' where id = t.id and service = 'available';
  perform public.gebeta_sv_visit_end(t.id);
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- /gebeta/table/move: the guests change table: their bill, food and calls go with them to a free one
create or replace function public.gebeta_table_move(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  src public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'source', 40), true);
  dst public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'target', 40), true);
  b public.bills;
begin
  perform 1 from public.tables where id in (src.id, dst.id) order by id for update;
  if src.id = dst.id or dst.service = 'out' or public.gebeta_sv_table_busy(dst.id) then
    perform public.gebeta_error('That table just got guests. Pick another free table.', 'access_denied');
  end if;
  b := public.gebeta_sv_open_bill(src.id, true);
  if b.id is not null then
    update public.bills set table_id = dst.id where id = b.id;
  end if;
  perform public.gebeta_sv_retarget(src, dst);
  perform public.gebeta_audit('table.move', src.key || ' -> ' || dst.key, br.id, jsonb_build_object('bill', b.number));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- /gebeta/table/merge: two parties become one bill; what came from `source` is remembered so it
-- can be split again
create or replace function public.gebeta_table_merge(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  src public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'source', 40), true);
  dst public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'target', 40), true);
  a public.bills;
  b public.bills;
  v_target bigint;
  v_record jsonb;
begin
  if src.id = dst.id then
    perform public.gebeta_error('Pick two different tables.', 'access_denied');
  end if;
  perform 1 from public.tables where id in (src.id, dst.id) order by id for update;
  a := public.gebeta_sv_open_bill(src.id, true);
  b := public.gebeta_sv_open_bill(dst.id, true);
  if a.id is not null and b.id is not null and (a.discount is not null or b.discount is not null) then
    -- A bill's discount was given for that party; on the joined bill it would grow or shrink
    perform public.gebeta_error('One of these bills has a discount. A manager takes it off first, then gives it again on the joined bill.', 'access_denied');
  end if;
  v_record := jsonb_build_object(
    'fromId', src.key,
    'itemIds', coalesce((select jsonb_agg(key order by id) from public.bill_lines where bill_id = a.id and kind = 'item'), '[]'::jsonb),
    'paymentKeys', coalesce((select jsonb_agg(key order by id) from public.payments where bill_id = a.id), '[]'::jsonb),
    'ticketIds', coalesce((select jsonb_agg(number order by id) from public.tickets
                           where table_id = src.id and status in ('pending', 'accepted', 'preparing', 'ready')), '[]'::jsonb),
    'merged', coalesce(a.merged, '[]'::jsonb));
  if a.id is not null and b.id is not null then
    if exists (select 1 from public.payments x join public.payments y on y.key = x.key where x.bill_id = a.id and y.bill_id = b.id) then
      perform public.gebeta_error('These bills can’t be joined: they share a payment.', 'access_denied');
    end if;
    delete from public.bill_lines where bill_id = a.id and kind <> 'item';
    update public.bill_lines set bill_id = b.id where bill_id = a.id;
    update public.payments set bill_id = b.id where bill_id = a.id;
    update public.tickets set bill_id = b.id where bill_id = a.id;
    update public.bills set status = 'cancelled', closed_at = now(), merged_into = b.id, total = 0, tax = 0 where id = a.id;
    v_target := b.id;
  elsif a.id is not null then
    update public.bills set table_id = dst.id where id = a.id;
    v_target := a.id;
  else
    v_target := b.id;
  end if;
  if v_target is not null then
    update public.bills set merged = coalesce(b.merged, '[]'::jsonb) || jsonb_build_array(v_record) where id = v_target;
    perform public.gebeta_sv_bill_refresh(v_target);
    perform public.gebeta_sv_not_overpaid(v_target);
  end if;
  perform public.gebeta_sv_retarget(src, dst);
  perform public.gebeta_audit('table.merge', src.key || ' -> ' || dst.key, br.id,
    jsonb_build_object('from', a.number, 'into', (select number from public.bills where id = v_target)));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;

-- /gebeta/table/split: undoes a merge. The guests from `source` go back with their own dishes,
-- payments and orders.
create or replace function public.gebeta_table_split(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_sv_staff_need(array['waiter', 'manager']);
  br public.branches := public.gebeta_sv_branch_of(s);
  dst public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'target', 40), true);
  src public.tables := public.gebeta_sv_table_of(br.id, public.gebeta_sv_str(p -> 'source', 40), true);
  b public.bills;
  back public.bills;
  v_record jsonb;
begin
  perform 1 from public.tables where id in (src.id, dst.id) order by id for update;
  b := public.gebeta_sv_open_bill(dst.id, true);
  if b.id is not null and jsonb_typeof(b.merged) = 'array' then
    select m into v_record from jsonb_array_elements(b.merged) m where m ->> 'fromId' = src.key limit 1;
  end if;
  if v_record is null then
    perform public.gebeta_error('These tables aren’t joined.', 'access_denied');
  end if;
  if (public.gebeta_sv_open_bill(src.id)).id is not null or src.service = 'out' then
    perform public.gebeta_error('That table has guests again. Move them first, then split.', 'access_denied');
  end if;
  if exists (select 1 from public.bill_lines where bill_id = b.id and kind = 'item' and to_jsonb(key) <@ (v_record -> 'itemIds'))
     or exists (select 1 from public.payments where bill_id = b.id and to_jsonb(key) <@ (v_record -> 'paymentKeys')) then
    back := public.gebeta_sv_new_bill(br.id, src, 'dinein');
    update public.bill_lines set bill_id = back.id where bill_id = b.id and kind = 'item' and to_jsonb(key) <@ (v_record -> 'itemIds');
    update public.payments set bill_id = back.id where bill_id = b.id and to_jsonb(key) <@ (v_record -> 'paymentKeys');
    update public.tickets set bill_id = back.id where id in (select ticket_id from public.bill_lines where bill_id = back.id);
    update public.bills set merged = nullif(v_record -> 'merged', '[]'::jsonb) where id = back.id;
    perform public.gebeta_sv_bill_refresh(back.id);
  end if;
  update public.bills set merged = nullif((select coalesce(jsonb_agg(m), '[]'::jsonb) from jsonb_array_elements(b.merged) m where m ->> 'fromId' <> src.key), '[]'::jsonb)
  where id = b.id;
  perform public.gebeta_sv_bill_refresh(b.id);
  update public.tickets set table_id = src.id where table_id = dst.id and to_jsonb(number) <@ coalesce(v_record -> 'ticketIds', '[]'::jsonb);
  update public.tables set service = 'available' where id = src.id;
  perform public.gebeta_audit('table.split', dst.key || ' -> ' || src.key, br.id, jsonb_build_object('bill', b.number, 'back', back.number));
  return public.gebeta_sv_answer(br.id, true);
end;
$$;


-- ============================================================================================
-- Grants: helpers are internal (nobody can call them through the API); the routes are callable by
-- the API roles and check who is calling themselves
-- ============================================================================================
revoke all on function public.gebeta_bill_refresh_open(p_branch bigint) from public, anon, authenticated;
revoke all on function public.gebeta_branch_public(b public.branches) from public, anon, authenticated;
revoke all on function public.gebeta_catalogue_json(p_branch bigint) from public, anon, authenticated;
revoke all on function public.gebeta_floor_json(p_branch bigint, p_viewer bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_amounts(p_branch public.branches, p_price bigint, p_added boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_answer(p_branch bigint, p_staff boolean, p_table bigint, p_tickets bigint[]) from public, anon, authenticated;
revoke all on function public.gebeta_sv_bad_input() from public, anon, authenticated;
revoke all on function public.gebeta_sv_bill_due(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_bill_json(b public.bills, p_guest boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_bill_of(p_branch bigint, p_ref text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_bill_paid(p_bill bigint, p_status text[]) from public, anon, authenticated;
revoke all on function public.gebeta_sv_bill_receipt(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_bill_refresh(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_branch_of(s public.staff) from public, anon, authenticated;
revoke all on function public.gebeta_sv_close_bill(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_close_if_done(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_drop_ticket(p_ticket bigint, p_staff bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_flag(p_flags jsonb, p_name text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_flag_int(p_flags jsonb, p_name text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_flags(p_branch bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_g(n numeric) from public, anon, authenticated;
revoke all on function public.gebeta_sv_guest_table(p_branch bigint, p_key text, p_visit text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_guest_tickets(p_branch bigint, p_tickets jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_int(v jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_label(v jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_lock_branch(p_branch bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_move_stock(p_branch bigint, p_needs jsonb, p_reference text, p_ticket bigint, p_staff bigint, p_back boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_names_ok(v jsonb, n integer, lim integer) from public, anon, authenticated;
revoke all on function public.gebeta_sv_new_bill(p_branch bigint, p_table public.tables, p_kind text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_not_overpaid(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_num(v jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_open_bill(p_table bigint, p_lock boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_order_needs(p_branch bigint, p_lines jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_payment_json(pa public.payments, p_guest boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_place(br public.branches, p_kind text, p_table public.tables, p_lines jsonb, p_note text, p_customer jsonb, p_guest boolean, p_key text, p_staff bigint, p_profile bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_reference(p_branch bigint, p_ref text, p_provider text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_request_json(r public.requests) from public, anon, authenticated;
revoke all on function public.gebeta_sv_retarget(src public.tables, dst public.tables) from public, anon, authenticated;
revoke all on function public.gebeta_sv_same(a text, b text) from public, anon, authenticated;
revoke all on function public.gebeta_sv_service_json(p_branch bigint, p_staff boolean, p_table bigint, p_tickets bigint[]) from public, anon, authenticated;
revoke all on function public.gebeta_sv_settle_calls(p_bill bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_shortages(p_branch bigint, p_needs jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_staff_need(p_roles text[]) from public, anon, authenticated;
revoke all on function public.gebeta_sv_stamp(v jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_sv_str(v jsonb, lim integer) from public, anon, authenticated;
revoke all on function public.gebeta_sv_table_busy(p_table bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_table_of(p_branch bigint, p_key text, p_staff boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_tax_json(p_branch bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_ticket_json(t public.tickets, p_guest boolean) from public, anon, authenticated;
revoke all on function public.gebeta_sv_vat_rate(p_branch public.branches) from public, anon, authenticated;
revoke all on function public.gebeta_sv_visit_end(p_table bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_visit_ensure(p_table public.tables) from public, anon, authenticated;
revoke all on function public.gebeta_sv_visit_of(p_table bigint) from public, anon, authenticated;
revoke all on function public.gebeta_sv_visit_ok(p_table bigint, p_visit text) from public, anon, authenticated;

revoke all on function public.gebeta_bill_comp(jsonb) from public;
revoke all on function public.gebeta_bill_discount(jsonb) from public;
revoke all on function public.gebeta_branches(jsonb) from public;
revoke all on function public.gebeta_floor(jsonb) from public;
revoke all on function public.gebeta_guest_call(jsonb) from public;
revoke all on function public.gebeta_guest_pay(jsonb) from public;
revoke all on function public.gebeta_guest_pay_cancel(jsonb) from public;
revoke all on function public.gebeta_order_place(jsonb) from public;
revoke all on function public.gebeta_order_send(jsonb) from public;
revoke all on function public.gebeta_payment_add(jsonb) from public;
revoke all on function public.gebeta_payment_confirm(jsonb) from public;
revoke all on function public.gebeta_payment_reverse(jsonb) from public;
revoke all on function public.gebeta_payment_unvoid(jsonb) from public;
revoke all on function public.gebeta_payment_void(jsonb) from public;
revoke all on function public.gebeta_poll(jsonb) from public;
revoke all on function public.gebeta_request_resolve(jsonb) from public;
revoke all on function public.gebeta_service(jsonb) from public;
revoke all on function public.gebeta_table_clear(jsonb) from public;
revoke all on function public.gebeta_table_join(jsonb) from public;
revoke all on function public.gebeta_table_merge(jsonb) from public;
revoke all on function public.gebeta_table_move(jsonb) from public;
revoke all on function public.gebeta_table_split(jsonb) from public;
revoke all on function public.gebeta_ticket_cancel(jsonb) from public;
revoke all on function public.gebeta_ticket_move(jsonb) from public;
grant execute on function public.gebeta_bill_comp(jsonb) to anon, authenticated;
grant execute on function public.gebeta_bill_discount(jsonb) to anon, authenticated;
grant execute on function public.gebeta_branches(jsonb) to anon, authenticated;
grant execute on function public.gebeta_floor(jsonb) to anon, authenticated;
grant execute on function public.gebeta_guest_call(jsonb) to anon, authenticated;
grant execute on function public.gebeta_guest_pay(jsonb) to anon, authenticated;
grant execute on function public.gebeta_guest_pay_cancel(jsonb) to anon, authenticated;
grant execute on function public.gebeta_order_place(jsonb) to anon, authenticated;
grant execute on function public.gebeta_order_send(jsonb) to anon, authenticated;
grant execute on function public.gebeta_payment_add(jsonb) to anon, authenticated;
grant execute on function public.gebeta_payment_confirm(jsonb) to anon, authenticated;
grant execute on function public.gebeta_payment_reverse(jsonb) to anon, authenticated;
grant execute on function public.gebeta_payment_unvoid(jsonb) to anon, authenticated;
grant execute on function public.gebeta_payment_void(jsonb) to anon, authenticated;
grant execute on function public.gebeta_poll(jsonb) to anon, authenticated;
grant execute on function public.gebeta_request_resolve(jsonb) to anon, authenticated;
grant execute on function public.gebeta_service(jsonb) to anon, authenticated;
grant execute on function public.gebeta_table_clear(jsonb) to anon, authenticated;
grant execute on function public.gebeta_table_join(jsonb) to anon, authenticated;
grant execute on function public.gebeta_table_merge(jsonb) to anon, authenticated;
grant execute on function public.gebeta_table_move(jsonb) to anon, authenticated;
grant execute on function public.gebeta_table_split(jsonb) to anon, authenticated;
grant execute on function public.gebeta_ticket_cancel(jsonb) to anon, authenticated;
grant execute on function public.gebeta_ticket_move(jsonb) to anon, authenticated;
