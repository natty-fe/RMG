# Building RMG's backend on Supabase: the rules every part follows

This turns the plan in `SUPABASE_MIGRATION.md` into code. The Odoo module
(`rmg-backend/addons/gebeta`) is the reference for behaviour and for the exact JSON each route
returns. The frontend must not need screen changes: it keeps calling `call('/gebeta/...', params)`.

## How the app reaches Supabase

- `VITE_BACKEND=supabase` turns the backend on (`backendOn` is true for `odoo` and `supabase`).
- `call(path, params)` in `rmg-frontend/src/lib/odoo.js` maps a path to a Postgres function:
  `/gebeta/order/place` → `gebeta_order_place(p jsonb) returns jsonb`. It POSTs
  `{ "p": params }` to `${VITE_SUPABASE_URL}/rest/v1/rpc/<name>` with the anon key as `apikey` and
  `Authorization: Bearer <staff access token, or the anon key>`.
- Every route function: `create or replace function public.gebeta_<route>(p jsonb default '{}')
  returns jsonb language plpgsql security definer set search_path = public`, granted to
  `anon, authenticated` (it checks who is calling itself). Revoke everything else.
- Errors: `raise exception '<plain sentence for the user>' using errcode = 'P0001', hint = '<code>'`
  where code is `access_denied`, `not_found`, `session_expired` or `server`. The adapter turns the
  PostgREST error into `BackendError(message, { code: hint })`.
- Return exactly the shape the Odoo route returns (field names, santim vs birr, nesting), so the
  screens work unchanged. Where Odoo returned birr floats, return the same; store santim inside.

## Who is calling

- **Staff** sign in through Supabase Auth with email `<staff id lowercased>@staff.rmg.app` and
  their password (the adapter does this for `/gebeta/login`, then calls `gebeta_login_info`).
  Inside functions, `auth.uid()` → `staff.user_id` gives the staff row, branch and roles.
  Helper: `gebeta_me_staff()` returns the staff row or raises `session_expired`.
- **Dine-in guests** can order without an account using the branch key and table QR secret / visit
  token, which the RPC checks; those calls run as `anon`. Takeaway orders require an authenticated
  customer profile with a phone number; the RPC builds the order's identity from that profile.
- **Platform team**: `platform_team` row for the auth user.
- **Manager assistant**: the Edge Function requires a valid Supabase Auth JWT and an active
  `manager` or `owner` row in `staff`. Deploy `manager-ai` with JWT verification enabled (the default;
  do not pass `--no-verify-jwt`).
- **Payment receipt checks**: the `payment-recheck` Edge Function validates the cashier session (or
  the guest's active table visit for the first check), loads the configured receiving account, and
  calls `GEBETA_PAYMENT_VERIFIER_URL`. Set this as a Supabase secret to the verifier's HTTPS `/verify`
  endpoint, then deploy the function and apply the payment verification migration. The function stores
  `verified`, `failed`, or `manual` guidance without confirming the payment; cashier approval remains
  a separate action.

## Database rules

- Money is santim `bigint` in tables. Every restaurant row has `branch_id`.
- Row-level security is ON for every table with **no policies for anon/authenticated** except where a
  screen reads a table directly (none yet). All access goes through the route functions.
- Numbering (`A-`, `B-`, `FS-`) from a `counters` table, per branch, with a row lock.
- Migrations live in `supabase/migrations/2026110800xxxx_<part>.sql`, one file per part, idempotent
  where reasonable (`create table if not exists`, `create or replace function`).
- Demo data (the Habesha Kitchen demo branch, its tables, menu, ingredients and the demo staff
  M-3001 Hanna, O-3000 Yonas, W-4001 Dawit, W-4002 Meron, K-1001 Abebe, K-1002 Tigist, B-5001 Liya,
  C-2001 Selam, all with password `demo1234`) goes in its own migration, inserting the auth users
  into `auth.users` and `auth.identities` with `crypt(password, gen_salt('bf'))`.
  Match the demo data in `rmg-frontend/src/lib/data.js`.

## Parts

1. **Foundation**: all tables + RLS + counters + helpers, staff sign-in, `me`, `logout`, the adapter
   in `odoo.js`, demo seed, `.env` switch.
2. **Service**: branches, floor read, table join, order place/send, tickets (move/cancel), bills,
   payments, guest call/pay, request resolve, table move/merge/split/clear, discounts and comps, `poll`.
3. **Back office**: menu, ingredients, stock, stations, settings, branch place, team, PIN and
   devices, suppliers and purchasing, stock reports.
4. **Money and platform**: shifts, fiscal receipts (simulator), tax, reports, issue reports,
   customer accounts, platform console, ads.

## Accounting ledger (initial operational version)

Migration `20261113000100_accounting_ledger.sql` adds branch-scoped accounts, immutable double-entry
journals, opening/backfill entries for existing paid bills and confirmed payments, and manager-only
ledger reports/manual journals. New paid bills post net sales and VAT; confirmed payments post to cash
or digital clearing through customer advances; payment reversals and credit notes post offsetting
entries. Received purchase stock with a recorded unit cost posts inventory and accounts payable.
Entries are stored in integer santim and every journal is validated to balance before it is written.

The screen is `/staff/ledger` and is visible to managers. It shows account balances, a trial balance,
period revenue/expenses, and journal details. Other activity can be recorded as a balanced manual
journal. This first version does not automatically value stock consumption/COGS, record supplier
settlements or bank-provider payouts, calculate recoverable input VAT, lock closed periods, or produce
accountant-approved statutory statements. Those rules and the chart mappings need review by an
Ethiopian accountant before formal reporting or tax filing. It is not a government e-invoice system.

Apply it to the linked Supabase project only after a verified backup and reviewing the target project:

```powershell
npx.cmd supabase migration list --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase db push --remote=xkephfqdzmpipqzquuhw
```

The migration backfills existing paid sales, their confirmed tenders, payment reversals, credit notes,
and received purchase stock. Review the generated trial balance and reconcile it to the existing cash,
payment-provider, purchase and stock records before relying on it. The frontend change deploys with the
normal Vercel build after its commit is pushed.
