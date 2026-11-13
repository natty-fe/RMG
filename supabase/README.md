# RMG Supabase database

This directory is the source of truth for the Supabase database and its configuration.

## Contents

- `migrations/` — the complete, ordered database change history: tables, column changes,
  constraints, indexes, functions/RPCs, triggers, security grants, and seed data. Do not edit an
  already-applied migration; add a new timestamped migration instead.
- `DATABASE-INVENTORY.md` — table inventory and migration map, plus notes on where to find the
  complete definitions and how to export a schema snapshot.
- `functions/` — Supabase Edge Functions and an example environment file. Never commit
  `functions/.env` or real credentials.
- `templates/` — Auth email templates.
- `config.toml` — local Supabase CLI configuration.

## Current project and migration commands

The production Supabase project reference is `xkephfqdzmpipqzquuhw`. From the repository root in
PowerShell, inspect migrations and then apply pending ones:

```powershell
npx.cmd supabase migration list --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase db push --remote=xkephfqdzmpipqzquuhw
```

Review the target and backup the database before applying changes. Do not include database
passwords, service-role keys, or function secrets in source files or command history.

## Exporting the applied schema

After the Supabase CLI can connect to the project and required PostgreSQL tools are installed, export
the live public schema to a local snapshot:

```powershell
npx.cmd supabase db dump --linked --schema public --file supabase/schema.sql
```

Treat `schema.sql` as a generated snapshot, not a migration. Refresh it after migrations have been
applied and commit it only after reviewing it for credentials or environment-specific data. The
versioned migrations remain the authoritative, reviewable change history.

## More setup documentation

- [Database inventory](DATABASE-INVENTORY.md)
- [Accounting ledger setup](../developer/ACCOUNTING-LEDGER-SETUP.md)
- [Database build notes](../docs/SUPABASE_BUILD.md)
- [Tax invoice and backup setup](../developer/TAX-INVOICES-AND-BACKUPS.md)
