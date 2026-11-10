-- Staff avatars are small optimized WebP data URLs; guests only receive the assigned waiter's
-- public name, role and avatar for the table whose QR visit they hold.
alter table public.staff add column if not exists photo text;

create or replace function public.gebeta_profile(s public.staff) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'staff_id', s.staff_id,
    'name', s.name,
    'roles', public.gebeta_role_list(s.roles),
    'branch', b.key,
    'branch_name', b.name ->> 'en',
    'photo', s.photo)
  from public.branches b where b.id = s.branch_id;
$$;

create or replace function public.gebeta_me_photo(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v_photo text;
begin
  if p ? 'photo' and jsonb_typeof(p -> 'photo') <> 'null' then
    if jsonb_typeof(p -> 'photo') <> 'string' then
      perform public.gebeta_error('Choose a valid profile photo.', 'bad_input');
    end if;
    v_photo := p ->> 'photo';
    if length(v_photo) > 220000 or v_photo !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' then
      perform public.gebeta_error('Profile photos must be small WebP images.', 'bad_input');
    end if;
  end if;
  update public.staff set photo = v_photo, updated_at = now() where user_id = s.user_id;
  perform public.gebeta_audit('own photo changed', s.staff_id, s.branch_id, '{}'::jsonb);
  return jsonb_build_object('photo', v_photo);
end;
$$;

revoke all on function public.gebeta_me_photo(jsonb) from public, anon;
grant execute on function public.gebeta_me_photo(jsonb) to authenticated;

-- Append only the table's assigned staff member to the guest response. No staff directory or
-- assignments for other tables are returned to a guest.
create or replace function public.gebeta_sv_answer(p_branch bigint, p_staff boolean, p_table bigint default null, p_tickets bigint[] default '{}') returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'service',
    public.gebeta_sv_service_json(p_branch, p_staff, p_table, p_tickets)
    || jsonb_build_object(
      'tax', public.gebeta_sv_tax_json(p_branch),
      'waiter', case when not p_staff and p_table is not null then (
        select jsonb_build_object('id', s.staff_id, 'name', s.name, 'roles', jsonb_build_array('waiter'), 'photo', s.photo)
        from public.tables t join public.staff s on s.id = t.waiter_id and s.active
        where t.id = p_table and t.branch_id = p_branch and 'waiter' = any(s.roles)
      ) else null end
    )
  );
$$;

revoke all on function public.gebeta_sv_answer(bigint, boolean, bigint, bigint[]) from public, anon, authenticated;
