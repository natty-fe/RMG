# Yenebet marketing site

The advertising site for restaurant owners. It is a separate project with its own server and its own
database, and has no link to the restaurant app, Odoo or anything a guest or staff member uses.
Restaurants read about Gebeta here and register; you call them.

| Path | What it is |
| --- | --- |
| `src/` | The site: the landing page (`/`), registration (`/register`) and thank-you page |
| `server/server.mjs` | Serves the site and saves registrations. Node only, no packages |
| `data/leads.db` | The SQLite database of registrations (not in git) |

## Running it

```sh
cd yenebet-marketing
npm install
npm run server      # the backend, on port 8787
npm run dev         # the site, on http://localhost:5180
npm run check       # tests and a production build
```

It needs Node 24 or newer, which has SQLite built in.

## Going live

Give it its own domain, separate from the restaurant app.

```sh
cp .env.example .env        # set ADMIN_TOKEN to a long random value
docker compose up -d --build
```

Put HTTPS in front of port 8787, and point an uptime monitor at `/health`. Back up the `leads` volume.

## Reading the registrations

```sh
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://your-site/api/leads.csv > restaurants.csv
```

Use `/api/leads` for JSON. After a call, record how it went with `PATCH /api/leads/<id>` and a body
of `{"status": "called", "note": "..."}` (`new`, `called`, `signed` or `not_interested`). With no `ADMIN_TOKEN` set, the list can't be read at all.

The site has its own copy of the shared look (`src/components`, `src/lib`, `src/index.css`), so
changing the restaurant app can never break it. A change to the brand needs making in both.
