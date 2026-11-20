"""Shifts: opening the till and closing the day (stage 3).

A shift is the branch's Odoo POS session. It opens by itself with the first order (or a cashier
opens it with the cash float in the drawer). Closing it:

1. refuses while a bill is still open or a phone payment hasn't been checked;
2. records the cash the cashier counted, so Odoo works out the difference from what was expected
   (the float plus cash taken);
3. lets Odoo close the session, which posts the day's sales, tax and payments to the accounts.

The answer is the day's summary (a "Z report"). Cashiers and managers may do this.
"""

from datetime import datetime, time, timedelta

import pytz

from odoo import _, fields, http
from odoo.exceptions import UserError
from odoo.http import request

from .main import staff_branch

TILL = {'cashier', 'manager'}


def _summary(session):
    """The shift in the app's shape: what was sold and taken, and how the drawer should look."""
    Payment = request.env['gebeta.payment'].sudo()
    orders = session.order_ids.filtered('gebeta_ref')
    paid = orders.filtered(lambda o: o.state in ('paid', 'done', 'invoiced'))
    still_open = orders.filtered(lambda o: o.state == 'draft' and o.lines)
    # The drawer figures come from Odoo's own POS payments (cancelled bills excluded), so they
    # always match what Odoo expects when it closes the session
    taken = session.order_ids.filtered(lambda o: o.state != 'cancel').mapped('payment_ids')
    cash = round(sum(taken.filtered(lambda p: p.payment_method_id.is_cash_count).mapped('amount')), 2)
    digital = round(sum(taken.filtered(lambda p: not p.payment_method_id.is_cash_count).mapped('amount')), 2)
    receipts = request.env['gebeta.fiscal.document'].sudo().search([('order_id', 'in', orders.ids)])
    closed = session.state == 'closed'
    start = session.cash_register_balance_start
    return {
        'id': session.name,
        'state': 'closed' if closed else 'open',
        'openedAt': int(session.start_at.timestamp() * 1000) if session.start_at else None,
        'closedAt': int(session.stop_at.timestamp() * 1000) if session.stop_at else None,
        'openingCash': start,
        'cashTaken': cash,
        'digitalTaken': digital,
        # Use Odoo's computed drawer expectation so cash movements and session adjustments
        # are reflected in the reconciliation, not just the opening float plus payments.
        'expectedCash': round(session.cash_register_balance_end, 2),
        'countedCash': session.cash_register_balance_end_real if closed else None,
        'difference': session.cash_register_difference if closed else None,
        'differenceReason': session.gebeta_difference_reason if closed else None,
        'bills': len(paid),
        'sales': round(sum(paid.mapped('amount_total')), 2),
        'tax': round(sum(paid.mapped('amount_tax')), 2),
        'openBills': still_open.mapped('gebeta_ref'),
        'waitingPayments': Payment.search_count([('order_id', 'in', orders.ids), ('status', '=', 'initiated')]),
        'unregisteredReceipts': len(receipts.filtered(lambda d: d.state in ('local', 'pending', 'failed'))),
        'accountingEntry': session.move_id.name if session.move_id else None,
    }


class GebetaShift(http.Controller):
    def _till(self):
        return staff_branch(TILL)

    @http.route('/gebeta/shift', type='json', auth='user', methods=['POST'], csrf=False)
    def shift(self):
        user, config = self._till()
        session = config.current_session_id
        last = request.env['pos.session'].sudo().search([('config_id', '=', config.id), ('state', '=', 'closed')], order='stop_at desc', limit=1)
        return {'current': _summary(session) if session else None, 'last': _summary(last) if last else None}

    @http.route('/gebeta/shift/open', type='json', auth='user', methods=['POST'], csrf=False)
    def open(self, openingCash=0):
        """Opens the till with the cash float in the drawer."""
        user, config = self._till()
        amount = float(openingCash or 0)
        if amount < 0:
            raise UserError(_('The opening cash can’t be negative.'))
        session = config.current_session_id
        if session and session.state != 'opening_control':
            raise UserError(_('The shift is already open.'))
        if not session:
            session = request.env['pos.session'].sudo().create({'config_id': config.id, 'user_id': user.id})
        session.set_opening_control(amount, '')
        return self.shift()

    @http.route('/gebeta/shift/close', type='json', auth='user', methods=['POST'], csrf=False)
    def close(self, countedCash, differenceReason=''):
        """Closes the day: counted cash in, Odoo posts the day to the accounts."""
        user, config = self._till()
        session = config.current_session_id
        if not session:
            raise UserError(_('There is no open shift.'))
        counted = float(countedCash)
        if counted < 0:
            raise UserError(_('The counted cash can’t be negative.'))
        summary = _summary(session)
        difference = round(counted - summary['expectedCash'], 2)
        reason = (differenceReason or '').strip()[:500]
        if difference and len(reason) < 8:
            raise UserError(_('Explain the cash difference in at least 8 characters before closing.'))
        if summary['openBills']:
            raise UserError(_('Settle or clear these bills first: %s', ', '.join(summary['openBills'])))
        if summary['waitingPayments']:
            raise UserError(_('Confirm or void the phone payments that are still waiting.'))
        # Bills that were opened but never had anything on them don't count
        session.order_ids.filtered(lambda o: o.state == 'draft' and not o.lines).write({'state': 'cancel'})
        result = session.post_closing_cash_details(counted)
        if result.get('successful'):
            result = session.close_session_from_ui()
        if not result.get('successful'):
            raise UserError(result.get('message') or _('Odoo could not close the shift.'))
        session.sudo().write({
            'gebeta_difference_reason': reason if difference else False,
            'gebeta_closed_by_id': user.id,
        })
        return {'closed': _summary(session)}

    @http.route('/gebeta/manager/cashier-closing', type='json', auth='user', methods=['POST'], csrf=False)
    def manager_cashier_closing(self, date):
        """Manager-only report for a restaurant-local calendar date."""
        user, config = staff_branch({'manager'})
        try:
            day = datetime.strptime(str(date), '%Y-%m-%d').date()
        except (TypeError, ValueError):
            raise UserError(_('Choose a valid calendar day.')) from None
        timezone = config._gebeta_tz()
        local_from = timezone.localize(datetime.combine(day, time.min))
        local_until = timezone.localize(datetime.combine(day + timedelta(days=1), time.min))
        sessions = request.env['pos.session'].sudo().search([
            ('config_id', '=', config.id), ('state', '=', 'closed'),
            ('stop_at', '>=', local_from.astimezone(pytz.UTC).replace(tzinfo=None)),
            ('stop_at', '<', local_until.astimezone(pytz.UTC).replace(tzinfo=None)),
        ], order='stop_at desc')
        closings = []
        for session in sessions:
            row = _summary(session)
            receipt_docs = request.env['gebeta.fiscal.document'].sudo().search([
                ('config_id', '=', config.id), ('order_id', 'in', session.order_ids.ids),
            ], order='issued_at desc, id desc')
            row.update({
                'cashier': (session.gebeta_closed_by_id or session.user_id).name,
                'opening': row['openingCash'],
                'expected': row['expectedCash'],
                'counted': row['countedCash'],
                'cash': row['cashTaken'],
                'digital': row['digitalTaken'],
                'tips': 0,
                'receipts': [doc.gebeta_doc() for doc in receipt_docs],
            })
            closings.append(row)

        def total(key):
            return round(sum(float(item.get(key) or 0) for item in closings), 2)

        totals = {key: total(key) for key in ('sales', 'cash', 'digital', 'tips', 'opening', 'expected', 'counted', 'difference')}
        totals['bills'] = sum(item['bills'] for item in closings)
        return {'date': day.isoformat(), 'closings': closings, 'totals': totals}

    @http.route('/gebeta/shift/history', type='json', auth='user', methods=['POST'], csrf=False)
    def history(self, limit=10):
        user, config = self._till()
        domain = [('config_id', '=', config.id), ('state', '=', 'closed')]
        if 'cashier' in user.gebeta_roles() and not {'manager', 'owner'}.intersection(user.gebeta_roles()):
            # A POS session is shared by the branch; show shifts opened under this cashier's account.
            domain.append(('user_id', '=', user.id))
        sessions = request.env['pos.session'].sudo().search(domain, order='stop_at desc', limit=min(int(limit or 10), 50))
        return {'shifts': [_summary(s) for s in sessions]}

    @http.route('/gebeta/staff/history', type='json', auth='user', methods=['POST'], csrf=False)
    def staff_history(self, days=30):
        user, config = staff_branch({'waiter', 'cashier', 'kitchen', 'barista'})
        roles = set(user.gebeta_roles())
        requested_days = int(days if days is not None else 30)
        # Filters are restaurant-local calendar days: Yesterday is its own day,
        # while Last N days includes today and the preceding N-1 days.
        tz = config._gebeta_tz()
        today = datetime.now(tz).date()
        if requested_days == 0:
            first_day = today - timedelta(days=1)
        else:
            first_day = today - timedelta(days=min(max(requested_days, 1), 90) - 1)
        start = tz.localize(datetime.combine(first_day, time.min)).astimezone(pytz.utc).replace(tzinfo=None)
        end = tz.localize(datetime.combine(today + timedelta(days=1), time.min)).astimezone(pytz.utc).replace(tzinfo=None)
        if 'waiter' in roles and 'cashier' not in roles:
            domain = [
                ('config_id', '=', config.id), ('create_date', '>=', start), '|',
                ('taken_by', '=', user.id), ('order_id.gebeta_waiter_id', '=', user.id),
            ]
            domain.append(('create_date', '<', end))
            tickets = request.env['gebeta.ticket'].sudo().search(domain, order='create_date desc', limit=200)
            return {'kind': 'waiter', 'tickets': [ticket.gebeta_ticket() for ticket in tickets]}

        if roles.intersection({'kitchen', 'barista'}) and 'cashier' not in roles:
            domain = [
                ('config_id', '=', config.id), ('accepted_by', '=', user.id), ('create_date', '>=', start),
            ]
            domain.append(('create_date', '<', end))
            tickets = request.env['gebeta.ticket'].sudo().search(domain, order='create_date desc', limit=200)
            return {'kind': 'kitchen', 'tickets': [ticket.gebeta_ticket() for ticket in tickets]}

        payment_domain = [
            ('order_id.config_id', '=', config.id), '|', ('taken_by', '=', user.id), ('confirmed_by', '=', user.id),
        ]
        payment_domain += [
            '|', '|',
            '&', ('confirmed_at', '>=', start), ('confirmed_at', '<', end),
            '&', ('reversed_at', '>=', start), ('reversed_at', '<', end),
            '&', ('create_date', '>=', start), ('create_date', '<', end),
        ]
        payments = request.env['gebeta.payment'].sudo().search(payment_domain, order='create_date desc', limit=200)
        return {'kind': 'cashier', 'payments': [{
            **payment.gebeta_payment(),
            'createdAt': int(payment.create_date.timestamp() * 1000) if payment.create_date else None,
            'bill': payment.order_id.gebeta_ref,
            'table': payment.order_id.table_id.name or '',
            'items': [{
                **line.gebeta_item(),
                'qty': line.qty,
            } for line in payment.order_id.lines.sorted('id')],
            'at': int((payment.confirmed_at or payment.create_date).timestamp() * 1000) if (payment.confirmed_at or payment.create_date) else None,
        } for payment in payments]}

    @http.route('/gebeta/work/session', type='json', auth='user', methods=['POST'], csrf=False)
    def work_session(self, action='current', role=None, acknowledged=False, targetStaffId=None, handoffId=None):
        """Start/end an employee's work period; this never closes a POS till or frees tables."""
        user, config = staff_branch({'waiter', 'kitchen', 'barista', 'cashier', 'manager'})
        roles = set(user.gebeta_roles())
        allowed = roles.intersection({'waiter', 'kitchen', 'barista', 'cashier', 'manager'})
        selected = role if role in allowed else sorted(allowed)[0]
        Session = request.env['gebeta.work.session'].sudo()
        Handoff = request.env['gebeta.work.handoff'].sudo()
        Schedule = request.env['gebeta.staff.schedule'].sudo()
        current = Session.search([('staff_id', '=', user.id), ('config_id', '=', config.id), ('ended_at', '=', False)], limit=1)
        if action == 'start':
            if selected == 'manager':
                raise UserError(_('Managers do not start a work shift here.'))
            if not current:
                current = Session.create({'staff_id': user.id, 'config_id': config.id, 'role': selected})
                request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': user.id, 'work_session_id': current.id, 'action': 'shift_started'})
            return {'session': current.gebeta_row(), 'handover': self._work_handover(user, config, current.role)}
        if action == 'request_handoff':
            if not current or current.role not in ('waiter', 'kitchen', 'barista'):
                raise UserError(_('Start a transferable work shift before handing over assignments.'))
            target_key = str(targetStaffId or '')
            target_domain = [('gebeta_staff_id', '=', target_key)]
            if target_key.isdigit():
                target_domain = [('id', '=', int(target_key))]
            target = request.env['res.users'].sudo().search(target_domain + [('gebeta_branch_id', '=', config.id), ('active', '=', True)], limit=1)
            if not target or current.role not in target.gebeta_roles():
                raise UserError(_('Choose an active colleague with the same role.'))
            target_session = Session.search([('staff_id', '=', target.id), ('config_id', '=', config.id), ('ended_at', '=', False)], limit=1)
            scheduled = Schedule.search_count([('staff_id', '=', target.id), ('config_id', '=', config.id), ('role', '=', current.role), ('state', '=', 'scheduled'), ('starts_at', '<=', fields.Datetime.now()), ('ends_at', '>', fields.Datetime.now())])
            if not (target_session and target_session.role == current.role) and not scheduled:
                raise UserError(_('Choose a colleague working now or scheduled to take over this role.'))
            work = self._work_handover(user, config, current.role)
            tables = request.env['restaurant.table'].sudo().browse([int(item['id']) for item in work['tables']])
            tickets = request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('status', 'in', ('pending', 'accepted', 'preparing', 'ready')), '|', ('taken_by', '=', user.id), ('order_id.gebeta_waiter_id', '=', user.id)]) if current.role == 'waiter' else request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('accepted_by', '=', user.id), ('status', 'in', ('accepted', 'preparing', 'ready'))])
            if not tables and not tickets:
                raise UserError(_('There is no active work to hand over.'))
            if Handoff.search_count([('config_id', '=', config.id), ('from_staff_id', '=', user.id), ('state', '=', 'pending')]):
                raise UserError(_('You already have a handoff waiting for a response.'))
            handoff = Handoff.create({'config_id': config.id, 'from_staff_id': user.id, 'to_staff_id': target.id,
                'role': current.role, 'table_ids': [(6, 0, tables.ids)], 'ticket_ids': [(6, 0, tickets.ids)]})
            request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': user.id, 'work_session_id': current.id, 'action': 'handoff_requested'})
            return {'session': current.gebeta_row(), 'handoff': {'id': handoff.id, 'state': handoff.state}, 'handover': self._work_handover(user, config, current.role)}
        if action in ('accept_handoff', 'decline_handoff', 'manager_assign_handoff'):
            handoff = Handoff.search([('id', '=', int(handoffId or 0)), ('config_id', '=', config.id), ('state', '=', 'pending')], limit=1)
            if not handoff:
                raise UserError(_('This handoff is no longer waiting for a response.'))
            manager_action = action == 'manager_assign_handoff'
            if manager_action:
                if 'manager' not in roles:
                    raise UserError(_('Only a manager can reassign work without colleague acceptance.'))
                key = str(targetStaffId or '')
                domain = [('gebeta_staff_id', '=', key)]
                if key.isdigit():
                    domain = [('id', '=', int(key))]
                target = request.env['res.users'].sudo().search(domain + [('gebeta_branch_id', '=', config.id), ('active', '=', True)], limit=1)
                if not target or handoff.role not in target.gebeta_roles():
                    raise UserError(_('Choose an active colleague with the required role.'))
            else:
                if handoff.to_staff_id != user:
                    raise UserError(_('This handoff is assigned to another colleague.'))
                target = user
                if action == 'decline_handoff':
                    handoff.write({'state': 'declined', 'resolved_at': fields.Datetime.now()})
                    return {'session': current.gebeta_row() if current else None, 'handover': self._work_handover(user, config, current.role if current else selected), 'handoff': {'id': handoff.id, 'state': handoff.state}}
            if handoff.role not in target.gebeta_roles():
                raise UserError(_('The selected colleague does not have the required role.'))
            target_session = Session.search([('staff_id', '=', target.id), ('config_id', '=', config.id), ('ended_at', '=', False)], limit=1)
            if target_session and target_session.role != handoff.role:
                raise UserError(_('The selected colleague already has an active shift in another role.'))
            scheduled = Schedule.search_count([('staff_id', '=', target.id), ('config_id', '=', config.id), ('role', '=', handoff.role), ('state', '=', 'scheduled'), ('starts_at', '<=', fields.Datetime.now()), ('ends_at', '>', fields.Datetime.now())])
            if not (target_session and target_session.role == handoff.role) and not scheduled:
                raise UserError(_('The replacement must be working now or within their scheduled shift.'))
            if not target_session:
                target_session = Session.create({'staff_id': target.id, 'config_id': config.id, 'role': handoff.role})
                request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': target.id, 'work_session_id': target_session.id, 'action': 'shift_started'})
            if handoff.role == 'waiter':
                handoff.table_ids.write({'gebeta_waiter_id': target.id})
                handoff.ticket_ids.mapped('order_id').write({'gebeta_waiter_id': target.id})
                handoff.ticket_ids.filtered(lambda ticket: ticket.taken_by == handoff.from_staff_id).write({'taken_by': target.id})
            else:
                handoff.ticket_ids.filtered(lambda ticket: ticket.accepted_by == handoff.from_staff_id).write({'accepted_by': target.id})
            handoff.write({'state': 'manager_assigned' if manager_action else 'accepted', 'manager_id': user.id if manager_action else False, 'resolved_at': fields.Datetime.now()})
            for ticket in handoff.ticket_ids:
                request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': target.id, 'work_session_id': target_session.id, 'ticket_id': ticket.id, 'action': 'work_handed_over'})
            return {'session': current.gebeta_row() if current and not manager_action else None, 'handover': self._work_handover(user, config, current.role if current else selected), 'handoff': {'id': handoff.id, 'state': handoff.state}}
        if action == 'end':
            if not acknowledged:
                raise UserError(_('Review the handover and confirm before ending your work shift.'))
            if current:
                handover = self._work_handover(user, config, current.role)
                pending = Handoff.search_count([('config_id', '=', config.id), ('from_staff_id', '=', user.id), ('state', '=', 'pending')])
                if handover['tables'] or handover['tickets'] or pending:
                    raise UserError(_('Transfer your active tables or kitchen tickets and wait for acceptance before ending your shift.'))
                current.write({'ended_at': fields.Datetime.now()})
                request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': user.id, 'work_session_id': current.id, 'action': 'shift_ended'})
            return {'session': None, 'ended': current.gebeta_row() if current else None, 'handover': self._work_handover(user, config, selected)}
        if action != 'current':
            raise UserError(_('Unknown work shift action.'))
        return {'session': current.gebeta_row() if current else None, 'handover': self._work_handover(user, config, current.role if current else selected)}

    @http.route('/gebeta/staff/schedule', type='json', auth='user', methods=['POST'], csrf=False)
    def staff_schedule(self, action='list', staffId=None, replacesStaffId=None, role=None, startsAt=None, endsAt=None, id=None):
        """Managers plan one-off shifts; schedules never silently clock staff in."""
        user, config = staff_branch({'manager'})
        Schedule = request.env['gebeta.staff.schedule'].sudo()
        User = request.env['res.users'].sudo()
        schedule = Schedule.browse()
        if action == 'create':
            if role not in ('waiter', 'kitchen', 'barista', 'cashier'):
                raise UserError(_('Choose a staff role for the shift.'))

            def parse_time(value):
                try:
                    parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
                except (TypeError, ValueError):
                    raise UserError(_('Enter a valid shift start and end time.')) from None
                return parsed.astimezone(pytz.UTC).replace(tzinfo=None) if parsed.tzinfo else parsed

            start, end = parse_time(startsAt), parse_time(endsAt)
            if end <= start or (end - start).total_seconds() > 18 * 3600:
                raise UserError(_('Choose a shift that ends after it starts and lasts no more than 18 hours.'))
            def find_staff(key):
                key = str(key or '')
                domain = [('gebeta_staff_id', '=', key)]
                if key.isdigit():
                    domain = [('id', '=', int(key))]
                return User.search(domain + [('gebeta_branch_id', '=', config.id), ('active', '=', True)], limit=1)

            staff = find_staff(staffId)
            if not staff or role not in staff.gebeta_roles():
                raise UserError(_('Choose an active staff member with that role.'))
            replacement = User.browse()
            if replacesStaffId:
                replacement = find_staff(replacesStaffId)
                if not replacement or role not in replacement.gebeta_roles() or replacement == staff:
                    raise UserError(_('Choose another active staff member with the same role to replace.'))
            schedule = Schedule.create({'staff_id': staff.id, 'replaces_staff_id': replacement.id or False,
                'config_id': config.id, 'role': role, 'starts_at': start, 'ends_at': end, 'created_by': user.id})
        elif action == 'cancel':
            schedule = Schedule.search([('id', '=', int(id or 0)), ('config_id', '=', config.id), ('state', '=', 'scheduled')], limit=1)
            if not schedule:
                raise UserError(_('That scheduled shift is no longer active.'))
            schedule.write({'state': 'cancelled'})
        elif action != 'list':
            raise UserError(_('Unknown schedule action.'))
        now = fields.Datetime.now()
        rows = Schedule.search([('config_id', '=', config.id), ('starts_at', '<', now + timedelta(days=31)),
            ('ends_at', '>', now - timedelta(days=1))], order='starts_at, id', limit=300)
        def row(item):
            return {'id': item.id, 'staffId': item.staff_id.gebeta_staff_id, 'staffName': item.staff_id.name,
                'staffPhoto': item.staff_id.gebeta_public_profile()['photo'],
                'replacesStaffId': item.replaces_staff_id.gebeta_staff_id or None, 'replacesName': item.replaces_staff_id.name or None,
                'role': item.role, 'startsAt': int(pytz.UTC.localize(item.starts_at).timestamp() * 1000),
                'endsAt': int(pytz.UTC.localize(item.ends_at).timestamp() * 1000), 'state': item.state,
                'createdAt': int(pytz.UTC.localize(item.create_date).timestamp() * 1000)}
        return {'schedules': [row(item) for item in rows], 'saved': schedule.id or None}

    @staticmethod
    def _work_handover(user, config, role):
        Ticket = request.env['gebeta.ticket'].sudo()
        Session = request.env['gebeta.work.session'].sudo()
        Schedule = request.env['gebeta.staff.schedule'].sudo()
        Handoff = request.env['gebeta.work.handoff'].sudo()
        live = ('pending', 'accepted', 'preparing', 'ready')
        domain = [('config_id', '=', config.id), ('status', 'in', live)]
        if role == 'waiter':
            domain += ['|', ('taken_by', '=', user.id), ('order_id.gebeta_waiter_id', '=', user.id)]
        elif role in ('kitchen', 'barista'):
            domain += [('accepted_by', '=', user.id), ('status', 'in', ('accepted', 'preparing', 'ready'))]
        tickets = Ticket.search(domain, order='create_date desc', limit=100)
        tables = []
        if role == 'waiter':
            active_ticket_tables = Ticket.search([('config_id', '=', config.id), ('status', 'in', live), ('table_id.gebeta_waiter_id', '=', user.id)]).mapped('table_id')
            open_bill_tables = request.env['pos.order'].sudo().search([('config_id', '=', config.id), ('state', '=', 'draft'), ('lines', '!=', False), ('table_id.gebeta_waiter_id', '=', user.id)]).mapped('table_id')
            assigned = (active_ticket_tables | open_bill_tables).filtered('active')
            tables = [{'id': table.id, 'name': f'Table {table.gebeta_name}', 'status': 'assigned'} for table in assigned]
        current_till = config.current_session_id
        till_open = role == 'cashier' and bool(current_till and current_till.state != 'closed')
        now = fields.Datetime.now()
        manager = 'manager' in user.gebeta_roles()
        staff = request.env['res.users'].sudo().search([
            ('gebeta_branch_id', '=', config.id), ('active', '=', True),
            ('gebeta_staff_id', '!=', False), ('id', '!=', user.id),
        ], order='name')
        colleagues = []
        for person in staff:
            person_roles = person.gebeta_roles()
            role_match = [item for item in person_roles if item in ('waiter', 'kitchen', 'barista', 'cashier')]
            if not (manager or role in role_match):
                continue
            person_sessions = Session.search([('staff_id', '=', person.id), ('config_id', '=', config.id), ('ended_at', '=', False)])
            schedules = Schedule.search([('staff_id', '=', person.id), ('config_id', '=', config.id), ('state', '=', 'scheduled'), ('starts_at', '<=', now), ('ends_at', '>', now)])
            eligible_roles = set(person_sessions.mapped('role')) | set(schedules.mapped('role'))
            if manager:
                eligible = bool(eligible_roles.intersection(role_match))
            else:
                eligible = role in eligible_roles
            if not eligible:
                continue
            scheduled_successor = bool(role and Schedule.search_count([
                ('staff_id', '=', person.id), ('replaces_staff_id', '=', user.id),
                ('config_id', '=', config.id), ('role', '=', role), ('state', '=', 'scheduled'),
                ('starts_at', '<=', now), ('ends_at', '>', now),
            ]))
            profile = person.gebeta_public_profile()
            colleagues.append({
                'id': person.gebeta_staff_id, 'name': person.name, 'photo': profile.get('photo'),
                'roles': person_roles, 'scheduled': bool(schedules), 'scheduledReplacement': scheduled_successor,
            })

        def handoff_row(item):
            return {
                'id': item.id, 'role': item.role, 'fromStaffId': item.from_staff_id.gebeta_staff_id,
                'fromName': item.from_staff_id.name,
                'tables': [{'id': table.id, 'name': f'Table {table.gebeta_name}'} for table in item.table_ids],
                'tickets': [{'id': ticket.name, 'table': f'Table {ticket.table_id.gebeta_name}' if ticket.table_id else None, 'status': ticket.status} for ticket in item.ticket_ids],
            }
        incoming = [handoff_row(item) for item in Handoff.search([
            ('config_id', '=', config.id), ('to_staff_id', '=', user.id), ('state', '=', 'pending'),
        ], order='create_date desc')]
        manager_pending = [handoff_row(item) for item in Handoff.search([
            ('config_id', '=', config.id), ('state', '=', 'pending'),
        ], order='create_date desc')] if manager else []
        return {
            'tables': tables,
            'tickets': [{'id': ticket.name, 'table': f'Table {ticket.table_id.gebeta_name}' if ticket.table_id else None, 'status': ticket.status} for ticket in tickets],
            'tillOpen': till_open,
            'colleagues': colleagues,
            'incoming': incoming,
            'managerPending': manager_pending,
        }
