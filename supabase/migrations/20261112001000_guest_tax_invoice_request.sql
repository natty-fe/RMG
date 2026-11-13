-- Collect recipient details only when a guest explicitly requests a tax invoice.
alter table public.bills add column if not exists invoice_buyer jsonb;

create or replace function public.gebeta_sv_bill_json(b public.bills, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'id', b.number,
      'tableId', tb.key,
      'label', case when tb.id is not null then 'T' || tb.name else initcap(b.type) || ' ' || b.number end,
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', l.key, 'name', l.label, 'price', public.gebeta_birr(l.total))
                                            || case when l.comp_reason is not null then jsonb_build_object('comped', l.comp_reason) else '{}'::jsonb end
                                            || case when l.kind <> 'item' then '{"fixed": true}'::jsonb else '{}'::jsonb end
                                          order by l.id)
                         from public.bill_lines l where l.bill_id = b.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(public.gebeta_sv_payment_json(pa, p_guest) order by pa.id) from public.payments pa where pa.bill_id = b.id), '[]'::jsonb),
      'closed', b.status <> 'open',
      'tax', (select jsonb_build_object(
                'net', public.gebeta_birr(coalesce(sum(l.net) filter (where l.kind <> 'service'), 0)::bigint),
                'service', public.gebeta_birr(coalesce(sum(l.net) filter (where l.kind = 'service'), 0)::bigint),
                'vat', public.gebeta_birr((coalesce(sum(l.total), 0) - coalesce(sum(l.net), 0))::bigint),
                'total', public.gebeta_birr(coalesce(sum(l.total), 0)::bigint))
              from public.bill_lines l where l.bill_id = b.id))
    || case when b.discount is not null then jsonb_build_object('discount', b.discount) else '{}'::jsonb end
    || case when b.merged is not null then jsonb_build_object('merged', b.merged) else '{}'::jsonb end
    || case when b.invoice_buyer is not null then jsonb_build_object('invoiceBuyer', b.invoice_buyer) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('receipt', r.doc) from (select public.gebeta_sv_bill_receipt(b.id) as doc) r where r.doc is not null), '{}'::jsonb)
  from (select 1) one
  left join public.tables tb on tb.id = b.table_id;
$$;

-- Guests see the order history and final receipt for their current visit only.
create or replace function public.gebeta_sv_service_json(p_branch bigint, p_staff boolean, p_table bigint default null, p_tickets bigint[] default '{}') returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when p_staff then jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, false) order by t.id) from public.tickets t
                           where t.branch_id = p_branch and (t.status in ('pending', 'accepted', 'preparing', 'ready') or t.created_at >= now() - interval '24 hours')), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, false) order by b.id) from public.bills b
                         where b.branch_id = p_branch and (b.status = 'open' or b.updated_at >= now() - interval '24 hours')), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where r.branch_id = p_branch and (not r.done or r.created_at >= now() - interval '24 hours')), '[]'::jsonb))
  else jsonb_build_object(
      'tickets', coalesce((select jsonb_agg(public.gebeta_sv_ticket_json(t, true) order by t.id) from public.tickets t
                           where t.branch_id = p_branch
                             and (t.id = any(coalesce(p_tickets, '{}'))
                                  or (p_table is not null and t.table_id = p_table and t.visit_id = (public.gebeta_sv_visit_of(p_table)).id))), '[]'::jsonb),
      'bills', coalesce((select jsonb_agg(public.gebeta_sv_bill_json(b, true) order by b.id) from public.bills b
                         where p_table is not null and b.branch_id = p_branch and b.table_id = p_table
                           and b.visit_id = (public.gebeta_sv_visit_of(p_table)).id and b.status in ('open', 'paid')), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(public.gebeta_sv_request_json(r) order by r.id) from public.requests r
                            where p_table is not null and r.branch_id = p_branch and r.table_id = p_table and not r.done), '[]'::jsonb))
  end;
$$;

-- Save the buyer only after the guest opens the invoice form. Request must be made before payment,
-- so the immutable receipt snapshot can contain those details when the bill closes.
create or replace function public.gebeta_guest_invoice_request(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  br public.branches := public.gebeta_branch(coalesce(public.gebeta_sv_str(p -> 'branch', 40), ''));
  t public.tables;
  b public.bills;
  v_visit public.visits;
  v_buyer jsonb := case when jsonb_typeof(p -> 'buyer') = 'object' then p -> 'buyer' else '{}'::jsonb end;
  v_name text := public.gebeta_sv_str(v_buyer -> 'name', 120);
  v_address text := public.gebeta_sv_str(v_buyer -> 'address', 200);
  v_tin text := public.gebeta_sv_str(v_buyer -> 'tin', 10);
  v_vat text := public.gebeta_sv_str(v_buyer -> 'vatRegistrationNumber', 80);
begin
  perform public.gebeta_hit('invoice:' || public.gebeta_client_ip(), 30, 600);
  if not br.vat_registered then
    perform public.gebeta_error('This restaurant is not set up to issue a VAT tax invoice.', 'access_denied');
  end if;
  t := public.gebeta_sv_guest_table(br.id, public.gebeta_sv_str(p -> 'table', 40), public.gebeta_sv_str(p -> 'visit', 100));
  v_visit := public.gebeta_sv_visit_of(t.id);
  perform public.gebeta_hit('invoice:table:' || t.id, 6, 600);
  b := public.gebeta_sv_open_bill(t.id, true);
  if b.id is null then
    perform public.gebeta_error('Request a tax invoice before the bill is paid. Please ask the waiter if it is already paid.', 'access_denied');
  end if;
  if b.visit_id is distinct from v_visit.id then
    perform public.gebeta_error('This bill belongs to a different table visit.', 'access_denied');
  end if;
  if v_name is null or v_address is null or v_tin !~ '^[0-9]{10}$' then
    perform public.gebeta_error('Enter the recipient name, address and 10-digit TIN.', 'access_denied');
  end if;
  update public.bills set invoice_buyer = jsonb_strip_nulls(jsonb_build_object(
    'type', 'tax_invoice', 'name', v_name, 'address', v_address, 'tin', v_tin,
    'vatRegistrationNumber', coalesce(v_vat, '')))
  where id = b.id;
  perform public.gebeta_audit('invoice.requested', b.number, br.id, jsonb_build_object('buyerTin', v_tin));
  return public.gebeta_sv_answer(br.id, false, t.id);
exception when data_exception then
  perform public.gebeta_sv_bad_input();
end;
$$;

-- The paid-bill trigger snapshots buyer data if, and only if, the guest requested an invoice first.
create or replace function public.gebeta_issue_receipt(bill_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_bill_id bigint := $1;
  bl public.bills;
  b public.branches;
  d public.fiscal_documents;
  v_items jsonb;
  v_modes text;
  v_staff bigint;
  v_buyer jsonb;
begin
  select * into bl from public.bills x where x.id = v_bill_id for update;
  if bl.id is null then
    perform public.gebeta_error('Unknown bill.', 'not_found');
  end if;
  select * into d from public.fiscal_documents f where f.bill_id = v_bill_id and f.kind = 'receipt';
  if d.id is not null then
    return public.gebeta_mp_doc(d);
  end if;
  if bl.status <> 'paid' then
    perform public.gebeta_error('Only a paid bill gets a receipt.', 'access_denied');
  end if;
  select * into b from public.branches where id = bl.branch_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'description', coalesce(l.label ->> 'en', l.key),
      'descriptionAm', l.label ->> 'am',
      'quantity', coalesce(nullif(l.qty, 0), 1),
      'unitPrice', round(l.net / coalesce(nullif(l.qty, 0), 1) / 100.0, 2),
      'preTaxValue', public.gebeta_birr(l.net),
      'taxRate', l.vat_rate,
      'taxAmount', public.gebeta_birr(l.vat),
      'totalAmount', public.gebeta_birr(l.total)) order by l.id), '[]'::jsonb)
  into v_items from public.bill_lines l where l.bill_id = bl.id;
  select string_agg(upper(m), '+' order by m)
    into v_modes from (select distinct method as m from public.payments p where p.bill_id = bl.id and p.status = 'confirmed') x;
  if auth.uid() is not null then
    select id into v_staff from public.staff where user_id = auth.uid() and branch_id = bl.branch_id;
  end if;
  v_buyer := coalesce(bl.invoice_buyer, '{"type":"walk_in"}'::jsonb);
  d := public.gebeta_mp_make_doc(bl.branch_id, 'receipt', jsonb_build_object(
    'documentType', case when bl.invoice_buyer is not null then 'TAX_INVOICE' else 'RECEIPT' end,
    'transactionType', 'B2C',
    'date', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'seller', jsonb_build_object(
      'tin', coalesce(b.seller_tin, ''),
      'vatRegistrationNumber', coalesce(b.vat_registration_number, ''),
      'businessLicenseNumber', coalesce(b.business_license_number, ''),
      'name', coalesce(nullif(b.seller_name, ''), b.name ->> 'en'),
      'branch', b.name ->> 'en',
      'city', coalesce(b.seller_city, ''),
      'region', coalesce(b.seller_region, '')),
    'buyer', v_buyer,
    'bill', bl.number,
    'items', v_items,
    'totals', jsonb_build_object(
      'preTax', (select coalesce(round(sum((i ->> 'preTaxValue')::numeric), 2), 0) from jsonb_array_elements(v_items) i),
      'tax', (select coalesce(round(sum((i ->> 'taxAmount')::numeric), 2), 0) from jsonb_array_elements(v_items) i),
      'total', (select coalesce(round(sum((i ->> 'totalAmount')::numeric), 2), 0) from jsonb_array_elements(v_items) i)),
    'paymentMode', coalesce(v_modes, 'CASH'),
    'systemNumber', coalesce(b.mor_system_number, '')), bl.id, null, v_staff);
  return public.gebeta_mp_doc(d);
end;
$$;

revoke all on function public.gebeta_guest_invoice_request(jsonb) from public;
grant execute on function public.gebeta_guest_invoice_request(jsonb) to anon, authenticated;
