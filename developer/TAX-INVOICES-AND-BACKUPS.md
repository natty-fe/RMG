# Tax invoices, receipts and backups

## Ethiopian invoice rules and current limits

The VAT Proclamation No. 1341/2024 and VAT Regulation No. 570/2025 are the current framework checked for this feature. A registered supplier generally issues a tax invoice at supply time. For a cash sale of ETB 10,000 or less, the supplier may omit it unless the customer asks. The regulation lists the invoice heading, supplier and recipient details, individualized serial number and issue date, item descriptions and quantities, consideration, and VAT amount. An electronic fiscal device must be registered for use and its invoice data must be sent to the Tax Authority.

This application stores itemized, numbered receipts and tax calculations, but it is **not an approved/connected Ethiopian electronic fiscal device**. Its local and simulator receipts are not government-registered tax invoices. A guest can request a tax invoice before payment and provide recipient details; the restaurant should use an authorized invoicing method if its tax authority requires one. The Ministry of Justice lists Directive No. 1142/2026 for electronic invoicing; a live government registration integration still needs the applicable technical specification, enrollment and approval.

## Business details and tax

Guests are asked for recipient name, address, 10-digit TIN, and (optionally) VAT registration number only after they tap **Request a tax invoice**. They must request it before the bill is paid so the details are captured in the immutable invoice snapshot. A guest who has already paid should ask staff to issue a formal invoice through an approved process.

Managers can set the branch's 10-digit TIN, VAT registration number, business licence number, registered business name, and city in **Staff → Tax and receipts**. A paid bill's receipt copies those seller details when it is issued, so later profile edits do not rewrite receipts already issued.

When the manager enables tax, the app applies the requested fixed **15% tax**. Menu prices can be marked as tax-inclusive or have tax added on top. Existing open bills are recalculated when the migration is applied; paid bills and already issued receipt snapshots remain unchanged.

The app currently makes a signed digital receipt and supports a test simulator. It is **not yet connected to the Ministry of Revenues**, so simulator/test receipts and locally numbered receipts are not official government e-invoices. Do not present them as government-registered invoices until the official integration and required accreditation are complete.

The Supabase project linked in this checkout is `xkephfqdzmpipqzquuhw` (`RMG Management`). Run these from the repository root in PowerShell after confirming this is the intended production project and backing it up. The database command applies migrations `20261112000700` through `20261112001000`; the config command updates hosted Auth redirect settings; the function command deploys the changed `staff-password` Edge Function. Review each CLI target/diff and confirmation prompt before accepting:

```powershell
npx.cmd supabase migration list --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase db push --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase config push --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase functions deploy staff-password --remote=xkephfqdzmpipqzquuhw
```

The migrations expire old table visits, add tax and seller details, support guest invoice requests, and update the staff password length. The migration push also applies the `20261112000900_tax_invoice_business_details.sql` VAT configuration and open-bill recalculation.

The Odoo add-on changes are separate. From `rmg-backend` in PowerShell, after backing up the Odoo database and filestore, run:

```powershell
docker compose run --rm odoo -- -d gebeta -u gebeta --stop-after-init
docker compose restart odoo
```

## Back up the Supabase invoice records

Paid bills, tax calculations, invoice snapshots, signing counters, and receipt records are in Supabase Postgres. `rmg-backend/deploy/backup.sh` only backs up the Odoo database and Odoo filestore; it does **not** back up Supabase.

Install PostgreSQL command-line tools (`pg_dump` and `pg_restore`). In PowerShell, set `SUPABASE_DB_URL` to the Supabase project's direct Postgres connection URI from **Supabase → Project Settings → Database → Connection string**. Use the direct database host, and URL-encode special characters in the password. Keep it only in the current session or a protected secret store; never commit it or paste it into a tracked file.

```powershell
$env:SUPABASE_DB_URL = 'postgresql://postgres:URL_ENCODED_PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres'
& .\rmg-backend\deploy\supabase-backup.ps1
```

The script writes a custom-format dump to `%LOCALAPPDATA%\RMG\backups\supabase`, verifies it with `pg_restore --list`, restricts the folder and file to the current Windows account, and retains 30 days by default. Override retention with `-KeepDays 60` or choose a protected folder with `-OutputDirectory 'D:\RMG-backups\supabase'`.

For disaster recovery, keep a second copy away from this computer. Install and configure [rclone](https://rclone.org/) with an encrypted `crypt` remote, then set `RMG_SUPABASE_BACKUP_REMOTE` to that remote path before running the script. The script copies the verified archive there. Keep the rclone configuration and encryption password separately and safely; without them, the remote copy cannot be decrypted.

Schedule the script in Windows Task Scheduler (for example, daily at 03:00). Run it under the same Windows account that can read the connection secret and backup directory. Task Scheduler should call `powershell.exe` with arguments `-NoProfile -ExecutionPolicy RemoteSigned -File "C:\Users\YOUR_USER\Desktop\RMG\rmg-backend\deploy\supabase-backup.ps1"`. Configure the secret for that account before scheduling, then run the task once manually and confirm that a verified `.dump` appears and, if configured, reaches the encrypted remote.

## Restore safely

Restore into a **new or empty recovery database/project first**, not into the live production database. Install the PostgreSQL client tools matching the server major version and configure a connection to the empty recovery database. Then:

```powershell
pg_restore --no-owner --no-acl --exit-on-error --dbname "$env:SUPABASE_DB_URL" "C:\path\to\supabase-YYYY-MM-DD_HHMMSS.dump"
```

Test the restored application against that recovery project before considering a production recovery. A database dump does not include Supabase Storage object contents; keep a separate Storage export/backup if the project stores uploaded files there.
