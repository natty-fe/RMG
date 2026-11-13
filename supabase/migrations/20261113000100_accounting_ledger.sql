-- Branch-scoped double-entry ledger. This is an operational accounting ledger, not an
-- Ethiopian Ministry of Revenues e-invoice or a substitute for accountant-approved reporting.

create table public.ledger_accounts (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  name text not null check (char_length(name) between 1 and 100),
  category text not null check (category in ('asset','liability','equity','revenue','expense')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_id, code), unique (branch_id, id)
);

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  branch_id bigint not null references public.branches(id) on delete cascade,
  number text not null,
  entry_date date not null,
  source_type text not null check (source_type in ('bill','payment','payment_reversal','credit_note','purchase','manual')),
  source_id text not null,
  memo text not null check (char_length(memo) between 1 and 240),
  status text not null default 'posted' check (status = 'posted'),
  created_by bigint references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (branch_id, id),
  unique (branch_id, number),
  unique (branch_id, source_type, source_id)
);
create index ledger_entries_branch_date on public.ledger_entries(branch_id, entry_date desc, id desc);

create table public.ledger_lines (
  id bigint generated always as identity primary key,
  branch_id bigint not null,
  entry_id bigint not null,
  account_id bigint not null,
  memo text not null default '',
  debit bigint not null default 0 check (debit >= 0),
  credit bigint not null default 0 check (credit >= 0),
  created_at timestamptz not null default now(),
  foreign key (branch_id, entry_id) references public.ledger_entries(branch_id, id) on delete cascade,
  foreign key (branch_id, account_id) references public.ledger_accounts(branch_id, id) on delete restrict,
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);
create index ledger_lines_entry on public.ledger_lines(entry_id);
create index ledger_lines_account on public.ledger_lines(branch_id, account_id, entry_id);

alter table public.ledger_accounts enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.ledger_lines enable row level security;
revoke all on public.ledger_accounts, public.ledger_entries, public.ledger_lines from public, anon, authenticated;

create or replace function public.gebeta_ledger_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Posted ledger entries are permanent; post a reversing entry to correct them.' using errcode = '55000';
end;
$$;
create trigger ledger_entries_immutable before update or delete on public.ledger_entries
  for each row execute function public.gebeta_ledger_immutable();
create trigger ledger_lines_immutable before update or delete on public.ledger_lines
  for each row execute function public.gebeta_ledger_immutable();

-- Seed a practical starting chart for each branch. Account mappings can be extended by a manager
-- later; code and category of these system accounts are stable for automated postings.
insert into public.ledger_accounts(branch_id, code, name, category)
select b.id, a.code, a.name, a.category
from public.branches b
cross join (values
  ('1000','Cash on hand','asset'),
  ('1010','Digital payment clearing','asset'),
  ('1100','Accounts receivable','asset'),
  ('1300','Inventory','asset'),
  ('2000','VAT payable','liability'),
  ('2050','Guest payment advances','liability'),
  ('2060','Customer refunds payable','liability'),
  ('2100','Accounts payable','liability'),
  ('3000','Owner equity','equity'),
  ('4000','Food and beverage sales','revenue'),
  ('5000','Cost of goods sold','expense'),
  ('6000','Operating expenses','expense')
) as a(code,name,category)
on conflict (branch_id, code) do nothing;

create or replace function public.gebeta_ledger_seed_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ledger_accounts(branch_id,code,name,category) values
    (new.id,'1000','Cash on hand','asset'),(new.id,'1010','Digital payment clearing','asset'),
    (new.id,'1100','Accounts receivable','asset'),(new.id,'1300','Inventory','asset'),
    (new.id,'2000','VAT payable','liability'),(new.id,'2050','Guest payment advances','liability'),
    (new.id,'2060','Customer refunds payable','liability'),(new.id,'2100','Accounts payable','liability'),
    (new.id,'3000','Owner equity','equity'),(new.id,'4000','Food and beverage sales','revenue'),
    (new.id,'5000','Cost of goods sold','expense'),(new.id,'6000','Operating expenses','expense')
  on conflict (branch_id,code) do nothing;
  return new;
end;
$$;
drop trigger if exists ledger_seed_new_branch on public.branches;
create trigger ledger_seed_new_branch after insert on public.branches
  for each row execute function public.gebeta_ledger_seed_branch();

create or replace function public.gebeta_ledger_account(p_branch bigint, p_code text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.ledger_accounts where branch_id = p_branch and code = p_code and active;
$$;

-- Internal posting primitive. Amounts in supplied lines are integer santim. This function refuses
-- unbalanced, zero, or malformed journals and is idempotent per source event.
create or replace function public.gebeta_ledger_create(
  p_branch bigint, p_date date, p_type text, p_source text, p_memo text, p_lines jsonb, p_actor bigint default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_row jsonb;
  v_account bigint;
  v_debit bigint;
  v_credit bigint;
begin
  select id into v_id from public.ledger_entries
    where branch_id = p_branch and source_type = p_type and source_id = p_source;
  if v_id is not null then return v_id; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'A journal needs at least two lines.' using errcode = '22023';
  end if;
  for v_row in select value from jsonb_array_elements(p_lines) loop
    v_account := public.gebeta_ledger_account(p_branch, v_row->>'account');
    v_debit := coalesce((v_row->>'debit')::bigint, 0);
    v_credit := coalesce((v_row->>'credit')::bigint, 0);
    if v_account is null or v_debit < 0 or v_credit < 0 or (v_debit > 0 and v_credit > 0) then
      raise exception 'Journal line is invalid.' using errcode = '22023';
    end if;
    if v_debit = 0 and v_credit = 0 then continue; end if;
    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
  end loop;
  if v_total_debit = 0 or v_total_debit <> v_total_credit then
    raise exception 'Journal debits and credits must balance.' using errcode = '22023';
  end if;
  insert into public.ledger_entries(branch_id, number, entry_date, source_type, source_id, memo, created_by)
  values (p_branch, public.gebeta_next_number(p_branch, 'GJ'), p_date, p_type, p_source, left(p_memo,240), p_actor)
  on conflict (branch_id, source_type, source_id) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.ledger_entries where branch_id = p_branch and source_type = p_type and source_id = p_source;
    return v_id;
  end if;
  for v_row in select value from jsonb_array_elements(p_lines) loop
    v_account := public.gebeta_ledger_account(p_branch, v_row->>'account');
    v_debit := coalesce((v_row->>'debit')::bigint, 0);
    v_credit := coalesce((v_row->>'credit')::bigint, 0);
    if v_debit = 0 and v_credit = 0 then continue; end if;
    insert into public.ledger_lines(branch_id, entry_id, account_id, memo, debit, credit)
    values (p_branch, v_id, v_account, left(coalesce(v_row->>'memo',''),160),
            v_debit, v_credit);
  end loop;
  return v_id;
end;
$$;

-- Capture settled sales from immutable bill-line snapshots, then separately capture each confirmed
-- tender against receivables. That preserves the distinction between sales and money received.
create or replace function public.gebeta_ledger_bill_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_net bigint;
  v_vat bigint;
  v_advance bigint;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' and new.total > 0 then
    select coalesce(sum(net),0), coalesce(sum(vat),0) into v_net, v_vat
      from public.bill_lines where bill_id = new.id;
    select coalesce(sum(amount),0) into v_advance from public.payments where bill_id=new.id and status='confirmed';
    perform public.gebeta_ledger_create(new.branch_id, (new.closed_at at time zone 'Africa/Addis_Ababa')::date,
      'bill', new.id::text, 'Sale ' || new.number,
      jsonb_build_array(
        jsonb_build_object('account','1100','debit',new.total,'credit',0,'memo',new.number),
        jsonb_build_object('account','4000','debit',0,'credit',v_net,'memo',new.number),
        jsonb_build_object('account','2000','debit',0,'credit',v_vat,'memo','VAT ' || new.number),
        jsonb_build_object('account','2050','debit',v_advance,'credit',0,'memo',new.number),
        jsonb_build_object('account','1100','debit',0,'credit',v_advance,'memo',new.number)
      ));
  end if;
  return null;
end;
$$;
drop trigger if exists ledger_bill_paid on public.bills;
create trigger ledger_bill_paid after update of status on public.bills
  for each row execute function public.gebeta_ledger_bill_paid();

create or replace function public.gebeta_ledger_payment_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_date date := (coalesce(new.confirmed_at,new.created_at) at time zone 'Africa/Addis_Ababa')::date;
  v_debit_account text := case when new.method = 'cash' then '1000' else '1010' end;
  v_bill public.bills;
begin
  select * into v_bill from public.bills where id = new.bill_id;
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    perform public.gebeta_ledger_create(new.branch_id, v_date, 'payment', new.id::text,
      'Payment for ' || coalesce(v_bill.number,'bill'),
      jsonb_build_array(
        jsonb_build_object('account',v_debit_account,'debit',new.amount,'credit',0,'memo',coalesce(new.ref,new.provider,new.method)),
        jsonb_build_object('account','2050','debit',0,'credit',new.amount,'memo',coalesce(v_bill.number,'bill'))
      ), new.confirmed_by);
  elsif new.status = 'reversed' and old.status = 'confirmed' then
    perform public.gebeta_ledger_create(new.branch_id, (coalesce(new.reversed_at,now()) at time zone 'Africa/Addis_Ababa')::date,
      'payment_reversal', new.id::text, 'Reverse payment for ' || coalesce(v_bill.number,'bill'),
      jsonb_build_array(
        jsonb_build_object('account','2050','debit',new.amount,'credit',0,'memo',coalesce(v_bill.number,'bill')),
        jsonb_build_object('account',v_debit_account,'debit',0,'credit',new.amount,'memo',coalesce(new.ref,new.provider,new.method))
      ), new.reversed_by);
  end if;
  return null;
end;
$$;
drop trigger if exists ledger_payment_changed on public.payments;
create trigger ledger_payment_changed after insert or update of status on public.payments
  for each row execute function public.gebeta_ledger_payment_changed();

create or replace function public.gebeta_ledger_credit_note() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pre_tax bigint;
  v_tax bigint;
  v_total bigint;
  v_bill text;
begin
  if new.kind <> 'credit_note' then return null; end if;
  v_pre_tax := round(coalesce((new.data->'totals'->>'preTax')::numeric,0)*100)::bigint;
  v_tax := round(coalesce((new.data->'totals'->>'tax')::numeric,0)*100)::bigint;
  v_total := round(coalesce((new.data->'totals'->>'total')::numeric,0)*100)::bigint;
  v_bill := coalesce(new.data->>'bill',new.number);
  if v_total > 0 then
    perform public.gebeta_ledger_create(new.branch_id,(new.issued_at at time zone 'Africa/Addis_Ababa')::date,
      'credit_note',new.id::text,'Credit note ' || new.number,
      jsonb_build_array(
        jsonb_build_object('account','4000','debit',v_pre_tax,'credit',0,'memo',v_bill),
        jsonb_build_object('account','2000','debit',v_tax,'credit',0,'memo','VAT ' || v_bill),
        jsonb_build_object('account','2060','debit',0,'credit',v_total,'memo',v_bill)
      ));
  end if;
  return null;
end;
$$;
drop trigger if exists ledger_credit_note on public.fiscal_documents;
create trigger ledger_credit_note after insert on public.fiscal_documents
  for each row execute function public.gebeta_ledger_credit_note();

create or replace function public.gebeta_ledger_stock_received() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cost bigint;
  v_po text;
  v_amount bigint;
begin
  if new.kind <> 'receive' or new.purchase_order_id is null then return null; end if;
  select pl.price, po.number into v_cost,v_po
    from public.purchase_order_lines pl join public.purchase_orders po on po.id=pl.order_id
    where pl.order_id=new.purchase_order_id and pl.ingredient_id=new.ingredient_id limit 1;
  v_amount := round(new.qty * coalesce(v_cost,0))::bigint;
  if v_amount > 0 then
    perform public.gebeta_ledger_create(new.branch_id,(new.created_at at time zone 'Africa/Addis_Ababa')::date,
      'purchase',new.id::text,'Goods received ' || coalesce(v_po,new.reference,'purchase'),
      jsonb_build_array(
        jsonb_build_object('account','1300','debit',v_amount,'credit',0,'memo',coalesce(v_po,new.reference,'')),
        jsonb_build_object('account','2100','debit',0,'credit',v_amount,'memo',coalesce(v_po,new.reference,''))
      ));
  end if;
  return null;
end;
$$;
drop trigger if exists ledger_stock_received on public.stock_moves;
create trigger ledger_stock_received after insert on public.stock_moves
  for each row execute function public.gebeta_ledger_stock_received();

-- Materialize existing settled activity once when this migration runs, using the same idempotent
-- posting routine as live events. No open bills or unconfirmed payments are treated as revenue/cash.
do $$
declare r record;
begin
  for r in select id, branch_id, number, total, closed_at from public.bills where status = 'paid' order by id loop
    perform public.gebeta_ledger_create(r.branch_id, (r.closed_at at time zone 'Africa/Addis_Ababa')::date,
      'bill', r.id::text, 'Sale ' || r.number,
      (select jsonb_build_array(
        jsonb_build_object('account','1100','debit',r.total,'credit',0,'memo',r.number),
        jsonb_build_object('account','4000','debit',0,'credit',coalesce(sum(l.net),0),'memo',r.number),
        jsonb_build_object('account','2000','debit',0,'credit',coalesce(sum(l.vat),0),'memo','VAT ' || r.number),
        jsonb_build_object('account','2050','debit',(select coalesce(sum(p.amount),0) from public.payments p where p.bill_id=r.id and p.status='confirmed'),'credit',0,'memo',r.number),
        jsonb_build_object('account','1100','debit',0,'credit',(select coalesce(sum(p.amount),0) from public.payments p where p.bill_id=r.id and p.status='confirmed'),'memo',r.number))
       from public.bill_lines l where l.bill_id = r.id));
  end loop;
  for r in select p.*, b.number as bill_number from public.payments p join public.bills b on b.id=p.bill_id where p.status='confirmed' order by p.confirmed_at nulls first,p.id loop
    perform public.gebeta_ledger_create(r.branch_id, (coalesce(r.confirmed_at,r.created_at) at time zone 'Africa/Addis_Ababa')::date,
      'payment', r.id::text, 'Payment for ' || r.bill_number,
      jsonb_build_array(
        jsonb_build_object('account',case when r.method='cash' then '1000' else '1010' end,'debit',r.amount,'credit',0,'memo',coalesce(r.ref,r.provider,r.method)),
        jsonb_build_object('account','2050','debit',0,'credit',r.amount,'memo',r.bill_number)
      ), r.confirmed_by);
  end loop;
  for r in select p.*, b.number as bill_number from public.payments p join public.bills b on b.id=p.bill_id where p.status='reversed' order by p.reversed_at nulls first,p.id loop
    perform public.gebeta_ledger_create(r.branch_id, (coalesce(r.reversed_at,now()) at time zone 'Africa/Addis_Ababa')::date,
      'payment_reversal', r.id::text, 'Reverse payment for ' || r.bill_number,
      jsonb_build_array(
        jsonb_build_object('account','2050','debit',r.amount,'credit',0,'memo',r.bill_number),
        jsonb_build_object('account',case when r.method='cash' then '1000' else '1010' end,'debit',0,'credit',r.amount,'memo',coalesce(r.ref,r.provider,r.method))
      ), r.reversed_by);
  end loop;
  for r in select id,branch_id,number,issued_at,data from public.fiscal_documents where kind='credit_note' order by id loop
    perform public.gebeta_ledger_create(r.branch_id,(r.issued_at at time zone 'Africa/Addis_Ababa')::date,
      'credit_note',r.id::text,'Credit note ' || r.number,
      jsonb_build_array(
        jsonb_build_object('account','4000','debit',round(coalesce((r.data->'totals'->>'preTax')::numeric,0)*100)::bigint,'credit',0,'memo',r.number),
        jsonb_build_object('account','2000','debit',round(coalesce((r.data->'totals'->>'tax')::numeric,0)*100)::bigint,'credit',0,'memo','VAT ' || r.number),
        jsonb_build_object('account','2060','debit',0,'credit',round(coalesce((r.data->'totals'->>'total')::numeric,0)*100)::bigint,'memo',r.number)
      ));
  end loop;
  for r in select sm.id,sm.branch_id,sm.created_at,sm.qty,sm.reference,po.number po_number,pl.price
      from public.stock_moves sm join public.purchase_order_lines pl on pl.order_id=sm.purchase_order_id and pl.ingredient_id=sm.ingredient_id
      join public.purchase_orders po on po.id=sm.purchase_order_id where sm.kind='receive' order by sm.id loop
    if round(r.qty * coalesce(r.price,0)) > 0 then
      perform public.gebeta_ledger_create(r.branch_id,(r.created_at at time zone 'Africa/Addis_Ababa')::date,
        'purchase',r.id::text,'Goods received ' || coalesce(r.po_number,r.reference,'purchase'),
        jsonb_build_array(
          jsonb_build_object('account','1300','debit',round(r.qty*coalesce(r.price,0))::bigint,'credit',0,'memo',coalesce(r.po_number,r.reference,'')),
          jsonb_build_object('account','2100','debit',0,'credit',round(r.qty*coalesce(r.price,0))::bigint,'memo',coalesce(r.po_number,r.reference,''))
        ));
    end if;
  end loop;
end;
$$;

-- Managers can read branch ledger and create explicit balanced journals. The function accepts birr
-- amounts in the UI, converts to santim, and rejects unbalanced/manual posting attempts.
create or replace function public.gebeta_ledger(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.staff := public.gebeta_me_staff(); v_from date; v_to date; v_account bigint;
begin
  perform public.gebeta_need(s, array['manager']);
  v_from := coalesce(nullif(p->>'from','')::date, current_date - 30);
  v_to := coalesce(nullif(p->>'to','')::date, current_date);
  if v_to < v_from or v_to - v_from > 366 then raise exception 'Choose a date range of up to one year.' using errcode='22023'; end if;
  if nullif(p->>'account','') is not null then
    select id into v_account from public.ledger_accounts where branch_id=s.branch_id and code=p->>'account' and active;
  end if;
  return jsonb_build_object(
    'from',v_from,'to',v_to,
    'accounts',(select coalesce(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'category',a.category,'debit',coalesce(x.debit,0),'credit',coalesce(x.credit,0),'periodDebit',coalesce(x.period_debit,0),'periodCredit',coalesce(x.period_credit,0)) order by a.code),'[]'::jsonb)
      from public.ledger_accounts a left join lateral (select sum(l.debit)::bigint debit,sum(l.credit)::bigint credit,
          sum(l.debit) filter(where e.entry_date between v_from and v_to)::bigint period_debit,
          sum(l.credit) filter(where e.entry_date between v_from and v_to)::bigint period_credit
        from public.ledger_lines l join public.ledger_entries e on e.id=l.entry_id where l.account_id=a.id and e.entry_date<=v_to) x on true where a.branch_id=s.branch_id and a.active),
    'entries',(select coalesce(jsonb_agg(q.entry order by q.entry_date desc,q.id desc),'[]'::jsonb) from (
      select e.id,e.entry_date,jsonb_build_object('number',e.number,'date',e.entry_date,'source',e.source_type,'memo',e.memo,'debit',x.debit,'credit',x.credit,'lines',x.lines) entry
      from public.ledger_entries e cross join lateral (select sum(l.debit)::bigint debit,sum(l.credit)::bigint credit,jsonb_agg(jsonb_build_object('account',a.code,'name',a.name,'memo',l.memo,'debit',l.debit,'credit',l.credit) order by a.code) lines from public.ledger_lines l join public.ledger_accounts a on a.id=l.account_id where l.entry_id=e.id and (v_account is null or l.account_id=v_account)) x
      where e.branch_id=s.branch_id and e.entry_date between v_from and v_to and x.lines is not null
      order by e.entry_date desc,e.id desc limit 500) q)
  );
end;
$$;

create or replace function public.gebeta_ledger_post(p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.staff := public.gebeta_me_staff(); v_lines jsonb:=p->'lines'; v_date date; v_memo text; v_id bigint;
begin
  perform public.gebeta_need(s,array['manager']);
  v_date := coalesce(nullif(p->>'date','')::date,current_date);
  v_memo := nullif(left(btrim(coalesce(p->>'memo','')),240),'');
  if v_memo is null then raise exception 'Enter a journal description.' using errcode='22023'; end if;
  if jsonb_typeof(v_lines)<>'array' then raise exception 'Enter journal lines.' using errcode='22023'; end if;
  if jsonb_array_length(v_lines)<2 or jsonb_array_length(v_lines)>20 then raise exception 'Enter 2 to 20 journal lines.' using errcode='22023'; end if;
  -- Manual form sends amounts in ETB. Normalize to santim before the shared validator.
  select jsonb_agg(jsonb_build_object('account',x->>'account','memo',left(coalesce(x->>'memo',''),160),
       'debit',round(coalesce((x->>'debit')::numeric,0)*100)::bigint,
       'credit',round(coalesce((x->>'credit')::numeric,0)*100)::bigint)) into v_lines
    from jsonb_array_elements(v_lines) x;
  v_id := public.gebeta_ledger_create(s.branch_id,v_date,'manual',gen_random_uuid()::text,v_memo,v_lines,s.id);
  return jsonb_build_object('id',v_id,'number',(select number from public.ledger_entries where id=v_id));
end;
$$;

revoke all on function public.gebeta_ledger_account(bigint,text), public.gebeta_ledger_create(bigint,date,text,text,text,jsonb,bigint),
  public.gebeta_ledger_immutable(), public.gebeta_ledger_seed_branch(), public.gebeta_ledger_bill_paid(), public.gebeta_ledger_payment_changed(), public.gebeta_ledger_credit_note(), public.gebeta_ledger_stock_received() from public, anon, authenticated;
revoke all on function public.gebeta_ledger(jsonb), public.gebeta_ledger_post(jsonb) from public, anon;
grant execute on function public.gebeta_ledger(jsonb), public.gebeta_ledger_post(jsonb) to authenticated;
