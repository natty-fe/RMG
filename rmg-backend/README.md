# RMG backend (Odoo 18)

RMG's screens are the front end; Odoo 18 Community is the backend. Odoo provides the
Restaurant/Point of Sale data and, in later stages, orders, accounting, stock and purchasing.

What is in Odoo so far (stages 1 and 2):

* **Staff and sign-in.** Each person is an Odoo user whose login is their staff ID (e.g. `W-4001`).
  Customers can create an account using email verification, or sign in with Telegram when configured.
  Customer sessions can be revoked at logout, and only orders placed while signed in appear in that account.
  Their role is a security group: Waiter, Kitchen, Cashier or Restaurant manager.
* **The floor.** Floor areas are restaurant floors, and tables are restaurant tables. RMG adds a
  service status (available, cleaning, out of service), rectangular and booth shapes, and the
  waiter serving each table.
* **Guests join a table.** The QR code carries a long secret, so table addresses can't be guessed.
  Scanning joins the table's current visit. Clearing the table ends the visit, but anyone with a copy
  of the QR can join the current visit, so printed QR codes should be kept at the table. Someone with
  a QR photo can also order at a table nobody is using; the kitchen and waiter see that order and can
  reject it.
* **Who may change what is decided by Odoo.** Guests may only read a branch's floor. Staff may
  mark tables for cleaning or clean again. Only managers may add, move, resize, remove or assign.

* **The menu, for pricing.** Each dish is a POS product. The server prices every order line from
  it (dish, option, extras), so a browser can't set its own prices, and refuses dishes that are off
  the menu or unavailable. A manager's menu edits are sent automatically.
* **Bills.** A bill is a POS order: one per table visit, or per takeaway order. Each
  portion is an order line, so splitting by item and moving dishes between tables work.
* **Payments.** A confirmed payment is a POS payment (Cash or Card), which feeds Odoo's
  accounting. A guest's phone payment waits as a RMG payment until a cashier confirms it, or voids
  it if it never arrived. Nobody can take more than is due; retries aren't counted twice. A digital
  payment needs the real transaction number, and one number can't pay twice.
* **Telebirr and CBE Bank receipt checks.** New digital payments from these providers are checked
  against their public receipt pages when reachable. The check compares transaction number,
  amount and the branch receiving account. It never confirms a payment: a cashier reviews the
  result and approves it manually. If the receipt is unavailable, incomplete or mismatched, the
  cashier must check the provider app or account. CBE Birr and other providers stay manual.
* **Discounts and comps.** A manager takes a percentage or amount off a bill, or puts a dish on the
  house, with a reason. Both appear with the corrections in the reports.
* **Kitchen tickets.** Each batch sent to the kitchen is a RMG ticket on the bill, moving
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
* **Fiscal receipts.** When a bill closes, a numbered receipt (`FS-00000001`, a gap-free series
  that doubles as the system counter) is made with what the Ministry of Revenues asks for: seller
  TIN, name, branch and city; walk-in buyer; each line with pre-tax value, VAT rate, VAT and total;
  totals; payment mode. Each document is signed together with the one before it, so changing or
  removing one shows up; managers can run this check from Settings. Set `GEBETA_FISCAL_KEY` so the
  signing key isn't in the database.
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

**Branches.** Each branch has its own menu, ingredients, stock, settings and kitchen stations. A new
branch starts from another's menu with `env['product.product'].gebeta_copy_menu(source, target)` in
`odoo shell`. Its guests' address is `/order/<branch key>/<table>`.

**Staff sign-in.** A manager marks a shared tablet as trusted in Settings. Staff set a PIN in Settings
and switch user there by tapping their name; a PIN does nothing on any other device.

**Rate limits** are counted in the database, so all workers share them: joining, guest orders,
takeaway, phone payments and PINs. nginx limits requests in front of that.

The advertising site for restaurant owners is a separate project with its own database: see
[rmg-marketing](../rmg-marketing/README.md). Nothing here connects to it.

**With no connection** the app itself still opens (installed as a PWA), and staff can send orders,
record cash and move tickets; these wait on the device and go when the connection returns. Guests
can't place orders offline, and other devices can't see waiting work. To keep a restaurant running
through an internet outage, run Odoo on a small computer on the restaurant's own network: nothing
then depends on the internet except receipt registration, which has its 72-hour queue.

The app's front page (`/`) is for guests at home: it leads to a restaurant and its menu. Dine-in
orders need only the table QR visit; takeaway orders require a signed-in customer account with a
phone number, and the server uses the name and phone saved on that account. `/account` lets customers
verify an email address and sign in, manage their name and phone, view their account-linked orders
and sign out. Scanning a table's QR code opens that table's menu.

**Customer account setup.** Configure an outgoing mail server in Odoo for email verification codes.
For Telegram, create a bot with BotFather and register the website domain with that bot. Set
`GEBETA_TELEGRAM_BOT_TOKEN` in `rmg-backend/.env`, and set `VITE_TELEGRAM_BOT_USERNAME` (without
`@`) in `rmg-frontend/.env.local`. The widget username and backend token must belong to the same bot.
After updating the `gebeta` addon, restart Odoo and build/restart the frontend so the new account
model and Telegram username are active.

For Google, create an OAuth 2.0 Web application client in Google Cloud Console. Add the exact
callback URL as an authorized redirect URI, then set `GEBETA_GOOGLE_CLIENT_ID`,
`GEBETA_GOOGLE_CLIENT_SECRET`, and `GEBETA_GOOGLE_REDIRECT_URI` in `rmg-backend/.env`. For local
development the redirect URI is `http://localhost:5173/odoo/gebeta/customer/google/callback`.
For production, use the public HTTPS URL that serves the frontend's `/odoo/` proxy path. Restart
Odoo and upgrade the `gebeta` addon to apply the Google account field before using Google sign-in.

**Admins and moderators** sign in at `/admin`. They look after the customer pages and can't touch a
restaurant's orders, bills, stock or staff. Moderators answer what managers send up and show or hide
restaurants. Admins do that too, and add restaurants, run the adverts on the guest home page, manage
the team and see server health. Create the first admin by running `setup.py` with `GEBETA_ADMIN_ID`
and `GEBETA_ADMIN_PASSWORD` set.

**Reports** go up one step at a time. Staff and guests tell the branch's manager (Report a problem).
The manager handles it or sends it to the admins from Issues. Only managers and owners reach the
admins and moderators, who answer there. An owner is a manager who also holds the account.

**Each branch sets** its menu categories, kitchen stations, payment services and accounts, and limits
in Settings, and places itself on the map. Maps use OpenStreetMap's public tiles, which are fine for a
small site; a busy one should move to a paid tile provider.

Stored per device: unsent items (drafts), staff photos and each device's own preferences.
Not done yet: B2B invoices with the buyer's TIN,
withholding receipts, and the real Ministry connection.

## Folder

| Path | What it is |
| --- | --- |
| `docker-compose.yml` | Odoo and its Postgres database |
| `odoo.conf.example` | Odoo settings; copied to `odoo.conf` with a real master password |
| `.env` | Database and master passwords (never commit) |
| `addons/gebeta` | The RMG module: models, roles, and the JSON API under `/gebeta/...` |
| `addons/gebeta_demo` | Demo branch Habesha Kitchen · Bole: 2 areas, 8 tables, 6 staff |
| `setup.py` | One-time database setup (company, Ethiopian chart of accounts, modules) |
| `deploy/` | nginx site, nightly backup and restore scripts |
| `tests/run_all.sh` | Builds a throwaway Odoo and runs every check below; touches nothing else |
| `tests/guest_check.py` | End-to-end check of table visits, private data, retries, payments, discounts, signing and PINs |
| `tests/branch_check.py` | End-to-end check that branches don't see each other's data |
| `tests/throttle_check.py` | End-to-end check of the rate limits |
| `tests/api_check.py` | End-to-end check of sign-in and the floor against a running Odoo |
| `tests/service_check.py` | End-to-end check of orders, tickets, bills, payments and tables |
| `tests/fiscal_check.py` | End-to-end check of tax, service charge and fiscal receipts |
| `tests/shift_check.py` | End-to-end check of opening the till and closing the day |
| `tests/mistake_check.py` | End-to-end check of fixing payment mistakes |
| `tests/stock_check.py` | End-to-end check of the menu, recipes, photos and stock |
| `tests/extras_check.py` | End-to-end check of taking an extra more than once |
| `tests/barista_check.py` | End-to-end check of the barista: sign-in, the drinks queue and reporting |
| `tests/purchase_check.py` | End-to-end check of suppliers, purchase orders and goods arriving |
| `tests/report_check.py` | End-to-end check that the reports' figures are exact |

## First-time setup

```sh
cd rmg-backend
# .env and odoo.conf must exist: copy odoo.conf.example to odoo.conf and set admin_passwd,
# and put POSTGRES_PASSWORD=... in .env
docker compose up -d db
docker compose run --rm odoo -- -d gebeta -i base --without-demo=all --stop-after-init
# ODOO_ADMIN_PASSWORD replaces Odoo's default admin/admin; add -e GEBETA_DEMO=1 for the demo branch
docker compose run --rm -T -e ODOO_ADMIN_PASSWORD=... odoo odoo shell -d gebeta --no-http < setup.py
docker compose up -d --build odoo
```

To run every check, from the project root (Docker must be running; your real database isn't touched):

```sh
bash rmg-backend/tests/run_all.sh
```

The setup makes the company Ethiopian (birr) **before** installing Accounting, so Odoo picks its
Ethiopian chart of accounts with VAT. A Point of Sale cannot be created without a chart.

## Running the app against Odoo

```sh
cp .env.example .env.local     # in rmg-frontend: sets VITE_BACKEND=odoo
npm run dev                     # /odoo/... is forwarded to http://127.0.0.1:8069
```

Demo accounts (the demo branch is installed by `setup.py` only with `-e GEBETA_DEMO=1`): W-4001, W-4002 (waiters), K-1001, K-1002 (kitchen), B-5001 (barista), C-2001 (cashier),
M-3001 (manager). All use the password `gebeta-demo`. Delete `.env.local` to go back to the
in-browser demo. The HTML files (in `html/`, made by
`npm run build:files` in `rmg-frontend`) always run as the demo, because they open from disk
with no server behind them.

Inside the code the module, its tables and its routes keep the name `gebeta` (`addons/gebeta`,
`gebeta_ticket`, `/gebeta/...`). Those names are in the database, so changing them means a data
migration and gains nothing a user can see.

## Changing the module

After editing Python or XML in `addons/gebeta`, or updating to a new version of it:

```sh
docker compose up -d --build payment-verifier
docker compose run --rm odoo -- -d gebeta -u gebeta --stop-after-init
docker compose restart odoo
```

For automatic receipt checks, set the receiving account for **telebirr** and **CBE Bank** under
Branch setup → Payment services. New payments are checked asynchronously; the cashier sees whether
the receipt matched, failed a check, or needs manual review. The cashier must still approve every
payment. A receipt lookup can fail when the provider page is delayed, unavailable, or inaccessible
from the server's network; use **Recheck** or check the provider app manually. CBE Birr remains a
manual provider. Guests may enter a transaction ID or receipt link; waiters may enter one or scan
the customer's receipt QR. The transaction ID and validated receipt link are stored on the payment
record for later review and rechecks.

## Upgrading to version 18.0.6

Back up first. The upgrade moves every dish and ingredient to your first branch, gives each table a
QR secret and switches receipt numbers to the gap-free series, carrying on from the current number.
**Print the table QR cards again afterwards:** the old ones have no secret and stop working.

## Before going live

* Install without the demo branch (leave `GEBETA_DEMO` unset; `GEBETA_DEMO=1` adds it) and create
  real staff with their own passwords.
* Copy `deploy/nginx.conf` to the server, set your domain and certificates. It exposes only RMG's
  API, not Odoo's own login or database tools. Build the app with `VITE_BACKEND=odoo`.
* Odoo is published on 127.0.0.1 only; keep it that way.
* Put `GEBETA_FISCAL_KEY=` and a long random value (e.g. `openssl rand -hex 32`) in `.env`
  **before the first real receipt**, keep a copy somewhere safe and **never change it**: receipts
  signed with one key can't be checked with another. Without it Odoo logs a warning at every start
  and signs with a key it keeps in the database, which is only good enough for tests and the demo.
* Set `workers` in `odoo.conf` for the server's size (see `odoo.conf.example`).
* Run `deploy/backup.sh` every night from cron, copy the backups off the machine, and try
  `deploy/restore.sh` once on a spare server: an untested backup isn't a backup yet.
* Point an uptime monitor at `https://your-site/health`. It answers 200 only if Odoo and its
  database are both working.
* Have an Ethiopian accountant check the tax rules and receipt fields against the current law, and
  have native speakers review the Amharic and Afaan Oromo.
