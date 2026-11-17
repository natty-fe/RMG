alter table public.customer_profiles
  add column if not exists photo text;

create or replace function public.gebeta_mp_customer_profile(c public.customer_profiles) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'email', coalesce(u.email, c.email, ''),
    'emailVerified', u.email_confirmed_at is not null, 'phone', coalesce(c.phone, ''),
    'telegramUsername', coalesce(c.telegram_username, ''), 'photo', c.photo)
  from (select 1) one left join auth.users u on u.id = c.user_id;
$$;

create or replace function public.gebeta_customer_photo_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  c public.customer_profiles := public.gebeta_mp_customer();
  v_photo text := case when jsonb_typeof(p -> 'photo') = 'string' then p ->> 'photo' else null end;
  v_bytes bytea;
begin
  if v_photo is not null then
    if length(v_photo) > 220000 or v_photo !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' then
      perform public.gebeta_error('Profile photos must be small WebP images.', 'bad_input');
    end if;
    begin
      v_bytes := decode(substr(v_photo, 24), 'base64');
    exception when others then
      perform public.gebeta_error('Choose a valid profile photo.', 'bad_input');
    end;
    if length(v_bytes) > 160000 or substring(v_bytes from 1 for 4) <> decode('52494646', 'hex')
       or substring(v_bytes from 9 for 4) <> decode('57454250', 'hex') then
      perform public.gebeta_error('Choose a valid profile photo.', 'bad_input');
    end if;
  end if;
  update public.customer_profiles set photo = v_photo where id = c.id returning * into c;
  return public.gebeta_mp_customer_profile(c);
end;
$$;

grant execute on function public.gebeta_customer_photo_save(jsonb) to authenticated;
