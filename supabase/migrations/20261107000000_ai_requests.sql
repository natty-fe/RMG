-- One row per call to the manager-ai Edge Function, for its rate limits (per address per hour,
-- and a daily cap for the whole demo). Only the function (service role) reads or writes it.
create table public.ai_requests (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  address text not null
);
create index ai_requests_address_at on public.ai_requests (address, at);
create index ai_requests_at on public.ai_requests (at);

alter table public.ai_requests enable row level security;
revoke all on public.ai_requests from anon, authenticated;

-- Keep a week of history; older rows mean nothing to the limits
create or replace function public.prune_ai_requests() returns void
language sql security definer set search_path = '' as $$
  delete from public.ai_requests where at < now() - interval '7 days';
$$;
revoke all on function public.prune_ai_requests() from public;
