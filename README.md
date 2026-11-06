# RMG

| Folder | What it is | Database |
| --- | --- | --- |
| [rmg-frontend](rmg-frontend/) | The customer pages, the staff screens and the admin console (React) | None: it talks to the backend |
| [rmg-backend](rmg-backend/) | Orders, bills, stock, staff, reports and the admin API (Odoo 18) | PostgreSQL |
| [rmg-marketing](rmg-marketing/) | The advertising site for restaurant owners, with its own small server | Its own SQLite file |
| [docs](docs/) | [How the database fits together](docs/DATABASE.md) | |

The frontend and backend work together. The marketing site shares nothing with them.

## Trying the front end

You need Node 24 or newer. No backend or Docker is needed:

```sh
npm start
```

| Landing page | Address | Leads to |
| --- | --- | --- |
| Marketing | http://localhost:5180 | Registration, then the thank-you page |
| Customer | http://localhost:5173 | Restaurants, a restaurant's menu, basket and order tracking |
| QR menu | http://localhost:5173/scan | A table's welcome, its menu, basket, order tracking and bill |
| Staff | http://localhost:5173/staff | Each role's screens, and the admin console at `/admin` |

The restaurant app runs as its in-browser demo, so anything entered stays in that browser. Any demo
staff ID signs in with no password. The admin console takes P-0001 or P-0002.

## Running it with the backend

You need Docker and Node 24 or newer.

```sh
# 1. The backend, on http://127.0.0.1:8069 (first time: see rmg-backend/README.md)
cd rmg-backend
docker compose up -d

# 2. The frontend, on http://localhost:5173
cd ../rmg-frontend
npm install
cp .env.example .env.local      # first time only
npm run dev
```

The frontend reaches the backend through `/odoo/...`, which Vite forwards in development and nginx
forwards in production (`rmg-backend/deploy/nginx.conf`).

| Address | Who it's for |
| --- | --- |
| `/` | Guests at home: find a restaurant and order takeaway |
| `/scan` | Guests at a table who have no code to scan |
| `/order/<branch>/<table>` | Guests at a table, from its QR code |
| `/staff` | Restaurant staff |
| `/admin` | Admins and moderators |

Demo accounts, on a database with the demo branch: W-4001 waiter, K-1001 kitchen, B-5001 barista, C-2001 cashier,
M-3001 manager, O-3000 owner, P-0001 admin and P-0002 moderator. The password for each is
`gebeta-demo`.

## Checks

```sh
cd rmg-frontend && npm run check      # lint, unit tests, build
cd rmg-marketing && npm run check     # server tests, build
bash rmg-backend/tests/run_all.sh     # everything end to end, on a throwaway database
```

## The four HTML files

`npm run build:files` in `rmg-frontend` writes four separate pages to `html/`: `marketing.html`, `customer.html`,
`qr-menu.html` and `staff.html`. Each holds only its own pages and links only to those; only `staff.html` and its own
`css/staff.css` and `js/staff.js` know staff sign-in exists.

```
html/
  marketing.html  customer.html  qr-menu.html  staff.html
  css/     each page's styles, and fonts.css
  js/      each page's script
  fonts/   the font files
  images/  photos and icons (images/mobile: phone-width copies)
```

Copy the whole `html/` folder: a page needs the folders beside it. The pages open from disk with a double-click,
run entirely in the browser and never touch the backend. The marketing form goes straight to its thank-you page
there, as there is no server to keep it.
