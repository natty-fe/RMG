# Developer documents

| File | What it is |
|---|---|
| `RMG-architecture-and-roadmap.pdf` | How RMG is wired end to end (restaurant box, network, cloud, sync, invoices, printers, cameras, backups, security) and the build roadmap with done-when criteria. |
| `RMG-architecture-and-roadmap.html` | The editable source of the PDF. |
| `admins-sign-in.md` | Production admin and moderator accounts, sign-in, MFA, password changes, and recovery. |
| `TAX-INVOICES-AND-BACKUPS.md` | Manager tax details, fixed 15% tax receipts, Supabase database backup, off-site copy, and safe restore notes. |
| `table-qr-codes/README.md` | The printable table QR cards and how to replace them. |

To regenerate the PDF after editing the HTML (Windows, Chrome installed):

```powershell
& 'C:\Program Files\Google\Chrome\Application\chrome.exe' --headless=new --no-pdf-header-footer `
  --print-to-pdf="$PWD\developer\RMG-architecture-and-roadmap.pdf" `
  "file:///$($PWD.Path.Replace('\','/'))/developer/RMG-architecture-and-roadmap.html"
```

Related: `docs/SUPABASE_MIGRATION.md` (table design and business rules).
