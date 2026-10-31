"""Shifts: opening the till and closing the day (stage 3).

A shift is the branch's Odoo POS session. It opens by itself with the first order (or a cashier
opens it with the cash float in the drawer). Closing it:

1. refuses while a bill is still open or a phone payment hasn't been checked;
2. records the cash the cashier counted, so Odoo works out the difference from what was expected
   (the float plus cash taken);
3. lets Odoo close the session, which posts the day's sales, tax and payments to the accounts.

The answer is the day's summary (a "Z report"). Cashiers and managers may do this.
"""

from odoo import _, http
from odoo.exceptions import UserError
from odoo.http import request

from .main import _staff
from .service import _need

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
        user = _staff()
        _need(user, TILL)
        return user, user.gebeta_branch_id.sudo()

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
        sessions = request.env['pos.session'].sudo().search([('config_id', '=', config.id), ('state', '=', 'closed')], order='stop_at desc', limit=min(int(limit or 10), 50))
        return {'shifts': [_summary(s) for s in sessions]}
