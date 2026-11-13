# Accounting ledger setup

This guide covers the initial operational ledger in the Supabase-backed RMG application. It does not
configure an official Ethiopian electronic fiscal device and does not make the reports statutory
accounting statements.

## Before applying the migration

1. Confirm you are working with the intended Supabase project: `xkephfqdzmpipqzquuhw` (`RMG Management`).
2. Make and verify a Supabase database backup. The backup procedure is in
   [TAX-INVOICES-AND-BACKUPS.md](TAX-INVOICES-AND-BACKUPS.md#back-up-the-supabase-invoice-records).
3. Confirm the Supabase CLI is signed in. If needed, run `npx.cmd supabase login` from PowerShell and
   complete the browser sign-in.

Do not use the database password as a command. Supabase CLI authentication is separate from the
PostgreSQL backup connection URI.

## Apply the database migration

From the repository root in PowerShell, inspect the remote migration list and apply pending
migrations. This ledger migration backfills existing settled bills, confirmed payments and reversals,
credit notes, and received purchases with a recorded cost.

```powershell
npx.cmd supabase migration list --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase db push --remote=xkephfqdzmpipqzquuhw
```

Review the project target and migration plan before accepting the database change. This step does not
push Auth configuration or deploy Edge Functions.

## Deploy the frontend

The accounting page is available to managers at **Staff apps → Accounting ledger**. The production
frontend must use the Supabase backend (`VITE_BACKEND=supabase`) and the existing project URL and
public anon key in Vercel's environment settings. The current Vercel project builds from the GitHub
branch; after the database migration succeeds, push the frontend commit to that configured branch and
wait for its deployment to finish before using the page.

The local `.env.local` may still select the Odoo backend. This ledger screen currently uses Supabase
RPCs, so it is available on the Supabase-backed deployment and is not implemented for the legacy
Odoo backend.

## First reconciliation

After deployment, sign in as a manager and open **Accounting ledger**. Review the trial balance and
compare sales, VAT, cash/digital clearing, credit notes, and received purchase stock with the source
records. Check that total debits and credits agree. Resolve any differences with the restaurant's
accountant before using the reports for decisions or filings.

The cashier screen keeps **Open bills** and **Awaiting cashier verification** in the left bill menu.
The latter filters the bill list to bills with at least one payment awaiting cashier confirmation.

## Current scope

The ledger automatically posts settled bill sales and VAT, confirmed payments, payment reversals,
credit notes, and received purchase stock when its unit cost is recorded. Managers can post balanced
manual journals; posted journals are permanent and corrections must use reversing entries.

Inventory consumption/food cost, supplier settlements, provider-to-bank payouts, recoverable input VAT,
period locking, opening-balance import, and accountant-approved statutory statements are not yet
automated. Use this ledger as an operational accounting record only until an Ethiopian accountant
approves the account mappings, opening balances, and accounting treatment. The reporting framework is
set out in [Financial Reporting Proclamation No. 847/2014](https://justice.gov.et/en/law/financial-reporting-proclamation/).
