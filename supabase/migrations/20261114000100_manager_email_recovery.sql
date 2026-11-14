-- Managers and owners may attach one verified work email for recovery and email sign-in.
-- Staff IDs remain the normal sign-in identifier for every other role.

create table if not exists public.manager_recovery_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  verified_at timestamptz,
  updated_at timestamptz not null default now(),
  check (email = lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
);
create unique index if not exists manager_recovery_emails_email_unique
  on public.manager_recovery_emails (lower(email));
alter table public.manager_recovery_emails enable row level security;
revoke all on public.manager_recovery_emails from public, anon, authenticated;
grant all on public.manager_recovery_emails to service_role;

create table if not exists public.manager_email_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  action text not null check (action in ('verify_email', 'recovery')),
  otp_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists manager_email_challenges_user_created
  on public.manager_email_challenges (user_id, created_at desc);
alter table public.manager_email_challenges enable row level security;
revoke all on public.manager_email_challenges from public, anon, authenticated;
grant all on public.manager_email_challenges to service_role;

create table if not exists public.manager_email_attempts (
  id bigint generated always as identity primary key,
  address_hash text not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists manager_email_attempts_created on public.manager_email_attempts (created_at);
alter table public.manager_email_attempts enable row level security;
revoke all on public.manager_email_attempts from public, anon, authenticated;
grant all on public.manager_email_attempts to service_role;

-- Old shared-tablet PIN fields are deliberately retained for historical compatibility, but no
-- active browser route or function uses them after this migration.
