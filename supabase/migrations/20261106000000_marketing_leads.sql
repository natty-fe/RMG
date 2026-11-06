-- Restaurants that asked to join from the marketing site's "Register your restaurant" form.
-- Replaces the SQLite file in rmg-marketing/server. The public (anon key) can only call
-- submit_lead(); nobody can read the list through the API. Read it in the Supabase table editor.

create table public.leads (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  restaurant text not null check (char_length(restaurant) between 1 and 120),
  phone text not null check (phone ~ '^\+?[0-9\s()-]{7,20}$'),
  city text check (char_length(city) <= 60),
  branches integer not null default 1 check (branches between 1 and 500),
  lang text check (char_length(lang) <= 5),
  status text not null default 'new' check (status in ('new', 'called', 'signed', 'not_interested')),
  note text,
  unique (phone, restaurant)
);

-- One row per try, so one address can't flood the list
create table public.lead_attempts (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  address text not null
);
create index lead_attempts_address_at on public.lead_attempts (address, at);

alter table public.leads enable row level security;
alter table public.lead_attempts enable row level security;
-- No policies: the API's anon and authenticated roles can't touch either table directly
revoke all on public.leads, public.lead_attempts from anon, authenticated;

-- Checks the form the same way the old server did. Returns {"ok": true}, or {"error": <field>} for
-- a field to fix, or {"error": "too_many"} after 5 tries in an hour from one address.
create or replace function public.submit_lead(
  p_name text,
  p_restaurant text,
  p_phone text,
  p_city text default null,
  p_branches integer default 1,
  p_lang text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_restaurant text := left(btrim(coalesce(p_restaurant, '')), 120);
  v_phone text := left(btrim(coalesce(p_phone, '')), 30);
  v_city text := nullif(left(btrim(coalesce(p_city, '')), 60), '');
  v_branches integer := least(greatest(coalesce(p_branches, 1), 1), 500);
  v_lang text := nullif(left(btrim(coalesce(p_lang, '')), 5), '');
  -- The last address in x-forwarded-for is the one Supabase's proxy saw; earlier ones can be made up
  v_address text := coalesce(
    nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', -1)), ''),
    'unknown'
  );
begin
  if v_name = '' then return jsonb_build_object('error', 'name'); end if;
  if v_restaurant = '' then return jsonb_build_object('error', 'restaurant'); end if;
  if v_phone !~ '^\+?[0-9\s()-]{7,20}$' then return jsonb_build_object('error', 'phone'); end if;

  delete from public.lead_attempts where at < now() - interval '1 day';
  insert into public.lead_attempts (address) values (v_address);
  if (select count(*) from public.lead_attempts where address = v_address and at > now() - interval '1 hour') > 5 then
    return jsonb_build_object('error', 'too_many');
  end if;

  insert into public.leads (name, restaurant, phone, city, branches, lang)
  values (v_name, v_restaurant, v_phone, v_city, v_branches, v_lang)
  on conflict (phone, restaurant) do nothing;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.submit_lead(text, text, text, text, integer, text) from public;
grant execute on function public.submit_lead(text, text, text, text, integer, text) to anon, authenticated;
