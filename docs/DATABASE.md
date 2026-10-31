# Yenebet databases

There are two databases, and they never connect.

| Database | Used by | Where |
| --- | --- | --- |
| **Backend** (PostgreSQL, through Odoo) | Customers, restaurant staff, moderators and admins | `yenebet-backend/addons/gebeta` |
| **Marketing** (SQLite) | The advertising site only | `yenebet-marketing/data/leads.db` |

A restaurant that registers on the advertising site is not in the backend database. An admin adds it
from the console once it has signed up.

## Everyone is one of two kinds of record

Staff, moderators and admins are all accounts in `res_users`, each with a role. Having one account
table is what lets a person's work link back to them, and a person hold two roles. Customers have
their own table, `gebeta_customer`, and no sign-in yet.

## Who has what

| Role | Account | Their tables | Can reach |
| --- | --- | --- | --- |
| **Customer** | `gebeta_customer`, known by phone | Their `gebeta_ticket` orders, `gebeta_report` complaints | Their restaurant's manager |
| **Waiter** | `res_users` | `restaurant_table.gebeta_waiter_id`, `gebeta_ticket.taken_by`, `pos_order.gebeta_waiter_id` | Their manager |
| **Kitchen** | `res_users` | `gebeta_station` through `gebeta_station_member_rel`, `gebeta_ticket.accepted_by` | Their manager |
| **Cashier** | `res_users` | `gebeta_payment.taken_by` and `confirmed_by`, `pos_session` | Their manager |
| **Manager** | `res_users` | `gebeta_report`, `gebeta_adjustment`, `gebeta_category`, `gebeta_station`, `gebeta_payment_provider`, `gebeta_customer` (their branch's), `purchase_order` | Admins and moderators |
| **Owner** | `res_users` | Everything a manager has, and can add managers | Admins and moderators |
| **Moderator** | `res_users` | `gebeta_report` (what was sent up), `pos_config.gebeta_listed` | |
| **Admin** | `res_users` | All a moderator has, `pos_config` (adding restaurants), `gebeta_ad`, `gebeta_audit`, the team, server health | |

## How the tables connect

```mermaid
erDiagram
    pos_config ||--o{ res_users : "gebeta_branch_id: its staff"
    pos_config ||--o{ restaurant_floor : has
    restaurant_floor ||--o{ restaurant_table : has
    pos_config ||--o{ gebeta_category : has
    pos_config ||--o{ gebeta_station : has
    pos_config ||--o{ gebeta_payment_provider : has
    pos_config ||--o{ product_product : "gebeta_branch_id: dishes and ingredients"
    gebeta_station }o--o{ gebeta_category : prepares
    gebeta_station }o--o{ res_users : "cooks"
    res_users ||--o{ restaurant_table : "waiter serves"
    pos_config ||--o{ gebeta_ticket : receives
    gebeta_customer ||--o{ gebeta_ticket : placed
    res_users ||--o{ gebeta_ticket : "taken_by, accepted_by"
    restaurant_table ||--o{ pos_order : "open bill"
    pos_order ||--o{ gebeta_ticket : "kitchen batches"
    pos_order ||--o{ pos_order_line : "portions"
    pos_order ||--o{ gebeta_payment : paid
    pos_order ||--o{ gebeta_adjustment : "discounts and comps"
    pos_order ||--o{ gebeta_fiscal_document : receipts
    pos_config ||--o{ gebeta_report : raised
    gebeta_customer ||--o{ gebeta_report : complains
    res_users ||--o{ gebeta_report : "author, forwarded_by, replied_by"
    res_users ||--o{ gebeta_audit : "admin action"
    pos_config ||--o{ gebeta_device : trusts
```

The module's own tables:

| Table | Holds |
| --- | --- |
| `gebeta_customer` | One row per phone number |
| `gebeta_ticket` | A batch of dishes sent to the kitchen |
| `gebeta_payment` | Every payment, with who took and confirmed it |
| `gebeta_request` | A guest calling their waiter, or saying they paid |
| `gebeta_adjustment` | Discounts and comps, with the reason |
| `gebeta_fiscal_document` | Signed, numbered receipts and credit notes |
| `gebeta_category` | A branch's menu categories |
| `gebeta_station` | A branch's kitchen stations |
| `gebeta_payment_provider` | A branch's payment services and accounts |
| `gebeta_report` | Problems raised, from guest or staff through to the admins |
| `gebeta_ad` | Adverts on the guest home page |
| `gebeta_audit` | Everything an admin or moderator changed |
| `gebeta_device` | Shared tablets trusted for PIN sign-in |
| `gebeta_throttle` | Rate limit counters |

Tables, floors, dishes, bills, stock and purchasing use Odoo's own tables, with `gebeta_` columns
added. The branch's on/off settings and limits are in `pos_config.gebeta_settings`.

## The backend for each side

| Side | Routes | Code |
| --- | --- | --- |
| Customers | `/gebeta/branches`, `/gebeta/ads`, `/gebeta/poll`, `/gebeta/table/join`, `/gebeta/order/place`, `/gebeta/guest/*`, `/gebeta/report/guest` | `controllers/service.py`, `sync.py`, `access.py` |
| Restaurant staff | `/gebeta/order/send`, `/gebeta/ticket/*`, `/gebeta/payment/*`, `/gebeta/table/*`, `/gebeta/shift/*`, `/gebeta/report/send` | `controllers/service.py`, `shift.py`, `platform.py` |
| Managers and owners | `/gebeta/team/*`, `/gebeta/customers`, `/gebeta/report/inbox`, `/gebeta/settings/save`, `/gebeta/menu/*`, `/gebeta/purchase/*`, `/gebeta/report` | `controllers/people.py`, `menu_stock.py`, `purchasing.py`, `reports.py` |
| Moderators | `/gebeta/platform/reports`, `reply`, `restaurants`, `listing` | `controllers/platform.py` |
| Admins | All of those, and `/gebeta/platform/restaurant/*`, `ad/*`, `team/*`, `health`, `audit` | `controllers/platform.py`, `people.py` |
| Advertising site | `/api/leads`, `/api/leads/<id>`, `/api/leads.csv` | `yenebet-marketing/server/server.mjs` |

Each route checks the signed-in person's role on the server. `tests/people_check.py`,
`platform_check.py` and `guest_check.py` try each one as the wrong person.

## Ready for later

These have a backend but no screen yet: adding and changing staff (`/gebeta/team/*`), the customer
list (`/gebeta/customers`), the audit log (`/gebeta/platform/audit`), a restaurant's cover photo and
details, and lead follow-up on the advertising site. Customer sign-in needs a way to prove a phone
number is theirs, such as an SMS code, before anything is built on `gebeta_customer`.
