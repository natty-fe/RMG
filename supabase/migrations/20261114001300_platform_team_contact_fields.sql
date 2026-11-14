alter table public.platform_team
  add column if not exists phone text not null default '';

create sequence if not exists public.platform_staff_id_seq
  as integer start with 100000 minvalue 100000 maxvalue 999999 no cycle;

with existing_ids as (
  select max(substring(staff_id from 3)::integer) as max_id
  from public.platform_team
  where staff_id ~ '^P-[0-9]{1,6}$'
)
select setval(
  'public.platform_staff_id_seq',
  greatest(coalesce(max_id, 100000), 100000),
  max_id is not null and max_id >= 100000
)
from existing_ids;

drop function public.gebeta_platform_bootstrap_add(uuid, text, text, text, text);

create function public.gebeta_platform_bootstrap_add(
  p_user uuid, p_name text, p_role text, p_email text, p_phone text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_staff_id text;
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_phone text := left(btrim(coalesce(p_phone, '')), 30);
  v_role text := lower(btrim(coalesce(p_role, '')));
begin
  if auth.role() <> 'service_role' then
    raise exception 'Terminal provisioning only.' using errcode = '42501';
  end if;
  if v_role not in ('admin', 'moderator') or p_user is null or v_name = ''
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or v_email like '%@staff.rmg.app'
     or v_phone !~ '^\+?[0-9\s()-]{7,20}$'
     or length(regexp_replace(v_phone, '[^0-9]', '', 'g')) < 7 then
    raise exception 'Check the account details.' using errcode = '22023';
  end if;

  loop
    v_staff_id := 'P-' || nextval('public.platform_staff_id_seq')::text;
    exit when not exists (select 1 from public.platform_team where staff_id = v_staff_id);
  end loop;

  insert into public.platform_team (user_id, staff_id, name, role, email, phone)
  values (p_user, v_staff_id, v_name, v_role, v_email, v_phone);
  return jsonb_build_object('id', v_staff_id, 'name', v_name, 'role', v_role);
end;
$$;
revoke all on function public.gebeta_platform_bootstrap_add(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.gebeta_platform_bootstrap_add(uuid, text, text, text, text) to service_role;

create or replace function public.gebeta_platform_terminal_update_contact(
  p_staff_id text, p_email text, p_name text, p_phone text
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_staff_id text := upper(btrim(coalesce(p_staff_id, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := left(btrim(coalesce(p_phone, '')), 30);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Terminal account updates only.' using errcode = '42501';
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or v_email like '%@staff.rmg.app'
     or v_name = '' or v_phone !~ '^\+?[0-9\s()-]{7,20}$'
     or length(regexp_replace(v_phone, '[^0-9]', '', 'g')) < 7 then
    raise exception 'Enter a valid name, reachable email address, and phone number.' using errcode = '22023';
  end if;
  update public.platform_team set email = v_email, name = v_name, phone = v_phone,
    security_question = null, security_answer_salt = null, security_answer_hash = null
  where staff_id = v_staff_id and active;
  if not found then raise exception 'Active platform account not found.' using errcode = 'P0002'; end if;
  return true;
end;
$$;
revoke all on function public.gebeta_platform_terminal_update_contact(text, text, text, text) from public, anon, authenticated;
grant execute on function public.gebeta_platform_terminal_update_contact(text, text, text, text) to service_role;
