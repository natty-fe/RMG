-- Persist the automated receipt check separately from cashier approval. A verified receipt
-- never changes the payment's initiated status or closes the bill.
alter table public.payments
  add column if not exists verification_status text not null default 'manual'
    check (verification_status in ('queued', 'checking', 'verified', 'failed', 'manual')),
  add column if not exists verification_message text,
  add column if not exists verification_checked_at timestamptz,
  add column if not exists receipt_transaction_id text;

create or replace function public.gebeta_sv_payment_json(pa public.payments, p_guest boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('key', pa.key, 'payer', pa.payer, 'amount', pa.amount, 'method', pa.method, 'status', pa.status,
                            'ref', pa.ref, 'provider', pa.provider)
    || case when pa.confirmed_at is not null then jsonb_build_object('confirmedAt', public.gebeta_ms(pa.confirmed_at)) else '{}'::jsonb end
    || case when not p_guest and pa.confirmed_by is not null
            then coalesce((select jsonb_build_object('confirmedBy', s.staff_id) from public.staff s where s.id = pa.confirmed_by), '{}'::jsonb)
            else '{}'::jsonb end
    || case when pa.reason is not null then jsonb_build_object('reason', pa.reason) else '{}'::jsonb end
    || case when not p_guest then jsonb_build_object(
         'verificationStatus', pa.verification_status,
         'verificationMessage', pa.verification_message,
         'verificationCheckedAt', public.gebeta_ms(pa.verification_checked_at),
         'receiptTransactionId', pa.receipt_transaction_id
       ) else '{}'::jsonb end;
$$;

revoke all on function public.gebeta_sv_payment_json(public.payments, boolean) from public, anon, authenticated;
