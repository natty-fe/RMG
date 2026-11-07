-- RMG on Supabase, part 4 (Money and platform): shifts, fiscal receipts (simulator only), tax
-- settings, the manager's report, issue reports, customer accounts (the SQL side), the platform
-- console and adverts. See docs/SUPABASE_BUILD.md and docs/SUPABASE_MIGRATION.md.
--
-- The Odoo module (controllers/shift.py, fiscal.py, reports.py, platform.py, customer_account.py and
-- their models) is the reference for behaviour and for the JSON each route answers.
--
-- Fixed here, compared with Odoo:
-- * Receipt numbers (FS-00000001) and the signing chain are per branch, not shared.
-- * The fiscal ledger is tamper-evident: a receipt's number, counter, data and digests can never
--   change, and documents can't be deleted (trigger). Only the registration fields move.
-- * Tax settings (seller TIN, name, city) are the branch's own: saving them changes no other branch.
-- * The manager's report is the caller's branch only; the "branches" list shows only branches the
--   caller manages themself (Odoo listed every restaurant's sales to any manager).
-- * Shift open/close, tax changes, receipt cancellations and every platform action are audited.
--
-- Internal helpers are named gebeta_mp_* (money and platform) so they can't clash with other
-- parts' helpers, and nobody can call them through the API. Routes are
-- public.gebeta_<route>(p jsonb) returns jsonb, security definer, for anon and authenticated.
--
-- Time limits: every route says `set statement_timeout` (5s, 15s for the report and heavy console
-- routes), but Postgres only applies a function's own setting to statements that start inside it,
-- not to the API call already running. What really stops a long call is the role's limit
-- (Supabase: anon 3s, authenticated 8s). If the 30-day report needs more than 8s, raise it with
-- `alter role authenticated set statement_timeout = '15s'`.
--
-- Hooks for other parts:
-- * gebeta_issue_receipt(bill_id bigint) returns jsonb: the receipt for a paid bill (made once;
--   calling again answers the same receipt). A trigger also calls it when a bill turns 'paid'.
-- * gebeta_current_shift(branch bigint) returns bigint: the branch's open shift, opened (with no
--   float yet) if there is none. A trigger fills bills.shift_id and payments.shift_id with it.

-- ============================================================================================
-- Tables and columns this part adds
-- ============================================================================================

-- A shift opened by itself with the first bill has no float yet: the cashier may still open it with
-- the cash in the drawer (Odoo's "opening control" state).
alter table public.shifts add column if not exists opening_set boolean not null default false;

-- Signing key for receipts when Supabase Vault has none (tests, a fresh project). Set the Vault
-- secret 'gebeta_fiscal_key' before the first real receipt and never change it.
create table if not exists public.gebeta_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);
alter table public.gebeta_secrets enable row level security;
revoke all on public.gebeta_secrets from anon, authenticated, public;

-- ============================================================================================
-- Small input helpers (internal)
-- ============================================================================================

-- Trimmed text, cut to a length; null when empty (Odoo's _text)
create or replace function public.gebeta_mp_text(p_value text, p_limit integer default 200) returns text
language sql immutable set search_path = public, pg_temp as $$
  select nullif(left(btrim(coalesce(p_value, ''), E' \t\r\n'), greatest(p_limit, 0)), '');
$$;

-- A JSON number (or a numeric string), else null. Never raises on junk input.
create or replace function public.gebeta_mp_num(v jsonb) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when v is null then null
    when jsonb_typeof(v) = 'number' and abs((v #>> '{}')::numeric) < 1e12 then (v #>> '{}')::numeric
    when jsonb_typeof(v) = 'string' and btrim(v #>> '{}') ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then btrim(v #>> '{}')::numeric
    else null end;
$$;

-- A whole positive id (number or digit string), else null
create or replace function public.gebeta_mp_id(v jsonb) returns bigint
language sql immutable set search_path = public, pg_temp as $$
  select case
    when v is null then null
    when jsonb_typeof(v) in ('number', 'string') and btrim(v #>> '{}') ~ '^[0-9]{1,15}$' then btrim(v #>> '{}')::bigint
    else null end;
$$;

-- Python's bool() of a JSON value, with a default when it is missing
create or replace function public.gebeta_mp_bool(v jsonb, p_default boolean) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case
    when v is null or jsonb_typeof(v) = 'null' then p_default
    when jsonb_typeof(v) = 'boolean' then (v #>> '{}')::boolean
    when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric <> 0
    when jsonb_typeof(v) = 'string' then (v #>> '{}') <> ''
    when jsonb_typeof(v) = 'array' then jsonb_array_length(v) > 0
    else v <> '{}'::jsonb end;
$$;

-- A two-language label from the app, trimmed; missing Amharic falls back to English (platform pair())
create or replace function public.gebeta_mp_pair(v jsonb, p_limit integer default 120) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(v) = 'object' then
    jsonb_build_object(
      'en', coalesce(public.gebeta_mp_text(case when jsonb_typeof(v -> 'en') in ('string', 'number') then v ->> 'en' end, p_limit), ''),
      'am', coalesce(public.gebeta_mp_text(case when jsonb_typeof(v -> 'am') in ('string', 'number') then v ->> 'am' end, p_limit),
                     public.gebeta_mp_text(case when jsonb_typeof(v -> 'en') in ('string', 'number') then v ->> 'en' end, p_limit), ''))
  else '{"en": "", "am": ""}'::jsonb end;
$$;

-- Digits only, at most 20 (Odoo's gebeta_clean)
create or replace function public.gebeta_mp_digits(p_value text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select left(regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g'), 20);
$$;

-- A picture the app sent: a PNG/JPEG/WebP data URL under ~2 MB, or an https / Storage address.
-- Kept as given (until pictures move to Supabase Storage) and shown as given.
create or replace function public.gebeta_mp_image(p_value text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if length(p_value) <= 2000 and p_value ~ '^https://[^\s"<>]+$' then
    return p_value;
  end if;
  if length(p_value) > 3 * 1024 * 1024 or p_value !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$' then
    perform public.gebeta_error('Use a PNG, JPEG or WebP picture under 2 MB.', 'access_denied');
  end if;
  return p_value;
end;
$$;

-- Counts one try and answers false when over the limit, without raising (so the count is kept,
-- and a route can answer a refusal of its own).
create or replace function public.gebeta_mp_hit_ok(p_key text, p_limit integer, p_seconds integer) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_bucket bigint := (floor(extract(epoch from now()) / p_seconds) * p_seconds)::bigint;
  v_hits integer;
begin
  insert into public.rate_limits as r (key, bucket, hits) values (left(p_key, 200), v_bucket, 1)
  on conflict (key, bucket) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$$;

-- ============================================================================================
-- Shifts
-- ============================================================================================

-- The branch's open shift; opens one (no float yet) when there is none. One at a time per branch.
create or replace function public.gebeta_current_shift(p_branch bigint) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id bigint;
  s public.staff;
begin
  perform pg_advisory_xact_lock(hashtext('gebeta-shift'), p_branch::integer);
  select id into v_id from public.shifts where branch_id = p_branch and state = 'open';
  if v_id is null then
    if auth.uid() is not null then
      select * into s from public.staff where user_id = auth.uid() and branch_id = p_branch and active;
    end if;
    insert into public.shifts (branch_id, number, state, opening_cash, opened_by, opening_set)
    values (p_branch, public.gebeta_next_number(p_branch, 'S'), 'open', 0, s.id, false)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- A new bill belongs to the open shift (as an Odoo order belongs to its POS session)
create or replace function public.gebeta_mp_bill_shift() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.shift_id is null then
    new.shift_id := public.gebeta_current_shift(new.branch_id);
  end if;
  return new;
end;
$$;
drop trigger if exists bills_shift on public.bills;
create trigger bills_shift before insert on public.bills
  for each row execute function public.gebeta_mp_bill_shift();

create or replace function public.gebeta_mp_payment_shift() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.shift_id is null then
    select shift_id into new.shift_id from public.bills where id = new.bill_id;
  end if;
  return new;
end;
$$;
drop trigger if exists payments_shift on public.payments;
create trigger payments_shift before insert on public.payments
  for each row execute function public.gebeta_mp_payment_shift();

-- The shift in the app's shape (Odoo's _summary). Money in birr.
create or replace function public.gebeta_mp_shift_summary(s public.shifts) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with bl as (select * from public.bills where shift_id = s.id),
  taken as (
    select coalesce(sum(p.amount) filter (where p.method = 'cash'), 0)::bigint as cash,
           coalesce(sum(p.amount) filter (where p.method = 'digital'), 0)::bigint as digital
    from public.payments p join bl on bl.id = p.bill_id
    where bl.status <> 'cancelled' and p.status = 'confirmed')
  select jsonb_build_object(
    'id', s.number,
    'state', s.state,
    'openedAt', public.gebeta_ms(s.opened_at),
    'closedAt', public.gebeta_ms(s.closed_at),
    'openingCash', public.gebeta_birr(s.opening_cash),
    'cashTaken', public.gebeta_birr(taken.cash),
    'digitalTaken', public.gebeta_birr(taken.digital),
    'expectedCash', public.gebeta_birr(case when s.state = 'closed' and s.expected_cash is not null then s.expected_cash else s.opening_cash + taken.cash end),
    'countedCash', case when s.state = 'closed' then public.gebeta_birr(s.counted_cash) end,
    'difference', case when s.state = 'closed' then public.gebeta_birr(s.difference) end,
    'bills', (select count(*) from bl where bl.status = 'paid'),
    'sales', public.gebeta_birr((select coalesce(sum(bl.total), 0) from bl where bl.status = 'paid')::bigint),
    'tax', public.gebeta_birr((select coalesce(sum(bl.tax), 0) from bl where bl.status = 'paid')::bigint),
    'openBills', coalesce((select jsonb_agg(bl.number order by bl.id) from bl
                           where bl.status = 'open' and exists (select 1 from public.bill_lines l where l.bill_id = bl.id)), '[]'::jsonb),
    'waitingPayments', (select count(*) from public.payments p join bl on bl.id = p.bill_id where p.status = 'initiated'),
    'unregisteredReceipts', (select count(*) from public.fiscal_documents d join bl on bl.id = d.bill_id
                             where d.state in ('local', 'pending', 'failed')),
    'accountingEntry', null)
  from taken;
$$;

-- The till: cashiers and managers (owners are managers)
create or replace function public.gebeta_mp_till() returns public.staff
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['cashier', 'manager']);
  return s;
end;
$$;

-- /gebeta/shift: {current, last}
create or replace function public.gebeta_shift(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  cur public.shifts;
  last public.shifts;
begin
  select * into cur from public.shifts where branch_id = s.branch_id and state = 'open';
  select * into last from public.shifts where branch_id = s.branch_id and state = 'closed' order by closed_at desc limit 1;
  return jsonb_build_object(
    'current', case when cur.id is not null then public.gebeta_mp_shift_summary(cur) end,
    'last', case when last.id is not null then public.gebeta_mp_shift_summary(last) end);
end;
$$;

-- /gebeta/shift/open {openingCash (birr)}: opens the till with the float in the drawer
create or replace function public.gebeta_shift_open(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_amount numeric := coalesce(public.gebeta_mp_num(p -> 'openingCash'), 0);
  cur public.shifts;
begin
  if p ? 'openingCash' and jsonb_typeof(p -> 'openingCash') not in ('null') and public.gebeta_mp_num(p -> 'openingCash') is null then
    perform public.gebeta_error('Enter the opening cash as a number.', 'access_denied');
  end if;
  if v_amount < 0 then
    perform public.gebeta_error('The opening cash can’t be negative.', 'access_denied');
  end if;
  if v_amount > 10000000 then
    perform public.gebeta_error('That opening cash is too large.', 'access_denied');
  end if;
  perform pg_advisory_xact_lock(hashtext('gebeta-shift'), s.branch_id::integer);
  select * into cur from public.shifts where branch_id = s.branch_id and state = 'open' for update;
  if cur.id is not null and cur.opening_set then
    perform public.gebeta_error('The shift is already open.', 'access_denied');
  end if;
  if cur.id is null then
    insert into public.shifts (branch_id, number, state, opening_cash, opened_by, opening_set)
    values (s.branch_id, public.gebeta_next_number(s.branch_id, 'S'), 'open', public.gebeta_santim(v_amount), s.id, true)
    returning * into cur;
  else
    update public.shifts set opening_cash = public.gebeta_santim(v_amount), opening_set = true, opened_by = coalesce(opened_by, s.id)
    where id = cur.id returning * into cur;
  end if;
  perform public.gebeta_audit('shift opened', cur.number, s.branch_id, jsonb_build_object('openingCash', public.gebeta_birr(cur.opening_cash)));
  return public.gebeta_shift('{}');
end;
$$;

-- /gebeta/shift/close {countedCash (birr)}: the Z report
create or replace function public.gebeta_shift_close(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_counted numeric := public.gebeta_mp_num(p -> 'countedCash');
  cur public.shifts;
  v_summary jsonb;
  v_expected bigint;
begin
  perform pg_advisory_xact_lock(hashtext('gebeta-shift'), s.branch_id::integer);
  select * into cur from public.shifts where branch_id = s.branch_id and state = 'open' for update;
  if cur.id is null then
    perform public.gebeta_error('There is no open shift.', 'access_denied');
  end if;
  if v_counted is null then
    perform public.gebeta_error('Enter the cash you counted.', 'access_denied');
  end if;
  if v_counted < 0 then
    perform public.gebeta_error('The counted cash can’t be negative.', 'access_denied');
  end if;
  if v_counted > 10000000 then
    perform public.gebeta_error('That counted cash is too large.', 'access_denied');
  end if;
  -- No new bill can join the shift while it closes
  perform 1 from public.bills where shift_id = cur.id for update;
  v_summary := public.gebeta_mp_shift_summary(cur);
  if jsonb_array_length(v_summary -> 'openBills') > 0 then
    perform public.gebeta_error('Settle or clear these bills first: ' ||
      (select string_agg(x, ', ') from jsonb_array_elements_text(v_summary -> 'openBills') x), 'access_denied');
  end if;
  if (v_summary ->> 'waitingPayments')::int > 0 then
    perform public.gebeta_error('Confirm or void the phone payments that are still waiting.', 'access_denied');
  end if;
  -- Bills that were opened but never had anything on them don't count
  update public.bills b set status = 'cancelled', closed_at = now()
  where b.shift_id = cur.id and b.status = 'open' and not exists (select 1 from public.bill_lines l where l.bill_id = b.id);
  v_expected := public.gebeta_santim((v_summary ->> 'expectedCash')::numeric);
  update public.shifts set state = 'closed', counted_cash = public.gebeta_santim(v_counted), expected_cash = v_expected,
    difference = public.gebeta_santim(v_counted) - v_expected, closed_by = s.id, closed_at = now()
  where id = cur.id returning * into cur;
  perform public.gebeta_audit('shift closed', cur.number, s.branch_id, jsonb_build_object(
    'expected', public.gebeta_birr(cur.expected_cash), 'counted', public.gebeta_birr(cur.counted_cash), 'difference', public.gebeta_birr(cur.difference)));
  return jsonb_build_object('closed', public.gebeta_mp_shift_summary(cur));
end;
$$;

-- /gebeta/shift/history {limit}
create or replace function public.gebeta_shift_history(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_till();
  v_limit integer := least(greatest(coalesce(public.gebeta_mp_id(p -> 'limit'), 10), 1), 50);
begin
  return jsonb_build_object('shifts', coalesce((
    select jsonb_agg(public.gebeta_mp_shift_summary(x) order by x.closed_at desc)
    from (select * from public.shifts where branch_id = s.branch_id and state = 'closed' order by closed_at desc limit v_limit) x), '[]'::jsonb));
end;
$$;

-- ============================================================================================
-- Tax settings
-- ============================================================================================

create or replace function public.gebeta_mp_tax(b public.branches) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'vatRegistered', b.vat_registered,
    'pricesIncludeVat', b.prices_include_vat,
    'serviceCharge', b.service_charge,
    'vatRate', case when b.vat_registered then b.tax_rate else 0 end,
    'taxRate', b.tax_rate,
    'provider', b.fiscal_provider,
    'seller', jsonb_build_object(
      'name', coalesce(nullif(b.seller_name, ''), b.name ->> 'en'),
      'tin', coalesce(b.seller_tin, ''),
      'city', coalesce(b.seller_city, ''),
      'region', coalesce(b.seller_region, ''),
      'branch', b.name ->> 'en'));
$$;

-- /gebeta/tax: any staff member (the app shows VAT on bills)
create or replace function public.gebeta_tax(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  b public.branches;
begin
  select * into b from public.branches where id = s.branch_id;
  return public.gebeta_mp_tax(b);
end;
$$;

-- /gebeta/tax/save {settings}: managers. Changes this branch only.
create or replace function public.gebeta_tax_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v jsonb := case when jsonb_typeof(p -> 'settings') = 'object' then p -> 'settings' else '{}'::jsonb end;
  seller jsonb := case when jsonb_typeof(v -> 'seller') = 'object' then v -> 'seller' else '{}'::jsonb end;
  v_tin text := coalesce(public.gebeta_mp_text(seller ->> 'tin', 40), '');
  v_rate numeric := coalesce(public.gebeta_mp_num(v -> 'taxRate'), 0);
  v_charge numeric := coalesce(public.gebeta_mp_num(v -> 'serviceCharge'), 0);
  v_provider text := coalesce(public.gebeta_mp_text(v ->> 'provider', 20), 'none');
  b public.branches;
begin
  perform public.gebeta_need(s, array['manager']);
  if v_tin <> '' and v_tin !~ '^[0-9]{10}$' then
    perform public.gebeta_error('A TIN is 10 digits.', 'access_denied');
  end if;
  if (v ? 'taxRate' and jsonb_typeof(v -> 'taxRate') <> 'null' and public.gebeta_mp_num(v -> 'taxRate') is null) or not v_rate between 0 and 50 then
    perform public.gebeta_error('A tax rate is between 0 and 50%.', 'access_denied');
  end if;
  if (v ? 'serviceCharge' and jsonb_typeof(v -> 'serviceCharge') <> 'null' and public.gebeta_mp_num(v -> 'serviceCharge') is null) or not v_charge between 0 and 25 then
    perform public.gebeta_error('A service charge is between 0 and 25%.', 'access_denied');
  end if;
  if v_provider not in ('none', 'simulator', 'mor') then
    perform public.gebeta_error('Unknown way of registering receipts.', 'access_denied');
  end if;
  if v_provider = 'mor' then
    perform public.gebeta_error('The Ministry of Revenues connection is not available yet: the official API has not been published.', 'access_denied');
  end if;
  if v_provider <> 'none' and v_tin = '' then
    perform public.gebeta_error('Enter the restaurant’s TIN before registering receipts.', 'access_denied');
  end if;
  update public.branches set
    vat_registered = public.gebeta_mp_bool(v -> 'vatRegistered', false),
    tax_rate = case when v_rate = 0 then tax_rate else round(v_rate, 2) end,
    prices_include_vat = public.gebeta_mp_bool(v -> 'pricesIncludeVat', true),
    service_charge = round(v_charge, 2),
    fiscal_provider = v_provider,
    seller_tin = nullif(v_tin, ''),
    seller_name = coalesce(public.gebeta_mp_text(seller ->> 'name', 80), seller_name),
    seller_city = coalesce(public.gebeta_mp_text(seller ->> 'city', 60), seller_city),
    seller_region = coalesce(public.gebeta_mp_text(seller ->> 'region', 60), seller_region)
  where id = s.branch_id
  returning * into b;
  perform public.gebeta_audit('tax settings saved', b.key, b.id, public.gebeta_mp_tax(b));
  -- Open bills follow the new VAT and service charge straight away (part 2's helper)
  if to_regprocedure('public.gebeta_bill_refresh_open(bigint)') is not null then
    perform public.gebeta_bill_refresh_open(b.id);
  end if;
  -- Open bills pick up a new service charge through part 2's bill totals (see the report).
  return public.gebeta_mp_tax(b);
end;
$$;

-- ============================================================================================
-- Fiscal receipts: per-branch counter and signing chain, simulator registration
-- ============================================================================================

-- The receipt signing key: Supabase Vault secret 'gebeta_fiscal_key' when there is one, else a key
-- made once and kept in gebeta_secrets (fine for tests and the demo, not for real receipts).
create or replace function public.gebeta_mp_fiscal_key() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key text;
begin
  if to_regclass('vault.decrypted_secrets') is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_key using 'gebeta_fiscal_key';
  end if;
  if v_key is null then
    select value into v_key from public.gebeta_secrets where name = 'gebeta_fiscal_key';
  end if;
  if v_key is null then
    raise warning 'The Vault secret gebeta_fiscal_key is not set: receipts are signed with a key kept in the database.';
    insert into public.gebeta_secrets (name, value) values ('gebeta_fiscal_key', encode(extensions.gen_random_bytes(32), 'hex'))
    on conflict (name) do nothing;
    select value into v_key from public.gebeta_secrets where name = 'gebeta_fiscal_key';
  end if;
  return v_key;
end;
$$;

-- HMAC-SHA256 of the previous digest + the document's data (jsonb text is canonical: same data,
-- same text)
create or replace function public.gebeta_mp_sign(p_data jsonb, p_prev text) returns text
language sql security definer set search_path = public, pg_temp as $$
  select encode(extensions.hmac(convert_to(coalesce(p_prev, '') || p_data::text, 'UTF8'),
                                convert_to(public.gebeta_mp_fiscal_key(), 'UTF8'), 'sha256'), 'hex');
$$;

-- The ledger is tamper-evident: what was issued can't change, and nothing can be removed. Only the
-- registration (state, IRN, QR, attempts, error) and, once, the cancellation reason may move.
create or replace function public.gebeta_mp_fiscal_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op <> 'UPDATE' then
    raise exception 'Fiscal documents can''t be removed.' using errcode = 'P0001', hint = 'access_denied';
  end if;
  if (new.branch_id, new.number, new.bill_id, new.kind, new.original_id, new.counter, new.issued_at, new.data,
      new.digest, new.prev_digest, new.signed, new.created_by, new.created_at)
     is distinct from
     (old.branch_id, old.number, old.bill_id, old.kind, old.original_id, old.counter, old.issued_at, old.data,
      old.digest, old.prev_digest, old.signed, old.created_by, old.created_at) then
    raise exception 'An issued fiscal document can''t be changed.' using errcode = 'P0001', hint = 'access_denied';
  end if;
  if old.cancel_reason is not null and new.cancel_reason is distinct from old.cancel_reason then
    raise exception 'A cancellation can''t be changed.' using errcode = 'P0001', hint = 'access_denied';
  end if;
  if old.state = 'cancelled' and new.state <> 'cancelled' then
    raise exception 'A cancelled receipt stays cancelled.' using errcode = 'P0001', hint = 'access_denied';
  end if;
  return new;
end;
$$;
drop trigger if exists fiscal_documents_guard on public.fiscal_documents;
create trigger fiscal_documents_guard before update or delete on public.fiscal_documents
  for each row execute function public.gebeta_mp_fiscal_guard();
drop trigger if exists fiscal_documents_no_truncate on public.fiscal_documents;
create trigger fiscal_documents_no_truncate before truncate on public.fiscal_documents
  for each statement execute function public.gebeta_append_only();

-- A document in the app's shape (Odoo's gebeta_doc)
create or replace function public.gebeta_mp_doc(d public.fiscal_documents) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'number', d.number,
    'kind', d.kind,
    'state', d.state,
    'irn', d.irn,
    'qr', d.qr,
    'issuedAt', public.gebeta_ms(d.issued_at),
    'data', d.data,
    'overdue', d.state in ('pending', 'failed', 'local') and now() - d.issued_at > interval '72 hours',
    'error', nullif(d.last_error, ''),
    'cancels', (select o.number from public.fiscal_documents o where o.id = d.original_id),
    'cancelledBy', (select c.number from public.fiscal_documents c where c.original_id = d.id order by c.id limit 1));
$$;

-- Sends a document to the branch's provider. Simulator only: TEST numbers, never the Ministry.
create or replace function public.gebeta_mp_register(p_doc bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.fiscal_documents;
  v_provider text;
  v_irn text;
begin
  select * into d from public.fiscal_documents where id = p_doc for update;
  if d.id is null or d.state not in ('pending', 'failed') then
    return;
  end if;
  select fiscal_provider into v_provider from public.branches where id = d.branch_id;
  if v_provider = 'simulator' then
    v_irn := 'TEST-' || d.branch_id || '-' || lpad(d.counter::text, 8, '0') || '-' || upper(encode(extensions.gen_random_bytes(4), 'hex'));
    update public.fiscal_documents set state = 'test', irn = v_irn, last_error = null, attempts = attempts + 1,
      qr = 'TEST|' || translate(encode(convert_to(jsonb_build_object(
             'irn', v_irn, 'no', d.number, 'total', d.data -> 'totals' -> 'total', 'date', d.data -> 'date',
             'tin', d.data -> 'seller' -> 'tin')::text, 'UTF8'), 'base64'), E'+/\n', '-_')
    where id = d.id;
  elsif v_provider = 'mor' then
    update public.fiscal_documents set state = 'failed', attempts = attempts + 1,
      last_error = 'The Ministry of Revenues connection is not available yet: the official API has not been published.'
    where id = d.id;
  else
    update public.fiscal_documents set state = 'local' where id = d.id;
  end if;
end;
$$;

-- Makes a numbered, signed document. The FS counter row stays locked until the transaction ends,
-- so numbers and the chain are taken one at a time per branch and a rollback leaves no gap.
create or replace function public.gebeta_mp_make_doc(p_branch bigint, p_kind text, p_data jsonb, p_bill bigint,
                                                     p_original bigint, p_staff bigint) returns public.fiscal_documents
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_counter bigint := public.gebeta_next_counter(p_branch, 'FS');
  v_number text := 'FS-' || case when length(v_counter::text) >= 8 then v_counter::text else lpad(v_counter::text, 8, '0') end;
  v_data jsonb := p_data || jsonb_build_object('documentNumber', v_number, 'counter', v_counter);
  v_prev text;
  v_provider text;
  d public.fiscal_documents;
begin
  select f.digest into v_prev from public.fiscal_documents f where f.branch_id = p_branch and f.signed order by f.counter desc limit 1;
  v_prev := coalesce(v_prev, '');
  select fiscal_provider into v_provider from public.branches where id = p_branch;
  insert into public.fiscal_documents (branch_id, number, bill_id, kind, original_id, counter, data, digest, prev_digest, signed, state, created_by)
  values (p_branch, v_number, p_bill, p_kind, p_original, v_counter, v_data, public.gebeta_mp_sign(v_data, v_prev), v_prev, true,
          case when v_provider = 'none' then 'local' else 'pending' end, p_staff)
  returning * into d;
  perform public.gebeta_mp_register(d.id);
  select * into d from public.fiscal_documents where id = d.id;
  return d;
end;
$$;

-- The receipt for a paid bill: made once (a second call answers the same receipt), then
-- registered with the branch's provider. For part 2's payment code; also run by a trigger when a
-- bill turns 'paid'.
create or replace function public.gebeta_issue_receipt(bill_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_bill_id bigint := $1;
  bl public.bills;
  b public.branches;
  d public.fiscal_documents;
  v_items jsonb;
  v_modes text;
  v_staff bigint;
begin
  select * into bl from public.bills x where x.id = v_bill_id for update;
  if bl.id is null then
    perform public.gebeta_error('Unknown bill.', 'not_found');
  end if;
  select * into d from public.fiscal_documents f where f.bill_id = v_bill_id and f.kind = 'receipt';
  if d.id is not null then
    return public.gebeta_mp_doc(d);
  end if;
  if bl.status <> 'paid' then
    perform public.gebeta_error('Only a paid bill gets a receipt.', 'access_denied');
  end if;
  select * into b from public.branches where id = bl.branch_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'description', coalesce(l.label ->> 'en', l.key),
      'descriptionAm', l.label ->> 'am',
      'quantity', coalesce(nullif(l.qty, 0), 1),
      'unitPrice', round(l.net / coalesce(nullif(l.qty, 0), 1) / 100.0, 2),
      'preTaxValue', public.gebeta_birr(l.net),
      'taxRate', l.vat_rate,
      'taxAmount', public.gebeta_birr(l.vat),
      'totalAmount', public.gebeta_birr(l.total)) order by l.id), '[]'::jsonb)
  into v_items
  from public.bill_lines l where l.bill_id = bl.id;
  select string_agg(upper(m), '+' order by m) into v_modes
  from (select distinct method as m from public.payments p where p.bill_id = bl.id and p.status = 'confirmed') x;
  if auth.uid() is not null then
    select id into v_staff from public.staff where user_id = auth.uid() and branch_id = bl.branch_id;
  end if;
  d := public.gebeta_mp_make_doc(bl.branch_id, 'receipt', jsonb_build_object(
    'documentType', 'RECEIPT',
    'transactionType', 'B2C',
    'date', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'seller', jsonb_build_object('tin', coalesce(b.seller_tin, ''), 'name', coalesce(nullif(b.seller_name, ''), b.name ->> 'en'),
                                 'branch', b.name ->> 'en', 'city', coalesce(b.seller_city, ''), 'region', coalesce(b.seller_region, '')),
    'buyer', jsonb_build_object('type', 'walk_in'),
    'bill', bl.number,
    'items', v_items,
    'totals', jsonb_build_object(
      'preTax', (select coalesce(round(sum((i ->> 'preTaxValue')::numeric), 2), 0) from jsonb_array_elements(v_items) i),
      'tax', (select coalesce(round(sum((i ->> 'taxAmount')::numeric), 2), 0) from jsonb_array_elements(v_items) i),
      'total', (select coalesce(round(sum((i ->> 'totalAmount')::numeric), 2), 0) from jsonb_array_elements(v_items) i)),
    'paymentMode', coalesce(v_modes, 'CASH'),
    'systemNumber', coalesce(b.mor_system_number, '')), bl.id, null, v_staff);
  return public.gebeta_mp_doc(d);
end;
$$;

create or replace function public.gebeta_mp_bill_paid() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    perform public.gebeta_issue_receipt(new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists bills_receipt on public.bills;
create trigger bills_receipt after update of status on public.bills
  for each row execute function public.gebeta_mp_bill_paid();

-- Checks the branch's chain: each document's own data, its link to the one before, and that no
-- number is missing. Answers the first problems found (Odoo's gebeta_verify_chain, per branch).
create or replace function public.gebeta_mp_verify_chain(p_branch bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.fiscal_documents;
  v_last text := '';
  v_last_counter bigint;
  v_checked integer := 0;
  v_problems jsonb := '[]'::jsonb;
begin
  for d in select * from public.fiscal_documents where branch_id = p_branch order by counter loop
    v_checked := v_checked + 1;
    if (v_last_counter is null and d.counter <> 1) or (v_last_counter is not null and d.counter <> v_last_counter + 1) then
      v_problems := v_problems || jsonb_build_object('number', d.number, 'problem', 'number_missing');
    end if;
    v_last_counter := d.counter;
    if d.signed then
      if d.prev_digest is distinct from v_last then
        v_problems := v_problems || jsonb_build_object('number', d.number, 'problem', 'chain_broken');
      elsif d.digest is distinct from public.gebeta_mp_sign(d.data, d.prev_digest)
            or (d.data ->> 'counter') is distinct from d.counter::text or (d.data ->> 'documentNumber') is distinct from d.number then
        v_problems := v_problems || jsonb_build_object('number', d.number, 'problem', 'changed');
      end if;
      v_last := d.digest;
    end if;
  end loop;
  -- A missing last number: the counter has moved past the last document
  if exists (select 1 from public.counters c where c.branch_id = p_branch and c.name = 'FS' and c.next - 1 > coalesce(v_last_counter, 0)) then
    v_problems := v_problems || jsonb_build_object('number', 'FS-' || lpad((coalesce(v_last_counter, 0) + 1)::text, 8, '0'), 'problem', 'number_missing');
  end if;
  return jsonb_build_object('checked', v_checked, 'ok', jsonb_array_length(v_problems) = 0,
    'problems', coalesce((select jsonb_agg(x) from (select x from jsonb_array_elements(v_problems) x limit 20) y), '[]'::jsonb));
end;
$$;

-- /gebeta/fiscal/list {limit}: cashiers and managers
create or replace function public.gebeta_fiscal_list(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_limit integer := least(greatest(coalesce(public.gebeta_mp_id(p -> 'limit'), 50), 1), 200);
begin
  perform public.gebeta_need(s, array['cashier', 'manager']);
  return jsonb_build_object(
    'documents', coalesce((select jsonb_agg(public.gebeta_mp_doc(d) order by d.id desc)
                           from (select * from public.fiscal_documents where branch_id = s.branch_id order by id desc limit v_limit) d), '[]'::jsonb),
    'counts', (select jsonb_object_agg(st, (select count(*) from public.fiscal_documents f where f.branch_id = s.branch_id and f.state = st))
               from unnest(array['local', 'pending', 'failed', 'registered', 'test', 'cancelled']) st),
    'overdue', (select count(*) from public.fiscal_documents f where f.branch_id = s.branch_id
                and f.state in ('pending', 'failed', 'local') and now() - f.issued_at > interval '72 hours'),
    'provider', (select fiscal_provider from public.branches where id = s.branch_id));
end;
$$;

-- /gebeta/fiscal/retry: sends the branch's waiting receipts again
create or replace function public.gebeta_fiscal_retry(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_id bigint;
begin
  perform public.gebeta_need(s, array['cashier', 'manager']);
  for v_id in select id from public.fiscal_documents where branch_id = s.branch_id and state in ('pending', 'failed') order by counter limit 500 loop
    perform public.gebeta_mp_register(v_id);
  end loop;
  return public.gebeta_fiscal_list('{}');
end;
$$;

-- /gebeta/fiscal/verify: managers; this branch's chain
create or replace function public.gebeta_fiscal_verify(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '15s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['manager']);
  return public.gebeta_mp_verify_chain(s.branch_id);
end;
$$;

-- /gebeta/fiscal/cancel {number, reason}: managers; a credit note for the same amounts
create or replace function public.gebeta_fiscal_cancel(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_reason text := public.gebeta_mp_text(p ->> 'reason', 40);
  v_number text := public.gebeta_mp_text(p ->> 'number', 40);
  d public.fiscal_documents;
  note public.fiscal_documents;
begin
  perform public.gebeta_need(s, array['manager']);
  if v_reason is null or v_reason not in ('duplicate', 'data_entry_error', 'order_cancelled', 'calculation_error') then
    perform public.gebeta_error('Pick a reason for the cancellation.', 'access_denied');
  end if;
  select * into d from public.fiscal_documents where branch_id = s.branch_id and number = v_number for update;
  if d.id is null then
    perform public.gebeta_error('Unknown receipt.', 'access_denied');
  end if;
  if d.kind <> 'receipt' or d.state = 'cancelled' then
    perform public.gebeta_error('Only a receipt that is not already cancelled can be cancelled.', 'access_denied');
  end if;
  note := public.gebeta_mp_make_doc(d.branch_id, 'credit_note',
    d.data || jsonb_build_object('documentType', 'CREDIT_NOTE', 'reference', jsonb_build_object('number', d.number, 'irn', d.irn), 'reason', v_reason),
    d.bill_id, d.id, s.id);
  update public.fiscal_documents set state = 'cancelled', cancel_reason = v_reason where id = d.id returning * into d;
  perform public.gebeta_audit('receipt cancelled', d.number, s.branch_id, jsonb_build_object('reason', v_reason, 'creditNote', note.number, 'bill', d.data ->> 'bill'));
  return jsonb_build_object('cancelled', public.gebeta_mp_doc(d), 'creditNote', public.gebeta_mp_doc(note));
end;
$$;

-- ============================================================================================
-- The manager's report (/gebeta/report)
-- ============================================================================================

create or replace function public.gebeta_mp_report(p_branch bigint, p_days integer, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  b public.branches;
  v_days integer := greatest(1, least(coalesce(p_days, 1), 92));
  v_today date;
  v_from date;
  v_start timestamptz;
  v_tz text;
  v_paid bigint[];
  v_sales bigint;
  v_bills integer;
  v_kitchen jsonb;
  v_sold jsonb;
begin
  select * into b from public.branches where id = p_branch;
  v_tz := coalesce(b.timezone, 'Africa/Addis_Ababa');
  v_today := (now() at time zone v_tz)::date;
  v_from := v_today - (v_days - 1);
  v_start := v_from::timestamp at time zone v_tz;

  select coalesce(array_agg(id), '{}'), coalesce(sum(total), 0), count(*) into v_paid, v_sales, v_bills
  from public.bills where branch_id = p_branch and status = 'paid' and closed_at >= v_start;

  -- What sold: per dish, with the recipe's estimated food cost
  with sold as (
    select l.dish_id, sum(l.qty) as qty, sum(l.total)::bigint as revenue
    from public.bill_lines l
    where l.bill_id = any(v_paid) and l.kind = 'item' and l.dish_id is not null
    group by l.dish_id having sum(l.qty) > 0),
  costed as (
    select d.key, d.name, s.qty, s.revenue,
      (select coalesce(sum(coalesce(sup.cost, 0)), 0) from jsonb_array_elements(case when jsonb_typeof(d.recipe) = 'array' then d.recipe else '[]' end) r
         left join public.ingredients i on i.branch_id = p_branch and i.key = r ->> 'ing'
         left join public.ingredient_supply sup on sup.ingredient_id = i.id) as unit_cost,
      (select count(*) > 0 and bool_and(sup.cost is not null) from jsonb_array_elements(case when jsonb_typeof(d.recipe) = 'array' then d.recipe else '[]' end) r
         left join public.ingredients i on i.branch_id = p_branch and i.key = r ->> 'ing'
         left join public.ingredient_supply sup on sup.ingredient_id = i.id) as complete
    from sold s join public.dishes d on d.id = s.dish_id)
  select jsonb_build_object(
    'best', coalesce((select jsonb_agg(x.j order by x.revenue desc, x.key) from (
        select c.key, c.revenue, jsonb_build_object('id', c.key, 'name', c.name, 'qty', c.qty, 'revenue', public.gebeta_birr(c.revenue),
          'foodCost', round(c.unit_cost * c.qty / 100.0, 2), 'costComplete', coalesce(c.complete, false)) as j
        from costed c order by c.revenue desc, c.key limit 10) x), '[]'::jsonb),
    'most', (select jsonb_build_object('id', c.key, 'name', c.name, 'qty', c.qty) from costed c order by c.qty desc, c.key desc limit 1),
    'least', (select jsonb_build_object('id', c.key, 'name', c.name, 'qty', c.qty) from costed c order by c.qty, c.key limit 1))
  into v_sold;

  select jsonb_build_object(
    'tickets', count(*),
    'timed', count(*) filter (where ready_at is not null),
    'avgReadyMinutes', round((avg(extract(epoch from ready_at - created_at) / 60) filter (where ready_at is not null))::numeric, 1),
    'slowest', round((max(extract(epoch from ready_at - created_at) / 60) filter (where ready_at is not null))::numeric, 1),
    'rejected', count(*) filter (where status = 'rejected'),
    'cancelled', count(*) filter (where status = 'cancelled'))
  into v_kitchen
  from public.tickets where branch_id = p_branch and created_at >= v_start;

  return jsonb_build_object(
    'days', v_days,
    'from', v_from::text,
    'kpis', jsonb_build_object(
      'sales', public.gebeta_birr(v_sales),
      'bills', v_bills,
      'average', case when v_bills > 0 then round(v_sales / 100.0 / v_bills, 2) else 0 end,
      'tax', public.gebeta_birr((select coalesce(sum(tax), 0) from public.bills where id = any(v_paid))::bigint),
      'open', (select count(*) from public.bills x where x.branch_id = p_branch and x.status = 'open'
               and exists (select 1 from public.bill_lines l where l.bill_id = x.id)),
      'rejected', (v_kitchen ->> 'rejected')::int + (v_kitchen ->> 'cancelled')::int),
    'series', case when v_days = 1 then
        (select jsonb_agg(jsonb_build_object('key', lpad(h::text, 2, '0'), 'label', lpad(h::text, 2, '0') || ':00',
           'sales', public.gebeta_birr(coalesce(t.sales, 0)::bigint), 'bills', coalesce(t.bills, 0)) order by h)
         from generate_series(0, 23) h
         left join (select extract(hour from closed_at at time zone v_tz)::int as hr, sum(total) as sales, count(*) as bills
                    from public.bills where id = any(v_paid) group by 1) t on t.hr = h)
      else
        (select jsonb_agg(jsonb_build_object('key', dd::date::text, 'label', dd::date::text,
           'sales', public.gebeta_birr(coalesce(t.sales, 0)::bigint), 'bills', coalesce(t.bills, 0)) order by dd)
         from generate_series(v_from, v_today, interval '1 day') dd
         left join (select (closed_at at time zone v_tz)::date as dy, sum(total) as sales, count(*) as bills
                    from public.bills where id = any(v_paid) group by 1) t on t.dy = dd::date)
      end,
    'best', v_sold -> 'best',
    'mostOrdered', v_sold -> 'most',
    'leastOrdered', v_sold -> 'least',
    'methods', jsonb_build_object(
      'cash', public.gebeta_birr((select coalesce(sum(amount), 0) from public.payments where bill_id = any(v_paid) and status = 'confirmed' and method = 'cash')::bigint),
      'digital', public.gebeta_birr((select coalesce(sum(amount), 0) from public.payments where bill_id = any(v_paid) and status = 'confirmed' and method = 'digital')::bigint)),
    'waiters', coalesce((select jsonb_agg(jsonb_build_object('id', w.staff_id, 'name', w.name, 'bills', w.bills, 'sales', public.gebeta_birr(w.sales)) order by w.sales desc)
                         from (select st.staff_id, st.name, count(*) as bills, sum(x.total)::bigint as sales
                               from public.bills x join public.staff st on st.id = x.waiter_id
                               where x.id = any(v_paid) group by st.staff_id, st.name) w), '[]'::jsonb),
    'kitchen', v_kitchen,
    'corrections', coalesce((select jsonb_agg(c.j order by (c.j ->> 'at')::bigint desc) from (
        select j from (
          (select jsonb_build_object('kind', 'reversed', 'bill', x.number, 'amount', public.gebeta_birr(p.amount), 'reason', coalesce(p.reason, ''),
                    'by', coalesce(st.name, ''), 'at', public.gebeta_ms(p.reversed_at)) as j
           from public.payments p join public.bills x on x.id = p.bill_id left join public.staff st on st.id = p.reversed_by
           where p.branch_id = p_branch and p.status = 'reversed' and p.reversed_at >= v_start order by p.reversed_at desc limit 20)
          union all
          (select jsonb_build_object('kind', 'credit_note', 'bill', n.data -> 'bill', 'amount', coalesce(n.data -> 'totals' -> 'total', '0'::jsonb),
                    'reason', coalesce(o.cancel_reason, ''), 'by', coalesce(st.name, ''), 'at', public.gebeta_ms(n.issued_at))
           from public.fiscal_documents n left join public.fiscal_documents o on o.id = n.original_id left join public.staff st on st.id = n.created_by
           where n.branch_id = p_branch and n.kind = 'credit_note' and n.issued_at >= v_start order by n.issued_at desc limit 20)
          union all
          (select jsonb_build_object('kind', a.kind, 'bill', x.number, 'amount', public.gebeta_birr(a.amount), 'reason', a.reason,
                    'by', coalesce(st.name, ''), 'at', public.gebeta_ms(a.created_at))
           from public.adjustments a join public.bills x on x.id = a.bill_id left join public.staff st on st.id = a.staff_id
           where a.branch_id = p_branch and a.created_at >= v_start order by a.created_at desc limit 20)
        ) u order by (j ->> 'at')::bigint desc limit 20) c), '[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id', s.number, 'closedAt', public.gebeta_ms(s.closed_at), 'by', coalesce(st.name, ''),
                          'expected', public.gebeta_birr(s.expected_cash), 'counted', public.gebeta_birr(s.counted_cash),
                          'difference', public.gebeta_birr(s.difference)) order by s.closed_at desc)
                        from (select * from public.shifts where branch_id = p_branch and state = 'closed' and closed_at >= v_start
                              order by closed_at desc limit 31) s
                        left join public.staff st on st.id = coalesce(s.closed_by, s.opened_by)), '[]'::jsonb),
    -- Stock that is low now (what is on order counts), as Odoo's purchasing suggestions
    'low', coalesce((select jsonb_agg(jsonb_build_object('ingredient', i.key, 'name', i.name, 'onHand', l.on_hand, 'coming', l.coming,
                       'qty', round(i.full_level - (l.on_hand + l.coming)), 'price', public.gebeta_birr(coalesce(sup.cost, 0)))
                       order by sup.supplier_id nulls first, i.sequence, i.id)
                     from public.ingredients i
                     left join public.ingredient_supply sup on sup.ingredient_id = i.id
                     cross join lateral (select coalesce((select on_hand from public.ingredient_stock where ingredient_id = i.id), 0) as on_hand,
                                                coalesce((select sum(greatest(pl.qty - pl.received, 0)) from public.purchase_order_lines pl
                                                          join public.purchase_orders po on po.id = pl.order_id
                                                          where pl.ingredient_id = i.id and po.state in ('draft', 'ordered', 'partial')), 0) as coming) l
                     where i.branch_id = p_branch and i.active
                       and l.on_hand + l.coming <= i.low_level and i.full_level > l.on_hand + l.coming), '[]'::jsonb),
    -- Only the branches this person manages themself, when there is more than one
    'branches', coalesce((select case when count(*) > 1 then jsonb_agg(jsonb_build_object('id', ob.key, 'name', ob.name ->> 'en',
                            'sales', public.gebeta_birr((select coalesce(sum(x.total), 0) from public.bills x
                                                         where x.branch_id = ob.id and x.status = 'paid' and x.closed_at >= v_start)::bigint))
                            order by ob.name ->> 'en') end
                          from public.branches ob
                          where ob.active and exists (select 1 from public.staff ms where ms.branch_id = ob.id and ms.user_id = p_user and ms.active
                                                      and (ms.roles && array['manager', 'owner']))), '[]'::jsonb));
end;
$$;

-- /gebeta/report {days}: managers, their own branch only
create or replace function public.gebeta_report(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '15s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['manager']);
  return public.gebeta_mp_report(s.branch_id, coalesce(public.gebeta_mp_id(p -> 'days'), 1)::integer, s.user_id);
end;
$$;

-- ============================================================================================
-- Issue reports: guest/staff -> manager -> platform
-- ============================================================================================

create or replace function public.gebeta_mp_issue(r public.issue_reports) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'source', r.source, 'author', coalesce(r.author, ''), 'table', r.table_name,
    'serviceMode', r.service_mode, 'account', r.customer_profile_id is not null,
    'contact', coalesce(r.contact, ''),
    'text', r.text, 'status', r.status, 'note', coalesce(r.note, ''), 'reply', coalesce(r.reply, ''), 'repliedBy', coalesce(r.replied_by, ''),
    'forwardedBy', coalesce(r.forwarded_by, ''), 'branch', b.name ->> 'en', 'branchId', b.key,
    'at', public.gebeta_ms(r.created_at), 'forwardedAt', public.gebeta_ms(r.forwarded_at))
  from public.branches b where b.id = r.branch_id;
$$;

-- The signed-in customer account (a Supabase Auth user that is not anonymous), or null
create or replace function public.gebeta_mp_customer_user() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id from auth.users u where u.id = auth.uid() and not coalesce(u.is_anonymous, false);
$$;

-- /gebeta/report/guest {branch, text, contact, table, visit}: a guest tells the manager
create or replace function public.gebeta_report_guest(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  b public.branches;
  v_text text := public.gebeta_mp_text(case when jsonb_typeof(p -> 'text') = 'string' then p ->> 'text' end, 500);
  v_contact text := public.gebeta_mp_text(case when jsonb_typeof(p -> 'contact') = 'string' then p ->> 'contact' end, 80);
  v_table text := case when jsonb_typeof(p -> 'table') = 'string' then left(p ->> 'table', 40) end;
  v_visit text := case when jsonb_typeof(p -> 'visit') = 'string' then left(p ->> 'visit', 100) end;
  t public.tables;
  c public.customer_profiles;
  v_user uuid := public.gebeta_mp_customer_user();
  v_phone text;
  v_customer bigint;
  v_name text;
begin
  -- Counted first and kept: an over-limit try is refused without raising after the count
  if not public.gebeta_mp_hit_ok('report:' || public.gebeta_client_ip(), 5, 600) then
    perform public.gebeta_error('Too many tries. Please wait a few minutes.', 'access_denied');
  end if;
  if jsonb_typeof(p -> 'branch') is distinct from 'string' then
    perform public.gebeta_error('Unknown branch.', 'not_found');
  end if;
  b := public.gebeta_branch(p ->> 'branch');
  if v_text is null then
    perform public.gebeta_error('Say what went wrong.', 'access_denied');
  end if;
  if v_table is not null and v_table <> '' then
    select * into t from public.tables where branch_id = b.id and key = v_table and active;
    if t.id is null then
      perform public.gebeta_error('Unknown table.', 'access_denied');
    end if;
    if t.service = 'out' then
      perform public.gebeta_error('This table is out of service.', 'access_denied');
    end if;
    if v_visit is null or not exists (select 1 from public.visits v where v.table_id = t.id and v.ended_at is null and v.token = v_visit) then
      perform public.gebeta_error('Scan the QR code on your table again.', 'access_denied');
    end if;
  end if;
  if v_user is not null then
    select * into c from public.customer_profiles where user_id = v_user;
  end if;
  v_name := coalesce(nullif(c.name, ''), v_contact);
  v_phone := public.gebeta_mp_digits(coalesce(v_contact, c.phone));
  if length(v_phone) >= 7 then
    insert into public.walk_in_customers as w (branch_id, phone, name) values (b.id, v_phone, nullif(c.name, ''))
    on conflict (branch_id, phone) do update set name = coalesce(excluded.name, w.name)
    returning id into v_customer;
  end if;
  insert into public.issue_reports (branch_id, kind, source, author, customer_id, customer_profile_id, contact, service_mode, table_name, text)
  values (b.id, 'complaint', 'guest', coalesce(v_name, ''), v_customer, c.id, v_contact,
          case when t.id is not null then 'dinein' else 'takeaway' end, t.name, v_text);
  return 'true'::jsonb;
end;
$$;

-- /gebeta/report/send {text}: staff tell their manager; managers and owners reach the admins
create or replace function public.gebeta_report_send(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_roles jsonb := public.gebeta_role_list(s.roles);
  v_text text := public.gebeta_mp_text(case when jsonb_typeof(p -> 'text') = 'string' then p ->> 'text' end, 500);
  v_direct boolean;
  v_source text;
  r public.issue_reports;
begin
  if v_text is null then
    perform public.gebeta_error('Say what went wrong.', 'access_denied');
  end if;
  if not public.gebeta_mp_hit_ok('report-send:' || s.id, 20, 600) then
    perform public.gebeta_error('Too many tries. Please wait a few minutes.', 'access_denied');
  end if;
  v_direct := v_roles ?| array['manager', 'owner'];
  v_source := case when v_roles ? 'owner' then 'owner' when v_roles ? 'manager' then v_roles ->> -1 else v_roles ->> 0 end;
  insert into public.issue_reports (branch_id, source, author, author_staff, text, status, forwarded_by, forwarded_by_staff, forwarded_at)
  values (s.branch_id, v_source, s.name, s.id, v_text,
          case when v_direct then 'forwarded' else 'new' end,
          case when v_direct then s.name end, case when v_direct then s.id end, case when v_direct then now() end)
  returning * into r;
  return public.gebeta_mp_issue(r);
end;
$$;

create or replace function public.gebeta_mp_manager() returns public.staff
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['manager', 'owner']);
  return s;
end;
$$;

-- /gebeta/report/inbox: everything raised at the manager's branch
create or replace function public.gebeta_report_inbox(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_manager();
begin
  return coalesce((select jsonb_agg(public.gebeta_mp_issue(r) order by r.id desc)
                   from (select * from public.issue_reports where branch_id = s.branch_id order by id desc limit 200) r), '[]'::jsonb);
end;
$$;

-- /gebeta/report/forward {id, note}: up to the admins and moderators
create or replace function public.gebeta_report_forward(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_manager();
  r public.issue_reports;
begin
  select * into r from public.issue_reports where id = public.gebeta_mp_id(p -> 'id') and branch_id = s.branch_id for update;
  if r.id is null then
    perform public.gebeta_error('Unknown report.', 'access_denied');
  end if;
  if r.status not in ('new', 'handled') then
    perform public.gebeta_error('This has already gone to the admins.', 'access_denied');
  end if;
  update public.issue_reports set status = 'forwarded', note = public.gebeta_mp_text(case when jsonb_typeof(p -> 'note') = 'string' then p ->> 'note' end, 300),
    forwarded_by = s.name, forwarded_by_staff = s.id, forwarded_at = now()
  where id = r.id returning * into r;
  return public.gebeta_mp_issue(r);
end;
$$;

-- /gebeta/report/handled {id, note}
create or replace function public.gebeta_report_handled(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_mp_manager();
  r public.issue_reports;
begin
  select * into r from public.issue_reports where id = public.gebeta_mp_id(p -> 'id') and branch_id = s.branch_id for update;
  if r.id is null then
    perform public.gebeta_error('Unknown report.', 'access_denied');
  end if;
  if r.status <> 'new' then
    perform public.gebeta_error('This is no longer with the manager.', 'access_denied');
  end if;
  update public.issue_reports set status = 'handled', note = public.gebeta_mp_text(case when jsonb_typeof(p -> 'note') = 'string' then p ->> 'note' end, 300)
  where id = r.id returning * into r;
  return public.gebeta_mp_issue(r);
end;
$$;

-- ============================================================================================
-- Platform team: admins and moderators
-- ============================================================================================

-- The signed-in admin or moderator (optionally only these roles). Restaurant staff never pass.
create or replace function public.gebeta_mp_platform(p_roles text[] default null) returns public.platform_team
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  t public.platform_team;
begin
  if auth.uid() is not null then
    select * into t from public.platform_team where user_id = auth.uid() and active;
  end if;
  if t.id is null or (p_roles is not null and not t.role = any(p_roles)) then
    perform public.gebeta_error('This is for Gebeta’s admins.', 'access_denied');
  end if;
  return t;
end;
$$;

create or replace function public.gebeta_mp_platform_profile(t public.platform_team) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', t.staff_id, 'name', t.name, 'role', t.role);
$$;

-- /gebeta/platform/login: the adapter signs in with Supabase Auth (p-0001@staff.rmg.app), then
-- calls this. {id, name, role}, or null when the account is not (or no longer) on the team.
create or replace function public.gebeta_platform_login_info(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  t public.platform_team;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into t from public.platform_team where user_id = auth.uid() and active;
  if t.id is null then
    return null;
  end if;
  return public.gebeta_mp_platform_profile(t);
end;
$$;

-- /gebeta/platform/me
create or replace function public.gebeta_platform_me(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  return public.gebeta_mp_platform_profile(public.gebeta_mp_platform());
end;
$$;

-- A new Supabase Auth login for a staff ID (as the demo seed makes them). Checks the ID, name and
-- password, and that no account has the ID yet.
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
  if length(coalesce(p_password, '')) < 8 or length(p_password) > 72 then
    perform public.gebeta_error('Use a password of at least 8 characters.', 'access_denied');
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
          extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
          '{"provider": "email", "providers": ["email"]}'::jsonb, jsonb_build_object('staff_id', v_id, 'name', v_name),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_user, v_user, v_user::text, 'email', jsonb_build_object('sub', v_user::text, 'email', v_email, 'email_verified', true), now(), now(), now());
  return v_user;
end;
$$;

create or replace function public.gebeta_mp_team() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.gebeta_mp_platform_profile(t) order by t.name, t.id), '[]'::jsonb)
  from public.platform_team t where t.active;
$$;

-- /gebeta/platform/team: admins
create or replace function public.gebeta_platform_team(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  perform public.gebeta_mp_platform(array['admin']);
  return public.gebeta_mp_team();
end;
$$;

-- /gebeta/platform/team/add {person: {id, name, password, role}}: admins
create or replace function public.gebeta_platform_team_add(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  v jsonb := case when jsonb_typeof(p -> 'person') = 'object' then p -> 'person' else '{}'::jsonb end;
  v_role text := v ->> 'role';
  v_user uuid;
begin
  if v_role is null or v_role not in ('admin', 'moderator') then
    perform public.gebeta_error('Choose admin or moderator.', 'access_denied');
  end if;
  v_user := public.gebeta_mp_new_login(left(v ->> 'id', 20), left(v ->> 'name', 200), left(v ->> 'password', 200));
  insert into public.platform_team (user_id, staff_id, name, role)
  values (v_user, upper(btrim(v ->> 'id')), public.gebeta_mp_text(v ->> 'name', 80), v_role);
  perform public.gebeta_audit('team member added', upper(btrim(v ->> 'id')), null, jsonb_build_object('role', v_role));
  return public.gebeta_mp_team();
end;
$$;

-- /gebeta/platform/team/remove {id}: admins; never themselves. Their login is blocked too.
create or replace function public.gebeta_platform_team_remove(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  t public.platform_team;
begin
  select * into t from public.platform_team where staff_id = upper(btrim(coalesce(left(p ->> 'id', 20), ''))) and active for update;
  if t.id is null then
    perform public.gebeta_error('Unknown person.', 'access_denied');
  end if;
  if t.id = me.id then
    perform public.gebeta_error('You can’t remove yourself.', 'access_denied');
  end if;
  update public.platform_team set active = false where id = t.id;
  -- Block the login unless the same account also works at a restaurant
  if t.user_id is not null and not exists (select 1 from public.staff where user_id = t.user_id and active) then
    update auth.users set banned_until = 'infinity' where id = t.user_id;
  end if;
  perform public.gebeta_audit('team member removed', t.staff_id);
  return public.gebeta_mp_team();
end;
$$;

-- ============================================================================================
-- Restaurants and the public listing
-- ============================================================================================

-- A branch as the directory and the console show it (Odoo's gebeta_public + listed)
create or replace function public.gebeta_mp_branch(b public.branches) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.key,
    'name', jsonb_build_object('en', b.name ->> 'en', 'am', coalesce(nullif(b.name ->> 'am', ''), b.name ->> 'en')),
    'open', coalesce(((public.gebeta_default_settings() || b.settings) ->> 'open')::boolean, true),
    'takeaway', coalesce(((public.gebeta_default_settings() || b.settings) ->> 'takeaway')::boolean, true),
    'area', coalesce(b.area, '{"en": "", "am": ""}'::jsonb),
    'cuisine', coalesce(b.cuisine, '{"en": "", "am": ""}'::jsonb),
    'address', coalesce(b.address, ''),
    'lat', case when b.lat <> 0 then b.lat end,
    'lng', case when b.lng <> 0 then b.lng end,
    'cover', b.cover_url,
    'listed', b.listed);
$$;

create or replace function public.gebeta_mp_branches() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.gebeta_mp_branch(b) order by b.name ->> 'en', b.id), '[]'::jsonb)
  from public.branches b where b.active;
$$;

-- Where a branch is and how it describes itself (Odoo's gebeta_save_place)
create or replace function public.gebeta_mp_save_place(p_branch bigint, v jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text;
  v_lat numeric;
  v_lng numeric;
begin
  if jsonb_typeof(v) is distinct from 'object' then
    return;
  end if;
  if v ? 'name' then
    v_name := public.gebeta_mp_text(case when jsonb_typeof(v -> 'name') = 'string' then v ->> 'name' end, 80);
    if v_name is null then
      perform public.gebeta_error('A restaurant needs a name.', 'access_denied');
    end if;
    update public.branches set name = jsonb_build_object('en', v_name, 'am', coalesce(nullif(name ->> 'am', ''), v_name)) where id = p_branch;
  end if;
  if v ? 'nameAm' then
    update public.branches set name = jsonb_build_object('en', name ->> 'en',
      'am', coalesce(public.gebeta_mp_text(case when jsonb_typeof(v -> 'nameAm') = 'string' then v ->> 'nameAm' end, 80), name ->> 'en'))
    where id = p_branch;
  end if;
  if v ? 'area' then
    update public.branches set area = public.gebeta_mp_pair(v -> 'area') where id = p_branch;
  end if;
  if v ? 'cuisine' then
    update public.branches set cuisine = public.gebeta_mp_pair(v -> 'cuisine') where id = p_branch;
  end if;
  if v ? 'address' then
    update public.branches set address = public.gebeta_mp_text(case when jsonb_typeof(v -> 'address') = 'string' then v ->> 'address' end, 200) where id = p_branch;
  end if;
  if v ? 'lat' or v ? 'lng' then
    if coalesce(v ->> 'lat', '') = '' or coalesce(v ->> 'lng', '') = '' then
      update public.branches set lat = null, lng = null where id = p_branch;
    else
      v_lat := public.gebeta_mp_num(v -> 'lat');
      v_lng := public.gebeta_mp_num(v -> 'lng');
      if v_lat is null or v_lng is null or not (v_lat between -90 and 90 and v_lng between -180 and 180) then
        perform public.gebeta_error('That place isn’t on the map.', 'access_denied');
      end if;
      update public.branches set lat = round(v_lat, 6), lng = round(v_lng, 6) where id = p_branch;
    end if;
  end if;
  if jsonb_typeof(v -> 'cover') = 'string' and v ->> 'cover' <> '' then
    update public.branches set cover_url = public.gebeta_mp_image(v ->> 'cover'), cover_version = extract(epoch from now())::bigint::text where id = p_branch;
  end if;
end;
$$;

-- /gebeta/platform/restaurants: admins and moderators
create or replace function public.gebeta_platform_restaurants(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  perform public.gebeta_mp_platform();
  return public.gebeta_mp_branches();
end;
$$;

-- /gebeta/platform/listing {key, listed}: admins and moderators
create or replace function public.gebeta_platform_listing(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform();
  v_key text := left(p ->> 'key', 40);
  v_listed boolean := public.gebeta_mp_bool(p -> 'listed', false);
  v_id bigint;
begin
  update public.branches set listed = v_listed where key = v_key returning id into v_id;
  if v_id is null then
    perform public.gebeta_error('Unknown restaurant.', 'access_denied');
  end if;
  perform public.gebeta_audit('listing', v_key || ': ' || case when v_listed then 'shown' else 'hidden' end, v_id);
  return public.gebeta_mp_branches();
end;
$$;

-- /gebeta/platform/restaurant/add {restaurant}: admins. Branch, lists, hall with tables, owner login.
create or replace function public.gebeta_platform_restaurant_add(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '15s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  v jsonb := case when jsonb_typeof(p -> 'restaurant') = 'object' then p -> 'restaurant' else '{}'::jsonb end;
  v_name text := public.gebeta_mp_text(case when jsonb_typeof(v -> 'name') = 'string' then v ->> 'name' end, 80);
  v_key text := lower(coalesce(btrim(left(v ->> 'key', 60)), ''));
  v_tables bigint := public.gebeta_mp_id(v -> 'tables');
  v_branch bigint;
  v_area bigint;
  v_user uuid;
begin
  if v_name is null then
    perform public.gebeta_error('A restaurant needs a name.', 'access_denied');
  end if;
  if v_key !~ '^[a-z0-9][a-z0-9-]{1,39}$' then
    perform public.gebeta_error('The web address uses small letters, numbers and dashes.', 'access_denied');
  end if;
  if exists (select 1 from public.branches where key = v_key) then
    perform public.gebeta_error('Another restaurant already has this web address.', 'access_denied');
  end if;
  if v_tables is null or not v_tables between 1 and 200 then
    perform public.gebeta_error('A restaurant has between 1 and 200 tables.', 'access_denied');
  end if;
  insert into public.branches (key, name, settings, seller_name)
  values (v_key, jsonb_build_object('en', v_name, 'am', v_name), public.gebeta_default_settings(), v_name)
  returning id into v_branch;
  -- Odoo's starting lists
  insert into public.categories (branch_id, key, name, drink, sequence)
  select v_branch, x.key, x.name::jsonb, x.drink, x.seq from (values
    ('mains', '{"en": "Mains", "am": "ዋና ምግቦች"}', false, 1),
    ('fasting', '{"en": "Fasting", "am": "የጾም"}', false, 2),
    ('combos', '{"en": "Combos", "am": "ጥምር"}', false, 3),
    ('international', '{"en": "International", "am": "ዓለም አቀፍ"}', false, 4),
    ('drinks', '{"en": "Drinks", "am": "መጠጦች"}', true, 5)) as x(key, name, drink, seq);
  insert into public.stations (branch_id, key, name, sequence)
  select v_branch, x.key, x.name::jsonb, x.seq from (values
    ('hot', '{"en": "Hot kitchen", "am": "ትኩስ ወጥ ቤት"}', 1),
    ('fasting', '{"en": "Fasting dishes", "am": "የጾም ምግቦች"}', 2),
    ('drinks', '{"en": "Coffee & drinks", "am": "ቡና እና መጠጦች"}', 3)) as x(key, name, seq);
  insert into public.station_categories (branch_id, station_id, category_id)
  select v_branch, s.id, c.id
  from (values ('hot', 'mains'), ('hot', 'combos'), ('hot', 'international'), ('fasting', 'fasting'), ('drinks', 'drinks')) as x(station, category)
  join public.stations s on s.branch_id = v_branch and s.key = x.station
  join public.categories c on c.branch_id = v_branch and c.key = x.category;
  insert into public.payment_providers (branch_id, key, name, account, sequence)
  select v_branch, x.key, x.name, '', x.seq from (values ('telebirr', 'telebirr', 1), ('cbebirr', 'CBE Birr', 2), ('bank', 'Bank transfer', 3)) as x(key, name, seq);
  -- The main hall (built-in name, the app translates it) and its tables
  insert into public.areas (branch_id, key, name, sequence) values (v_branch, 'hall', null, 1) returning id into v_area;
  insert into public.tables (branch_id, area_id, key, name, seats, sequence)
  select v_branch, v_area, 't' || n, n::text, 4, n from generate_series(1, v_tables::int) n;
  perform public.gebeta_mp_save_place(v_branch, v - 'name' - 'key' - 'tables' - 'ownerId' - 'ownerName' - 'ownerPassword');
  -- The owner's login
  v_user := public.gebeta_mp_new_login(left(v ->> 'ownerId', 20), left(v ->> 'ownerName', 200), left(v ->> 'ownerPassword', 200));
  insert into public.staff (user_id, branch_id, staff_id, name, roles)
  values (v_user, v_branch, upper(btrim(v ->> 'ownerId')), public.gebeta_mp_text(v ->> 'ownerName', 80), array['owner']);
  perform public.gebeta_audit('restaurant added', v_key, v_branch, jsonb_build_object('tables', v_tables, 'owner', upper(btrim(v ->> 'ownerId'))));
  return public.gebeta_mp_branches();
end;
$$;

-- /gebeta/platform/restaurant/save {key, values}: admins
create or replace function public.gebeta_platform_restaurant_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  v_key text := left(p ->> 'key', 40);
  v_id bigint;
  v jsonb := case when jsonb_typeof(p -> 'values') = 'object' then p -> 'values' else '{}'::jsonb end;
begin
  select id into v_id from public.branches where key = v_key for update;
  if v_id is null then
    perform public.gebeta_error('Unknown restaurant.', 'access_denied');
  end if;
  perform public.gebeta_mp_save_place(v_id, v);
  perform public.gebeta_audit('restaurant changed', v_key, v_id,
    jsonb_build_object('fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(v) k)));
  return public.gebeta_mp_branches();
end;
$$;

-- /gebeta/platform/reports: what managers and owners sent up (admins and moderators)
create or replace function public.gebeta_platform_reports(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  perform public.gebeta_mp_platform();
  return coalesce((select jsonb_agg(public.gebeta_mp_issue(r) order by r.id desc)
                   from (select * from public.issue_reports where status in ('forwarded', 'in_progress', 'resolved') order by id desc limit 300) r), '[]'::jsonb);
end;
$$;

-- /gebeta/platform/reply {id, reply, status}: admins and moderators
create or replace function public.gebeta_platform_reply(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform();
  v_status text := coalesce(p ->> 'status', 'in_progress');
  v_reply text := public.gebeta_mp_text(case when jsonb_typeof(p -> 'reply') = 'string' then p ->> 'reply' end, 500);
  r public.issue_reports;
begin
  select * into r from public.issue_reports where id = public.gebeta_mp_id(p -> 'id') for update;
  if r.id is null or r.status not in ('forwarded', 'in_progress', 'resolved') then
    perform public.gebeta_error('Unknown report.', 'access_denied');
  end if;
  if v_status not in ('in_progress', 'resolved') then
    perform public.gebeta_error('Check the status.', 'access_denied');
  end if;
  update public.issue_reports set status = v_status,
    reply = coalesce(v_reply, reply),
    replied_by = case when v_reply is not null then me.name else replied_by end,
    replied_by_user = case when v_reply is not null then me.user_id else replied_by_user end
  where id = r.id returning * into r;
  perform public.gebeta_audit('report ' || v_status, '#' || r.id, r.branch_id);
  return public.gebeta_mp_issue(r);
end;
$$;

-- ============================================================================================
-- Adverts
-- ============================================================================================

create or replace function public.gebeta_mp_ad(a public.ads) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', a.id, 'title', coalesce(a.title, '{}'::jsonb), 'body', coalesce(a.body, '{}'::jsonb), 'link', coalesce(a.link, ''),
    'live', a.live, 'start', a.start_date::text, 'stop', a.stop_date::text, 'image', a.image_url);
$$;

create or replace function public.gebeta_mp_ads_all() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.gebeta_mp_ad(a) order by a.sequence, a.id desc), '[]'::jsonb) from public.ads a;
$$;

-- /gebeta/ads: what the guest home page shows today. Anyone; throttled per address (a busy
-- address gets an empty list rather than an error).
create or replace function public.gebeta_ads(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  if not public.gebeta_mp_hit_ok('ads:' || public.gebeta_client_ip(), 120, 60) then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(public.gebeta_mp_ad(a) order by a.sequence, a.id desc) from public.ads a
                   where a.live and (a.start_date is null or a.start_date <= v_today) and (a.stop_date is null or a.stop_date >= v_today)), '[]'::jsonb);
end;
$$;

-- /gebeta/platform/ads: admins
create or replace function public.gebeta_platform_ads(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  perform public.gebeta_mp_platform(array['admin']);
  return public.gebeta_mp_ads_all();
end;
$$;

-- /gebeta/platform/ad/save {ad}: admins
create or replace function public.gebeta_platform_ad_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  v jsonb := case when jsonb_typeof(p -> 'ad') = 'object' then p -> 'ad' else '{}'::jsonb end;
  v_title jsonb := public.gebeta_mp_pair(v -> 'title');
  v_body jsonb := public.gebeta_mp_pair(v -> 'body', 200);
  v_link text := coalesce(public.gebeta_mp_text(case when jsonb_typeof(v -> 'link') = 'string' then v ->> 'link' end, 500), '');
  v_start date;
  v_stop date;
  v_image text;
  v_id bigint := public.gebeta_mp_id(v -> 'id');
begin
  if v_title ->> 'en' = '' then
    perform public.gebeta_error('An advert needs a title.', 'access_denied');
  end if;
  if v_link <> '' and v_link !~ '^(/restaurants(/[A-Za-z0-9_-]+)?|https://[^\s"<>]+)$' then
    perform public.gebeta_error('Link to a restaurant page or an https address.', 'access_denied');
  end if;
  begin
    v_start := nullif(left(v ->> 'start', 10), '')::date;
    v_stop := nullif(left(v ->> 'stop', 10), '')::date;
  exception when others then
    perform public.gebeta_error('Check the dates.', 'access_denied');
  end;
  if v_start is not null and v_stop is not null and v_start > v_stop then
    perform public.gebeta_error('The advert ends before it starts.', 'access_denied');
  end if;
  if jsonb_typeof(v -> 'image') = 'string' and (v ->> 'image') like 'data:%' then
    v_image := public.gebeta_mp_image(v ->> 'image');
  end if;
  if v_id is not null and exists (select 1 from public.ads where id = v_id) then
    update public.ads set title = v_title, body = v_body, link = nullif(v_link, ''), live = public.gebeta_mp_bool(v -> 'live', true),
      start_date = v_start, stop_date = v_stop,
      image_url = coalesce(v_image, image_url), image_version = case when v_image is not null then extract(epoch from now())::bigint::text else image_version end
    where id = v_id;
  else
    insert into public.ads (title, body, link, live, start_date, stop_date, image_url, image_version)
    values (v_title, v_body, nullif(v_link, ''), public.gebeta_mp_bool(v -> 'live', true), v_start, v_stop, v_image,
            case when v_image is not null then extract(epoch from now())::bigint::text end)
    returning id into v_id;
  end if;
  perform public.gebeta_audit('advert saved', '#' || v_id);
  return public.gebeta_mp_ads_all();
end;
$$;

-- /gebeta/platform/ad/delete {id}: admins
create or replace function public.gebeta_platform_ad_delete(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  v_id bigint := public.gebeta_mp_id(p -> 'id');
begin
  delete from public.ads where id = v_id;
  perform public.gebeta_audit('advert deleted', '#' || coalesce(v_id::text, ''));
  return public.gebeta_mp_ads_all();
end;
$$;

-- ============================================================================================
-- Health (/gebeta/platform/health): what the database can see. The host's disk, memory and CPU
-- are Supabase's to watch (its dashboard), so those figures are null here.
-- ============================================================================================
create or replace function public.gebeta_platform_health(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  me public.platform_team := public.gebeta_mp_platform(array['admin']);
  v_waiting integer;
  v_overdue integer;
  v_conn integer;
  v_since timestamptz := (now() at time zone 'Africa/Addis_Ababa')::date::timestamp at time zone 'Africa/Addis_Ababa';
begin
  select count(*), count(*) filter (where now() - issued_at > interval '72 hours') into v_waiting, v_overdue
  from public.fiscal_documents where state in ('pending', 'failed');
  select count(*) into v_conn from pg_stat_activity where datname = current_database();
  return jsonb_build_object(
    'at', public.gebeta_ms(now()),
    'checks', jsonb_build_array(
      jsonb_build_object('id', 'database', 'status', 'ok', 'value', v_conn::text),
      jsonb_build_object('id', 'receipts', 'status', case when v_overdue > 0 then 'bad' when v_waiting > 0 then 'warn' else 'ok' end, 'value', v_waiting::text)),
    'server', jsonb_build_object(
      'odoo', 'Supabase · PostgreSQL ' || current_setting('server_version'),
      'uptimeSeconds', extract(epoch from now() - pg_postmaster_start_time())::bigint,
      'load', null,
      'cpus', null,
      'workers', null,
      'databaseMb', round(pg_database_size(current_database()) / 1024.0 / 1024.0),
      'diskFreeGb', null,
      'memoryFreeGb', null),
    'activity', jsonb_build_object(
      'restaurants', (select count(*) from public.branches where active),
      'openBills', (select count(*) from public.bills where status = 'open'),
      'ordersToday', (select count(*) from public.tickets where created_at >= v_since),
      'paidToday', (select count(*) from public.bills where status = 'paid' and closed_at >= v_since)));
end;
$$;

-- ============================================================================================
-- Customer accounts (the SQL side; sign-up and sign-in are Supabase Auth)
-- ============================================================================================

-- The signed-in customer's profile row, made the first time; access_denied when not signed in
create or replace function public.gebeta_mp_customer() returns public.customer_profiles
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.gebeta_mp_customer_user();
  c public.customer_profiles;
  u record;
begin
  if v_user is null then
    perform public.gebeta_error('Sign in to view your profile.', 'access_denied');
  end if;
  if not public.gebeta_mp_hit_ok('customer:' || v_user, 60, 60) then
    perform public.gebeta_error('Too many tries. Please wait a few minutes.', 'access_denied');
  end if;
  select * into c from public.customer_profiles where user_id = v_user;
  if c.id is null then
    select email, raw_user_meta_data into u from auth.users where id = v_user;
    insert into public.customer_profiles (user_id, name, email)
    values (v_user, coalesce(public.gebeta_mp_text(coalesce(u.raw_user_meta_data ->> 'name', u.raw_user_meta_data ->> 'full_name'), 80),
                             split_part(coalesce(u.email, ''), '@', 1), ''), u.email)
    on conflict (user_id) do nothing;
    select * into c from public.customer_profiles where user_id = v_user;
  end if;
  return c;
end;
$$;

create or replace function public.gebeta_mp_customer_profile(c public.customer_profiles) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'email', coalesce(u.email, c.email, ''),
    'emailVerified', u.email_confirmed_at is not null, 'phone', coalesce(c.phone, ''), 'telegramUsername', coalesce(c.telegram_username, ''))
  from (select 1) one left join auth.users u on u.id = c.user_id;
$$;

-- An order as staff see it (Odoo's gebeta_ticket(guest=False))
create or replace function public.gebeta_mp_ticket(t public.tickets) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(t.note, '') <> '' then jsonb_build_object('note', t.note) else '{}'::jsonb end
    || case when t.customer is not null and jsonb_typeof(t.customer) <> 'null' then jsonb_build_object('customer', t.customer) else '{}'::jsonb end
    || jsonb_build_object(
      'id', t.number,
      'type', t.type,
      'table', (select 'T' || tb.name from public.tables tb where tb.id = t.table_id),
      'tableId', (select tb.key from public.tables tb where tb.id = t.table_id),
      'restaurantId', (select b.key from public.branches b where b.id = t.branch_id),
      'status', t.status,
      'createdAt', public.gebeta_ms(t.created_at),
      'items', coalesce(t.items, '[]'::jsonb),
      'used', coalesce(nullif(t.used_stock, '{}'::jsonb), t.used, '{}'::jsonb),
      'by', (select s.staff_id from public.staff s where s.id = t.taken_by));
$$;

-- /gebeta/customer/me
create or replace function public.gebeta_customer_me(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
begin
  return public.gebeta_mp_customer_profile(public.gebeta_mp_customer());
end;
$$;

-- /gebeta/customer/profile/save {name, phone}
create or replace function public.gebeta_customer_profile_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  c public.customer_profiles := public.gebeta_mp_customer();
  v_name text := public.gebeta_mp_text(case when jsonb_typeof(p -> 'name') = 'string' then p ->> 'name' end, 80);
  v_phone text := public.gebeta_mp_digits(case when jsonb_typeof(p -> 'phone') in ('string', 'number') then left(p ->> 'phone', 40) end);
begin
  if v_name is null or (v_phone <> '' and length(v_phone) < 7) then
    perform public.gebeta_error('Enter a name and a valid phone number.', 'access_denied');
  end if;
  update public.customer_profiles set name = v_name, phone = nullif(v_phone, '') where id = c.id returning * into c;
  return public.gebeta_mp_customer_profile(c);
end;
$$;

-- /gebeta/customer/orders: the account's last 50 orders, including those placed as an anonymous
-- guest before signing up (the anonymous account is upgraded, so it keeps its id)
create or replace function public.gebeta_customer_orders(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  c public.customer_profiles := public.gebeta_mp_customer();
begin
  return coalesce((select jsonb_agg(public.gebeta_mp_ticket(t) order by t.id desc)
                   from (select * from public.tickets where customer_profile_id = c.id or guest_user = c.user_id order by id desc limit 50) t), '[]'::jsonb);
end;
$$;

-- ============================================================================================
-- Demo: the platform admin P-0001 Liya (password demo1234)
-- ============================================================================================
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values (
  '00000000-0000-0000-0000-000000000000',
  md5('rmg-demo-platform-P-0001')::uuid,
  'authenticated', 'authenticated',
  'p-0001@staff.rmg.app',
  extensions.crypt('demo1234', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}'::jsonb,
  jsonb_build_object('staff_id', 'P-0001', 'name', 'Liya'),
  now(), now(),
  '', '', '', ''
)
on conflict do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select u.id, u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
from auth.users u where u.email = 'p-0001@staff.rmg.app'
on conflict do nothing;

insert into public.platform_team (user_id, staff_id, name, role)
select u.id, 'P-0001', 'Liya', 'admin' from auth.users u where u.email = 'p-0001@staff.rmg.app'
on conflict (staff_id) do nothing;

-- ============================================================================================
-- Grants: helpers are internal; routes are callable by the API roles
-- ============================================================================================
do $$
declare
  f text;
begin
  foreach f in array array[
    'gebeta_mp_text(text, integer)', 'gebeta_mp_num(jsonb)', 'gebeta_mp_id(jsonb)', 'gebeta_mp_bool(jsonb, boolean)',
    'gebeta_mp_pair(jsonb, integer)', 'gebeta_mp_digits(text)', 'gebeta_mp_image(text)', 'gebeta_mp_hit_ok(text, integer, integer)',
    'gebeta_current_shift(bigint)', 'gebeta_mp_bill_shift()', 'gebeta_mp_payment_shift()', 'gebeta_mp_shift_summary(public.shifts)',
    'gebeta_mp_till()', 'gebeta_mp_tax(public.branches)', 'gebeta_mp_fiscal_key()', 'gebeta_mp_sign(jsonb, text)',
    'gebeta_mp_fiscal_guard()', 'gebeta_mp_doc(public.fiscal_documents)', 'gebeta_mp_register(bigint)',
    'gebeta_mp_make_doc(bigint, text, jsonb, bigint, bigint, bigint)', 'gebeta_issue_receipt(bigint)', 'gebeta_mp_bill_paid()',
    'gebeta_mp_verify_chain(bigint)', 'gebeta_mp_report(bigint, integer, uuid)', 'gebeta_mp_issue(public.issue_reports)',
    'gebeta_mp_customer_user()', 'gebeta_mp_manager()', 'gebeta_mp_platform(text[])', 'gebeta_mp_platform_profile(public.platform_team)',
    'gebeta_mp_new_login(text, text, text)', 'gebeta_mp_team()', 'gebeta_mp_branch(public.branches)', 'gebeta_mp_branches()',
    'gebeta_mp_save_place(bigint, jsonb)', 'gebeta_mp_ad(public.ads)', 'gebeta_mp_ads_all()', 'gebeta_mp_customer()',
    'gebeta_mp_customer_profile(public.customer_profiles)', 'gebeta_mp_ticket(public.tickets)']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'gebeta_shift', 'gebeta_shift_open', 'gebeta_shift_close', 'gebeta_shift_history', 'gebeta_tax', 'gebeta_tax_save',
    'gebeta_fiscal_list', 'gebeta_fiscal_verify', 'gebeta_fiscal_retry', 'gebeta_fiscal_cancel', 'gebeta_report',
    'gebeta_report_send', 'gebeta_report_guest', 'gebeta_report_inbox', 'gebeta_report_forward', 'gebeta_report_handled',
    'gebeta_platform_login_info', 'gebeta_platform_me', 'gebeta_platform_team', 'gebeta_platform_team_add', 'gebeta_platform_team_remove',
    'gebeta_platform_restaurants', 'gebeta_platform_restaurant_add', 'gebeta_platform_restaurant_save', 'gebeta_platform_listing',
    'gebeta_platform_reports', 'gebeta_platform_reply', 'gebeta_platform_ads', 'gebeta_platform_ad_save', 'gebeta_platform_ad_delete',
    'gebeta_platform_health', 'gebeta_ads', 'gebeta_customer_me', 'gebeta_customer_orders', 'gebeta_customer_profile_save']
  loop
    execute format('revoke all on function public.%I(jsonb) from public', f);
    execute format('grant execute on function public.%I(jsonb) to anon, authenticated', f);
  end loop;
end;
$$;
