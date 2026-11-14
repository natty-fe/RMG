-- Legal restaurant identity and fiscal settings are controlled by the owner.
-- Keep the existing, audited implementations intact, but put owner-only RPC
-- gateways in front of them so this is enforced by the database as well as UI.

alter function public.gebeta_branch_place(jsonb) rename to gebeta_branch_place_owner_impl;

create function public.gebeta_branch_place(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['owner']);
  return public.gebeta_branch_place_owner_impl(p);
end;
$$;

alter function public.gebeta_tax_save(jsonb) rename to gebeta_tax_save_owner_impl;

create function public.gebeta_tax_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
begin
  perform public.gebeta_need(s, array['owner']);
  return public.gebeta_tax_save_owner_impl(p);
end;
$$;

revoke all on function public.gebeta_branch_place_owner_impl(jsonb) from public, anon, authenticated;
revoke all on function public.gebeta_tax_save_owner_impl(jsonb) from public, anon, authenticated;
grant execute on function public.gebeta_branch_place(jsonb) to authenticated;
grant execute on function public.gebeta_tax_save(jsonb) to authenticated;
