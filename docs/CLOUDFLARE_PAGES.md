# Cloudflare Pages sites

All four Pages projects use the `natty-fe/RMG` GitHub repository and the `main` production branch.
Cloudflare serves each `pages.dev` hostname over HTTPS automatically.

| Site | Pages project / hostname | Root directory | Build command | Output directory | Build variable |
| --- | --- | --- | --- | --- | --- |
| Customer ordering and QR ordering | `rms` / `rms.pages.dev` | `rmg-frontend` | `npm run build` | `dist` | `RMG_SITE=customer` |
| Staff, including managers | `rms-staff` / `rms-staff.pages.dev` | `rmg-frontend` | `npm run build` | `dist` | `RMG_SITE=staff` |
| Platform admin and moderators | `rms-admin` / `rms-admin.pages.dev` | `rmg-frontend` | `npm run build` | `dist` | `RMG_SITE=admin` |
| Restaurant marketing | `rms-marketing` / `rms-marketing.pages.dev` | `rmg-marketing` | `npm run build` | `dist` | none |

Create three Pages projects from the same GitHub repository for customer, staff, and admin, setting the
listed root directory and `RMG_SITE` build variable separately in each project. Create the marketing
project from that repository with its own root directory. The repository must be granted to Cloudflare's
GitHub app; do not select a different repository such as `Anniversary`.

The customer build contains restaurant discovery plus QR/table ordering. The staff build contains only
staff routes. The admin build opens the admin console at `/`. `_redirects` keeps client-side routes
working on refresh, and `_headers` provides baseline browser security headers. The marketing registration
form submits to Supabase directly using its public anon key; Supabase remains the backend.

The production Vite environment files contain the public Supabase URL and anon key used by the existing
live deployment. Never add a Supabase `service_role` key to a Pages build variable.
