-- Account protection: deactivation needs an explanation, and manager logins can only be
-- permanently removed by the restaurant owner. Operational records are retained for audit.

alter function public.gebeta_team_active(jsonb) rename to gebeta_team_active_legacy_impl;
revoke all on function public.gebeta_team_active_legacy_impl(jsonb) from public, anon, authenticated;

create or replace function public.gebeta_team_active(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  t public.staff;
  v_on boolean := public.gebeta_bo_truthy(p -> 'active');
  v_reason text := btrim(coalesce(p ->> 'reason', ''));
begin
  perform public.gebeta_need(s, array['manager']);
  t := public.gebeta_bo_person(s, p -> 'id');
  if t.id = s.id or t.user_id = auth.uid() then
    perform public.gebeta_error('You cannot change your own account.', 'access_denied');
  end if;
  if not v_on and char_length(v_reason) < 8 then
    perform public.gebeta_error('Explain the deactivation in at least 8 characters.', 'access_denied');
  end if;
  return public.gebeta_team_active_legacy_impl(p);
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
    return public.gebeta_team_active(jsonb_build_object('id', t.staff_id, 'active', true));
  end if;

  if char_length(v_reason) < 8 then
    perform public.gebeta_error('Explain this account action in at least 8 characters.', 'access_denied');
  end if;

  if v_action = 'deactivate' then
    perform public.gebeta_team_active(jsonb_build_object('id', t.staff_id, 'active', false, 'reason', v_reason));
    perform public.gebeta_audit('staff deactivation reason', t.staff_id, s.branch_id, jsonb_build_object('reason', v_reason));
    return public.gebeta_bo_team(s.branch_id);
  end if;

  if v_action <> 'delete' then
    perform public.gebeta_error('Unknown account action.', 'access_denied');
  end if;
  if not v_confirm then
    perform public.gebeta_error('Confirm permanent account deletion first.', 'access_denied');
  end if;
  -- gebeta_bo_person already prevents a manager changing a manager. Keep this check explicit
  -- so the owner-only policy stays true if the helper changes later.
  if 'manager' = any(t.roles) and not ('owner' = any(s.roles)) then
    perform public.gebeta_error('Only the owner can permanently delete a manager account.', 'access_denied');
  end if;

  update public.staff set active = false where id = t.id;
  -- Delete the authentication identity and verified recovery email, while retaining the staff
  -- row and all transactional history under the staff ID for legal/audit reconciliation.
  if t.user_id is not null then
    delete from auth.users where id = t.user_id;
  end if;
  perform public.gebeta_audit('staff login permanently deleted', t.staff_id, s.branch_id,
    jsonb_build_object('reason', v_reason, 'roles', to_jsonb(t.roles)));
  return public.gebeta_bo_team(s.branch_id);
end;
$$;

revoke all on function public.gebeta_team_active(jsonb) from public, anon;
revoke all on function public.gebeta_team_account_action(jsonb) from public, anon;
grant execute on function public.gebeta_team_active(jsonb) to authenticated;
grant execute on function public.gebeta_team_account_action(jsonb) to authenticated;
