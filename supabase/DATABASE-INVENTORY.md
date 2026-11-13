# Supabase database inventory

This inventory identifies every table declared by the repository's migration files and the first
migration that creates it. Later migrations can alter columns, constraints, indexes, triggers, and
permissions, so the table's final definition is the result of applying **all** files in
[`migrations/`](migrations/) in timestamp order. This file is a navigation guide, not a replacement
for those SQL definitions or a dump of the live project's current state.

## Tables

| Table | First declared in |
|---|---|
| `public.adjustments` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.ads` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.ai_requests` | [`20261107000000_ai_requests.sql`](migrations/20261107000000_ai_requests.sql) |
| `public.areas` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.audit_log` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.bill_lines` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.bills` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.branch_posts` | [`20261108001100_back_office.sql`](migrations/20261108001100_back_office.sql) |
| `public.branches` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.categories` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.counters` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.customer_profiles` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.devices` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.dishes` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.fiscal_documents` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.gebeta_secrets` | [`20261108001200_money_platform.sql`](migrations/20261108001200_money_platform.sql) |
| `public.ingredient_stock` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.ingredient_supply` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.ingredients` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.issue_reports` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.lead_attempts` | [`20261106000000_marketing_leads.sql`](migrations/20261106000000_marketing_leads.sql) |
| `public.leads` | [`20261106000000_marketing_leads.sql`](migrations/20261106000000_marketing_leads.sql) |
| `public.ledger_accounts` | [`20261113000100_accounting_ledger.sql`](migrations/20261113000100_accounting_ledger.sql) |
| `public.ledger_entries` | [`20261113000100_accounting_ledger.sql`](migrations/20261113000100_accounting_ledger.sql) |
| `public.ledger_lines` | [`20261113000100_accounting_ledger.sql`](migrations/20261113000100_accounting_ledger.sql) |
| `public.payment_providers` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.payments` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.platform_auth_attempts` | [`20261108001900_platform_mfa.sql`](migrations/20261108001900_platform_mfa.sql) |
| `public.platform_auth_challenges` | [`20261108001900_platform_mfa.sql`](migrations/20261108001900_platform_mfa.sql) |
| `public.platform_team` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.purchase_order_lines` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.purchase_orders` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.rate_limits` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.requests` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.shifts` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.staff` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.staff_schedules` | [`20261113000600_staff_schedules.sql`](migrations/20261113000600_staff_schedules.sql) |
| `public.station_categories` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.station_members` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.stations` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.stock_moves` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.stock_reports` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.suppliers` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.tables` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.tickets` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.visit_members` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.visits` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |
| `public.walk_in_customers` | [`20261108000100_schema.sql`](migrations/20261108000100_schema.sql) |

## Other database objects

The migrations also define the PostgREST RPC functions used by the application, helper functions,
triggers, indexes, RLS settings, grants, and demo seed records. Search the migration files for
`CREATE OR REPLACE FUNCTION`, `CREATE TRIGGER`, `CREATE INDEX`, `ENABLE ROW LEVEL SECURITY`, and
`GRANT` to locate the exact definitions and changes. Later migrations may replace functions or adjust
permissions, so reviewing only the first schema migration is not sufficient. The Gursha AI
historical business snapshot is defined in
[`20261113000800_ai_business_history.sql`](migrations/20261113000800_ai_business_history.sql) and
is callable only by the authenticated server-side Edge Function's `service_role` client.

## Migration order

Apply every SQL migration in filename timestamp order; the Supabase CLI tracks what has already run.
The initial schema is followed by foundation helpers, demo data, service and back-office RPCs, money
and platform features, security changes, guest flows, and subsequent bug fixes. Recent migrations add
the operational accounting ledger, auditable staff work handoffs, manager-created staff schedules,
restaurant-local calendar ranges for staff history, and a private historical sales summary for
Gursha AI.

Use the root [Supabase README](README.md) for migration commands and instructions to export a reviewed
snapshot of the live public schema to `supabase/schema.sql`.
