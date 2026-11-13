# Staff work sessions

Staff can start and end an operational work session from the profile menu. This applies to waiter,
kitchen, barista, cashier, and manager roles. Sessions have actual start/end timestamps and no assumed
number of shifts or fixed schedule. Signing out does not end the session.

Ending a session opens a handover review. It lists the staff member's active table/ticket work and,
for cashiers, whether the branch till is still open. Confirming ends the work session only: it does
not close the till, settle bills, reassign tables, or free a table. Managers should arrange handover
and reassign work separately where needed.

Ticket creation and status changes are attributed to the staff member and active work session when
the request is authenticated as staff. Guest-created tickets are not attributed to a staff member.

## Deploy

For Supabase, first check the linked project and migration list, then apply the new migration:

```powershell
npx.cmd supabase migration list --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase db push --remote=xkephfqdzmpipqzquuhw
```

For Odoo, update the `gebeta` addon on the service that runs it, then restart/upgrade the addon using
that deployment's normal addon-update procedure. The model additions are in
`rmg-backend/addons/gebeta/models/work_session.py`; restarting the frontend alone does not update
Odoo's database schema. The frontend deploy is delivered by the normal Vercel build after commit and
push.

## Data boundaries

These work sessions are not cashier till sessions (`public.shifts` / Odoo POS sessions). Existing
cashier close-day reconciliation remains independent. Supabase stores sessions and ticket activity
events in `staff_work_sessions` and `staff_work_events`; Odoo uses `gebeta.work.session` and
`gebeta.work.event`.
