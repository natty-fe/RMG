-- Keep a staff deactivation explanation on the account itself so that, after a correct
-- password is entered, the affected person can be told why sign-in is unavailable.
-- The reason is never returned before credential verification.

alter table public.staff add column if not exists deactivation_reason text;
alter table public.staff add column if not exists deactivated_at timestamptz;
alter table public.staff add column if not exists deactivated_by uuid references auth.users(id) on delete set null;

create or replace function public.gebeta_login_info(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.staff;
  inactive public.staff;
  v_reason text;
begin
  if auth.uid() is null then return null; end if;

  -- An active assignment always wins: a person may work at more than one branch.
  s := public.gebeta_staff_of(auth.uid(), nullif(p ->> 'branch', ''));
  if s.id is not null then return public.gebeta_profile(s); end if;

  -- This can only be reached after Supabase Auth has verified the password and the JWT belongs
  -- to this user. It does not expose a deactivation reason to an unauthenticated caller.
  select * into inactive from public.staff
    where user_id = auth.uid() and not active
    order by deactivated_at desc nulls last, id desc
    limit 1;
  if inactive.id is null then return null; end if;

  v_reason := nullif(btrim(coalesce(inactive.deactivation_reason, '')), '');
  return jsonb_build_object(
    'status', 'deactivated',
    'message', case when v_reason is null
      then 'This staff account has been deactivated. Please contact your manager.'
      else 'This staff account has been deactivated. Reason: ' || left(v_reason, 500) || '. Please contact your manager if you have questions.'
    end
  );
end;
$$;

create or replace function public.gebeta_team_account_action(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  t public.staff;
  v_action text := lower(btrim(coalesce(p ->> 'action', '')));
  v_reason text := btrim(coalesce(p ->> 'reason', ''));
  v_confirm boolean := public.gebeta_bo_truthy(p -> 'confirmed');
begin
  perform public.gebeta_need(s, array['manager']);
  t := public.gebeta_bo_person(s, p -> 'id');
  if t.id = s.id or t.user_id = auth.uid() then
    perform public.gebeta_error('You cannot change your own account.', 'access_denied');
  end if;

  if v_action = 'activate' then
    perform public.gebeta_team_active(jsonb_build_object('id', t.staff_id, 'active', true));
    update public.staff set deactivation_reason = null, deactivated_at = null, deactivated_by = null where id = t.id;
    return public.gebeta_bo_team(s.branch_id);
  end if;

  if char_length(v_reason) < 8 then
    perform public.gebeta_error('Explain this account action in at least 8 characters.', 'access_denied');
  end if;

  if v_action = 'deactivate' then
    perform public.gebeta_team_active(jsonb_build_object('id', t.staff_id, 'active', false, 'reason', v_reason));
    update public.staff set deactivation_reason = left(v_reason, 500), deactivated_at = now(), deactivated_by = auth.uid() where id = t.id;
    perform public.gebeta_audit('staff deactivation reason', t.staff_id, s.branch_id, jsonb_build_object('reason', v_reason));
    return public.gebeta_bo_team(s.branch_id);
  end if;

  if v_action <> 'delete' then
    perform public.gebeta_error('Unknown account action.', 'access_denied');
  end if;
  if not v_confirm then
    perform public.gebeta_error('Confirm permanent account deletion first.', 'access_denied');
  end if;
  if 'manager' = any(t.roles) and not ('owner' = any(s.roles)) then
    perform public.gebeta_error('Only the owner can permanently delete a manager account.', 'access_denied');
  end if;

  update public.staff set active = false, deactivation_reason = left(v_reason, 500), deactivated_at = now(), deactivated_by = auth.uid() where id = t.id;
  if t.user_id is not null then delete from auth.users where id = t.user_id; end if;
  perform public.gebeta_audit('staff login permanently deleted', t.staff_id, s.branch_id,
    jsonb_build_object('reason', v_reason, 'roles', to_jsonb(t.roles)));
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

revoke all on function public.gebeta_login_info(jsonb) from public;
grant execute on function public.gebeta_login_info(jsonb) to anon, authenticated;
revoke all on function public.gebeta_team_account_action(jsonb) from public, anon;
grant execute on function public.gebeta_team_account_action(jsonb) to authenticated;
