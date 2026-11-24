-- Let a table QR resolve an active restaurant even when it is hidden from the public directory.
-- The unkeyed endpoint remains listed-only; keyed lookups return only the same public profile.
create or replace function public.gebeta_branches(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  v_key text := nullif(btrim(p ->> 'key'), '');
begin
  perform public.gebeta_hit('branches:' || public.gebeta_client_ip(), 300, 600);

  if v_key is not null then
    if length(v_key) > 40 then return '[]'::jsonb; end if;
    return coalesce((
      select jsonb_build_array(public.gebeta_branch_public(b))
      from public.branches b
      where b.key = v_key and b.active
    ), '[]'::jsonb);
  end if;

  return coalesce((
    select jsonb_agg(public.gebeta_branch_public(b) order by b.name ->> 'en', b.id)
    from public.branches b
    where b.active and b.listed
  ), '[]'::jsonb);
end;
$$;
