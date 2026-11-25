-- Optional guest-facing payment directions, configured per provider by the branch manager.
alter table public.payment_providers
  add column if not exists payment_instruction text not null default '';

create or replace function public.gebeta_bo_store_list(p_branch bigint, p_key text, p_rows jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
  v_station bigint;
  keys_ text[] := array(select x ->> 'id' from jsonb_array_elements(p_rows) x);
begin
  for r in select x.value as row_, x.ordinality as seq from jsonb_array_elements(p_rows) with ordinality x loop
    if p_key = 'categories' then
      insert into public.categories as c (branch_id, key, name, drink, sequence)
      values (p_branch, r.row_ ->> 'id', r.row_ -> 'name', (r.row_ ->> 'drink')::boolean, r.seq)
      on conflict (branch_id, key) do update set name = excluded.name, drink = excluded.drink, sequence = excluded.sequence;
    elsif p_key = 'providers' then
      insert into public.payment_providers as pp (branch_id, key, name, account, account_holder, payment_instruction, sequence)
      values (p_branch, r.row_ ->> 'id', r.row_ ->> 'name', coalesce(r.row_ ->> 'account', ''),
        coalesce(r.row_ ->> 'accountHolder', ''), coalesce(r.row_ ->> 'paymentInstruction', ''), r.seq)
      on conflict (branch_id, key) do update set name = excluded.name, account = excluded.account,
        account_holder = excluded.account_holder, payment_instruction = excluded.payment_instruction, sequence = excluded.sequence;
    else
      insert into public.stations as s (branch_id, key, name, sequence)
      values (p_branch, r.row_ ->> 'id', r.row_ -> 'name', r.seq)
      on conflict (branch_id, key) do update set name = excluded.name, sequence = excluded.sequence
      returning s.id into v_station;
      delete from public.station_categories where station_id = v_station;
      insert into public.station_categories (branch_id, station_id, category_id)
      select p_branch, v_station, c.id from public.categories c
      where c.branch_id = p_branch and c.key in (select jsonb_array_elements_text(r.row_ -> 'categories'));
    end if;
  end loop;
  if p_key = 'categories' then
    delete from public.categories where branch_id = p_branch and key <> all(keys_);
  elsif p_key = 'providers' then
    delete from public.payment_providers where branch_id = p_branch and key <> all(keys_);
  else
    delete from public.stations where branch_id = p_branch and key <> all(keys_);
  end if;
end;
$$;

create or replace function public.gebeta_settings(p_branch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public.gebeta_default_settings()
    || coalesce((select b.settings - 'categories' - 'stations' - 'providers' - 'posts' from public.branches b where b.id = p_branch), '{}'::jsonb)
    || jsonb_build_object(
      'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.key, 'name', c.name, 'drink', c.drink) order by c.sequence, c.id)
                              from public.categories c where c.branch_id = p_branch), '[]'::jsonb),
      'stations', coalesce((select jsonb_agg(jsonb_build_object('id', s.key, 'name', s.name, 'categories',
                                coalesce((select jsonb_agg(c.key order by c.sequence, c.id)
                                          from public.station_categories sc join public.categories c on c.id = sc.category_id
                                          where sc.station_id = s.id), '[]'::jsonb)) order by s.sequence, s.id)
                            from public.stations s where s.branch_id = p_branch), '[]'::jsonb),
      'providers', coalesce((select jsonb_agg(jsonb_build_object('id', pp.key, 'name', pp.name, 'account', pp.account,
                                  'accountHolder', pp.account_holder, 'paymentInstruction', pp.payment_instruction)
                             order by pp.sequence, pp.id) from public.payment_providers pp where pp.branch_id = p_branch), '[]'::jsonb),
      'posts', public.gebeta_bo_posts(p_branch));
$$;
