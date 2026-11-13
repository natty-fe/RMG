-- Store the seller's tax registration and business licence details on each branch.
-- Tax is fixed at 15% when enabled; fiscal documents snapshot details at issue time.
alter table public.branches
  add column if not exists vat_registration_number text,
  add column if not exists business_license_number text;

update public.branches set tax_rate = 15 where tax_rate is distinct from 15;

create or replace function public.gebeta_sv_vat_rate(p_branch public.branches) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case when p_branch.vat_registered then 15::numeric else 0::numeric end;
$$;

create or replace function public.gebeta_sv_tax_json(p_branch bigint) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'vatRegistered', b.vat_registered,
    'pricesIncludeVat', b.prices_include_vat,
    'serviceCharge', b.service_charge::float8,
    'vatRate', case when b.vat_registered then 15 else 0 end,
    'taxRate', 15,
    'provider', b.fiscal_provider,
    'seller', jsonb_build_object(
      'name', coalesce(b.seller_name, b.name ->> 'en'),
      'tin', coalesce(b.seller_tin, ''),
      'vatRegistrationNumber', coalesce(b.vat_registration_number, ''),
      'businessLicenseNumber', coalesce(b.business_license_number, ''),
      'city', coalesce(b.seller_city, ''),
      'region', coalesce(b.seller_region, ''),
      'branch', b.name ->> 'en'))
  from public.branches b where b.id = p_branch;
$$;

create or replace function public.gebeta_mp_tax(b public.branches) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'vatRegistered', b.vat_registered,
    'pricesIncludeVat', b.prices_include_vat,
    'serviceCharge', b.service_charge,
    'vatRate', case when b.vat_registered then 15 else 0 end,
    'taxRate', 15,
    'provider', b.fiscal_provider,
    'seller', jsonb_build_object(
      'name', coalesce(nullif(b.seller_name, ''), b.name ->> 'en'),
      'tin', coalesce(b.seller_tin, ''),
      'vatRegistrationNumber', coalesce(b.vat_registration_number, ''),
      'businessLicenseNumber', coalesce(b.business_license_number, ''),
      'city', coalesce(b.seller_city, ''),
      'region', coalesce(b.seller_region, ''),
      'branch', b.name ->> 'en'));
$$;

create or replace function public.gebeta_tax_save(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '5s' as $$
declare
  s public.staff := public.gebeta_me_staff();
  v jsonb := case when jsonb_typeof(p -> 'settings') = 'object' then p -> 'settings' else '{}'::jsonb end;
  seller jsonb := case when jsonb_typeof(v -> 'seller') = 'object' then v -> 'seller' else '{}'::jsonb end;
  v_tin text := coalesce(public.gebeta_mp_text(seller ->> 'tin', 40), '');
  v_vat_reg text := coalesce(public.gebeta_mp_text(seller ->> 'vatRegistrationNumber', 80), '');
  v_license text := coalesce(public.gebeta_mp_text(seller ->> 'businessLicenseNumber', 80), '');
  v_charge numeric := coalesce(public.gebeta_mp_num(v -> 'serviceCharge'), 0);
  v_provider text := coalesce(public.gebeta_mp_text(v ->> 'provider', 20), 'none');
  b public.branches;
begin
  perform public.gebeta_need(s, array['manager']);
  if v_tin <> '' and v_tin !~ '^[0-9]{10}$' then
    perform public.gebeta_error('A TIN is 10 digits.', 'access_denied');
  end if;
  if (v ? 'serviceCharge' and jsonb_typeof(v -> 'serviceCharge') <> 'null' and public.gebeta_mp_num(v -> 'serviceCharge') is null) or not v_charge between 0 and 25 then
    perform public.gebeta_error('A service charge is between 0 and 25%.', 'access_denied');
  end if;
  if v_provider not in ('none', 'simulator', 'mor') then
    perform public.gebeta_error('Unknown way of registering receipts.', 'access_denied');
  end if;
  if v_provider = 'mor' then
    perform public.gebeta_error('The Ministry of Revenues connection is not available yet: the official API has not been published.', 'access_denied');
  end if;
  if v_provider <> 'none' and v_tin = '' then
    perform public.gebeta_error('Enter the restaurant’s TIN before registering receipts.', 'access_denied');
  end if;
  update public.branches set
    vat_registered = public.gebeta_mp_bool(v -> 'vatRegistered', false),
    tax_rate = 15,
    prices_include_vat = public.gebeta_mp_bool(v -> 'pricesIncludeVat', true),
    service_charge = round(v_charge, 2),
    fiscal_provider = v_provider,
    seller_tin = nullif(v_tin, ''),
    vat_registration_number = nullif(v_vat_reg, ''),
    business_license_number = nullif(v_license, ''),
    seller_name = coalesce(public.gebeta_mp_text(seller ->> 'name', 80), seller_name),
    seller_city = coalesce(public.gebeta_mp_text(seller ->> 'city', 60), seller_city),
    seller_region = coalesce(public.gebeta_mp_text(seller ->> 'region', 60), seller_region)
  where id = s.branch_id
  returning * into b;
  perform public.gebeta_audit('tax settings saved', b.key, b.id, public.gebeta_mp_tax(b));
  if to_regprocedure('public.gebeta_bill_refresh_open(bigint)') is not null then
    perform public.gebeta_bill_refresh_open(b.id);
  end if;
  return public.gebeta_mp_tax(b);
end;
$$;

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
  into v_items
  from public.bill_lines l where l.bill_id = bl.id;
  select string_agg(upper(m), '+' order by m) into v_modes
  from (select distinct method as m from public.payments p where p.bill_id = bl.id and p.status = 'confirmed') x;
  if auth.uid() is not null then
    select id into v_staff from public.staff where user_id = auth.uid() and branch_id = bl.branch_id;
  end if;
  d := public.gebeta_mp_make_doc(bl.branch_id, 'receipt', jsonb_build_object(
    'documentType', 'RECEIPT',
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
    'buyer', jsonb_build_object('type', 'walk_in'),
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

-- Existing open bills follow the new fixed 15% rate after all tax functions are in place.
-- Paid bills and issued receipt snapshots are intentionally left unchanged.
do $$
declare
  v_branch bigint;
begin
  for v_branch in select id from public.branches order by id loop
    perform public.gebeta_bill_refresh_open(v_branch);
  end loop;
end;
$$;
