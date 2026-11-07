-- RMG on Supabase, part 3 (Back office): menu, ingredients, stock and stock reports, stations,
-- settings, the floor editor's save, the branch's own page (name, photos, place), the team, PINs
-- and trusted devices, suppliers and purchasing, and the staff member's own name.
-- See docs/SUPABASE_BUILD.md. The Odoo module (rmg-backend/addons/gebeta) is the reference for
-- behaviour and for the JSON each route answers.
--
-- * Every route: public.gebeta_<route>(p jsonb) returns jsonb, security definer, search_path
--   public + pg_temp, a 5 s statement timeout, granted to anon and authenticated only.
-- * Helpers (gebeta_bo_* and the shared readers) are revoked from everyone.
-- * Every input is checked: its JSON type, text lengths (trimmed, at most 500 characters unless a
--   field needs less or more), numbers in range, and keys that must belong to the caller's branch.
-- * Team changes, role changes, PIN sets, device trust, price changes, stock counts and goods
--   received are written to the audit log.
-- * /gebeta/login/pin is done by the staff-pin Edge Function, which calls gebeta_pin_check()
--   here with the service role and then opens a Supabase Auth session.

-- The restaurant's logo, set by its manager (the cover photo already has cover_url)
alter table public.branches add column if not exists logo_url text;
alter table public.branches add column if not exists logo_version text;

-- The restaurant's updates for guests (offers, new dishes, news), set by its manager in Settings.
-- The app keeps them as settings.posts.
create table if not exists public.branch_posts (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches (id) on delete cascade,
  key text not null check (key ~ '^[A-Za-z0-9_-]{1,64}$'),          -- the app's id
  kind text not null check (kind in ('offer', 'dish', 'news')),
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 400),
  percent integer check (percent between 1 and 90),                 -- an offer's discount
  dish_key text,                                                    -- dishes.key it is about
  until date,                                                       -- shown to guests until this day
  photo text,                                                       -- data URL (JPEG, PNG or WebP)
  hidden boolean not null default false,
  sequence integer not null default 10,
  created_at timestamptz not null default now(),
  unique (branch_id, key)
);
create index if not exists branch_posts_branch on public.branch_posts (branch_id, sequence);
alter table public.branch_posts enable row level security;
revoke all on public.branch_posts from anon, authenticated, public;

-- ============================================================================================
-- Input helpers
-- ============================================================================================

create or replace function public.gebeta_bo_bad() returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  perform public.gebeta_error('Check what was sent and try again.', 'access_denied');
end;
$$;

-- A text input, trimmed and cut to `maxlen`. Missing or null is ''. Numbers and booleans are
-- taken as their text (Python's str()); an object or a list is refused.
create or replace function public.gebeta_bo_text(v jsonb, maxlen integer default 500) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return '';
  end if;
  if jsonb_typeof(v) not in ('string', 'number', 'boolean') then
    perform public.gebeta_bo_bad();
  end if;
  return left(regexp_replace(v #>> '{}', '^\s+|\s+$', '', 'g'), maxlen);
end;
$$;

-- A number input (a JSON number or a numeric string), or null when missing or empty.
-- Anything else, or anything beyond a billion, is refused.
create or replace function public.gebeta_bo_num(v jsonb) returns numeric
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  t text;
  n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) = 'number' then
    n := (v #>> '{}')::numeric;
  elsif jsonb_typeof(v) = 'string' then
    t := btrim(v #>> '{}');
    if t = '' then
      return null;
    end if;
    if t !~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then
      perform public.gebeta_bo_bad();
    end if;
    n := t::numeric;
  else
    perform public.gebeta_bo_bad();
  end if;
  if abs(n) > 1000000000 then
    perform public.gebeta_bo_bad();
  end if;
  return n;
end;
$$;

-- Python's bool() of a JSON value
create or replace function public.gebeta_bo_truthy(v jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case coalesce(jsonb_typeof(v), 'null')
    when 'null' then false
    when 'boolean' then v = 'true'::jsonb
    when 'number' then (v #>> '{}')::numeric <> 0
    when 'string' then (v #>> '{}') <> ''
    when 'array' then jsonb_array_length(v) > 0
    else v <> '{}'::jsonb
  end;
$$;

-- A two-language label {en, am}, trimmed. Missing Amharic falls back to English (Odoo's pair()).
create or replace function public.gebeta_bo_pair(v jsonb, maxlen integer default 120) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  en text;
begin
  if v is null or jsonb_typeof(v) <> 'object' then
    return jsonb_build_object('en', '', 'am', '');
  end if;
  en := public.gebeta_bo_text(v -> 'en', maxlen);
  return jsonb_build_object('en', en, 'am', coalesce(nullif(public.gebeta_bo_text(v -> 'am', maxlen), ''), en));
end;
$$;

-- A picture: a PNG, JPEG or WebP data URL under ~2 MB of picture (3 MB of base64 text), or with
-- p_url a plain http(s) address. Null stays null.
create or replace function public.gebeta_bo_image(v jsonb, p_url boolean default true) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  s text;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'string' then
    perform public.gebeta_bo_bad();
  end if;
  s := v #>> '{}';
  if s = '' then
    return null;
  end if;
  if length(s) <= 3 * 1024 * 1024 and s ~ '^data:image/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$' then
    return s;
  end if;
  if p_url and length(s) <= 2000 and s ~ '^https?://[^\s"<>]+$' then
    return s;
  end if;
  perform public.gebeta_error('Use a PNG, JPEG or WebP picture under 2 MB.', 'access_denied');
  return null;
end;
$$;

-- A key the app uses (dish, ingredient, category, station ...)
create or replace function public.gebeta_bo_key(v jsonb, maxlen integer default 60) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(v) = 'string' and (v #>> '{}') ~ ('^[a-z0-9][a-z0-9-]{0,' || (maxlen - 1) || '}$')
              then v #>> '{}' end;
$$;

-- A list input: missing or null is [], anything but a list (or a list over `maxlen`) is refused
create or replace function public.gebeta_bo_array(v jsonb, maxlen integer default 200) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(v) <> 'array' then
    perform public.gebeta_bo_bad();
  end if;
  if jsonb_array_length(v) > maxlen then
    perform public.gebeta_bo_bad();
  end if;
  return v;
end;
$$;

-- ============================================================================================
-- Shared readers: the catalogue, stock, purchasing, the branch's public page, the team
-- ============================================================================================

-- Portions on hand per (active) ingredient, as Odoo's gebeta_stock_levels
create or replace function public.gebeta_bo_stock_levels(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(i.key, coalesce(st.on_hand, 0)::float8), '{}'::jsonb)
  from public.ingredients i left join public.ingredient_stock st on st.ingredient_id = i.id
  where i.branch_id = p_branch and i.active;
$$;

-- An ingredient as the app keeps it, with its preferred supplier and price per portion (birr)
create or replace function public.gebeta_bo_ingredient_json(i public.ingredients) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', i.key,
    'name', jsonb_build_object('en', i.name ->> 'en', 'am', coalesce(nullif(i.name ->> 'am', ''), i.name ->> 'en')),
    'low', i.low_level::float8,
    'full', i.full_level::float8,
    'kind', i.kind,
    'supplier', (select su.supplier_id::text from public.ingredient_supply su where su.ingredient_id = i.id and su.supplier_id is not null),
    'cost', (select public.gebeta_birr(su.cost)::float8 from public.ingredient_supply su where su.ingredient_id = i.id and su.supplier_id is not null));
$$;

-- A dish in the app's shape (Odoo's gebeta_dish): price in birr
create or replace function public.gebeta_bo_dish_json(d public.dishes) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', d.key, 'name', d.name, 'desc', d.description, 'story', d.story,
    'price', public.gebeta_birr(d.price)::float8, 'category', d.category, 'available', d.available,
    'options', d.options, 'upgrades', d.upgrades, 'recipe', d.recipe, 'art', d.art, 'gallery', d.gallery)
    || case when d.photo is not null then jsonb_build_object('photo', d.photo) else '{}'::jsonb end;
$$;

-- Everything a phone needs for the branch's menu (Odoo's gebeta_catalogue):
-- { menu, ingredients, stock, settings, stamp }. Replaces part 2's first version (same name, used
-- by /gebeta/poll), adding each ingredient's supplier and price as Odoo's catalogue did, so poll
-- and the back-office routes answer the same catalogue with the same stamp.
create or replace function public.gebeta_catalogue_json(p_branch bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  data jsonb;
begin
  data := jsonb_build_object(
    'menu', coalesce((select jsonb_agg(public.gebeta_bo_dish_json(d) order by d.sequence, d.id)
                      from public.dishes d where d.branch_id = p_branch and not d.archived), '[]'::jsonb),
    'ingredients', coalesce((select jsonb_agg(public.gebeta_bo_ingredient_json(i) order by i.sequence, i.id)
                             from public.ingredients i where i.branch_id = p_branch and i.active), '[]'::jsonb),
    'stock', public.gebeta_bo_stock_levels(p_branch),
    'settings', public.gebeta_settings(p_branch));
  return data || jsonb_build_object('stamp', md5(data::text));
end;
$$;

-- What the public directory shows about a branch (Odoo's gebeta_public), plus its logo
create or replace function public.gebeta_bo_branch_public(b public.branches) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.key,
    'name', jsonb_build_object('en', b.name ->> 'en', 'am', coalesce(nullif(b.name ->> 'am', ''), b.name ->> 'en')),
    'open', coalesce((public.gebeta_default_settings() || b.settings) -> 'open', 'true'::jsonb),
    'takeaway', coalesce((public.gebeta_default_settings() || b.settings) -> 'takeaway', 'true'::jsonb),
    'area', coalesce(b.area, '{"en": "", "am": ""}'::jsonb),
    'cuisine', coalesce(b.cuisine, '{"en": "", "am": ""}'::jsonb),
    'address', coalesce(b.address, ''),
    'lat', nullif(b.lat, 0)::float8,
    'lng', nullif(b.lng, 0)::float8,
    'cover', b.cover_url,
    'logo', b.logo_url);
$$;

-- Staff ID -> the stations they cover (Odoo's gebeta_station_map)
create or replace function public.gebeta_bo_station_map(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(x.staff_id, x.stations), '{}'::jsonb)
  from (select s.staff_id, jsonb_agg(st.key order by st.sequence, st.id) as stations
        from public.station_members m
        join public.stations st on st.id = m.station_id
        join public.staff s on s.id = m.staff_id
        where m.branch_id = p_branch
        group by s.staff_id) x;
$$;

-- A staff member as their manager sees them (Odoo's gebeta_person)
create or replace function public.gebeta_bo_person_json(s public.staff) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', s.staff_id, 'name', s.name, 'roles', public.gebeta_role_list(s.roles),
                            'phone', coalesce(s.phone, ''), 'active', s.active);
$$;

create or replace function public.gebeta_bo_team(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.gebeta_bo_person_json(s) order by s.name, s.staff_id), '[]'::jsonb)
  from public.staff s where s.branch_id = p_branch;
$$;

-- A kitchen stock report (Odoo's gebeta.stock.report gebeta_data)
create or replace function public.gebeta_bo_stock_report_json(r public.stock_reports) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', r.id,
    'ingredient', i.key,
    'name', i.name ->> 'en',
    'kind', r.kind,
    'counted', coalesce(r.counted, 0)::float8,
    'note', coalesce(r.note, ''),
    'state', r.state,
    'reportedBy', (select s.name from public.staff s where s.id = r.reported_by),
    'date', to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
  from public.ingredients i where i.id = r.ingredient_id;
$$;

create or replace function public.gebeta_bo_stock_report_list(p_branch bigint, p_state text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.gebeta_bo_stock_report_json(x) order by x.created_at desc, x.id desc), '[]'::jsonb)
  from (select * from public.stock_reports r where r.branch_id = p_branch and r.state = p_state
        order by r.created_at desc, r.id desc limit 100) x;
$$;

-- Purchasing
create or replace function public.gebeta_bo_supplier_json(su public.suppliers) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', su.id::text, 'name', su.name, 'phone', coalesce(su.phone, ''),
                            'tin', coalesce(su.tin, ''), 'note', coalesce(su.note, ''));
$$;

create or replace function public.gebeta_bo_po_json(po public.purchase_orders) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', po.number,
    'supplier', (select public.gebeta_bo_supplier_json(su) from public.suppliers su where su.id = po.supplier_id),
    'state', po.state,
    'createdAt', public.gebeta_ms(po.created_at),
    'orderedAt', case when po.ordered_at is not null then public.gebeta_ms(po.ordered_at) end,
    'lines', coalesce((select jsonb_agg(jsonb_build_object(
                         'ingredient', i.key,
                         'name', jsonb_build_object('en', i.name ->> 'en', 'am', coalesce(nullif(i.name ->> 'am', ''), i.name ->> 'en')),
                         'qty', l.qty::float8, 'received', l.received::float8, 'price', public.gebeta_birr(l.price)::float8) order by l.id)
                       from public.purchase_order_lines l join public.ingredients i on i.id = l.ingredient_id
                       where l.order_id = po.id), '[]'::jsonb),
    'total', public.gebeta_birr(po.total)::float8,
    'expecting', po.expecting);
$$;

-- { suppliers, orders, suggestions } (Odoo's gebeta_purchasing)
create or replace function public.gebeta_bo_purchasing_state(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with recent as (
    select * from public.purchase_orders o where o.branch_id = p_branch order by o.id desc limit 40
  ), coming as (
    -- What's already on its way counts, so a low item isn't suggested twice
    select l.ingredient_id, sum(greatest(l.qty - l.received, 0)) as qty
    from public.purchase_order_lines l join recent o on o.id = l.order_id
    where o.state in ('draft', 'ordered', 'partial')
    group by l.ingredient_id
  ), cand as (
    select i.id, i.sequence, i.key, i.name, i.low_level, i.full_level,
           coalesce(st.on_hand, 0) as on_hand, coalesce(c.qty, 0) as coming,
           su.supplier_id, su.cost
    from public.ingredients i
    left join public.ingredient_stock st on st.ingredient_id = i.id
    left join coming c on c.ingredient_id = i.id
    left join public.ingredient_supply su on su.ingredient_id = i.id
    where i.branch_id = p_branch and i.active
  ), sug as (
    select *, on_hand + coming as have from cand
    where on_hand + coming <= low_level and full_level > on_hand + coming
  ), grouped as (
    select supplier_id, min(sequence) as first_seq, min(id) as first_id,
           jsonb_agg(jsonb_build_object(
             'ingredient', key,
             'name', jsonb_build_object('en', name ->> 'en', 'am', coalesce(nullif(name ->> 'am', ''), name ->> 'en')),
             'onHand', on_hand::float8, 'coming', coming::float8,
             'qty', round(full_level - have)::float8,
             'price', coalesce(public.gebeta_birr(cost), 0)::float8) order by sequence, id) as lines
    from sug group by supplier_id
  )
  select jsonb_build_object(
    'suppliers', coalesce((select jsonb_agg(public.gebeta_bo_supplier_json(su) order by su.name, su.id)
                           from public.suppliers su where su.branch_id = p_branch and su.active), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(public.gebeta_bo_po_json(o) order by o.id desc) from recent o), '[]'::jsonb),
    'suggestions', coalesce((select jsonb_agg(jsonb_build_object('supplier', g.supplier_id::text, 'lines', g.lines) order by g.first_seq, g.first_id)
                             from grouped g), '[]'::jsonb));
$$;

create or replace function public.gebeta_bo_purchasing_answer(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('purchasing', public.gebeta_bo_purchasing_state(p_branch), 'stock', public.gebeta_bo_stock_levels(p_branch));
$$;

-- One of the branch's suppliers by its id ("12" or 12). Another branch's supplier is unknown here.
create or replace function public.gebeta_bo_find_supplier(p_branch bigint, v jsonb) returns public.suppliers
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  t text := public.gebeta_bo_text(v, 20);
  su public.suppliers;
begin
  if t ~ '^[0-9]{1,15}$' then
    select * into su from public.suppliers where id = t::bigint and branch_id = p_branch;
  end if;
  if su.id is null then
    perform public.gebeta_error('Unknown supplier.', 'not_found');
  end if;
  return su;
end;
$$;

-- One of the branch's active ingredients by key, or not_found
create or replace function public.gebeta_bo_find_ingredient(p_branch bigint, v jsonb) returns public.ingredients
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  i public.ingredients;
begin
  select * into i from public.ingredients where branch_id = p_branch and key = public.gebeta_bo_key(v) and active;
  if i.id is null then
    perform public.gebeta_error('Unknown ingredient.', 'not_found');
  end if;
  return i;
end;
$$;

-- ============================================================================================
-- Settings lists (categories, stations, payment services)
-- ============================================================================================

-- Odoo's starting set, for a branch that has none yet
create or replace function public.gebeta_bo_default_lists() returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select '{
    "categories": [
      {"id": "mains", "name": {"en": "Mains", "am": "ዋና ምግቦች"}, "drink": false},
      {"id": "fasting", "name": {"en": "Fasting", "am": "የጾም"}, "drink": false},
      {"id": "combos", "name": {"en": "Combos", "am": "ጥምር"}, "drink": false},
      {"id": "international", "name": {"en": "International", "am": "ዓለም አቀፍ"}, "drink": false},
      {"id": "drinks", "name": {"en": "Drinks", "am": "መጠጦች"}, "drink": true}],
    "stations": [
      {"id": "hot", "name": {"en": "Hot kitchen", "am": "ትኩስ ወጥ ቤት"}, "categories": ["mains", "combos", "international"]},
      {"id": "fasting", "name": {"en": "Fasting dishes", "am": "የጾም ምግቦች"}, "categories": ["fasting"]},
      {"id": "drinks", "name": {"en": "Coffee & drinks", "am": "ቡና እና መጠጦች"}, "categories": ["drinks"]}],
    "providers": [
      {"id": "telebirr", "name": "telebirr", "account": ""},
      {"id": "cbebirr", "name": "CBE Birr", "account": ""},
      {"id": "bank", "name": "Bank transfer", "account": ""}]
  }'::jsonb;
$$;

-- A list the manager edits, checked and trimmed (Odoo's _gebeta_list)
create or replace function public.gebeta_bo_list(p_key text, v jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  row_ jsonb;
  rid text;
  seen text[] := '{}';
  rows_ jsonb := '[]'::jsonb;
  en text;
  cats jsonb;
begin
  if v is null or jsonb_typeof(v) <> 'array' or jsonb_array_length(v) = 0 or jsonb_array_length(v) > 50 then
    perform public.gebeta_error('Keep at least one in the list.', 'access_denied');
  end if;
  for row_ in select * from jsonb_array_elements(v) loop
    if jsonb_typeof(row_) <> 'object' then
      row_ := '{}'::jsonb;
    end if;
    rid := public.gebeta_bo_key(row_ -> 'id', 40);
    if rid is null or rid = any(seen) then
      perform public.gebeta_error('Each entry needs its own short id.', 'access_denied');
    end if;
    seen := seen || rid;
    if p_key = 'providers' then
      en := public.gebeta_bo_text(row_ -> 'name', 40);
      if en = '' then
        perform public.gebeta_error('Each entry needs a name.', 'access_denied');
      end if;
      rows_ := rows_ || jsonb_build_array(jsonb_build_object('id', rid, 'name', en, 'account', public.gebeta_bo_text(row_ -> 'account', 60)));
      continue;
    end if;
    en := case when jsonb_typeof(row_ -> 'name') = 'object' then public.gebeta_bo_text(row_ -> 'name' -> 'en', 40) else '' end;
    if en = '' then
      perform public.gebeta_error('Each entry needs a name.', 'access_denied');
    end if;
    if p_key = 'categories' then
      rows_ := rows_ || jsonb_build_array(jsonb_build_object('id', rid, 'name', public.gebeta_bo_pair(row_ -> 'name', 40), 'drink', public.gebeta_bo_truthy(row_ -> 'drink')));
    else
      if row_ ? 'categories' and jsonb_typeof(row_ -> 'categories') not in ('array', 'null') then
        perform public.gebeta_bo_bad();
      end if;
      select coalesce(jsonb_agg(left(c, 40)), '[]'::jsonb) into cats
      from (select c from jsonb_array_elements_text(case when jsonb_typeof(row_ -> 'categories') = 'array' then row_ -> 'categories' else '[]'::jsonb end) c limit 50) x;
      rows_ := rows_ || jsonb_build_array(jsonb_build_object('id', rid, 'name', public.gebeta_bo_pair(row_ -> 'name', 40), 'categories', cats));
    end if;
  end loop;
  return rows_;
end;
$$;

-- Stores one list: rows kept in order, new ones added, the rest removed (Odoo's _gebeta_store)
create or replace function public.gebeta_bo_store_list(p_branch bigint, p_key text, p_rows jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
  v_station bigint;
  keys_ text[] := array(select x ->> 'id' from jsonb_array_elements(p_rows) x);
begin
  for r in select x.value as row_, x.ordinality as seq from jsonb_array_elements(p_rows) with ordinality x loop
    if p_key = 'categories' then
      insert into public.categories as c (branch_id, key, name, drink, sequence)
      values (p_branch, r.row_ ->> 'id', r.row_ -> 'name', (r.row_ ->> 'drink')::boolean, r.seq)
      on conflict (branch_id, key) do update set name = excluded.name, drink = excluded.drink, sequence = excluded.sequence;
    elsif p_key = 'providers' then
      insert into public.payment_providers as pp (branch_id, key, name, account, sequence)
      values (p_branch, r.row_ ->> 'id', r.row_ ->> 'name', coalesce(r.row_ ->> 'account', ''), r.seq)
      on conflict (branch_id, key) do update set name = excluded.name, account = excluded.account, sequence = excluded.sequence;
    else
      insert into public.stations as s (branch_id, key, name, sequence)
      values (p_branch, r.row_ ->> 'id', r.row_ -> 'name', r.seq)
      on conflict (branch_id, key) do update set name = excluded.name, sequence = excluded.sequence
      returning s.id into v_station;
      delete from public.station_categories where station_id = v_station;
      insert into public.station_categories (branch_id, station_id, category_id)
      select p_branch, v_station, c.id from public.categories c
      where c.branch_id = p_branch and c.key in (select jsonb_array_elements_text(r.row_ -> 'categories'));
    end if;
  end loop;
  if p_key = 'categories' then
    delete from public.categories where branch_id = p_branch and key <> all(keys_);
  elsif p_key = 'providers' then
    delete from public.payment_providers where branch_id = p_branch and key <> all(keys_);
  else
    delete from public.stations where branch_id = p_branch and key <> all(keys_);
  end if;
end;
$$;

-- A branch that never saved its lists gets the starting set (Odoo's gebeta_ensure_lists)
create or replace function public.gebeta_bo_ensure_lists(p_branch bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.categories where branch_id = p_branch) then
    perform public.gebeta_bo_store_list(p_branch, 'categories', public.gebeta_bo_default_lists() -> 'categories');
  end if;
  if not exists (select 1 from public.stations where branch_id = p_branch) then
    perform public.gebeta_bo_store_list(p_branch, 'stations', public.gebeta_bo_default_lists() -> 'stations');
  end if;
  if not exists (select 1 from public.payment_providers where branch_id = p_branch) then
    perform public.gebeta_bo_store_list(p_branch, 'providers', public.gebeta_bo_default_lists() -> 'providers');
  end if;
end;
$$;

-- ============================================================================================
-- Guest updates (settings.posts)
-- ============================================================================================

create or replace function public.gebeta_bo_post_json(bp public.branch_posts) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', bp.key, 'kind', bp.kind, 'title', bp.title, 'body', bp.body, 'percent', bp.percent,
    'dishId', bp.dish_key, 'until', to_char(bp.until, 'YYYY-MM-DD'), 'photo', bp.photo, 'hidden', bp.hidden,
    'at', public.gebeta_ms(bp.created_at));
$$;

-- The branch's posts: all of them for its own staff, only the live ones (not hidden, not past
-- their last day in the branch's time zone) for anyone else
create or replace function public.gebeta_bo_posts(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.gebeta_bo_post_json(bp) order by bp.sequence, bp.id), '[]'::jsonb)
  from public.branch_posts bp join public.branches b on b.id = bp.branch_id
  where bp.branch_id = p_branch
    and (exists (select 1 from public.staff s where s.user_id = auth.uid() and s.branch_id = p_branch and s.active)
         or (not bp.hidden and (bp.until is null or bp.until >= (now() at time zone b.timezone)::date)));
$$;

-- Replaces the branch's posts with the manager's list (at most 30), each field checked
create or replace function public.gebeta_bo_store_posts(p_branch bigint, v jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
  v_key text;
  v_kind text;
  v_title text;
  v_percent numeric;
  v_dish text;
  v_until text;
  v_date date;
  v_photo text;
  v_at numeric;
  keys_ text[] := '{}';
  before_ text[];
begin
  if v is null or jsonb_typeof(v) <> 'array' then
    perform public.gebeta_bo_bad();
  end if;
  if jsonb_array_length(v) > 30 then
    perform public.gebeta_error('Keep at most 30 updates.', 'access_denied');
  end if;
  select coalesce(array_agg(key order by key), '{}') into before_ from public.branch_posts where branch_id = p_branch;
  for r in select x.value as post, x.ordinality as seq from jsonb_array_elements(v) with ordinality x loop
    if jsonb_typeof(r.post) <> 'object' then
      perform public.gebeta_bo_bad();
    end if;
    v_key := public.gebeta_bo_text(r.post -> 'id', 65);
    if v_key !~ '^[A-Za-z0-9_-]{1,64}$' or v_key = any(keys_) then
      perform public.gebeta_error('Each update needs its own id.', 'access_denied');
    end if;
    keys_ := keys_ || v_key;
    v_kind := public.gebeta_bo_text(r.post -> 'kind', 10);
    if v_kind not in ('offer', 'dish', 'news') then
      perform public.gebeta_error('An update is an offer, a dish or news.', 'access_denied');
    end if;
    v_title := public.gebeta_bo_text(r.post -> 'title', 200);
    if v_title = '' or char_length(v_title) > 80 then
      perform public.gebeta_error('Give each update a title of up to 80 characters.', 'access_denied');
    end if;
    if char_length(public.gebeta_bo_text(r.post -> 'body', 1000)) > 400 then
      perform public.gebeta_error('Keep each update’s text under 400 characters.', 'access_denied');
    end if;
    v_percent := public.gebeta_bo_num(r.post -> 'percent');
    if v_percent is not null and (v_percent <> trunc(v_percent) or v_percent < 1 or v_percent > 90) then
      perform public.gebeta_error('An offer is 1 to 90 percent off.', 'access_denied');
    end if;
    v_dish := nullif(public.gebeta_bo_text(r.post -> 'dishId', 60), '');
    if v_dish is not null and not exists (select 1 from public.dishes where branch_id = p_branch and key = v_dish and not archived) then
      perform public.gebeta_error('Unknown dish.', 'not_found');
    end if;
    v_until := nullif(public.gebeta_bo_text(r.post -> 'until', 20), '');
    v_date := null;
    if v_until is not null then
      if v_until !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        perform public.gebeta_error('Give the last day as YYYY-MM-DD.', 'access_denied');
      end if;
      begin
        v_date := v_until::date;
      exception when others then
        perform public.gebeta_error('Give the last day as YYYY-MM-DD.', 'access_denied');
      end;
      if to_char(v_date, 'YYYY-MM-DD') <> v_until or v_date > current_date + 3650 then
        perform public.gebeta_error('Give the last day as YYYY-MM-DD.', 'access_denied');
      end if;
    end if;
    v_photo := null;
    if r.post -> 'photo' is not null and jsonb_typeof(r.post -> 'photo') <> 'null' then
      if jsonb_typeof(r.post -> 'photo') <> 'string' or length(r.post ->> 'photo') > 2100000
         or (r.post ->> 'photo') !~ '^data:image/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$' then
        perform public.gebeta_error('Use a JPEG, PNG or WebP picture under 1.5 MB.', 'access_denied');
      end if;
      v_photo := r.post ->> 'photo';
    end if;
    v_at := case when jsonb_typeof(r.post -> 'at') = 'number' then (r.post ->> 'at')::numeric end;  -- milliseconds
    insert into public.branch_posts as bp (branch_id, key, kind, title, body, percent, dish_key, until, photo, hidden, sequence, created_at)
    values (p_branch, v_key, v_kind, v_title, public.gebeta_bo_text(r.post -> 'body', 400), v_percent::integer, v_dish, v_date, v_photo,
            public.gebeta_bo_truthy(r.post -> 'hidden'), r.seq,
            case when v_at between 946684800000 and public.gebeta_ms(now()) + 86400000 then to_timestamp(v_at / 1000.0) else now() end)
    on conflict (branch_id, key) do update set
      kind = excluded.kind, title = excluded.title, body = excluded.body, percent = excluded.percent, dish_key = excluded.dish_key,
      until = excluded.until, photo = excluded.photo, hidden = excluded.hidden, sequence = excluded.sequence;
  end loop;
  delete from public.branch_posts where branch_id = p_branch and key <> all(keys_);
  perform public.gebeta_audit('guest updates saved', null, p_branch, jsonb_build_object(
    'count', cardinality(keys_),
    'added', to_jsonb(array(select k from unnest(keys_) k where k <> all(before_))),
    'removed', to_jsonb(array(select k from unnest(before_) k where k <> all(keys_)))));
end;
$$;

-- Part 1's settings reader, now with the guest updates: the same object as Odoo's
-- gebeta_get_settings() (scalars plus categories, stations, providers) and posts
create or replace function public.gebeta_settings(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public.gebeta_default_settings()
    || coalesce((select b.settings - 'categories' - 'stations' - 'providers' - 'posts' from public.branches b where b.id = p_branch), '{}'::jsonb)
    || jsonb_build_object(
      'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.key, 'name', c.name, 'drink', c.drink) order by c.sequence, c.id)
                              from public.categories c where c.branch_id = p_branch), '[]'::jsonb),
      'stations', coalesce((select jsonb_agg(jsonb_build_object('id', s.key, 'name', s.name, 'categories',
                                coalesce((select jsonb_agg(c.key order by c.sequence, c.id)
                                          from public.station_categories sc join public.categories c on c.id = sc.category_id
                                          where sc.station_id = s.id), '[]'::jsonb)) order by s.sequence, s.id)
                            from public.stations s where s.branch_id = p_branch), '[]'::jsonb),
      'providers', coalesce((select jsonb_agg(jsonb_build_object('id', pp.key, 'name', pp.name, 'account', pp.account) order by pp.sequence, pp.id)
                             from public.payment_providers pp where pp.branch_id = p_branch), '[]'::jsonb),
      'posts', public.gebeta_bo_posts(p_branch));
$$;

-- ============================================================================================
-- Passwords and PINs
-- ============================================================================================

-- Why a new staff password is refused, or null when it is fine
create or replace function public.gebeta_bo_password_problem(p_password text, p_staff_id text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  low text := lower(coalesce(p_password, ''));
begin
  if length(coalesce(p_password, '')) < 10 then
    return 'Use a password of at least 10 characters.';
  end if;
  if length(p_password) > 72 then
    return 'Use a password of at most 72 characters.';
  end if;
  if p_staff_id <> '' and (position(lower(p_staff_id) in low) > 0 or position(replace(lower(p_staff_id), '-', '') in low) > 0) then
    return 'Don’t put the staff ID in the password.';
  end if;
  if low ~ '^(.)\1*$' or low in (
       'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd123', '1234567890', '0123456789',
       '12345678910', '1234512345', '0987654321', '1111111111', '0000000000', '1122334455', 'qwertyuiop', 'qwerty1234',
       'qwerty12345', '1q2w3e4r5t', 'asdfghjkl1', 'iloveyou12', 'letmein123', 'welcome123', 'welcome1234', 'admin12345',
       'administrator', 'abc1234567', 'abcdefghij', 'changeme123', 'football12', 'sunshine12', 'princess12', 'monkey1234',
       'ethiopia123', 'ethiopia1234', 'addisababa', 'addisababa1', 'habesha123', 'habesha1234', 'gebeta1234', 'gebeta12345',
       'rmg1234567', 'demo123456', 'demo1234567', 'restaurant', 'restaurant1', 'manager123', 'manager1234', 'waiter1234',
       'kitchen123', 'cashier123', 'staff12345') then
    return 'This password is too easy to guess. Pick another.';
  end if;
  return null;
end;
$$;

-- ============================================================================================
-- Routes: menu, ingredients, stock
-- ============================================================================================

-- /gebeta/menu/save {item}: a manager creates or edits a dish. Answers the catalogue.
create or replace function public.gebeta_menu_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  item jsonb := p -> 'item';
  v_key text;
  v_en text;
  v_price numeric;
  v_old public.dishes;
  v_cat text;
  v_desc jsonb;
  v_story jsonb;
  v_options jsonb;
  v_upgrades jsonb;
  v_recipe jsonb := '[]'::jsonb;
  v_photo text;
  v_gallery jsonb := '[]'::jsonb;
  v_uploads integer := 0;
  v_img text;
  r jsonb;
  v_ing text;
begin
  perform public.gebeta_need(s, array['manager']);
  if item is null or jsonb_typeof(item) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  v_key := public.gebeta_bo_key(item -> 'id', 60);
  if v_key is null then
    perform public.gebeta_error('A dish needs a short id of letters, numbers and dashes.', 'access_denied');
  end if;
  v_en := case when jsonb_typeof(item -> 'name') = 'object' then public.gebeta_bo_text(item -> 'name' -> 'en', 120) else '' end;
  if v_en = '' then
    perform public.gebeta_error('A dish needs a name.', 'access_denied');
  end if;
  v_price := coalesce(public.gebeta_bo_num(item -> 'price'), 0);
  if v_price < 0 then
    perform public.gebeta_error('A price can’t be negative.', 'access_denied');
  end if;
  if v_price > 10000000 then
    perform public.gebeta_error('Check the price.', 'access_denied');
  end if;

  select * into v_old from public.dishes where branch_id = s.branch_id and key = v_key;
  v_cat := nullif(public.gebeta_bo_text(item -> 'category', 40), '');
  -- A new category must be one of the branch's (a dish may keep one the manager since removed)
  if v_cat is not null and v_cat is distinct from v_old.category and not exists (select 1 from public.categories where branch_id = s.branch_id and key = v_cat) then
    perform public.gebeta_error('Unknown menu category.', 'not_found');
  end if;
  v_desc := case when jsonb_typeof(item -> 'desc') = 'object' then public.gebeta_bo_pair(item -> 'desc', 1000) end;
  v_story := case when jsonb_typeof(item -> 'story') = 'object' then public.gebeta_bo_pair(item -> 'story', 4000) end;

  -- Choices (a combo's sides, a size): an object with a label and up to 50 choices
  v_options := item -> 'options';
  if v_options is not null and jsonb_typeof(v_options) = 'null' then
    v_options := null;
  end if;
  if v_options is not null then
    if jsonb_typeof(v_options) <> 'object' or length(v_options::text) > 20000 then
      perform public.gebeta_bo_bad();
    end if;
    perform public.gebeta_bo_array(v_options -> 'choices', 50);
  end if;

  -- Extras: up to 50, each one's ingredient from this branch's stock control
  v_upgrades := public.gebeta_bo_array(item -> 'upgrades', 50);
  if length(v_upgrades::text) > 20000 then
    perform public.gebeta_bo_bad();
  end if;
  for r in select * from jsonb_array_elements(v_upgrades) loop
    if jsonb_typeof(r) <> 'object' then
      perform public.gebeta_bo_bad();
    end if;
    if public.gebeta_bo_num(r -> 'price') < 0 then
      perform public.gebeta_error('A price can’t be negative.', 'access_denied');
    end if;
    v_ing := nullif(public.gebeta_bo_text(r -> 'ing', 60), '');
    if v_ing is not null and not exists (select 1 from public.ingredients where branch_id = s.branch_id and key = v_ing and active) then
      perform public.gebeta_error(format('The recipe uses an ingredient that isn’t in stock control: %s', v_ing), 'access_denied');
    end if;
  end loop;

  -- The recipe: every ingredient must be one of this branch's
  for r in select * from jsonb_array_elements(public.gebeta_bo_array(item -> 'recipe', 100)) loop
    v_ing := case when jsonb_typeof(r) = 'object' then public.gebeta_bo_text(r -> 'ing', 60) else '' end;
    if not exists (select 1 from public.ingredients where branch_id = s.branch_id and key = v_ing and active) then
      perform public.gebeta_error(format('The recipe uses an ingredient that isn’t in stock control: %s', v_ing), 'access_denied');
    end if;
    v_recipe := v_recipe || jsonb_build_array(jsonb_build_object('ing', v_ing)
      || case when public.gebeta_bo_truthy(r -> 'optional') then '{"optional": true}'::jsonb else '{}'::jsonb end);
  end loop;

  -- Photos: an upload (data URL) or a web address; up to 3 new uploads and 10 photos in the gallery
  v_photo := public.gebeta_bo_image(item -> 'photo');
  for r in select * from jsonb_array_elements(public.gebeta_bo_array(item -> 'gallery', 20)) loop
    v_img := public.gebeta_bo_image(r);
    continue when v_img is null;
    if v_img like 'data:%' then
      v_uploads := v_uploads + 1;
      continue when v_uploads > 3;
    end if;
    continue when jsonb_array_length(v_gallery) >= 10;
    v_gallery := v_gallery || to_jsonb(v_img);
  end loop;

  insert into public.dishes as d (branch_id, key, name, description, story, price, category, available, archived,
                                  options, upgrades, recipe, art, photo, gallery, sequence)
  values (s.branch_id, v_key,
          jsonb_build_object('en', v_en, 'am', coalesce(nullif(public.gebeta_bo_text(item -> 'name' -> 'am', 120), ''), v_en)),
          v_desc, v_story, public.gebeta_santim(v_price), v_cat,
          case when jsonb_typeof(item -> 'available') = 'boolean' then (item ->> 'available')::boolean else true end,
          false, v_options, v_upgrades, v_recipe, nullif(public.gebeta_bo_text(item -> 'art', 40), ''), v_photo, v_gallery,
          coalesce((select max(sequence) + 1 from public.dishes where branch_id = s.branch_id), 1))
  on conflict (branch_id, key) do update set
    name = excluded.name, description = excluded.description, story = excluded.story, price = excluded.price,
    category = excluded.category, available = excluded.available, archived = false, options = excluded.options,
    upgrades = excluded.upgrades, recipe = excluded.recipe, art = excluded.art, photo = excluded.photo, gallery = excluded.gallery;

  if v_old.id is null then
    perform public.gebeta_audit('dish added', v_key, s.branch_id, jsonb_build_object('price', v_price));
  elsif v_old.price <> public.gebeta_santim(v_price) then
    perform public.gebeta_audit('price changed', v_key, s.branch_id,
      jsonb_build_object('from', public.gebeta_birr(v_old.price), 'to', public.gebeta_birr(public.gebeta_santim(v_price))));
  end if;
  return public.gebeta_catalogue_json(s.branch_id);
end;
$$;

-- /gebeta/menu/delete {id}: archived, so past bills still point at it
create or replace function public.gebeta_menu_delete(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_key text := public.gebeta_bo_key(p -> 'id', 60);
begin
  perform public.gebeta_need(s, array['manager']);
  update public.dishes set archived = true where branch_id = s.branch_id and key = v_key and not archived;
  if not found then
    perform public.gebeta_error('Unknown dish.', 'not_found');
  end if;
  perform public.gebeta_audit('dish removed', v_key, s.branch_id);
  return public.gebeta_catalogue_json(s.branch_id);
end;
$$;

-- /gebeta/ingredient/save {ingredient, start}: a new ingredient may come with its starting count
create or replace function public.gebeta_ingredient_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  ing jsonb := p -> 'ingredient';
  v_key text;
  v_en text;
  v_low numeric;
  v_full numeric;
  v_kind text;
  v_start numeric;
  v_id bigint;
  v_new boolean;
begin
  perform public.gebeta_need(s, array['manager']);
  if ing is null or jsonb_typeof(ing) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  v_key := public.gebeta_bo_key(ing -> 'id', 60);
  if v_key is null then
    perform public.gebeta_error('An ingredient needs a short id of letters, numbers and dashes.', 'access_denied');
  end if;
  v_en := case when jsonb_typeof(ing -> 'name') = 'object' then public.gebeta_bo_text(ing -> 'name' -> 'en', 80) else '' end;
  if v_en = '' then
    perform public.gebeta_error('An ingredient needs a name.', 'access_denied');
  end if;
  v_low := coalesce(public.gebeta_bo_num(ing -> 'low'), 0);
  v_full := coalesce(public.gebeta_bo_num(ing -> 'full'), 0);
  if v_low < 0 or v_full <= v_low then
    perform public.gebeta_error('“Full at” must be more than “low at”.', 'access_denied');
  end if;
  if v_full > 1000000 then
    perform public.gebeta_bo_bad();
  end if;
  v_kind := coalesce(nullif(public.gebeta_bo_text(ing -> 'kind', 20), ''), 'other');
  if v_kind not in ('drinks', 'produce', 'meat', 'dairy', 'other') then
    perform public.gebeta_error('Unknown kind of ingredient.', 'access_denied');
  end if;
  v_start := public.gebeta_bo_num(p -> 'start');
  if v_start < 0 then
    perform public.gebeta_error('A count can’t be negative.', 'access_denied');
  end if;
  if v_start > 1000000 then
    perform public.gebeta_bo_bad();
  end if;

  v_new := not exists (select 1 from public.ingredients where branch_id = s.branch_id and key = v_key);
  if v_new and (select count(*) from public.ingredients where branch_id = s.branch_id) >= 1000 then
    perform public.gebeta_error('This branch has too many ingredients.', 'access_denied');
  end if;
  insert into public.ingredients as i (branch_id, key, name, kind, low_level, full_level, active, sequence)
  values (s.branch_id, v_key,
          jsonb_build_object('en', v_en, 'am', coalesce(nullif(public.gebeta_bo_text(ing -> 'name' -> 'am', 80), ''), v_en)),
          v_kind, v_low, v_full, true,
          coalesce((select max(sequence) + 1 from public.ingredients where branch_id = s.branch_id), 1))
  on conflict (branch_id, key) do update set
    name = excluded.name, kind = excluded.kind, low_level = excluded.low_level, full_level = excluded.full_level, active = true
  returning i.id into v_id;

  if v_new and v_start is not null and v_start > 0 then
    insert into public.stock_moves (branch_id, ingredient_id, kind, counted, reference, staff_id)
    values (s.branch_id, v_id, 'count', v_start, 'Starting stock', s.id);
    perform public.gebeta_audit('stock counted', v_key, s.branch_id, jsonb_build_object('from', 0, 'to', v_start));
  end if;
  return public.gebeta_catalogue_json(s.branch_id);
end;
$$;

-- /gebeta/ingredient/delete {id}: one still in a recipe or an extra stays; usedBy names those dishes
create or replace function public.gebeta_ingredient_delete(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_key text := public.gebeta_bo_key(p -> 'id', 60);
  v_users jsonb;
begin
  perform public.gebeta_need(s, array['manager']);
  select coalesce(jsonb_agg(coalesce(d.name, jsonb_build_object('en', d.key, 'am', d.key)) order by d.sequence, d.id), '[]'::jsonb)
  into v_users
  from public.dishes d
  where d.branch_id = s.branch_id and not d.archived
    and (d.recipe @> jsonb_build_array(jsonb_build_object('ing', v_key)) or d.upgrades @> jsonb_build_array(jsonb_build_object('ing', v_key)));
  if jsonb_array_length(v_users) = 0 then
    update public.ingredients set active = false where branch_id = s.branch_id and key = v_key and active;
    if found then
      perform public.gebeta_audit('ingredient removed', v_key, s.branch_id);
    end if;
  end if;
  return public.gebeta_catalogue_json(s.branch_id) || jsonb_build_object('usedBy', v_users);
end;
$$;

-- /gebeta/stock/set {ingredient, qty}: a manager's physical count
create or replace function public.gebeta_stock_set(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  i public.ingredients;
  v_qty numeric;
  v_before numeric;
begin
  perform public.gebeta_need(s, array['manager']);
  i := public.gebeta_bo_find_ingredient(s.branch_id, p -> 'ingredient');
  v_qty := public.gebeta_bo_num(p -> 'qty');
  if v_qty is null or v_qty > 1000000 then
    perform public.gebeta_bo_bad();
  end if;
  if v_qty < 0 then
    perform public.gebeta_error('A count can’t be negative.', 'access_denied');
  end if;
  select coalesce((select on_hand from public.ingredient_stock where ingredient_id = i.id), 0) into v_before;
  insert into public.stock_moves (branch_id, ingredient_id, kind, counted, reference, staff_id)
  values (s.branch_id, i.id, 'count', round(v_qty, 3), 'Stock count', s.id);
  perform public.gebeta_audit('stock counted', i.key, s.branch_id, jsonb_build_object('from', v_before, 'to', round(v_qty, 3)));
  return public.gebeta_catalogue_json(s.branch_id);
end;
$$;

-- /gebeta/stock/report {ingredient, kind, counted, note}: kitchen staff tell the manager
create or replace function public.gebeta_stock_report(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  i public.ingredients;
  v_kind text;
  v_counted numeric;
  r public.stock_reports;
begin
  perform public.gebeta_need(s, array['kitchen', 'barista', 'manager']);
  i := public.gebeta_bo_find_ingredient(s.branch_id, p -> 'ingredient');
  v_kind := public.gebeta_bo_text(p -> 'kind', 20);
  if v_kind not in ('low', 'missing', 'damaged', 'other') then
    perform public.gebeta_error('Choose a valid report type.', 'access_denied');
  end if;
  v_counted := greatest(0, least(coalesce(public.gebeta_bo_num(p -> 'counted'), 0), 1000000));
  -- A runaway screen can't fill the manager's list
  perform public.gebeta_hit('stock-report:' || s.id, 60, 600);
  insert into public.stock_reports (branch_id, ingredient_id, kind, counted, note, reported_by)
  values (s.branch_id, i.id, v_kind, round(v_counted, 3), public.gebeta_bo_text(p -> 'note', 500), s.id)
  returning * into r;
  return public.gebeta_bo_stock_report_json(r);
end;
$$;

-- /gebeta/stock/reports {state}
create or replace function public.gebeta_stock_reports(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['manager']);
  return jsonb_build_object('reports', public.gebeta_bo_stock_report_list(s.branch_id,
    coalesce(nullif(public.gebeta_bo_text(p -> 'state', 20), ''), 'open')));
end;
$$;

-- /gebeta/stock/report/resolve {report}: answers the open reports left
create or replace function public.gebeta_stock_report_resolve(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_id text := public.gebeta_bo_text(p -> 'report', 20);
begin
  perform public.gebeta_need(s, array['manager']);
  if v_id !~ '^[0-9]{1,15}$' then
    perform public.gebeta_bo_bad();
  end if;
  update public.stock_reports set state = 'resolved', resolved_by = s.id, resolved_at = now()
  where id = v_id::bigint and branch_id = s.branch_id;
  if not found then
    perform public.gebeta_error('Report not found.', 'not_found');
  end if;
  return jsonb_build_object('reports', public.gebeta_bo_stock_report_list(s.branch_id, 'open'));
end;
$$;

-- ============================================================================================
-- Routes: stations and settings
-- ============================================================================================

-- /gebeta/stations/save {stations: {staffId: [station keys]}}: who covers which station.
-- Replaces every station's cooks; answers the map as stored.
create or replace function public.gebeta_stations_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v jsonb := p -> 'stations';
begin
  perform public.gebeta_need(s, array['manager']);
  if v is null or jsonb_typeof(v) <> 'object' or (select count(*) from jsonb_object_keys(v)) > 500 then
    perform public.gebeta_error('The kitchen stations could not be read.', 'access_denied');
  end if;
  perform public.gebeta_bo_ensure_lists(s.branch_id);
  delete from public.station_members where branch_id = s.branch_id;
  insert into public.station_members (branch_id, station_id, staff_id)
  select distinct s.branch_id, st.id, m.id
  from jsonb_each(v) e
  join public.staff m on m.branch_id = s.branch_id and m.staff_id = left(e.key, 20) and m.active
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) k
  join public.stations st on st.branch_id = s.branch_id and st.key = left(k, 40);
  return public.gebeta_bo_station_map(s.branch_id);
end;
$$;

-- /gebeta/settings/save {settings}: only known settings, each of the right kind. Answers them all.
create or replace function public.gebeta_settings_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v jsonb := coalesce(nullif(p -> 'settings', 'null'::jsonb), '{}'::jsonb);
  defaults jsonb := public.gebeta_default_settings();
  cur jsonb;
  e record;
  n numeric;
  lo integer;
  hi integer;
  url text;
  k text;
begin
  perform public.gebeta_need(s, array['manager']);
  if jsonb_typeof(v) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  perform public.gebeta_bo_ensure_lists(s.branch_id);
  foreach k in array array['categories', 'stations', 'providers'] loop  -- categories first: stations point at them
    if v ? k then
      perform public.gebeta_bo_store_list(s.branch_id, k, public.gebeta_bo_list(k, v -> k));
    end if;
  end loop;
  if v ? 'posts' then
    perform public.gebeta_bo_store_posts(s.branch_id, v -> 'posts');
  end if;

  select defaults || (b.settings - 'categories' - 'stations' - 'providers' - 'posts') into cur from public.branches b where b.id = s.branch_id;
  for e in select * from jsonb_each(v) loop
    continue when not (defaults ? e.key) or e.key in ('categories', 'stations', 'providers', 'posts');
    if jsonb_typeof(defaults -> e.key) = 'boolean' then
      cur := cur || jsonb_build_object(e.key, public.gebeta_bo_truthy(e.value));
    elsif e.key in ('cancelMinutes', 'lateMinutes', 'undoMinutes', 'maxWaiting', 'maxQty') then
      lo := case e.key when 'lateMinutes' then 1 when 'maxWaiting' then 1 when 'maxQty' then 1 else 0 end;
      hi := case e.key when 'cancelMinutes' then 60 when 'lateMinutes' then 240 when 'undoMinutes' then 120 when 'maxWaiting' then 50 else 500 end;
      n := trunc(coalesce(public.gebeta_bo_num(e.value), 0));
      cur := cur || jsonb_build_object(e.key, greatest(lo, least(hi, n))::integer);
    else
      url := public.gebeta_bo_text(e.value, 200);
      if url <> '' and url !~ '^https?://[^\s"<>]+$' then
        perform public.gebeta_error('The public address starts with https://', 'access_denied');
      end if;
      cur := cur || jsonb_build_object(e.key, url);
    end if;
  end loop;
  update public.branches set settings = cur where id = s.branch_id;
  perform public.gebeta_audit('settings saved', null, s.branch_id, jsonb_build_object('keys', (select jsonb_agg(x) from jsonb_object_keys(v) x)));
  return public.gebeta_settings(s.branch_id);
end;
$$;

-- ============================================================================================
-- Route: the floor editor's save
-- ============================================================================================

-- /gebeta/floor/apply {changes}: a batch of floor changes. Each is tried on its own, so one refused
-- change doesn't block the rest. Answers { floor (as /gebeta/floor answers it), refused }.
-- Uses part 2's gebeta_floor_json() for the floor itself.
create or replace function public.gebeta_floor_apply(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  manager boolean := public.gebeta_has_role(s, array['manager']);
  changes jsonb := coalesce(nullif(p -> 'changes', 'null'::jsonb), '{}'::jsonb);
  refused jsonb := '[]'::jsonb;
  item jsonb;
  e record;
  v_what text;
  v_key text;
  v_name jsonb;
  v_area public.areas;
  v_table public.tables;
  v_before jsonb;
  v_waiter public.staff;
  v_seats integer;
  v_shape text;
  v_service text;
  v_tname text;
  f text;
  placed boolean;
begin
  if jsonb_typeof(changes) <> 'object' or length(changes::text) > 500000 then
    perform public.gebeta_bo_bad();
  end if;

  -- Areas first, so new tables can go into new areas
  for item in select * from jsonb_array_elements(case when jsonb_typeof(changes #> '{areas,upsert}') = 'array' then changes #> '{areas,upsert}' else '[]'::jsonb end) limit 200 loop
    v_what := 'Area ' || coalesce(left(item ->> 'id', 40), '');
    begin
      if not manager then perform public.gebeta_error('Only a manager can do this.', 'access_denied'); end if;
      v_key := public.gebeta_bo_key(item -> 'id', 40);
      if v_key is null then perform public.gebeta_error('An area needs a short id.', 'access_denied'); end if;
      v_name := case when jsonb_typeof(item -> 'name') = 'object' and public.gebeta_bo_text(item -> 'name' -> 'en', 40) <> ''
                     then public.gebeta_bo_pair(item -> 'name', 40) end;
      insert into public.areas as a (branch_id, key, name, sequence, active)
      values (s.branch_id, v_key, v_name, (select count(*) + 1 from public.areas where branch_id = s.branch_id and active), true)
      on conflict (branch_id, key) do update set name = excluded.name, active = true;
    exception when others then
      refused := refused || to_jsonb(v_what || ': ' || case when sqlstate = 'P0001' then sqlerrm else 'could not be saved' end);
    end;
  end loop;

  -- Tables
  for item in select * from jsonb_array_elements(case when jsonb_typeof(changes #> '{tables,upsert}') = 'array' then changes #> '{tables,upsert}' else '[]'::jsonb end) limit 500 loop
    v_what := 'Table ' || coalesce(nullif(left(item ->> 'name', 10), ''), left(item ->> 'id', 40), '');
    begin
      if jsonb_typeof(item) <> 'object' then perform public.gebeta_bo_bad(); end if;
      v_key := public.gebeta_bo_key(item -> 'id', 40);
      select t.* into v_table from public.tables t join public.areas a on a.id = t.area_id and a.active
      where t.branch_id = s.branch_id and t.key = v_key and t.active;
      if not manager then
        -- Staff may only switch a table between available and cleaning
        if v_table.id is null then perform public.gebeta_error('Only a manager can add tables.', 'access_denied'); end if;
        select jsonb_build_object('name', v_table.name, 'area', a.key, 'seats', v_table.seats, 'shape', v_table.shape,
                                  'x', v_table.x, 'y', v_table.y, 'w', v_table.w, 'h', v_table.h)
        into v_before from public.areas a where a.id = v_table.area_id;
        foreach f in array array['name', 'area', 'seats', 'shape', 'x', 'y', 'w', 'h'] loop
          if coalesce(v_before -> f, 'null'::jsonb) <> coalesce(item -> f, 'null'::jsonb) then
            perform public.gebeta_error('Only a manager can change this table.', 'access_denied');
          end if;
        end loop;
        if coalesce(item ->> 'service', 'available') not in ('available', 'cleaning') or v_table.service not in ('available', 'cleaning') then
          perform public.gebeta_error('Only a manager can change this table.', 'access_denied');
        end if;
        update public.tables set service = coalesce(item ->> 'service', 'available') where id = v_table.id;
      else
        select * into v_area from public.areas where branch_id = s.branch_id and key = public.gebeta_bo_text(item -> 'area', 40) and active;
        if v_area.id is null then perform public.gebeta_error('Unknown area.', 'not_found'); end if;
        v_tname := public.gebeta_bo_text(item -> 'name', 10);
        if v_tname !~ '^[A-Za-z0-9_-]{1,6}$' then
          perform public.gebeta_error('A table name is up to 6 letters, numbers, - or _.', 'access_denied');
        end if;
        if exists (select 1 from public.tables where branch_id = s.branch_id and active and lower(name) = lower(v_tname)
                   and id is distinct from v_table.id) then
          perform public.gebeta_error('Another table in this branch already has this name.', 'access_denied');
        end if;
        v_seats := coalesce(trunc(public.gebeta_bo_num(item -> 'seats')), 1)::integer;
        if v_seats < 1 or v_seats > 99 then perform public.gebeta_error('A table has 1 to 99 seats.', 'access_denied'); end if;
        v_shape := coalesce(nullif(public.gebeta_bo_text(item -> 'shape', 10), ''), 'square');
        if v_shape not in ('square', 'round', 'long', 'booth') then perform public.gebeta_bo_bad(); end if;
        v_service := coalesce(nullif(public.gebeta_bo_text(item -> 'service', 20), ''), 'available');
        if v_service not in ('available', 'cleaning', 'out') then perform public.gebeta_bo_bad(); end if;
        placed := public.gebeta_bo_num(item -> 'x') is not null and public.gebeta_bo_num(item -> 'y') is not null
                  and coalesce(public.gebeta_bo_num(item -> 'w'), 0) <> 0 and coalesce(public.gebeta_bo_num(item -> 'h'), 0) <> 0;
        if placed and greatest(abs(public.gebeta_bo_num(item -> 'x')), abs(public.gebeta_bo_num(item -> 'y')),
                               abs(public.gebeta_bo_num(item -> 'w')), abs(public.gebeta_bo_num(item -> 'h'))) > 100000 then
          perform public.gebeta_bo_bad();
        end if;
        if v_table.id is null then
          if v_key is null then perform public.gebeta_error('A table needs a short id.', 'access_denied'); end if;
          if (select count(*) from public.tables where branch_id = s.branch_id and active) >= 500 then
            perform public.gebeta_error('This branch has too many tables.', 'access_denied');
          end if;
          -- An archived table with the same key comes back
          select * into v_table from public.tables where branch_id = s.branch_id and key = v_key;
          if v_table.id is null then
            insert into public.tables (branch_id, area_id, key, name, seats, shape, service)
            values (s.branch_id, v_area.id, v_key, v_tname, v_seats, v_shape, v_service)
            returning * into v_table;
          end if;
        end if;
        update public.tables set
          area_id = v_area.id, name = v_tname, seats = v_seats, shape = v_shape, service = v_service, active = true,
          x = case when placed then round(public.gebeta_bo_num(item -> 'x'))::integer end,
          y = case when placed then round(public.gebeta_bo_num(item -> 'y'))::integer end,
          w = case when placed then round(public.gebeta_bo_num(item -> 'w'))::integer end,
          h = case when placed then round(public.gebeta_bo_num(item -> 'h'))::integer end
        where id = v_table.id;
      end if;
    exception when others then
      refused := refused || to_jsonb(v_what || ': ' || case when sqlstate = 'P0001' then sqlerrm else 'could not be saved' end);
    end;
  end loop;

  for item in select * from jsonb_array_elements(case when jsonb_typeof(changes #> '{tables,remove}') = 'array' then changes #> '{tables,remove}' else '[]'::jsonb end) limit 500 loop
    v_what := 'Remove table ' || coalesce(left(item #>> '{}', 40), '');
    begin
      if not manager then perform public.gebeta_error('Only a manager can do this.', 'access_denied'); end if;
      select * into v_table from public.tables where branch_id = s.branch_id and key = public.gebeta_bo_text(item, 40) and active;
      if v_table.id is not null then
        -- Guests still at the table (an open bill or food on its way) keep it in place
        if exists (select 1 from public.bills where table_id = v_table.id and status = 'open')
           or exists (select 1 from public.tickets where table_id = v_table.id and status in ('pending', 'accepted', 'preparing', 'ready')) then
          perform public.gebeta_error('This table has an open order. Settle it first.', 'access_denied');
        end if;
        update public.tables set active = false, waiter_id = null where id = v_table.id;
      end if;
    exception when others then
      refused := refused || to_jsonb(v_what || ': ' || case when sqlstate = 'P0001' then sqlerrm else 'could not be saved' end);
    end;
  end loop;

  for item in select * from jsonb_array_elements(case when jsonb_typeof(changes #> '{areas,remove}') = 'array' then changes #> '{areas,remove}' else '[]'::jsonb end) limit 200 loop
    v_what := 'Remove area ' || coalesce(left(item #>> '{}', 40), '');
    begin
      if not manager then perform public.gebeta_error('Only a manager can do this.', 'access_denied'); end if;
      select * into v_area from public.areas where branch_id = s.branch_id and key = public.gebeta_bo_text(item, 40) and active;
      if v_area.id is not null then
        if exists (select 1 from public.tables where area_id = v_area.id and active) then
          perform public.gebeta_error('Move its tables to another area first.', 'access_denied');
        end if;
        if (select count(*) from public.areas where branch_id = s.branch_id and active) < 2 then
          perform public.gebeta_error('A branch needs at least one area.', 'access_denied');
        end if;
        update public.areas set active = false where id = v_area.id;
      end if;
    exception when others then
      refused := refused || to_jsonb(v_what || ': ' || case when sqlstate = 'P0001' then sqlerrm else 'could not be saved' end);
    end;
  end loop;

  -- Waiter assignments: { table key: staff ID or null }
  for e in select * from jsonb_each(case when jsonb_typeof(changes -> 'assignments') = 'object' then changes -> 'assignments' else '{}'::jsonb end) limit 500 loop
    v_what := 'Assign table ' || left(e.key, 40);
    begin
      if not manager then perform public.gebeta_error('Only a manager can do this.', 'access_denied'); end if;
      select t.* into v_table from public.tables t join public.areas a on a.id = t.area_id and a.active
      where t.branch_id = s.branch_id and t.key = left(e.key, 40) and t.active;
      if v_table.id is null then perform public.gebeta_error('Unknown table.', 'not_found'); end if;
      v_waiter := null;
      if public.gebeta_bo_truthy(e.value) then
        select * into v_waiter from public.staff where branch_id = s.branch_id and staff_id = public.gebeta_bo_text(e.value, 20) and active;
        if v_waiter.id is null or not ('waiter' = any(v_waiter.roles)) then
          perform public.gebeta_error('That person is not a waiter in this branch.', 'access_denied');
        end if;
      end if;
      update public.tables set waiter_id = v_waiter.id where id = v_table.id;
    exception when others then
      refused := refused || to_jsonb(v_what || ': ' || case when sqlstate = 'P0001' then sqlerrm else 'could not be saved' end);
    end;
  end loop;

  return jsonb_build_object('floor', public.gebeta_floor_json(s.branch_id, s.id), 'refused', refused);
end;
$$;

-- ============================================================================================
-- Routes: the branch's own page
-- ============================================================================================

-- /gebeta/branch/mine: the signed-in person's restaurant, as the directory shows it
create or replace function public.gebeta_branch_mine(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  return (select public.gebeta_bo_branch_public(b) from public.branches b where b.id = s.branch_id);
end;
$$;

-- /gebeta/branch/place {values}: a manager's restaurant: its name {en, am}, cover photo and logo,
-- where it is and how guests see it. A photo of null goes back to the built-in picture.
create or replace function public.gebeta_branch_place(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v jsonb := coalesce(nullif(p -> 'values', 'null'::jsonb), '{}'::jsonb);
  b public.branches;
  v_en text;
  v_am text;
  lat numeric;
  lng numeric;
  v_img text;
begin
  perform public.gebeta_need(s, array['manager', 'owner']);
  if jsonb_typeof(v) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  select * into b from public.branches where id = s.branch_id for update;

  if v ? 'name' then
    -- {en, am} from the app; a plain name (Odoo's form, with nameAm) also works
    if jsonb_typeof(v -> 'name') = 'object' then
      v_en := public.gebeta_bo_text(v -> 'name' -> 'en', 80);
      v_am := public.gebeta_bo_text(v -> 'name' -> 'am', 80);
    else
      v_en := public.gebeta_bo_text(v -> 'name', 80);
      v_am := coalesce(public.gebeta_bo_text(v -> 'nameAm', 80), '');
    end if;
    if v_en = '' then
      perform public.gebeta_error('A restaurant needs a name.', 'access_denied');
    end if;
    b.name := jsonb_build_object('en', v_en, 'am', coalesce(nullif(v_am, ''), v_en));
  elsif v ? 'nameAm' then
    b.name := jsonb_build_object('en', b.name ->> 'en', 'am', coalesce(nullif(public.gebeta_bo_text(v -> 'nameAm', 80), ''), b.name ->> 'en'));
  end if;
  if v ? 'area' then b.area := public.gebeta_bo_pair(v -> 'area'); end if;
  if v ? 'cuisine' then b.cuisine := public.gebeta_bo_pair(v -> 'cuisine'); end if;
  if v ? 'address' then b.address := nullif(public.gebeta_bo_text(v -> 'address', 200), ''); end if;
  if v ? 'lat' or v ? 'lng' then
    lat := public.gebeta_bo_num(v -> 'lat');
    lng := public.gebeta_bo_num(v -> 'lng');
    if lat is null or lng is null then
      b.lat := null;
      b.lng := null;
    else
      if not (lat between -90 and 90 and lng between -180 and 180) then
        perform public.gebeta_error('That place isn’t on the map.', 'access_denied');
      end if;
      b.lat := round(lat, 6);
      b.lng := round(lng, 6);
    end if;
  end if;
  if v ? 'cover' then
    v_img := public.gebeta_bo_image(v -> 'cover');
    if v_img is distinct from b.cover_url then
      b.cover_url := v_img;
      b.cover_version := extract(epoch from now())::bigint::text;
    end if;
  end if;
  if v ? 'logo' then
    v_img := public.gebeta_bo_image(v -> 'logo');
    if v_img is distinct from b.logo_url then
      b.logo_url := v_img;
      b.logo_version := extract(epoch from now())::bigint::text;
    end if;
  end if;

  update public.branches set name = b.name, area = b.area, cuisine = b.cuisine, address = b.address, lat = b.lat, lng = b.lng,
    cover_url = b.cover_url, cover_version = b.cover_version, logo_url = b.logo_url, logo_version = b.logo_version
  where id = b.id;
  perform public.gebeta_audit('restaurant page saved', b.key, b.id,
    jsonb_build_object('keys', (select jsonb_agg(x) from jsonb_object_keys(v) x), 'name', b.name));
  return public.gebeta_bo_branch_public(b);
end;
$$;

-- ============================================================================================
-- Routes: the team
-- ============================================================================================

-- The roles a manager may give, checked: only an owner gives the manager role
create or replace function public.gebeta_bo_roles(s public.staff, v jsonb) returns text[]
language plpgsql set search_path = public, pg_temp as $$
declare
  roles text[];
begin
  if v is not null and jsonb_typeof(v) not in ('array', 'null') then
    perform public.gebeta_bo_bad();
  end if;
  select coalesce(array_agg(distinct r), '{}') into roles
  from jsonb_array_elements_text(case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end) r
  where r in ('waiter', 'kitchen', 'barista', 'cashier', 'manager');
  if cardinality(roles) = 0 then
    perform public.gebeta_error('Choose a role.', 'access_denied');
  end if;
  if 'manager' = any(roles) and not ('owner' = any(s.roles)) then
    perform public.gebeta_error('Only the owner can add a manager.', 'access_denied');
  end if;
  return roles;
end;
$$;

-- A team member the caller may change: nobody changes an owner, only an owner changes a manager
create or replace function public.gebeta_bo_person(s public.staff, v jsonb) returns public.staff
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  t public.staff;
begin
  select * into t from public.staff where branch_id = s.branch_id and staff_id = upper(public.gebeta_bo_text(v, 20));
  if t.id is null then
    perform public.gebeta_error('Unknown staff member.', 'not_found');
  end if;
  if 'owner' = any(t.roles) or ('manager' = any(t.roles) and not ('owner' = any(s.roles))) then
    perform public.gebeta_error('Only the owner can change a manager.', 'access_denied');
  end if;
  return t;
end;
$$;

-- /gebeta/team/list
create or replace function public.gebeta_team_list(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['manager']);
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

-- /gebeta/team/add {person: {id, name, password, roles, phone}}: a new staff member with their
-- own Supabase Auth login (<staff id>@staff.rmg.app). Answers the team.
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
    extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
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

-- /gebeta/team/update {id, values: {name, phone, roles, password}}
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
    update auth.users set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')), updated_at = now()
    where id = t.user_id;
    changed := array_append(changed, 'password');
  end if;
  if cardinality(changed) > 0 then
    perform public.gebeta_audit('staff changed', t.staff_id, s.branch_id, jsonb_build_object('changed', to_jsonb(changed)));
  end if;
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

-- /gebeta/team/active {id, active}: switching someone off signs them out for good; their past
-- work stays. Their Auth login is banned and its sessions ended (unless they still work elsewhere).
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
    elsif not exists (select 1 from public.staff where user_id = t.user_id and active and id <> t.id) then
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

-- /gebeta/me/update {name}: the signed-in person's own name, at every branch they work at.
-- Answers the profile, as /gebeta/me.
create or replace function public.gebeta_me_update(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff(nullif(public.gebeta_bo_text(p -> 'branch', 40), ''));
  v_name text := public.gebeta_bo_text(p -> 'name', 200);
begin
  if v_name = '' or length(v_name) > 60 then
    perform public.gebeta_error('Use a name of 1 to 60 characters.', 'access_denied');
  end if;
  perform public.gebeta_hit('me-update:' || s.user_id, 20, 600);
  if v_name <> s.name then
    update public.staff set name = v_name where user_id = s.user_id;
    update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('name', v_name), updated_at = now()
    where id = s.user_id;
    perform public.gebeta_audit('own name changed', s.staff_id, s.branch_id, jsonb_build_object('from', s.name, 'to', v_name));
    s.name := v_name;
  end if;
  return public.gebeta_profile(s);
end;
$$;

-- ============================================================================================
-- Routes: PINs and trusted devices
-- ============================================================================================

-- /gebeta/pin/set {pin}: 4 or 6 digits, not an easy one. Kept as a bcrypt hash.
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
  perform public.gebeta_audit('PIN set', s.staff_id, s.branch_id);
  return 'true'::jsonb;
end;
$$;

-- The trusted device holding a token, if it is still trusted (used in the last 180 days).
-- Using it keeps it trusted.
create or replace function public.gebeta_bo_find_device(p_token text) returns public.devices
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.devices;
begin
  if p_token is null or p_token = '' or length(p_token) > 200 then
    return d;
  end if;
  select * into d from public.devices
  where token_hash = public.gebeta_hash(p_token) and active and last_used >= now() - interval '180 days';
  if d.id is not null and d.last_used < now() - interval '1 hour' then  -- not on every call: this is polled
    update public.devices set last_used = now() where id = d.id;
  end if;
  return d;
end;
$$;

-- /gebeta/device/trust {name}: a manager marks the device in their hand as a shared staff device.
-- Answers {device: token}; only its hash is kept.
create or replace function public.gebeta_device_trust(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_token text := public.gebeta_token(32);
  v_name text := coalesce(nullif(public.gebeta_bo_text(p -> 'name', 60), ''), 'Tablet');
begin
  perform public.gebeta_need(s, array['manager']);
  perform public.gebeta_hit('device-trust:' || s.branch_id, 20, 3600);
  insert into public.devices (branch_id, name, token_hash, enrolled_by) values (s.branch_id, v_name, public.gebeta_hash(v_token), s.id);
  perform public.gebeta_audit('device trusted', v_name, s.branch_id);
  return jsonb_build_object('device', v_token);
end;
$$;

-- /gebeta/device/staff {device}: who can sign in with a PIN on this device (names to tap, not IDs
-- to type), or null when the device isn't trusted. Anyone may ask: the token is the proof.
create or replace function public.gebeta_device_staff(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  d public.devices;
begin
  perform public.gebeta_hit('device-staff:' || public.gebeta_client_ip(), 300, 600);
  d := public.gebeta_bo_find_device(case when jsonb_typeof(p -> 'device') = 'string' then p ->> 'device' end);
  if d.id is null then
    return null;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.staff_id, 'name', s.name) order by s.name, s.staff_id)
                   from public.staff s
                   where s.branch_id = d.branch_id and s.active and s.pin_hash is not null and s.user_id is not null
                     and cardinality(s.roles) > 0), '[]'::jsonb);
end;
$$;

-- For the staff-pin Edge Function only (service role): {staff_id, pin, device, ip}. Checks the
-- device, the PIN, the limit of 5 wrong PINs per person and device in 10 minutes and of 60 tries
-- per address in 10 minutes. Answers {ok: true, user_id, email, profile} or
-- {ok: false[, error]}; a refusal is returned, not raised, so the wrong-PIN count is kept.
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
  v_bucket bigint := (floor(extract(epoch from now()) / 600) * 600)::bigint;
  v_hits integer;
  ok boolean;
  v_email text;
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
      return '{"ok": false, "error": "Too many tries. Please wait a few minutes.", "code": "access_denied"}'::jsonb;
    end if;
  end if;
  d := public.gebeta_bo_find_device(v_token);
  if d.id is not null then
    select * into t from public.staff where branch_id = d.branch_id and staff_id = v_login and active;
  end if;
  if t.id is null then
    -- Odoo counted wrong tries on an unknown device too, against the person
    select * into t from public.staff where staff_id = v_login and active order by id limit 1;
    if t.id is null then
      return '{"ok": false}'::jsonb;
    end if;
  end if;
  -- Only wrong PINs count, per person and device: staff switching user all day aren't locked out
  v_key := 'pin:' || coalesce(d.id, 0) || ':' || coalesce(t.user_id::text, t.id::text);
  select coalesce(max(hits), 0) into v_hits from public.rate_limits where key = v_key and bucket = v_bucket;
  if v_hits + 1 > 5 then
    return '{"ok": false, "error": "Too many tries. Please wait a few minutes.", "code": "access_denied"}'::jsonb;
  end if;
  ok := d.id is not null and t.branch_id = d.branch_id and t.pin_hash is not null and t.user_id is not null
        and cardinality(t.roles) > 0 and length(v_pin) <= 12
        and extensions.crypt(v_pin, t.pin_hash) = t.pin_hash;
  if not ok then
    insert into public.rate_limits as r (key, bucket, hits) values (v_key, v_bucket, 1)
    on conflict (key, bucket) do update set hits = r.hits + 1;
    return '{"ok": false}'::jsonb;
  end if;
  select email into v_email from auth.users where id = t.user_id;
  return jsonb_build_object('ok', true, 'user_id', t.user_id, 'email', v_email, 'profile', public.gebeta_profile(t));
end;
$$;

-- ============================================================================================
-- Routes: suppliers and purchasing. Each answers { purchasing: { suppliers, orders, suggestions }, stock }.
-- ============================================================================================

-- /gebeta/purchasing
create or replace function public.gebeta_purchasing(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['kitchen', 'barista', 'manager']);
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- /gebeta/supplier/save {supplier: {id?, name, phone, tin, note}}
create or replace function public.gebeta_supplier_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v jsonb := coalesce(nullif(p -> 'supplier', 'null'::jsonb), '{}'::jsonb);
  su public.suppliers;
  v_name text;
  v_tin text;
begin
  perform public.gebeta_need(s, array['manager']);
  if jsonb_typeof(v) <> 'object' then
    perform public.gebeta_bo_bad();
  end if;
  v_name := public.gebeta_bo_text(v -> 'name', 80);
  if v_name = '' then
    perform public.gebeta_error('A supplier needs a name.', 'access_denied');
  end if;
  v_tin := public.gebeta_bo_text(v -> 'tin', 20);
  if v_tin <> '' and v_tin !~ '^[0-9]{10}$' then
    perform public.gebeta_error('A TIN is 10 digits.', 'access_denied');
  end if;
  if public.gebeta_bo_truthy(v -> 'id') then
    su := public.gebeta_bo_find_supplier(s.branch_id, v -> 'id');
    update public.suppliers set name = v_name, phone = public.gebeta_bo_text(v -> 'phone', 30), tin = v_tin,
      note = public.gebeta_bo_text(v -> 'note', 300) where id = su.id;
  else
    if (select count(*) from public.suppliers where branch_id = s.branch_id) >= 500 then
      perform public.gebeta_error('This branch has too many suppliers.', 'access_denied');
    end if;
    insert into public.suppliers (branch_id, name, phone, tin, note)
    values (s.branch_id, v_name, public.gebeta_bo_text(v -> 'phone', 30), v_tin, public.gebeta_bo_text(v -> 'note', 300))
    returning * into su;
  end if;
  perform public.gebeta_audit('supplier saved', su.id::text, s.branch_id, jsonb_build_object('name', v_name));
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- /gebeta/supplier/archive {id}
create or replace function public.gebeta_supplier_archive(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  su public.suppliers;
begin
  perform public.gebeta_need(s, array['manager']);
  su := public.gebeta_bo_find_supplier(s.branch_id, p -> 'id');
  if exists (select 1 from public.purchase_orders where supplier_id = su.id and state in ('draft', 'ordered', 'partial')) then
    perform public.gebeta_error('This supplier still has open orders.', 'access_denied');
  end if;
  update public.suppliers set active = false where id = su.id;
  perform public.gebeta_audit('supplier archived', su.id::text, s.branch_id, jsonb_build_object('name', su.name));
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- /gebeta/ingredient/supply {ingredient, supplier, cost}: preferred supplier and price per portion
create or replace function public.gebeta_ingredient_supply(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  i public.ingredients;
  su public.suppliers;
  v_cost numeric;
  v_old public.ingredient_supply;
begin
  perform public.gebeta_need(s, array['manager']);
  i := public.gebeta_bo_find_ingredient(s.branch_id, p -> 'ingredient');
  select * into v_old from public.ingredient_supply where ingredient_id = i.id;
  delete from public.ingredient_supply where ingredient_id = i.id;
  if public.gebeta_bo_truthy(p -> 'supplier') then
    su := public.gebeta_bo_find_supplier(s.branch_id, p -> 'supplier');
    v_cost := coalesce(public.gebeta_bo_num(p -> 'cost'), 0);
    if v_cost < 0 then
      perform public.gebeta_error('A price can’t be negative.', 'access_denied');
    end if;
    if v_cost > 10000000 then
      perform public.gebeta_error('Check the price.', 'access_denied');
    end if;
    insert into public.ingredient_supply (ingredient_id, branch_id, supplier_id, cost)
    values (i.id, s.branch_id, su.id, public.gebeta_santim(v_cost));
  end if;
  if v_old.supplier_id is distinct from su.id or v_old.cost is distinct from (case when su.id is not null then public.gebeta_santim(v_cost) end) then
    perform public.gebeta_audit('supplier price changed', i.key, s.branch_id, jsonb_build_object(
      'supplier', su.id, 'from', public.gebeta_birr(v_old.cost), 'to', case when su.id is not null then public.gebeta_birr(public.gebeta_santim(v_cost)) end));
  end if;
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- /gebeta/purchase/create {supplier, lines: [{ingredient, qty, price}], confirm}
-- Answers the purchasing state and `order`, the new order's number.
create or replace function public.gebeta_purchase_create(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  su public.suppliers;
  line jsonb;
  i public.ingredients;
  v_qty numeric;
  v_price numeric;
  po public.purchase_orders;
  v_confirm boolean := public.gebeta_bo_truthy(p -> 'confirm');
  n integer := 0;
begin
  perform public.gebeta_need(s, array['manager']);
  su := public.gebeta_bo_find_supplier(s.branch_id, p -> 'supplier');
  if not su.active then
    perform public.gebeta_error('Unknown supplier.', 'not_found');
  end if;
  if jsonb_array_length(public.gebeta_bo_array(p -> 'lines', 200)) = 0 then
    perform public.gebeta_error('The order is empty.', 'access_denied');
  end if;
  insert into public.purchase_orders (branch_id, number, supplier_id, state, expecting, created_by)
  values (s.branch_id, public.gebeta_next_number(s.branch_id, 'PO'), su.id, 'draft', false, s.id)
  returning * into po;
  for line in select * from jsonb_array_elements(p -> 'lines') loop
    if jsonb_typeof(line) <> 'object' then
      perform public.gebeta_bo_bad();
    end if;
    i := public.gebeta_bo_find_ingredient(s.branch_id, line -> 'ingredient');
    v_qty := coalesce(public.gebeta_bo_num(line -> 'qty'), 0);
    v_price := coalesce(public.gebeta_bo_num(line -> 'price'), 0);
    if v_qty <= 0 or v_price < 0 then
      perform public.gebeta_error('Each line needs a quantity above zero and a price that isn’t negative.', 'access_denied');
    end if;
    if v_qty > 1000000 or v_price > 10000000 then
      perform public.gebeta_bo_bad();
    end if;
    -- The same ingredient twice is one line: the amounts add up, the last price counts
    insert into public.purchase_order_lines as l (branch_id, order_id, ingredient_id, qty, price)
    values (s.branch_id, po.id, i.id, round(v_qty, 3), public.gebeta_santim(v_price))
    on conflict (order_id, ingredient_id) do update set qty = l.qty + excluded.qty, price = excluded.price;
    n := n + 1;
  end loop;
  update public.purchase_orders set
    total = (select coalesce(round(sum(l.qty * l.price)), 0)::bigint from public.purchase_order_lines l where l.order_id = po.id),
    state = case when v_confirm then 'ordered' else 'draft' end,
    expecting = v_confirm,
    ordered_at = case when v_confirm then now() end
  where id = po.id;
  perform public.gebeta_audit(case when v_confirm then 'purchase ordered' else 'purchase drafted' end, po.number, s.branch_id,
    jsonb_build_object('supplier', su.name, 'lines', n));
  return public.gebeta_bo_purchasing_answer(s.branch_id) || jsonb_build_object('order', po.number);
end;
$$;

-- One of the branch's purchase orders by number (PO-0001), locked
create or replace function public.gebeta_bo_find_po(p_branch bigint, v jsonb) returns public.purchase_orders
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  po public.purchase_orders;
begin
  select * into po from public.purchase_orders where branch_id = p_branch and number = public.gebeta_bo_text(v, 30) for update;
  if po.id is null then
    perform public.gebeta_error('Unknown purchase order.', 'not_found');
  end if;
  return po;
end;
$$;

-- /gebeta/purchase/confirm {id}
create or replace function public.gebeta_purchase_confirm(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  po public.purchase_orders;
begin
  perform public.gebeta_need(s, array['manager']);
  po := public.gebeta_bo_find_po(s.branch_id, p -> 'id');
  if po.state <> 'draft' then
    perform public.gebeta_error('This order is already confirmed or cancelled.', 'access_denied');
  end if;
  update public.purchase_orders set state = 'ordered', expecting = true, ordered_at = now() where id = po.id;
  perform public.gebeta_audit('purchase ordered', po.number, s.branch_id);
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- /gebeta/purchase/cancel {id}: only while nothing has arrived
create or replace function public.gebeta_purchase_cancel(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  po public.purchase_orders;
begin
  perform public.gebeta_need(s, array['manager']);
  po := public.gebeta_bo_find_po(s.branch_id, p -> 'id');
  if exists (select 1 from public.purchase_order_lines where order_id = po.id and received > 0) then
    perform public.gebeta_error('Part of this order has arrived, so it can’t be cancelled. Record that nothing more is coming instead.', 'access_denied');
  end if;
  if po.state <> 'cancelled' then
    update public.purchase_orders set state = 'cancelled', expecting = false, cancelled_at = now() where id = po.id;
    perform public.gebeta_audit('purchase cancelled', po.number, s.branch_id);
  end if;
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- /gebeta/purchase/receive {id, lines: [{ingredient, qty}], final}: goods arrived; what came in goes
-- into stock. With `final` the supplier won't send the rest, so nothing more is expected.
create or replace function public.gebeta_purchase_receive(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  po public.purchase_orders;
  got jsonb := '{}'::jsonb;
  line jsonb;
  q numeric;
  l record;
  v_final boolean := public.gebeta_bo_truthy(p -> 'final');
  v_any boolean := false;
  v_left boolean;
begin
  perform public.gebeta_need(s, array['manager']);
  po := public.gebeta_bo_find_po(s.branch_id, p -> 'id');
  if po.state not in ('ordered', 'partial') then
    perform public.gebeta_error('Only a confirmed order can be received.', 'access_denied');
  end if;
  if not po.expecting then
    perform public.gebeta_error('Nothing is expected from this order any more.', 'access_denied');
  end if;
  for line in select * from jsonb_array_elements(public.gebeta_bo_array(p -> 'lines', 200)) loop
    if jsonb_typeof(line) <> 'object' then
      perform public.gebeta_bo_bad();
    end if;
    q := coalesce(public.gebeta_bo_num(line -> 'qty'), 0);
    if q < 0 then
      perform public.gebeta_error('A received amount can’t be negative.', 'access_denied');
    end if;
    if q > 1000000 then
      perform public.gebeta_bo_bad();
    end if;
    got := got || jsonb_build_object(public.gebeta_bo_text(line -> 'ingredient', 60), q);
    v_any := v_any or q > 0;
  end loop;
  if not v_any then
    perform public.gebeta_error('Enter what arrived.', 'access_denied');
  end if;

  for l in select pl.*, i.key from public.purchase_order_lines pl join public.ingredients i on i.id = pl.ingredient_id
           where pl.order_id = po.id order by pl.id loop
    q := round(coalesce((got ->> l.key)::numeric, 0), 3);
    continue when q <= 0;
    update public.purchase_order_lines set received = received + q where id = l.id;
    insert into public.stock_moves (branch_id, ingredient_id, kind, qty, reference, purchase_order_id, staff_id)
    values (s.branch_id, l.ingredient_id, 'receive', q, po.number, po.id, s.id);
  end loop;
  v_left := exists (select 1 from public.purchase_order_lines where order_id = po.id and received < qty);
  update public.purchase_orders set
    state = case when v_left and not v_final then 'partial' else 'received' end,
    expecting = v_left and not v_final,
    received_at = case when v_left and not v_final then received_at else now() end
  where id = po.id;
  perform public.gebeta_audit('goods received', po.number, s.branch_id, jsonb_build_object('lines', got, 'final', v_final));
  return public.gebeta_bo_purchasing_answer(s.branch_id);
end;
$$;

-- ============================================================================================
-- Grants: helpers are internal; routes are callable by the API roles; the PIN check by the
-- service role only (the staff-pin Edge Function)
-- ============================================================================================
do $$
declare
  f text;
begin
  foreach f in array array[
    'gebeta_bo_bad()', 'gebeta_bo_post_json(public.branch_posts)', 'gebeta_bo_posts(bigint)', 'gebeta_bo_store_posts(bigint, jsonb)',
    'gebeta_settings(bigint)', 'gebeta_bo_text(jsonb, integer)', 'gebeta_bo_num(jsonb)', 'gebeta_bo_truthy(jsonb)',
    'gebeta_bo_pair(jsonb, integer)', 'gebeta_bo_array(jsonb, integer)', 'gebeta_bo_image(jsonb, boolean)', 'gebeta_bo_key(jsonb, integer)',
    'gebeta_bo_stock_levels(bigint)', 'gebeta_bo_ingredient_json(public.ingredients)', 'gebeta_bo_dish_json(public.dishes)',
    'gebeta_catalogue_json(bigint)', 'gebeta_bo_branch_public(public.branches)', 'gebeta_bo_station_map(bigint)',
    'gebeta_bo_person_json(public.staff)', 'gebeta_bo_team(bigint)', 'gebeta_bo_stock_report_json(public.stock_reports)',
    'gebeta_bo_stock_report_list(bigint, text)', 'gebeta_bo_supplier_json(public.suppliers)', 'gebeta_bo_po_json(public.purchase_orders)',
    'gebeta_bo_purchasing_state(bigint)', 'gebeta_bo_purchasing_answer(bigint)', 'gebeta_bo_find_supplier(bigint, jsonb)',
    'gebeta_bo_find_ingredient(bigint, jsonb)', 'gebeta_bo_default_lists()', 'gebeta_bo_list(text, jsonb)',
    'gebeta_bo_store_list(bigint, text, jsonb)', 'gebeta_bo_ensure_lists(bigint)', 'gebeta_bo_password_problem(text, text)',
    'gebeta_bo_roles(public.staff, jsonb)', 'gebeta_bo_person(public.staff, jsonb)', 'gebeta_bo_find_device(text)',
    'gebeta_bo_find_po(bigint, jsonb)', 'gebeta_pin_check(jsonb)']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  execute 'grant execute on function public.gebeta_pin_check(jsonb) to service_role';

  foreach f in array array[
    'gebeta_menu_save', 'gebeta_menu_delete', 'gebeta_ingredient_save', 'gebeta_ingredient_delete', 'gebeta_ingredient_supply',
    'gebeta_stock_set', 'gebeta_stock_report', 'gebeta_stock_reports', 'gebeta_stock_report_resolve', 'gebeta_stations_save',
    'gebeta_settings_save', 'gebeta_floor_apply', 'gebeta_branch_mine', 'gebeta_branch_place', 'gebeta_team_list',
    'gebeta_team_add', 'gebeta_team_update', 'gebeta_team_active', 'gebeta_me_update', 'gebeta_pin_set', 'gebeta_device_trust',
    'gebeta_device_staff', 'gebeta_supplier_save', 'gebeta_supplier_archive', 'gebeta_purchasing', 'gebeta_purchase_create',
    'gebeta_purchase_confirm', 'gebeta_purchase_receive', 'gebeta_purchase_cancel']
  loop
    execute format('revoke all on function public.%I(jsonb) from public', f);
    execute format('grant execute on function public.%I(jsonb) to anon, authenticated', f);
  end loop;
end;
$$;
