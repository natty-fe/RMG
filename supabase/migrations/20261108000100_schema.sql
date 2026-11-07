-- RMG on Supabase, part 1 (Foundation): every table. See docs/SUPABASE_MIGRATION.md (section 3)
-- and docs/SUPABASE_BUILD.md.
--
-- * Money is whole santim (bigint). Where the app's JSON carries birr (dish option and extra
--   prices inside dishes.options / dishes.upgrades), it stays as the app sends it; route functions
--   convert with gebeta_santim() / gebeta_birr().
-- * Every restaurant row has branch_id.
-- * Row-level security is on everywhere with no policies, and anon/authenticated have no table
--   rights at all: every read and write goes through the security definer route functions.
-- * `key` columns are the ids the app uses (branch 'habesha-kitchen', table 't4', dish 'doro-wat');
--   `id` columns are internal.

create extension if not exists pgcrypto with schema extensions;

-- A URL-safe random token, like Python's secrets.token_urlsafe(n): n random bytes, base64url.
create or replace function public.gebeta_token(n integer default 16) returns text
language sql volatile set search_path = '' as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(n), 'base64'), E'+/\n', '-_'), '=');
$$;

-- sha256 hex, for tokens kept out of the database (devices, guest tickets)
create or replace function public.gebeta_hash(value text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(value, ''), 'sha256'), 'hex');
$$;

-- updated_at kept by the database
create or replace function public.gebeta_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- For ledgers that are written once and never changed
create or replace function public.gebeta_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only: rows can''t be changed or removed.', tg_table_name
    using errcode = 'P0001', hint = 'access_denied';
end;
$$;

-- ============================================================================================
-- Restaurants and people
-- ============================================================================================

create table if not exists public.branches (
  id bigint generated always as identity primary key,
  key text not null unique check (key ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name jsonb not null check (jsonb_typeof(name) = 'object'),           -- {en, am}
  -- The manager's settings, the same JSON keys as Odoo's SETTINGS (cash, digital, guestPay,
  -- guestCall, cancelMinutes, siteUrl, open, takeaway, lateMinutes, undoMinutes, maxWaiting,
  -- maxQty). Categories, stations and providers live in their own tables.
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  active boolean not null default true,
  -- Public listing
  listed boolean not null default true,
  area jsonb,                                                          -- {en, am}
  cuisine jsonb,                                                       -- {en, am}
  address text,
  lat numeric(9, 6) check (lat between -90 and 90),
  lng numeric(9, 6) check (lng between -180 and 180),
  cover_url text,                                                      -- Storage path or URL
  cover_version text,
  -- Tax (per branch: one restaurant's TIN never changes another's)
  vat_registered boolean not null default false,
  tax_rate numeric(5, 2) not null default 15 check (tax_rate between 0 and 100),
  prices_include_vat boolean not null default true,
  service_charge numeric(5, 2) not null default 0 check (service_charge between 0 and 100),
  fiscal_provider text not null default 'none' check (fiscal_provider in ('none', 'simulator', 'mor')),
  seller_name text,                                                    -- legal name on receipts
  seller_tin text,
  seller_city text,
  seller_region text,
  mor_system_number text,                                              -- MoR credentials go in Vault
  timezone text not null default 'Africa/Addis_Ababa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,          -- the Supabase Auth login
  branch_id bigint not null references public.branches (id) on delete cascade,
  staff_id text not null check (staff_id ~ '^[A-Z]{1,3}-[0-9]{3,6}$'), -- e.g. W-4001; login is w-4001@staff.rmg.app
  name text not null check (char_length(name) between 1 and 80),
  phone text,
  roles text[] not null default '{}'
    check (roles <@ array['waiter', 'kitchen', 'barista', 'cashier', 'manager', 'owner']::text[]),
  active boolean not null default true,
  pin_hash text,                                                       -- crypt(pin, gen_salt('bf'))
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, staff_id),
  unique (user_id, branch_id)                                          -- one login, several branches
);
create index if not exists staff_user_id on public.staff (user_id);
create index if not exists staff_staff_id on public.staff (staff_id);

create table if not exists public.platform_team (
  id bigint generated always as identity primary key,
  user_id uuid unique references auth.users (id) on delete set null,
  staff_id text not null unique check (staff_id ~ '^[A-Z]{1,3}-[0-9]{3,6}$'),
  name text not null,
  role text not null check (role in ('admin', 'moderator')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.devices (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  name text not null,
  token_hash text not null unique,                                     -- gebeta_hash(token)
  enrolled_by bigint references public.staff (id) on delete set null,
  active boolean not null default true,
  last_used timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists devices_branch on public.devices (branch_id);

-- ============================================================================================
-- Floor
-- ============================================================================================

create table if not exists public.areas (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null,                                                   -- e.g. hall, terrace
  name jsonb,                                                          -- null: built-in, the app translates it
  sequence integer not null default 10,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_id, key)
);

create table if not exists public.tables (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  area_id bigint not null references public.areas (id) on delete restrict,
  key text not null,                                                   -- e.g. t4
  name text not null check (name ~ '^[A-Za-z0-9_-]{1,6}$'),            -- as printed on the QR card
  seats integer not null default 4 check (seats between 1 and 99),
  shape text not null default 'square' check (shape in ('square', 'round', 'long', 'booth')),
  -- Floor-plan spot; all null until a manager places the table
  x integer, y integer, w integer, h integer,
  service text not null default 'available' check (service in ('available', 'cleaning', 'out')),
  waiter_id bigint references public.staff (id) on delete set null,
  qr_secret text not null default public.gebeta_token(16),
  sequence integer not null default 10,
  active boolean not null default true,                                -- archived, never deleted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, key)
);
create unique index if not exists tables_branch_name on public.tables (branch_id, lower(name)) where active;
create index if not exists tables_area on public.tables (area_id);
create index if not exists tables_waiter on public.tables (waiter_id);

-- A table's visit: from the first scan until the table is cleared
create table if not exists public.visits (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  table_id bigint not null references public.tables (id) on delete cascade,
  token text not null unique default public.gebeta_token(16),
  code text not null default lpad((floor(random() * 10000))::int::text, 4, '0') check (code ~ '^[0-9]{4}$'),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists visits_one_open on public.visits (table_id) where ended_at is null;
create index if not exists visits_branch on public.visits (branch_id, started_at);

create table if not exists public.visit_members (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  visit_id bigint not null references public.visits (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,          -- a guest's anonymous account, when used
  joined_at timestamptz not null default now(),
  unique (visit_id, user_id)
);

-- ============================================================================================
-- Menu and stock
-- ============================================================================================

create table if not exists public.categories (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name jsonb not null,                                                 -- {en, am}
  drink boolean not null default false,
  sequence integer not null default 10,
  unique (branch_id, key)
);

create table if not exists public.stations (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name jsonb not null,
  sequence integer not null default 10,
  unique (branch_id, key)
);

create table if not exists public.station_members (
  branch_id bigint not null references public.branches (id) on delete cascade,
  station_id bigint not null references public.stations (id) on delete cascade,
  staff_id bigint not null references public.staff (id) on delete cascade,
  primary key (station_id, staff_id)
);
create index if not exists station_members_staff on public.station_members (staff_id);

create table if not exists public.station_categories (
  branch_id bigint not null references public.branches (id) on delete cascade,
  station_id bigint not null references public.stations (id) on delete cascade,
  category_id bigint not null references public.categories (id) on delete cascade,
  primary key (station_id, category_id)
);
create index if not exists station_categories_category on public.station_categories (category_id);

create table if not exists public.payment_providers (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name text not null,
  account text not null default '',
  sequence integer not null default 10,
  unique (branch_id, key)
);

-- A dish: the same menu JSON as Odoo's gebeta_menu, in columns. options/upgrades keep the app's
-- shape (prices in birr inside them); price is santim.
create table if not exists public.dishes (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  name jsonb not null,                                                 -- {en, am}
  description jsonb,                                                   -- the app's `desc` {en, am}
  story jsonb,                                                         -- {en, am}
  price bigint not null default 0 check (price >= 0),                  -- santim
  category text,                                                       -- categories.key
  available boolean not null default true,
  archived boolean not null default false,                             -- deleted by the manager; bills still point at it
  options jsonb,                                                       -- {label, choices: [{id, name, price (birr), dish}]}
  upgrades jsonb not null default '[]'::jsonb,                         -- extras: [{id, name, price (birr), ing}]
  recipe jsonb not null default '[]'::jsonb,                           -- [{ing, optional}]
  art text,                                                            -- built-in illustration
  photo text,                                                          -- URL or Storage path
  gallery jsonb not null default '[]'::jsonb,                          -- more photos (URLs)
  sequence integer not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, key)
);

create table if not exists public.ingredients (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  name jsonb not null,                                                 -- {en, am}
  kind text not null default 'other' check (kind in ('drinks', 'produce', 'meat', 'dairy', 'other')),
  low_level numeric(12, 3) not null default 0 check (low_level >= 0),  -- portions: at or under it needs restocking
  full_level numeric(12, 3) not null default 0,                        -- portions: a full shelf
  active boolean not null default true,
  sequence integer not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, key)
);

-- Portions on hand per ingredient, kept by the stock_moves trigger. Never write it directly.
create table if not exists public.ingredient_stock (
  ingredient_id bigint primary key references public.ingredients (id) on delete cascade,
  branch_id bigint not null references public.branches (id) on delete cascade,
  on_hand numeric(12, 3) not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists ingredient_stock_branch on public.ingredient_stock (branch_id);

-- The stock ledger: append-only. qty is the signed change in portions (negative = out).
-- For kind 'count', give `counted` (what is on the shelf) and the trigger works out qty.
create table if not exists public.stock_moves (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  ingredient_id bigint not null references public.ingredients (id) on delete cascade,
  kind text not null check (kind in ('order', 'return', 'count', 'receive', 'adjust')),
  qty numeric(12, 3) not null default 0,
  counted numeric(12, 3) check (counted >= 0),
  on_hand_after numeric(12, 3),                                        -- filled by the trigger
  reference text,                                                      -- e.g. 'A-1045', 'A-1045 returned', PO number
  ticket_id bigint,                                                    -- FKs added below (tables made later)
  purchase_order_id bigint,
  staff_id bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind <> 'count' or counted is not null)
);
create index if not exists stock_moves_ingredient on public.stock_moves (ingredient_id, id);
create index if not exists stock_moves_branch on public.stock_moves (branch_id, created_at);

create or replace function public.gebeta_stock_move_apply() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_have numeric;
begin
  insert into public.ingredient_stock (ingredient_id, branch_id) values (new.ingredient_id, new.branch_id)
  on conflict (ingredient_id) do nothing;
  select on_hand into v_have from public.ingredient_stock where ingredient_id = new.ingredient_id for update;
  if new.kind = 'count' then
    new.qty := new.counted - v_have;
  end if;
  new.on_hand_after := v_have + new.qty;
  update public.ingredient_stock set on_hand = new.on_hand_after, updated_at = now() where ingredient_id = new.ingredient_id;
  return new;
end;
$$;

drop trigger if exists stock_moves_apply on public.stock_moves;
create trigger stock_moves_apply before insert on public.stock_moves
  for each row execute function public.gebeta_stock_move_apply();
drop trigger if exists stock_moves_append_only on public.stock_moves;
create trigger stock_moves_append_only before update or delete on public.stock_moves
  for each row execute function public.gebeta_append_only();

-- Kitchen stock reports
create table if not exists public.stock_reports (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  ingredient_id bigint not null references public.ingredients (id) on delete restrict,
  kind text not null check (kind in ('low', 'missing', 'damaged', 'other')),
  counted numeric(12, 3),
  note text,
  state text not null default 'open' check (state in ('open', 'resolved')),
  reported_by bigint not null references public.staff (id) on delete restrict,
  resolved_by bigint references public.staff (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists stock_reports_branch on public.stock_reports (branch_id, state, created_at desc);

-- ============================================================================================
-- Customers (made before service, which points at them)
-- ============================================================================================

-- Walk-in customers by phone, per branch
create table if not exists public.walk_in_customers (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  phone text not null check (phone ~ '^[0-9]{7,20}$'),                 -- digits only
  name text,
  created_at timestamptz not null default now(),
  unique (branch_id, phone)
);

-- Customer accounts (Supabase Auth users who signed up)
create table if not exists public.customer_profiles (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null default '',
  email text,
  phone text,
  telegram_user_id text unique,
  telegram_username text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================================
-- Service
-- ============================================================================================

-- A shift: the till from opening to the Z report (replaces Odoo's POS session)
create table if not exists public.shifts (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  number text not null,                                                -- e.g. S-0001
  state text not null default 'open' check (state in ('open', 'closed')),
  opening_cash bigint not null default 0 check (opening_cash >= 0),    -- santim
  counted_cash bigint check (counted_cash >= 0),
  expected_cash bigint,
  difference bigint,
  opened_by bigint references public.staff (id) on delete set null,
  closed_by bigint references public.staff (id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (branch_id, number)
);
create unique index if not exists shifts_one_open on public.shifts (branch_id) where state = 'open';
create index if not exists shifts_branch_closed on public.shifts (branch_id, closed_at desc);

-- A bill (Odoo's pos.order): one open bill per table visit, or per takeaway order
create table if not exists public.bills (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  number text not null,                                                -- B-2201
  type text not null default 'dinein' check (type in ('dinein', 'takeaway')),
  status text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  table_id bigint references public.tables (id) on delete set null,
  visit_id bigint references public.visits (id) on delete set null,
  waiter_id bigint references public.staff (id) on delete set null,   -- serving the table when opened
  shift_id bigint references public.shifts (id) on delete set null,
  discount jsonb,                                                      -- {kind: percent|amount, value, reason}
  merged jsonb,                                                        -- tables joined into this bill
  merged_into bigint references public.bills (id) on delete set null,
  total bigint not null default 0,                                     -- santim incl. VAT, kept by the service functions
  tax bigint not null default 0,                                       -- santim VAT in total
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (branch_id, number)
);
create index if not exists bills_branch_status on public.bills (branch_id, status);
create index if not exists bills_branch_closed on public.bills (branch_id, closed_at);
create index if not exists bills_table_open on public.bills (table_id) where status = 'open';
create index if not exists bills_shift on public.bills (shift_id);

-- A kitchen ticket: one batch of dishes sent to the kitchen
create table if not exists public.tickets (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  number text not null,                                                -- A-1045
  bill_id bigint references public.bills (id) on delete set null,
  table_id bigint references public.tables (id) on delete set null,
  visit_id bigint references public.visits (id) on delete set null,
  type text not null default 'dinein' check (type in ('dinein', 'takeaway')),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled')),
  items jsonb not null default '[]'::jsonb,                            -- dishes for the kitchen, app shape
  note text,
  customer jsonb,                                                      -- {name, phone, ...} as the app sent it
  customer_id bigint references public.walk_in_customers (id) on delete set null,
  customer_profile_id bigint references public.customer_profiles (id) on delete set null,
  used jsonb,                                                          -- ingredients used, for the app
  used_stock jsonb,                                                    -- portions taken from stock, given back on reject/cancel
  guest_token_hash text,                                               -- gebeta_hash(token) of the guest who placed it
  guest_user uuid references auth.users (id) on delete set null,       -- the guest's anonymous account, when used
  request_key text,                                                    -- a retry with the same key is not a second order
  taken_by bigint references public.staff (id) on delete set null,    -- waiter who sent it (null: guest ordered)
  accepted_by bigint references public.staff (id) on delete set null,
  accepted_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, number),
  unique (branch_id, request_key)
);
create index if not exists tickets_branch_status on public.tickets (branch_id, status);
create index if not exists tickets_branch_created on public.tickets (branch_id, created_at);
create index if not exists tickets_bill on public.tickets (bill_id);
create index if not exists tickets_table_live on public.tickets (table_id) where status in ('pending', 'accepted', 'preparing', 'ready');

-- When each step happened, for the kitchen-speed figures (as Odoo's write override did)
create or replace function public.gebeta_ticket_stamps() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'accepted' and new.accepted_at is null then new.accepted_at := now(); end if;
    if new.status = 'ready' and new.ready_at is null then new.ready_at := now(); end if;
    if new.status = 'completed' and new.completed_at is null then new.completed_at := now(); end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists tickets_stamps on public.tickets;
create trigger tickets_stamps before update on public.tickets
  for each row execute function public.gebeta_ticket_stamps();

alter table public.stock_moves drop constraint if exists stock_moves_ticket_fk;
alter table public.stock_moves add constraint stock_moves_ticket_fk
  foreign key (ticket_id) references public.tickets (id) on delete set null;
create index if not exists stock_moves_ticket on public.stock_moves (ticket_id);

-- One row per portion on a bill, plus the discount and service-charge lines
create table if not exists public.bill_lines (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  bill_id bigint not null references public.bills (id) on delete cascade,
  ticket_id bigint references public.tickets (id) on delete set null,
  key text not null,                                                   -- e.g. A-1045-doro|mild-0, 'discount', 'service-charge'
  kind text not null default 'item' check (kind in ('item', 'discount', 'service')),
  dish_id bigint references public.dishes (id) on delete set null,
  label jsonb not null,                                                -- {en, am}
  qty numeric(10, 3) not null default 1,
  unit_price bigint not null default 0,                                -- santim, as priced (negative for a discount)
  net bigint not null default 0,                                       -- santim before VAT
  vat bigint not null default 0,                                       -- santim VAT
  total bigint not null default 0,                                     -- santim incl. VAT (what the guest pays)
  vat_rate numeric(5, 2) not null default 0,
  comp_price bigint,                                                   -- unit price before it was comped
  comp_reason text,
  created_at timestamptz not null default now(),
  unique (bill_id, key)
);
create index if not exists bill_lines_ticket on public.bill_lines (ticket_id);
create index if not exists bill_lines_branch on public.bill_lines (branch_id);

create table if not exists public.payments (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  bill_id bigint not null references public.bills (id) on delete cascade,
  key text not null,                                                   -- same key = same payment (retries)
  payer text,
  amount bigint not null check (amount > 0),                           -- santim
  method text not null check (method in ('cash', 'digital')),
  provider text,                                                       -- payment_providers.key
  ref text,                                                            -- transaction number
  status text not null default 'initiated' check (status in ('initiated', 'confirmed', 'void', 'reversed')),
  reason text,                                                         -- why voided or reversed
  taken_by bigint references public.staff (id) on delete set null,
  confirmed_by bigint references public.staff (id) on delete set null,
  confirmed_at timestamptz,
  reversed_by bigint references public.staff (id) on delete set null,
  reversed_at timestamptz,
  shift_id bigint references public.shifts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bill_id, key)
);
create index if not exists payments_branch_status on public.payments (branch_id, status);
create index if not exists payments_branch_ref on public.payments (branch_id, ref) where ref is not null;
create index if not exists payments_shift on public.payments (shift_id);

-- Guest calls and "paid by phone"
create table if not exists public.requests (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  table_id bigint not null references public.tables (id) on delete cascade,
  visit_id bigint references public.visits (id) on delete set null,
  kind text not null check (kind in ('call', 'paid')),
  amount bigint,                                                       -- santim
  done boolean not null default false,
  resolved_by bigint references public.staff (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists requests_branch_open on public.requests (branch_id) where not done;
create index if not exists requests_branch_created on public.requests (branch_id, created_at);
create index if not exists requests_table on public.requests (table_id);

-- Discounts and comps, and their undoing
create table if not exists public.adjustments (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  bill_id bigint not null references public.bills (id) on delete cascade,
  bill_line_id bigint references public.bill_lines (id) on delete set null,
  kind text not null check (kind in ('discount', 'comp', 'undone')),
  amount bigint not null default 0,                                    -- santim
  reason text not null,
  staff_id bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists adjustments_branch on public.adjustments (branch_id, created_at);
create index if not exists adjustments_bill on public.adjustments (bill_id);

-- ============================================================================================
-- Receipts
-- ============================================================================================

create table if not exists public.fiscal_documents (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete restrict,
  number text not null,                                                -- FS-00000001, per branch
  bill_id bigint references public.bills (id) on delete restrict,
  kind text not null default 'receipt' check (kind in ('receipt', 'credit_note')),
  original_id bigint references public.fiscal_documents (id) on delete restrict,
  counter bigint not null,                                             -- unbroken per branch
  issued_at timestamptz not null default now(),
  data jsonb not null,                                                 -- the receipt, as the Ministry needs it
  digest text,                                                         -- HMAC of prev_digest + data
  prev_digest text,
  signed boolean not null default true,
  state text not null default 'pending'
    check (state in ('local', 'pending', 'registered', 'test', 'failed', 'cancelled')),
  irn text,
  qr text,
  attempts integer not null default 0,
  last_error text,
  cancel_reason text check (cancel_reason in ('duplicate', 'data_entry_error', 'order_cancelled', 'calculation_error')),
  created_by bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (branch_id, number),
  unique (branch_id, counter)
);
create unique index if not exists fiscal_one_receipt_per_bill on public.fiscal_documents (bill_id) where kind = 'receipt';
create index if not exists fiscal_state on public.fiscal_documents (state) where state in ('pending', 'failed');
create index if not exists fiscal_original on public.fiscal_documents (original_id);

-- ============================================================================================
-- Purchasing
-- ============================================================================================

create table if not exists public.suppliers (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  name text not null,
  phone text not null default '',
  tin text not null default '',
  note text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists suppliers_branch on public.suppliers (branch_id, name);

-- An ingredient's preferred supplier and price per portion
create table if not exists public.ingredient_supply (
  ingredient_id bigint primary key references public.ingredients (id) on delete cascade,
  branch_id bigint not null references public.branches (id) on delete cascade,
  supplier_id bigint references public.suppliers (id) on delete set null,
  cost bigint check (cost >= 0),                                       -- santim per portion
  updated_at timestamptz not null default now()
);
create index if not exists ingredient_supply_supplier on public.ingredient_supply (supplier_id);

create table if not exists public.purchase_orders (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  number text not null,                                                -- PO-0001
  supplier_id bigint not null references public.suppliers (id) on delete restrict,
  state text not null default 'draft' check (state in ('draft', 'ordered', 'partial', 'received', 'cancelled')),
  expecting boolean not null default false,                            -- more goods still to come
  total bigint not null default 0,                                     -- santim
  created_by bigint references public.staff (id) on delete set null,
  ordered_at timestamptz,
  received_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, number)
);
create index if not exists purchase_orders_branch on public.purchase_orders (branch_id, id desc);
create index if not exists purchase_orders_supplier on public.purchase_orders (supplier_id);

create table if not exists public.purchase_order_lines (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  order_id bigint not null references public.purchase_orders (id) on delete cascade,
  ingredient_id bigint not null references public.ingredients (id) on delete restrict,
  qty numeric(12, 3) not null check (qty > 0),                         -- portions ordered
  received numeric(12, 3) not null default 0 check (received >= 0),
  price bigint not null default 0 check (price >= 0),                  -- santim per portion
  unique (order_id, ingredient_id)
);
create index if not exists purchase_order_lines_ingredient on public.purchase_order_lines (ingredient_id);

alter table public.stock_moves drop constraint if exists stock_moves_purchase_fk;
alter table public.stock_moves add constraint stock_moves_purchase_fk
  foreign key (purchase_order_id) references public.purchase_orders (id) on delete set null;
create index if not exists stock_moves_purchase on public.stock_moves (purchase_order_id);

-- ============================================================================================
-- Platform
-- ============================================================================================

-- The guest/staff -> manager -> platform chain
create table if not exists public.issue_reports (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  kind text not null default 'issue' check (kind in ('issue', 'complaint')),
  source text not null check (source in ('guest', 'waiter', 'kitchen', 'barista', 'cashier', 'manager', 'owner')),
  author text,                                                         -- staff name, or how a guest said to reach them
  author_staff bigint references public.staff (id) on delete set null,
  customer_id bigint references public.walk_in_customers (id) on delete set null,
  customer_profile_id bigint references public.customer_profiles (id) on delete set null,
  service_mode text check (service_mode in ('dinein', 'takeaway')),
  table_name text,
  contact text,
  text text not null,
  status text not null default 'new' check (status in ('new', 'handled', 'forwarded', 'in_progress', 'resolved')),
  note text,                                                           -- the manager's note
  forwarded_by text,
  forwarded_by_staff bigint references public.staff (id) on delete set null,
  forwarded_at timestamptz,
  reply text,
  replied_by text,
  replied_by_user uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists issue_reports_branch on public.issue_reports (branch_id, status, id desc);
create index if not exists issue_reports_platform on public.issue_reports (status, id desc) where status in ('forwarded', 'in_progress', 'resolved');

-- Adverts on the guest home page (platform-wide, not a restaurant's)
create table if not exists public.ads (
  id bigint generated always as identity primary key,
  title jsonb not null,                                                -- {en, am}
  body jsonb not null default '{}'::jsonb,
  link text,
  sequence integer not null default 10,
  live boolean not null default true,
  start_date date,
  stop_date date,
  image_url text,
  image_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_date is null or stop_date is null or start_date <= stop_date)
);

-- What platform admins and restaurant managers changed. Append-only, enforced below.
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,                                                        -- the auth user (no FK: the log outlives accounts)
  branch_id bigint,                                                    -- null for platform actions (no FK, same reason)
  who text,                                                            -- name at the time
  role text,                                                           -- admin / moderator / manager / owner ...
  action text not null,
  target text,
  details jsonb
);
create index if not exists audit_log_at on public.audit_log (at desc);
create index if not exists audit_log_branch on public.audit_log (branch_id, at desc);

drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public.gebeta_append_only();
drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.gebeta_append_only();

-- Throttle counters: one row per key and time window (bucket = window start, Unix seconds)
create table if not exists public.rate_limits (
  key text not null,
  bucket bigint not null,
  hits integer not null default 0,
  primary key (key, bucket)
);
create index if not exists rate_limits_bucket on public.rate_limits (bucket);

-- Next number per branch and series ('A' tickets, 'B' bills, 'FS' receipts, 'PO', 'S' shifts).
-- Taken with gebeta_next_number(), which locks the row.
create table if not exists public.counters (
  branch_id bigint not null references public.branches (id) on delete cascade,
  name text not null,
  next bigint not null,
  primary key (branch_id, name)
);

-- ============================================================================================
-- updated_at triggers
-- ============================================================================================
do $$
declare t text;
begin
  foreach t in array array['branches', 'staff', 'tables', 'dishes', 'ingredients', 'customer_profiles', 'bills',
                           'payments', 'suppliers', 'purchase_orders', 'issue_reports', 'ads']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.gebeta_touch()', t || '_touch', t);
  end loop;
end;
$$;

-- ============================================================================================
-- Locked down: RLS on, no policies, no direct rights for the API roles
-- ============================================================================================
do $$
declare t text;
begin
  foreach t in array array['branches', 'staff', 'platform_team', 'devices', 'areas', 'tables', 'visits', 'visit_members',
                           'categories', 'stations', 'station_members', 'station_categories', 'payment_providers',
                           'dishes', 'ingredients', 'ingredient_stock', 'stock_moves', 'stock_reports',
                           'walk_in_customers', 'customer_profiles', 'shifts', 'bills', 'tickets', 'bill_lines',
                           'payments', 'requests', 'adjustments', 'fiscal_documents', 'suppliers', 'ingredient_supply',
                           'purchase_orders', 'purchase_order_lines', 'issue_reports', 'ads', 'audit_log',
                           'rate_limits', 'counters']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
  end loop;
end;
$$;
revoke all on all sequences in schema public from anon, authenticated, public;

revoke all on function public.gebeta_token(integer) from public, anon, authenticated;
revoke all on function public.gebeta_hash(text) from public, anon, authenticated;
revoke all on function public.gebeta_touch() from public, anon, authenticated;
revoke all on function public.gebeta_append_only() from public, anon, authenticated;
revoke all on function public.gebeta_stock_move_apply() from public, anon, authenticated;
revoke all on function public.gebeta_ticket_stamps() from public, anon, authenticated;
