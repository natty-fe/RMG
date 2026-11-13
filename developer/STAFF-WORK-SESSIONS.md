# Staff work sessions

Waiters, kitchen staff, baristas, and cashiers can start and end an operational work session from the
profile menu. Managers do not clock into an operational role shift. Sessions have actual start/end
timestamps and remain distinct from manager-created schedule entries. Signing out does not end a
session.

Managers can open **Staff schedule** from the app launcher to plan one-off shifts for any date and
time. The manager selects a staff member and role, and can optionally mark whom that staff member is
covering for. Any number of shifts can be planned per day; overlapping shifts for the same person
are rejected. A planned schedule does not clock anyone in or reassign live work by itself. The
scheduled replacement is preselected in the outgoing worker's handoff review during the scheduled
time. The replacement must accept; accepting starts their actual work session and transfers the
active assignments. A manager can assign a pending handoff directly if the replacement does not
respond. Recurring weekly schedules are not part of this first version. Both Supabase and Odoo
persist schedules and support the handoff flow.

Ending a session opens a handover review. It lists the staff member's active table/ticket work and,
for cashiers, whether the branch till is still open. Confirming ends the work session only: it does
not close the till, settle bills, or free a table. Active assignments must be accepted by the next
worker or reassigned by a manager before the outgoing session can end.

Ticket creation and status changes are attributed to the staff member and active work session when
the request is authenticated as staff. Guest-created tickets are not attributed to a staff member.

## Deploy

For Supabase, first check the linked project and migration list, then apply the new migration:

```powershell
npx.cmd supabase migration list --remote=xkephfqdzmpipqzquuhw
npx.cmd supabase db push --remote=xkephfqdzmpipqzquuhw
```

For Odoo, update the `gebeta` addon on the service that runs it, then restart/upgrade the addon using
that deployment's normal addon-update procedure. The work session and schedule models are in
`rmg-backend/addons/gebeta/models/work_session.py`; restarting the frontend alone does not update
Odoo's database schema. The frontend deploy is delivered by the normal Vercel build after commit and
push.

## Data boundaries

These work sessions are not cashier till sessions (`public.shifts` / Odoo POS sessions). Existing
cashier close-day reconciliation remains independent. Supabase stores sessions and ticket activity
events in `staff_work_sessions` and `staff_work_events`; Odoo uses `gebeta.work.session` and
`gebeta.work.event`.
