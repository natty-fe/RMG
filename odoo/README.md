# Gebeta backend (Odoo 18)

Gebeta's screens are the front end; Odoo 18 Community is the backend. Odoo provides the
Restaurant/Point of Sale data and, in later stages, orders, accounting, stock and purchasing.

What is in Odoo so far (stages 1 and 2):

* **Staff and sign-in.** Each person is an Odoo user whose login is their staff ID (e.g. `W-4001`).
  Their role is a security group: Waiter, Kitchen, Cashier or Restaurant manager.
* **The floor.** Floor areas are restaurant floors, and tables are restaurant tables. Gebeta adds a
  service status (available, cleaning, out of service), rectangular and booth shapes, and the
  waiter serving each table.
* **Who may change what is decided by Odoo.** Guests may only read a branch's floor. Staff may
  mark tables for cleaning or clean again. Only managers may add, move, resize, remove or assign.

* **The menu, for pricing.** Each dish is a POS product. The server prices every order line from
  it (dish, option, extras), so a browser can't set its own prices, and refuses dishes that are off
  the menu or unavailable. A manager's menu edits are sent automatically.
* **Bills.** A bill is a POS order: one per table visit, or per takeaway order. Each
  portion is an order line, so splitting by item and moving dishes between tables work.
* **Payments.** A confirmed payment is a POS payment (Cash or Card), which feeds Odoo's
  accounting. A guest's phone payment waits as a Gebeta payment until a waiter confirms it, or voids
  it if it never arrived. Nobody can take more than is due; retries aren't counted twice.
* **Kitchen tickets.** Each batch sent to the kitchen is a Gebeta ticket on the bill, moving
  pending → accepted → preparing → ready → completed, or rejected/cancelled. Only the kitchen
  accepts or rejects; a rejected or cancelled ticket's dishes leave the bill. Guests can cancel
  their own order (with the token they got when ordering) until the kitchen accepts.
* **Guest calls** and "I paid by phone" notices, answered automatically once a bill is settled.
* **Tables:** clearing (only when fully paid), moving guests, merging and splitting bills are done
  by the server. A table with an open bill or food on its way can't be removed. Removed tables and
  areas are archived, not deleted, because past bills point at them.
* Orders sit in the branch's POS session, opened automatically for the first order.

Stage 3, VAT and fiscal receipts:

* **VAT on every bill.** Odoo's Ethiopian chart supplies 15% VAT. Per branch, a manager chooses
  whether the restaurant is VAT-registered (required above ETB 2 million taxable sales a year) and
  whether menu prices include VAT (a "15% (included)" copy of the tax is made for that). A service
  charge (0-25%) is a share of the food before VAT, with VAT added to it.
* **Fiscal receipts.** When a bill closes, a numbered receipt (`FS-00000001`, an unbroken series
  that doubles as the system counter) is made with what the Ministry of Revenues asks for: seller
  TIN, name, branch and city; walk-in buyer; each line with pre-tax value, VAT rate, VAT and total;
  totals; payment mode. A SHA-256 fingerprint shows if it is ever changed.
* **Registration with the Ministry.** Directive No. 1142/2026 makes invoicing clearance-based: a
  receipt is valid once the Ministry's system registers it and returns a registration number and
  QR code. Restaurants must keep working offline and register offline receipts within 72 hours.
  The Ministry has not yet published its API, schema or rollout dates, and systems need
  accreditation (including INSA security clearance) first. So receipts wait in a queue and are
  sent by a "provider": *Not connected* (kept as provisional), *Test registration* (TEST numbers
  and QR codes for training) or *Ministry of Revenues* (a placeholder until the official
  specification exists). A job retries every 5 minutes and receipts waiting over 72 hours are flagged.
* **Cancelling** a receipt makes a credit note for the same amounts that points at it.

Closing the day:

* **A shift is the branch's POS session.** It opens by itself with the first order, or a cashier
  opens it with the cash float in the drawer.
* **Closing** is refused while a bill is open or a phone payment is unchecked. The cashier enters
  the cash counted; Odoo compares it with what should be there (float plus cash taken), closes
  the session and posts the day's sales, tax and payments to the accounts. The app shows an end of
  day report (bills, sales, tax, cash and digital taken, expected and counted cash, difference,
  accounting entry) that can be printed, and a list of past days.

Fixing payment mistakes:

* **Confirmed by mistake** (the money never came): the person who recorded or confirmed the payment
  may undo it within 10 minutes, giving a reason; after that, or for someone else's, a manager.
  Nothing is deleted: Odoo gets a matching negative POS payment, and the bill is owed again. Once the
  bill is closed, a manager cancels its receipt and refunds instead.
* **"Didn't arrive" tapped by mistake:** the phone payment goes back to waiting to be checked
  (unless the bill has since been paid another way).
* **A guest taps "I've paid" by mistake:** nothing counts until staff confirm it. The guest can take
  it back from their phone until then; staff can mark it "didn't arrive".

Stage 4, menu and stock:

* **The menu lives in Odoo.** Each dish is a POS product with its names, description, category,
  options, extras, recipe, illustration and photos. Uploaded photos are stored in Odoo and served
  at `/gebeta/menu/photo/<dish>`; web addresses are kept as addresses. Managers edit dishes; a recipe
  can only use ingredients in stock control. Deleted dishes are archived.
* **Ingredients are tracked Odoo products**, counted in portions, with "low" and "full" marks.
* **Orders use real stock.** The server works out each order's ingredients (leaving out optional ones
  the guest removed, adding a combo choice's dish and each extra's ingredient), refuses the order
  and says what ran out if there isn't enough, and otherwise moves them from the warehouse to a
  "Kitchen use" location. A rejected or cancelled order moves them back.
* **Stock counts** by the kitchen or a manager are Odoo inventory adjustments.

Purchasing (Odoo Purchase):

* **Suppliers** are Odoo contacts marked as vendors (name, phone, TIN, note). Each ingredient can
  have a preferred supplier and a price per portion (an Odoo vendor price).
* **What to order:** ingredients at or below their "low" mark, enough to fill them to "full",
  grouped by supplier. What's already on order counts, so nothing is suggested twice.
* **Purchase orders** are Odoo purchase orders: drafted, confirmed (which makes Odoo's incoming
  receipt) or cancelled while nothing has arrived. Only managers order.
* **Receiving:** the kitchen or a manager enters what actually arrived. Stock goes up through Odoo's
  receipt. If only part came, the rest stays expected, unless they tick that nothing more is coming.

Reports (managers): for today, 7 or 30 days, worked out from what is in Odoo: sales, bills paid,
average bill, tax, bills open, rejected/cancelled orders; sales by hour or day; best sellers with an
estimated food cost (each recipe priced at the supplier's price per portion); cash vs digital; sales
per waiter (the waiter serving the table when the bill opened); kitchen speed (order to ready);
low stock; corrections (payments undone, receipts cancelled, with who and why); closed days with
expected, counted and difference.

Still in the browser for now: unsent items (drafts) and some settings (payment methods, guest options).
Not done yet: B2B invoices with the buyer's TIN,
withholding receipts, and the real Ministry connection.

## Folder

| Path | What it is |
| --- | --- |
| `docker-compose.yml` | Odoo and its Postgres database |
| `odoo.conf.example` | Odoo settings; copied to `odoo.conf` with a real master password |
| `.env` | Database and master passwords (never commit) |
| `addons/gebeta` | The Gebeta module: models, roles, and the JSON API under `/gebeta/...` |
| `addons/gebeta_demo` | Demo branch Habesha Kitchen · Bole: 2 areas, 8 tables, 6 staff |
| `setup.py` | One-time database setup (company, Ethiopian chart of accounts, modules) |
| `tests/api_check.py` | End-to-end check of sign-in and the floor against a running Odoo |
| `tests/service_check.py` | End-to-end check of orders, tickets, bills, payments and tables |
| `tests/fiscal_check.py` | End-to-end check of tax, service charge and fiscal receipts |
| `tests/shift_check.py` | End-to-end check of opening the till and closing the day |
| `tests/mistake_check.py` | End-to-end check of fixing payment mistakes |
| `tests/stock_check.py` | End-to-end check of the menu, recipes, photos and stock |
| `tests/extras_check.py` | End-to-end check of taking an extra more than once |
| `tests/purchase_check.py` | End-to-end check of suppliers, purchase orders and goods arriving |
| `tests/report_check.py` | End-to-end check that the reports' figures are exact |

## First-time setup

```sh
cd odoo
# odoo/.env and odoo/odoo.conf must exist: copy odoo.conf.example to odoo.conf and set admin_passwd,
# and put POSTGRES_PASSWORD=... in .env
docker compose up -d db
docker compose run --rm odoo -- -d gebeta -i base --without-demo=all --stop-after-init
# ODOO_ADMIN_PASSWORD replaces Odoo's default admin/admin; GEBETA_DEMO=0 for a real restaurant
docker compose run --rm -T -e ODOO_ADMIN_PASSWORD=... odoo odoo shell -d gebeta --no-http < setup.py
docker compose up -d odoo
python tests/api_check.py          # should end with "All checks passed"
python tests/service_check.py      # same
python tests/fiscal_check.py       # same
python tests/shift_check.py        # same
python tests/mistake_check.py      # same
python tests/stock_check.py        # same
python tests/extras_check.py       # same
python tests/purchase_check.py     # same
python tests/report_check.py       # same
```

The setup makes the company Ethiopian (birr) **before** installing Accounting, so Odoo picks its
Ethiopian chart of accounts with VAT. A Point of Sale cannot be created without a chart.

## Running the app against Odoo

```sh
cp .env.example .env.local     # in the project root: sets VITE_BACKEND=odoo
npm run dev                     # /odoo/... is forwarded to http://127.0.0.1:8069
```

Demo accounts: W-4001, W-4002 (waiters), K-1001, K-1002 (kitchen), C-2001 (cashier),
M-3001 (manager). All use the password `gebeta-demo`. Delete `.env.local` to go back to the
in-browser demo. The single-file builds (`Gebeta.com.html`, `Gebeta-preview.html`) always run as
the demo, because they open from disk with no server behind them.

## Changing the module

After editing Python or XML in `addons/gebeta`:

```sh
docker compose run --rm odoo -- -d gebeta -u gebeta --stop-after-init
docker compose restart odoo
```

## Before going live

* Install without the demo branch (`GEBETA_DEMO=0`) and create real staff with their own passwords.
* Put Odoo and the app behind one HTTPS site, with `/odoo/` forwarded to Odoo, as Vite does in
  development.
* Odoo is published on 127.0.0.1 only; keep it that way and expose it only through that site.
