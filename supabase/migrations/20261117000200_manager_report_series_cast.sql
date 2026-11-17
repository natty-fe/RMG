-- Use explicit timestamp bounds and a named output column for the manager's
-- multi-day chart series.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('public.gebeta_mp_report(bigint, integer, uuid)'::regprocedure);
  v_updated := replace(
    v_definition,
    'jsonb_agg(jsonb_build_object(''key'', dd::date::text, ''label'', dd::date::text,',
    'jsonb_agg(jsonb_build_object(''key'', day_series.day::date::text, ''label'', day_series.day::date::text,'
  );
  v_updated := replace(v_updated, 'order by dd)', 'order by day_series.day)');
  v_updated := replace(v_updated, 't.dy = dd::date)', 't.dy = day_series.day::date)');
  v_updated := replace(
    v_updated,
    'from generate_series(v_from, v_today, interval ''1 day'') dd',
    'from generate_series(v_from::timestamp, v_today::timestamp, interval ''1 day'') as day_series(day)'
  );
  if v_updated = v_definition
     or position('day_series.day::date' in v_updated) = 0
     or position('as day_series(day)' in v_updated) = 0
     or position('dd::date' in v_updated) > 0
     or position('order by dd)' in v_updated) > 0 then
    raise exception 'Could not locate the manager report day-series expression.';
  end if;
  execute v_updated;
end;
$$;
