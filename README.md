# Yenebet

| Folder | What it is | Database |
| --- | --- | --- |
| [yenebet-frontend](yenebet-frontend/) | The customer pages, the staff screens and the admin console (React) | None: it talks to the backend |
| [yenebet-backend](yenebet-backend/) | Orders, bills, stock, staff, reports and the admin API (Odoo 18) | PostgreSQL |
| [yenebet-marketing](yenebet-marketing/) | The advertising site for restaurant owners, with its own small server | Its own SQLite file |
| [docs](docs/) | [How the database fits together](docs/DATABASE.md), and design references | |

The frontend and backend work together. The marketing site shares nothing with them.

## Running it

You need Docker and Node 24 or newer.

```sh
# 1. The backend, on http://127.0.0.1:8069 (first time: see yenebet-backend/README.md)
cd yenebet-backend
docker compose up -d

# 2. The frontend, on http://localhost:5173
cd ../yenebet-frontend
npm install
cp .env.example .env.local      # first time only
npm run dev
```

The frontend reaches the backend through `/odoo/...`, which Vite forwards in development and nginx
forwards in production (`yenebet-backend/deploy/nginx.conf`).

| Address | Who it's for |
| --- | --- |
| `/` | Guests at home: find a restaurant and order takeaway |
| `/order/<branch>/<table>` | Guests at a table, from its QR code |
| `/staff` | Restaurant staff |
| `/admin` | Admins and moderators |

Demo accounts, on a database with the demo branch: W-4001 waiter, K-1001 kitchen, C-2001 cashier,
M-3001 manager, O-3000 owner, P-0001 admin and P-0002 moderator. The password for each is
`gebeta-demo`.

## Checks

```sh
cd yenebet-frontend && npm run check      # lint, unit tests, build
cd yenebet-marketing && npm run check     # server tests, build
bash yenebet-backend/tests/run_all.sh     # everything end to end, on a throwaway database
```

## Offline demo files

`npm run build:files` in `yenebet-frontend` writes `demo/Yenebet.html` and `demo/Yenebet-mobile.html`.
They open from disk, run entirely in the browser and never touch the backend.
