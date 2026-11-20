-- Include each guest party's seat and the tax-inclusive ticket total in staff history.
do $$
declare
  v_definition text;
  v_updated text;
  v_old text := $old$'id', t.number, 'table', case when tb.id is null then null else 'T' || tb.name end,
          'tableId', tb.key, 'type', t.type, 'status', t.status,$old$;
  v_old_kitchen text := $old$'id', t.number, 'table', case when tb.id is null then null else 'T' || tb.name end,
        'tableId', tb.key, 'type', t.type, 'status', t.status,$old$;
  v_new text := $new$'id', t.number, 'table', case when tb.id is null then null else 'T' || tb.name end,
          'partyLabel', (select v.party_label from public.visits v where v.id = t.visit_id),
          'totalPrice', public.gebeta_birr(coalesce((select sum(bl.total) from public.bill_lines bl where bl.ticket_id = t.id), 0)::bigint),
          'tableId', tb.key, 'type', t.type, 'status', t.status,$new$;
begin
  v_definition := pg_get_functiondef('public.gebeta_staff_history(jsonb)'::regprocedure);
  v_updated := replace(v_definition, v_old, v_new);
  v_updated := replace(v_updated, v_old_kitchen, v_new);
  if v_updated = v_definition
     or (length(v_updated) - length(replace(v_updated, 'party_label from public.visits', '')))
        / length('party_label from public.visits') < 2 then
    raise exception 'Could not add guest seat details to staff history.';
  end if;
  execute v_updated;
end;
$$;
