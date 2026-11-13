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
        'expectedCash': round(start + cash, 2),
        'countedCash': session.cash_register_balance_end_real if closed else None,
        'difference': session.cash_register_difference if closed else None,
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
    def close(self, countedCash):
        """Closes the day: counted cash in, Odoo posts the day to the accounts."""
        user, config = self._till()
        session = config.current_session_id
        if not session:
            raise UserError(_('There is no open shift.'))
        counted = float(countedCash)
        if counted < 0:
            raise UserError(_('The counted cash can’t be negative.'))
        summary = _summary(session)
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
        return {'closed': _summary(session)}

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
        end = None
        if requested_days == 0:
            # Yesterday is a calendar day in the restaurant timezone, not a rolling 24 hours.
            tz = config._gebeta_tz()
            today = datetime.now(tz).date()
            start = tz.localize(datetime.combine(today - timedelta(days=1), time.min)).astimezone(pytz.utc).replace(tzinfo=None)
            end = tz.localize(datetime.combine(today, time.min)).astimezone(pytz.utc).replace(tzinfo=None)
        else:
            days = min(max(requested_days, 1), 90)
            start = fields.Datetime.now() - timedelta(days=days)
        if 'waiter' in roles and 'cashier' not in roles:
            domain = [
                ('config_id', '=', config.id), ('create_date', '>=', start), '|',
                ('taken_by', '=', user.id), ('order_id.gebeta_waiter_id', '=', user.id),
            ]
            if end:
                domain.append(('create_date', '<', end))
            tickets = request.env['gebeta.ticket'].sudo().search(domain, order='create_date desc', limit=200)
            return {'kind': 'waiter', 'tickets': [ticket.gebeta_ticket() for ticket in tickets]}

        if roles.intersection({'kitchen', 'barista'}) and 'cashier' not in roles:
            domain = [
                ('config_id', '=', config.id), ('accepted_by', '=', user.id), ('create_date', '>=', start),
            ]
            if end:
                domain.append(('create_date', '<', end))
            tickets = request.env['gebeta.ticket'].sudo().search(domain, order='create_date desc', limit=200)
            return {'kind': 'kitchen', 'tickets': [ticket.gebeta_ticket() for ticket in tickets]}

        payment_domain = [
            ('order_id.config_id', '=', config.id), '|', ('taken_by', '=', user.id), ('confirmed_by', '=', user.id),
        ]
        if end:
            payment_domain += ['|', '&', ('confirmed_at', '>=', start), ('confirmed_at', '<', end), '&', ('create_date', '>=', start), ('create_date', '<', end)]
        else:
            payment_domain += ['|', ('confirmed_at', '>=', start), ('create_date', '>=', start)]
        payments = request.env['gebeta.payment'].sudo().search(payment_domain, order='create_date desc', limit=200)
        return {'kind': 'cashier', 'payments': [{
            **payment.gebeta_payment(),
            'createdAt': int(payment.create_date.timestamp() * 1000) if payment.create_date else None,
            'bill': payment.order_id.gebeta_ref,
            'table': payment.order_id.table_id.name or '',
            'at': int((payment.confirmed_at or payment.create_date).timestamp() * 1000) if (payment.confirmed_at or payment.create_date) else None,
        } for payment in payments]}

    @http.route('/gebeta/work/session', type='json', auth='user', methods=['POST'], csrf=False)
    def work_session(self, action='current', role=None, acknowledged=False):
        """Start/end an employee's work period; this never closes a POS till or frees tables."""
        user, config = staff_branch({'waiter', 'kitchen', 'barista', 'cashier', 'manager'})
        roles = set(user.gebeta_roles())
        allowed = roles.intersection({'waiter', 'kitchen', 'barista', 'cashier', 'manager'})
        selected = role if role in allowed else sorted(allowed)[0]
        Session = request.env['gebeta.work.session'].sudo()
        current = Session.search([('staff_id', '=', user.id), ('config_id', '=', config.id), ('ended_at', '=', False)], limit=1)
        if action == 'start':
            if not current:
                current = Session.create({'staff_id': user.id, 'config_id': config.id, 'role': selected})
                request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': user.id, 'work_session_id': current.id, 'action': 'shift_started'})
            return {'session': current.gebeta_row(), 'handover': self._work_handover(user, config, current.role)}
        if action == 'end':
            if not acknowledged:
                raise UserError(_('Review the handover and confirm before ending your work shift.'))
            if current:
                current.write({'ended_at': fields.Datetime.now()})
                request.env['gebeta.work.event'].sudo().create({'config_id': config.id, 'staff_id': user.id, 'work_session_id': current.id, 'action': 'shift_ended'})
            return {'session': None, 'ended': current.gebeta_row() if current else None, 'handover': self._work_handover(user, config, selected)}
        if action != 'current':
            raise UserError(_('Unknown work shift action.'))
        return {'session': current.gebeta_row() if current else None, 'handover': self._work_handover(user, config, current.role if current else selected)}

    @staticmethod
    def _work_handover(user, config, role):
        Ticket = request.env['gebeta.ticket'].sudo()
        live = ('pending', 'accepted', 'preparing', 'ready')
        domain = [('config_id', '=', config.id), ('status', 'in', live)]
        if role == 'waiter':
            domain += ['|', ('taken_by', '=', user.id), ('order_id.gebeta_waiter_id', '=', user.id)]
        elif role in ('kitchen', 'barista'):
            domain += ['|', ('accepted_by', '=', user.id), ('status', '=', 'pending')]
        tickets = Ticket.search(domain, order='create_date desc', limit=100)
        tables = []
        if role == 'waiter':
            active_ticket_tables = Ticket.search([('config_id', '=', config.id), ('status', 'in', live), ('table_id.gebeta_waiter_id', '=', user.id)]).mapped('table_id')
            open_bill_tables = request.env['pos.order'].sudo().search([('config_id', '=', config.id), ('state', '=', 'draft'), ('lines', '!=', False), ('table_id.gebeta_waiter_id', '=', user.id)]).mapped('table_id')
            assigned = (active_ticket_tables | open_bill_tables).filtered('active')
            tables = [{'id': table.id, 'name': f'Table {table.gebeta_name}', 'status': 'assigned'} for table in assigned]
        current_till = config.current_session_id
        till_open = role == 'cashier' and bool(current_till and current_till.state != 'closed')
        return {
            'tables': tables,
            'tickets': [{'id': ticket.name, 'table': f'Table {ticket.table_id.gebeta_name}' if ticket.table_id else None, 'status': ticket.status} for ticket in tickets],
            'tillOpen': till_open,
        }
