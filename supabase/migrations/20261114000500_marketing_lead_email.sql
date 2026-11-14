-- Store the owner email from restaurant registrations. The email is not public: RLS stays off
-- for browser roles, and the Edge Function writes through this guarded RPC only.
alter table public.leads add column if not exists email text;

create or replace function public.submit_lead_with_email(
  p_name text, p_restaurant text, p_email text, p_phone text, p_city text default null,
  p_branches integer default 1, p_lang text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(left(btrim(coalesce(p_email, '')), 254));
  v_result jsonb;
begin
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object('error', 'email');
  end if;
  v_result := public.submit_lead(p_name, p_restaurant, p_phone, p_city, p_branches, p_lang);
  if coalesce(v_result ->> 'ok', '') <> 'true' then return v_result; end if;
  update public.leads
    set email = v_email
    where phone = left(btrim(coalesce(p_phone, '')), 30)
      and restaurant = left(btrim(coalesce(p_restaurant, '')), 120);
  return v_result;
end;
$$;

revoke all on function public.submit_lead_with_email(text, text, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.submit_lead_with_email(text, text, text, text, text, integer, text) to service_role;
