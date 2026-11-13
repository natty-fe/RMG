-- Keep restaurant staff password validation consistent across account creation,
-- password changes, and manager resets. Platform admin/moderator accounts use a
-- separate, stronger policy and are intentionally unchanged.
create or replace function public.gebeta_bo_password_problem(p_password text, p_staff_id text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  value text := coalesce(p_password, '');
  low text := lower(coalesce(p_password, ''));
  staff_id text := lower(coalesce(p_staff_id, ''));
begin
  if length(value) < 6 then
    return 'Use a password of at least 6 characters.';
  end if;
  if length(value) > 72 then
    return 'Use a password of at most 72 characters.';
  end if;
  if staff_id <> '' and (position(staff_id in low) > 0 or position(replace(staff_id, '-', '') in low) > 0) then
    return 'Don’t put the staff ID in the password.';
  end if;
  if low ~ '^(.)\1+$' or low in (
    'password', 'password123', 'password1234', 'passw0rd123', '1234567890', '0123456789',
    '1234512345', '0987654321', '1111111111', '0000000000', 'qwertyuiop', 'qwerty1234',
    'qwerty12345', '1q2w3e4r5t', 'asdfghjkl1', 'iloveyou12', 'letmein123', 'welcome123',
    'welcome1234', 'admin12345', 'administrator', 'abcdefghij', 'changeme123', 'ethiopia123',
    'ethiopia1234', 'addisababa', 'addisababa1', 'habesha123', 'habesha1234', 'gebeta1234',
    'gebeta12345', 'rmg1234567', 'demo123456', 'demo1234567', 'restaurant', 'restaurant1',
    'manager123', 'manager1234', 'waiter1234', 'kitchen123', 'cashier123', 'staff12345'
  ) then
    return 'This password is too easy to guess. Pick another.';
  end if;
  return null;
end;
$$;
