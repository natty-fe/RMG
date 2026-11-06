# Moving RMG from Odoo to Supabase

Status: **draft for approval** (2026-11-06). Nothing below is built yet except the marketing
sign-up table (`supabase/migrations/20261106000000_marketing_leads.sql`).

Supabase project: **RMG Management** (`xkephfqdzmpipqzquuhw`, eu-central-1).

---

## 1. The shape of it

| Today (Odoo) | After (Supabase) |
|---|---|
| ~100 `/gebeta/...` routes in Python controllers | One Postgres function per route, called through Supabase's API (`rpc`) |
| Odoo users + groups, staff ID as login | Supabase Auth; staff still sign in with staff ID + password |
| Record rules on 6 models; the rest relied on controller checks | Row-level security on **every** table, scoped to the restaurant |
| Writes through `sudo()` after checks in Python | Clients can't write tables at all; every change goes through a checked function |
| `/gebeta/poll` every few seconds | Supabase Realtime pushes changes to tickets, bills, payments and calls |
| `pos.order`, `stock.move`, `purchase.order`, `pos.session` from Odoo apps | RMG's own tables for bills, stock ledger, purchase orders and shifts |
| Images as Odoo attachments | Supabase Storage buckets |
| Odoo crons (receipt retry, throttle cleanup) | `pg_cron` jobs + Edge Functions |

**The app's screens barely change.** The frontend already sends every server call through one
function, `call(path, params)` in `rmg-frontend/src/lib/odoo.js`. It becomes a lookup table: each
`/gebeta/...` path maps to a Supabase function, and the answers keep the same shape. The screens,
the in-browser demo and the offline outbox stay as they are.

---

## 2. Signing in

Everyone gets a Supabase Auth account; what they may do comes from RMG's own tables.

| Who | How they sign in | How it works |
|---|---|---|
| **Staff** | Staff ID + password, as today | Each staff member's Auth account uses an internal address made from their ID (`w-4001@staff.<your-domain>`). The app turns the typed ID into that address. Nobody ever emails it. Only managers and owners create staff, through an Edge Function. |
| **Staff on a shared tablet** | Staff ID + PIN on a trusted device | An Edge Function checks the device token, the PIN (hashed) and the 5-tries-per-10-minutes limit, then opens a normal session. |
| **Platform admins and moderators** | Staff ID + password | Same as staff, with a row in `platform_team` instead of a restaurant. |
| **Guests at a table** | Nothing to type | Supabase anonymous sign-in. Scanning the table's QR code adds them to the table's current visit, and the second phone still needs the 4-digit code. Row-level security then shows them only their visit's orders and bill. |
| **Customer accounts** | Email + password with a 6-digit code, Google, or Telegram | Email and Google are built into Supabase Auth. Telegram uses a small Edge Function that checks Telegram's signature, the same check as today. A guest who signs up keeps their orders, because the anonymous account is upgraded rather than replaced. |

---

## 3. Tables

All money is stored as **whole santim** (`bigint`). Odoo mixed birr floats and santim integers,
which is where rounding bugs hide. Every restaurant-owned row carries `branch_id`.

**Restaurants and people**
- `branches`: key (slug), name `{en, am}`, settings (the same JSON as today, clamped), tax settings, public listing (area, cuisine, address, lat/lng, cover image, listed)
- `staff`: user, branch, staff ID (unique), name, phone, roles (`waiter`, `kitchen`, `barista`, `cashier`, `manager`, `owner`), active, PIN hash. One person can belong to several branches with one login.
- `platform_team`: user, role (`admin` / `moderator`)
- `devices`: trusted tablets (branch, name, token hash, last used, active)

**Floor**
- `areas`, `tables` (name, seats, shape, position, status, waiter, QR secret)
- `visits` (table, token, 4-digit code, started, ended), `visit_members` (visit, guest user)

**Menu and stock**
- `categories`, `stations`, `station_members`, `station_categories`, `payment_providers`
- `dishes`: the same menu JSON as today (name, price, options, extras, recipe, photos), plus `available` and `archived`
- `ingredients`: name, kind, low and full levels
- `stock_moves`: an append-only ledger (order, return, count, receive) with a running `on_hand` per ingredient kept by a trigger. This replaces Odoo's warehouse moves.
- `stock_reports`: kitchen issue reports

**Service**
- `tickets`: number `A-…` per branch, status (the same state machine), items, customer, the guest who placed it, a request key (unique per branch, so a retried order isn't duplicated), stock taken, and timestamps for accepted, ready and completed
- `bills`: number `B-…` per branch, type, open/paid/cancelled, discount, merged into
- `bill_lines`: one row per portion, as today, with ticket, price, comp, VAT and label
- `payments`: santim, method, provider, ref, status (initiated / confirmed / void / reversed), key unique per bill, who took, confirmed and reversed it
- `requests` (guest calls and "paid by phone"), `adjustments` (discounts, comps, undone)
- `shifts`: opening cash, counted cash, expected and difference, opened and closed by. This replaces Odoo's POS session.

**Receipts**
- `fiscal_documents`: receipts and credit notes, numbered without gaps **per branch**, signed in a chain **per branch**, plus state, IRN, QR, attempts and errors
- The tax authority (MoR) credentials go in Supabase Vault, not in a table.

**Purchasing**
- `suppliers`, `ingredient_supply` (preferred supplier and cost per portion)
- `purchase_orders` and `purchase_order_lines` (ordered, received)

**Customers and platform**
- `walk_in_customers`: by phone, **per branch** (today one list is shared by every restaurant)
- `customer_profiles`: name, phone and Telegram ID for customer accounts
- `issue_reports`: the guest/staff → manager → platform chain
- `ads`, `listings` (on `branches`)
- `audit_log`: append-only, enforced by the database. It now also logs money corrections and team changes by restaurant managers, not only platform actions.
- `rate_limits`: the throttle counters
- `leads`: marketing sign-ups (done)

**Numbering:** a `counters` table holds the next `A-`, `B-` and `FS-` number per branch, taken
with a row lock. That gives no gaps and no clashes, and each restaurant gets its own sequence.

---

## 4. Rules carried over unchanged

Every business rule from the Odoo controllers moves into the matching function, with the same
limits:
- the ticket state machine and who may make each move
- server-side pricing; clients never send prices
- stock checked and taken when an order is placed, and given back on reject or cancel
- one order lock per branch (`select … for update` on the branch row), so two orders can't take the same last portion
- payment rules: cash confirmed at once and digital waiting for confirmation; a payment can't exceed what's due; no duplicate digital refs; void/unvoid; reversal with a reason, by its taker within the undo window, otherwise a manager
- discounts and comps manager-only, refused when they'd make the bill overpaid
- table move, merge and split; closing a bill issues its receipt
- shift close refused while bills are open or payments are waiting
- the cancel window and pending-ticket limit for guests
- PIN rules and rate limits
- owners alone manage managers; nobody edits an owner through the app

---

## 5. Problems this fixes

The survey of the Odoo code found these. All are fixed by the per-branch design:
1. A manager's report shows **every** restaurant's sales when there is more than one.
2. Saving tax settings changes the **seller TIN and name for all restaurants**, because they share one Odoo company.
3. Receipt numbers and the signing chain are shared across restaurants.
4. Ticket and bill numbers are shared across restaurants.
5. The walk-in customer list is shared across restaurants.
6. Many tables (bills, menu, suppliers, purchase orders and more) had no database-level restaurant scoping, only checks in Python.
7. The audit log covers platform actions only and can be edited.
8. An owner of two restaurants needs two logins.

---

## 6. What Odoo did that we drop

- **Accounting entries.** Closing a shift posted journal entries in Odoo Accounting. RMG keeps its own Z report, receipts and payments, and can export CSV for an accountant, but there is no general ledger.
- **Odoo's back-office screens** (inventory valuation, purchase PDFs). RMG's own screens already cover the daily work.

If you need real accounting later, export to an accounting app rather than rebuilding Odoo.

---

## 7. Stages

Each stage ends deployed and tested. Odoo keeps working until stage 6.

| # | Stage | Done when |
|---|---|---|
| 0 | **Foundations**: branches, staff, platform team, staff and platform sign-in; real web builds for Vercel (today's Vercel pages are the offline demo files, which can't talk to a server); demo restaurant loaded | Hanna (M-3001) signs in on rmg-staff.vercel.app against Supabase |
| 1 | **Floor, menu and stock**: areas, tables, dishes, ingredients, stations, settings, stock counts, kitchen stock reports, photo uploads | A manager edits the menu and floor and every device sees it |
| 2 | **Service**: guest join by QR, orders, tickets, bills, payments, calls, table move/merge/split, discounts and comps, offline outbox, Realtime | A full dine-in and takeaway service runs end to end |
| 3 | **Shifts, receipts and reports**: open/close shift, fiscal receipts (simulator) with per-branch chain, credit notes, chain check, manager dashboard | The dashboard shows live numbers; receipts verify |
| 4 | **Purchasing**: suppliers, purchase orders, receiving, reorder suggestions | Stock goes up when goods arrive |
| 5 | **Customers and platform**: email, Google and Telegram accounts, order history, admin console (restaurants, listings, ads, issue inbox, team, audit, health), trusted devices and PINs | Admin can add a restaurant from the console |
| 6 | **Retire Odoo**: port the backend checks (`rmg-backend/tests`) to tests against a local Supabase, then archive `rmg-backend` | All checks pass with Odoo switched off |

---

## 8. Decisions

**Answered 2026-11-06:**
- Start fresh with the demo restaurant; there is no Odoo data to move.
- No accounting for now.
- No domain yet; use https://rmg-wuk3.vercel.app (marketing) and https://rmg-psi.vercel.app (app) until one is bought. Staff sign-in addresses use an internal placeholder domain and can be changed later.
- Docker is available. For buyer demos, the app site also serves the staff sign-in and QR order pages.

**Original questions:**

1. **Existing data:** is there any real restaurant data in an Odoo database to bring over, or do we start fresh with the demo restaurant?
2. **Accounting:** is dropping Odoo's accounting entries OK (section 6)?
3. **Supabase plan:** the free plan pauses a project after a week with no activity and has a 500 MB database. Fine for building; upgrade to Pro (US$25/month) before a real restaurant uses it.
4. **Email for customer sign-up codes:** Supabase's built-in email sends only a few messages an hour. Before launch we need a sender such as Resend (free for 3,000 emails/month) and a domain you own.
5. **Staff sign-in address domain:** the internal staff addresses need a domain. One you own is best; it never receives mail.
6. **Google and Telegram sign-in (stage 5):** you'll create a Google OAuth client and a Telegram bot when we get there; I'll give step-by-step instructions.
7. **Local testing:** running Supabase on your computer for tests needs Docker Desktop, which you already use for Odoo.
