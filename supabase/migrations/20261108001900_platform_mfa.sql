-- Platform admins and moderators use an actual email address, a chosen security question, and an
-- email code at every password sign-in. Provisioning and password recovery are operator-run from
-- the terminal; no public/admin-page flow can choose a new password.

alter table public.platform_team
  add column if not exists email text,
  add column if not exists security_question text,
  add column if not exists security_answer_salt text,
  add column if not exists security_answer_hash text;

-- Keep already-configured real addresses. Demo @staff.rmg.app addresses are deliberately cleared:
-- an operator must attach a real, reachable email before this person can sign in with MFA.
update public.platform_team t
set email = nullif(lower(btrim(u.email)), '')
from auth.users u
where u.id = t.user_id
  and lower(u.email) not like '%@staff.rmg.app'
  and (t.email is null or lower(t.email) like '%@staff.rmg.app');
update public.platform_team
set email = null
where lower(coalesce(email, '')) like '%@staff.rmg.app';

create unique index if not exists platform_team_email_unique
  on public.platform_team (lower(email)) where email is not null;

create table if not exists public.platform_auth_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('login', 'recovery')),
  otp_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists platform_auth_challenges_user_created
  on public.platform_auth_challenges (user_id, created_at desc);
alter table public.platform_auth_challenges enable row level security;
revoke all on public.platform_auth_challenges from public, anon, authenticated;
grant all on public.platform_auth_challenges to service_role;

create table if not exists public.platform_auth_attempts (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  address_hash text not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists platform_auth_attempts_created on public.platform_auth_attempts (created_at);
alter table public.platform_auth_attempts enable row level security;
revoke all on public.platform_auth_attempts from public, anon, authenticated;
grant all on public.platform_auth_attempts to service_role;

-- The terminal operator creates team users with a random password; the service-role key stays in
-- the operator's local environment and is never part of any web build.
create or replace function public.gebeta_platform_bootstrap_add(
  p_user uuid, p_staff_id text, p_name text, p_role text, p_email text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_staff_id text := upper(btrim(coalesce(p_staff_id, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role text := lower(btrim(coalesce(p_role, '')));
begin
  if auth.role() <> 'service_role' then
    raise exception 'Terminal provisioning only.' using errcode = '42501';
  end if;
  if v_staff_id !~ '^[A-Z]{1,3}-[0-9]{3,6}$' or v_role not in ('admin', 'moderator')
     or p_user is null or p_name is null or btrim(p_name) = ''
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or v_email like '%@staff.rmg.app' then
    raise exception 'Check the account details.' using errcode = '22023';
  end if;
  if exists (select 1 from public.platform_team where staff_id = v_staff_id) then
    raise exception 'That platform staff ID already exists.' using errcode = '23505';
  end if;
  insert into public.platform_team (user_id, staff_id, name, role, email)
  values (p_user, v_staff_id, left(btrim(p_name), 80), v_role, v_email);
  return jsonb_build_object('id', v_staff_id, 'name', left(btrim(p_name), 80), 'role', v_role);
end;
$$;
revoke all on function public.gebeta_platform_bootstrap_add(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.gebeta_platform_bootstrap_add(uuid, text, text, text, text) to service_role;

create or replace function public.gebeta_platform_terminal_update(p_staff_id text, p_email text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_staff_id text := upper(btrim(coalesce(p_staff_id, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if auth.role() <> 'service_role' then
    raise exception 'Terminal account updates only.' using errcode = '42501';
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or v_email like '%@staff.rmg.app' then
    raise exception 'Enter a real, reachable email address.' using errcode = '22023';
  end if;
  update public.platform_team set email = v_email, security_question = null,
    security_answer_salt = null, security_answer_hash = null
  where staff_id = v_staff_id and active;
  if not found then raise exception 'Active platform account not found.' using errcode = 'P0002'; end if;
  return true;
end;
$$;
revoke all on function public.gebeta_platform_terminal_update(text, text) from public, anon, authenticated;
grant execute on function public.gebeta_platform_terminal_update(text, text) to service_role;

-- Account creation is intentionally unavailable through the browser console.
revoke execute on function public.gebeta_platform_team_add(jsonb) from public, anon, authenticated;
grant execute on function public.gebeta_platform_team_add(jsonb) to service_role;

-- Keep only a short window of one-time codes and failed attempts.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gebeta-platform-mfa-prune', '*/30 * * * *',
      $job$delete from public.platform_auth_challenges where created_at < now() - interval '1 day';
        delete from public.platform_auth_attempts where created_at < now() - interval '1 day';$job$);
  end if;
exception when others then
  raise notice 'Platform MFA cleanup was not scheduled: %', sqlerrm;
end;
$$;
