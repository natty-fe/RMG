"""Orders, kitchen tickets, bills, payments and guest calls (stage 2).

Every action answers with the branch's service state, `{tickets, bills, requests}`, in the shapes
the app's store uses, so the app simply replaces its copy. Staff get the whole branch; a guest
gets their own table's bill and calls and the tickets they placed.

Who may do what:
* guests: place an order (at a table from its QR code, or takeaway), cancel their own order while the kitchen
  hasn't accepted it, call the waiter, and say they've paid by phone;
* kitchen: accept, reject, start and finish tickets;
* waiters, cashiers and managers: send orders, take and confirm payments, void unchecked phone
  payments, mark food served, clear, move, merge and split tables.
"""

import re
from datetime import timedelta

UNDO_MINUTES = 10  # how long the person who took a payment may undo it themselves

from odoo import _, fields, http
from odoo.exceptions import AccessError, UserError
from odoo.http import request

from ..models.service import KITCHEN_MOVES, LIVE, MOVES
from .main import _branch, _staff

TAKES_PAYMENT = {'waiter', 'cashier', 'manager'}
SERVES = {'waiter', 'cashier', 'manager', 'kitchen'}
KEY = re.compile(r'^[\w|:.\-"\s]{1,160}$')


def _roles(user):
    return set(user.gebeta_roles())


def _need(user, roles):
    if not _roles(user) & set(roles):
        raise AccessError(_('Your role can’t do this.'))


def _text(value, limit=200):
    return (str(value).strip()[:limit] or None) if value else None


def _label(value):
    """A two-language label sent by the app, trimmed."""
    if not isinstance(value, dict):
        return None
    return {'en': _text(value.get('en'), 120) or '', 'am': _text(value.get('am'), 120) or _text(value.get('en'), 120) or ''}


def _table(config, key, staff=True):
    table = config.floor_ids.filtered('active').mapped('table_ids').filtered(lambda t: t.active and t.gebeta_key == key)[:1]
    if not table:
        raise UserError(_('Unknown table.'))
    if not staff and table.gebeta_status == 'out':
        raise UserError(_('This table is out of service.'))
    return table


def _open_bill(table):
    return request.env['pos.order'].sudo().search([('table_id', '=', table.id), ('state', '=', 'draft'), ('gebeta_ref', '!=', False)], limit=1)


def _bill(config, ref):
    order = request.env['pos.order'].sudo().search([('config_id', '=', config.id), ('gebeta_ref', '=', ref)], limit=1)
    if not order:
        raise UserError(_('Unknown bill.'))
    return order


def _new_bill(config, table, kind):
    session = config.gebeta_session()
    ref = request.env['ir.sequence'].sudo().next_by_code('gebeta.bill')
    return request.env['pos.order'].sudo().create({
        'session_id': session.id,
        'company_id': config.company_id.id,
        'name': ref,
        'gebeta_ref': ref,
        'gebeta_type': kind,
        'table_id': table.id if table else False,
        'gebeta_waiter_id': table.gebeta_waiter_id.id if table and table.gebeta_waiter_id else False,
        'pricelist_id': config.pricelist_id.id or False,
        'amount_tax': 0.0, 'amount_total': 0.0, 'amount_paid': 0.0, 'amount_return': 0.0,
    })


class Shortage(Exception):
    """Something in the order ran out; carries the ingredient ids so the app can say what."""

    def __init__(self, missing):
        super().__init__(missing)
        self.missing = missing


def _place(config, kind, table, lines, note=None, customer=None, restaurant=None, guest=False, used=None):
    """Checks and prices the lines on the server, checks the stock, then adds a kitchen ticket and
    its dishes to the bill and takes the ingredients out of stock. (`used` from older apps is ignored:
    the server works out what an order uses.)"""
    if not lines:
        raise UserError(_('The order is empty.'))
    Product = request.env['product.product']
    priced = [(line, *Product.gebeta_price_line(line)) for line in lines]
    needs = config.gebeta_order_needs(lines)
    missing = config.gebeta_shortages(needs)
    if missing:
        raise Shortage(missing)
    order = (_open_bill(table) if table else None) or _new_bill(config, table, kind)
    ticket = request.env['gebeta.ticket'].sudo().create({
        'name': request.env['ir.sequence'].sudo().next_by_code('gebeta.ticket'),
        'config_id': config.id,
        'order_id': order.id,
        'table_id': table.id if table else False,
        'type': kind,
        'items': [{'name': names, 'qty': qty, **({'option': _label(line.get('option'))} if line.get('option') else {}), **({'note': _text(line['note'])} if line.get('note') else {})}
                  for line, product, price, names, option, extras, qty in priced],
        'note': _text(note),
        'customer': {'name': _text(customer.get('name'), 80), 'phone': _text(customer.get('phone'), 30), 'address': _text(customer.get('address'), 200)} if isinstance(customer, dict) else ({'name': _text(customer, 80)} if customer else None),
        'used': needs,
        'used_stock': needs,
        'guest_token': config.gebeta_new_token() if guest else False,
        'restaurant_key': _text(restaurant, 60),
    })
    Line = request.env['pos.order.line'].sudo()
    for line, product, price, names, option, extras, qty in priced:
        key = line.get('key') if isinstance(line.get('key'), str) and KEY.match(line['key']) else product.gebeta_key
        label = _label(line.get('option'))
        full = {'en': f"{names.get('en')} ({label['en']})", 'am': f"{names.get('am')} ({label['am']})"} if label else names
        for n in range(qty):
            Line.create(order.gebeta_set_line_tax({
                'order_id': order.id,
                'product_id': product.id,
                'name': f'{ticket.name}-{n}',
                'full_product_name': full.get('en'),
                'qty': 1,
                'gebeta_key': f'{ticket.name}-{key}-{n}',
                'gebeta_label': full,
                'gebeta_ticket_id': ticket.id,
            }, price))
    order.gebeta_refresh_totals()
    config.gebeta_move_stock(needs, ticket.name)
    if table and table.gebeta_status == 'cleaning':
        table.gebeta_status = 'available'  # new guests ordering means the table was clean after all
    return ticket


def _usage(used):
    """The app still keeps stock in the browser; it sends what a ticket uses so the kitchen
    device can give it back if the ticket is rejected. Only plain numbers are kept."""
    if not isinstance(used, dict):
        return {}
    return {str(k)[:40]: v for k, v in list(used.items())[:50] if isinstance(v, (int, float)) and 0 <= v <= 1000}


def _drop_ticket_lines(ticket):
    """A rejected or cancelled ticket's dishes leave the bill; an empty, unpaid bill is cancelled."""
    ticket.gebeta_return_stock()  # never cooked, so the ingredients go back
    order = ticket.order_id
    if not order or order.state != 'draft':
        return
    order.lines.filtered(lambda l: l.gebeta_ticket_id == ticket).unlink()
    order.gebeta_refresh_totals()
    if not order.lines and not order.gebeta_payment_ids.filtered(lambda p: p.status != 'void'):
        order.write({'state': 'cancel'})


def _settle_calls(order):
    """Once a bill is fully paid, the table's open calls are answered."""
    if order.table_id and order.gebeta_paid_cents() >= order.gebeta_due_cents():
        request.env['gebeta.request'].sudo().search([('table_id', '=', order.table_id.id), ('done', '=', False)]).write({'done': True})


def _close_if_done(order):
    """A takeaway bill has no table to clear: it closes once it is fully paid and its
    food has been handed over."""
    if not order or order.table_id or order.state != 'draft':
        return
    live = request.env['gebeta.ticket'].sudo().search_count([('order_id', '=', order.id), ('status', 'in', LIVE)])
    unchecked = order.gebeta_payment_ids.filtered(lambda p: p.status == 'initiated')
    if order.lines and not live and not unchecked and order.gebeta_paid_cents() >= order.gebeta_due_cents():
        order.gebeta_refresh_totals()
        order.action_pos_order_paid()
        request.env['gebeta.fiscal.document'].gebeta_issue(order)


def _retarget(config, src, dst):
    """Everything open on table `src` moves to table `dst`."""
    request.env['gebeta.ticket'].sudo().search([('table_id', '=', src.id), ('status', 'in', LIVE)]).write({'table_id': dst.id})
    request.env['gebeta.request'].sudo().search([('table_id', '=', src.id), ('done', '=', False)]).write({'table_id': dst.id})
    if src.gebeta_waiter_id and not dst.gebeta_waiter_id:
        dst.gebeta_waiter_id = src.gebeta_waiter_id
    dst.gebeta_status = 'available'
    if src.gebeta_status == 'available':
        src.gebeta_status = 'cleaning'


class GebetaService(http.Controller):
    def _answer(self, config, user=None, **guest):
        tax = config.gebeta_tax_settings()
        if user:
            return {'service': {**config.gebeta_service(staff=True), 'tax': tax}, 'menu_stamp': request.env['product.product'].gebeta_menu_stamp()}
        return {'service': {**config.gebeta_service(staff=False, **guest), 'tax': tax}}

    def _staff_branch(self, roles=None):
        user = _staff()
        if roles:
            _need(user, roles)
        return user, user.gebeta_branch_id.sudo()

    # --- Reading --------------------------------------------------------------------------------
    @http.route('/gebeta/service', type='json', auth='public', methods=['POST'], csrf=False)
    def service(self, branch=None, table=None, tickets=None):
        user = request.env.user
        if not user._is_public() and user.gebeta_staff_id and user.gebeta_branch_id:
            return self._answer(user.gebeta_branch_id.sudo(), user)
        config = _branch(branch or '')
        t = _table(config, table) if table else None
        return self._answer(config, table=t, tickets=[str(x)[:20] for x in (tickets or [])][:20])

    # --- Menu ------------------------------------------------------------------------------------
    @http.route('/gebeta/menu/sync', type='json', auth='user', methods=['POST'], csrf=False)
    def menu_sync(self, items):
        """A manager's menu (names, prices, options, extras, availability) becomes the server's.
        The server prices every order from it. Photos stay in the app for now."""
        user, config = self._staff_branch({'manager'})
        if not isinstance(items, list) or len(items) > 500:
            raise UserError(_('The menu could not be read.'))
        count = request.env['product.product'].gebeta_sync_menu([i for i in items if isinstance(i, dict) and i.get('id')])
        return {'dishes': count, 'stamp': request.env['product.product'].gebeta_menu_stamp()}

    # --- Ordering -------------------------------------------------------------------------------
    @http.route('/gebeta/order/send', type='json', auth='user', methods=['POST'], csrf=False)
    def send(self, table, lines, used=None):
        """A waiter (or manager) sends a table's unsent dishes to the kitchen."""
        user, config = self._staff_branch({'waiter', 'manager'})
        try:
            ticket = _place(config, 'dinein', _table(config, table), lines, used=used)
        except Shortage as e:
            return {**self._answer(config, user), 'missing': e.missing}
        return {**self._answer(config, user), 'ticket': ticket.name}

    @http.route('/gebeta/order/place', type='json', auth='public', methods=['POST'], csrf=False)
    def place(self, branch, type='dinein', table=None, lines=None, note=None, customer=None, restaurant=None, used=None):
        """A guest orders from a table QR code, or takeaway."""
        config = _branch(branch)
        # Dine-in (from a table's QR code) or takeaway
        if type not in ('dinein', 'takeaway'):
            raise UserError(_('Orders are dine-in or takeaway.'))
        kind = type
        t = _table(config, table, staff=False) if kind == 'dinein' else None
        if kind == 'dinein' and not t:
            raise UserError(_('Dine-in orders need a table.'))
        try:
            ticket = _place(config, kind, t, lines, note, customer, restaurant, guest=True, used=used)
        except Shortage as e:
            return {**self._answer(config, table=t), 'missing': e.missing}
        return {**self._answer(config, table=t, tickets=[ticket.name]), 'ticket': ticket.name, 'token': ticket.sudo().guest_token}

    @http.route('/gebeta/ticket/cancel', type='json', auth='public', methods=['POST'], csrf=False)
    def cancel(self, branch, ticket, token):
        """The guest who placed an order cancels it, until the kitchen accepts and within the window."""
        config = _branch(branch)
        t = request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('name', '=', ticket)], limit=1)
        minutes = int(request.env['ir.config_parameter'].sudo().get_param('gebeta.cancel_minutes', 5))
        if not t or not token or t.guest_token != token:
            raise AccessError(_('This order can’t be cancelled from here.'))
        if t.status != 'pending' or t.create_date < fields.Datetime.now() - timedelta(minutes=minutes):
            raise UserError(_('The kitchen has already started, so the order can’t be cancelled. Ask your waiter.'))
        t.status = 'cancelled'
        _drop_ticket_lines(t)
        return self._answer(config, table=t.table_id or None, tickets=[t.name])

    @http.route('/gebeta/ticket/move', type='json', auth='user', methods=['POST'], csrf=False)
    def move_ticket(self, ticket, status):
        user, config = self._staff_branch(SERVES)
        t = request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('name', '=', ticket)], limit=1)
        if not t:
            raise UserError(_('Unknown ticket.'))
        if status not in MOVES.get(t.status, set()):
            raise UserError(_('This ticket is already %s.', t.status))
        roles = _roles(user)
        if status in KITCHEN_MOVES and not roles & {'kitchen', 'manager'}:
            raise AccessError(_('Only the kitchen can do this.'))
        if status == 'cancelled' and 'manager' not in roles:
            raise AccessError(_('Only a manager can cancel an order.'))
        t.status = status
        if status in ('rejected', 'cancelled'):
            _drop_ticket_lines(t)
        _close_if_done(t.order_id)
        return self._answer(config, user)

    # --- Paying ---------------------------------------------------------------------------------
    @http.route('/gebeta/payment/add', type='json', auth='user', methods=['POST'], csrf=False)
    def add_payment(self, bill, payment):
        user, config = self._staff_branch(TAKES_PAYMENT)
        order = _bill(config, bill)
        if order.state != 'draft':
            raise UserError(_('This bill is already closed.'))
        key = str(payment.get('key') or '')[:160]
        amount = int(payment.get('amount') or 0)
        method = payment.get('method')
        if not key or amount <= 0 or method not in ('cash', 'digital'):
            raise UserError(_('Check the payment amount and method.'))
        existing = order.gebeta_payment_ids.filtered(lambda p: p.key == key)
        if not existing:  # the same key again is a retry, not a second payment
            room = order.gebeta_due_cents() - order.gebeta_paid_cents(('confirmed', 'initiated'))
            if amount > room:
                raise UserError(_('That is more than is left to pay.'))
            p = request.env['gebeta.payment'].sudo().create({
                'order_id': order.id, 'key': key, 'payer': _text(payment.get('payer'), 40), 'amount': amount,
                'method': method, 'status': 'initiated', 'ref': _text(payment.get('ref'), 40),
            })
            if method == 'cash':  # cash is counted at the till, so it is confirmed straight away
                p.gebeta_confirm()
            _settle_calls(order)
            _close_if_done(order)
        return self._answer(config, user)

    @http.route('/gebeta/payment/confirm', type='json', auth='user', methods=['POST'], csrf=False)
    def confirm_payment(self, bill, key):
        user, config = self._staff_branch(TAKES_PAYMENT)
        order = _bill(config, bill)
        order.gebeta_payment_ids.filtered(lambda p: p.key == key and p.status == 'initiated').gebeta_confirm()
        _settle_calls(order)
        _close_if_done(order)
        return self._answer(config, user)

    @http.route('/gebeta/payment/void', type='json', auth='user', methods=['POST'], csrf=False)
    def void_payment(self, bill, key, reason=None):
        """A phone payment that never arrived is voided, so the money can be taken another way."""
        user, config = self._staff_branch(TAKES_PAYMENT)
        order = _bill(config, bill)
        p = order.gebeta_payment_ids.filtered(lambda p: p.key == key)
        if p.status != 'initiated':
            raise UserError(_('Only a payment that hasn’t been confirmed can be voided.'))
        p.write({'status': 'void', 'reason': _text(reason, 120)})
        return self._answer(config, user)

    @http.route('/gebeta/payment/unvoid', type='json', auth='user', methods=['POST'], csrf=False)
    def unvoid_payment(self, bill, key):
        """A phone payment marked "didn't arrive" by mistake goes back to waiting to be checked."""
        user, config = self._staff_branch(TAKES_PAYMENT)
        order = _bill(config, bill)
        if order.state != 'draft':
            raise UserError(_('This bill is already closed.'))
        p = order.gebeta_payment_ids.filtered(lambda p: p.key == key)
        if p.status != 'void':
            raise UserError(_('Only a voided payment can be restored.'))
        room = order.gebeta_due_cents() - order.gebeta_paid_cents(('confirmed', 'initiated'))
        if p.amount > room:
            raise UserError(_('The bill has been paid another way since, so this payment can’t come back.'))
        p.write({'status': 'initiated', 'reason': False})
        return self._answer(config, user)

    @http.route('/gebeta/payment/reverse', type='json', auth='user', methods=['POST'], csrf=False)
    def reverse_payment(self, bill, key, reason=''):
        """A payment confirmed by mistake (the money never came). The person who recorded or confirmed
        it may undo it within a few minutes; after that, or for anyone else's, a manager must."""
        user, config = self._staff_branch(TAKES_PAYMENT)
        order = _bill(config, bill)
        p = order.gebeta_payment_ids.filtered(lambda p: p.key == key)
        if p.status != 'confirmed':
            raise UserError(_('Only a confirmed payment can be undone.'))
        reason = _text(reason, 120)
        if not reason:
            raise UserError(_('Say why the payment is being undone.'))
        if order.state != 'draft':
            raise UserError(_('The bill is already closed. A manager cancels its receipt and refunds instead.'))
        own = user in (p.taken_by | p.confirmed_by)
        recent = (p.confirmed_at or p.create_date) >= fields.Datetime.now() - timedelta(minutes=UNDO_MINUTES)
        if 'manager' not in _roles(user) and not (own and recent):
            raise AccessError(_('Only a manager can undo this payment now.'))
        p.gebeta_reverse(reason)
        return self._answer(config, user)

    @http.route('/gebeta/guest/pay', type='json', auth='public', methods=['POST'], csrf=False)
    def guest_pay(self, branch, table, amount):
        """A guest says they paid from their phone. The waiter checks and confirms it."""
        config = _branch(branch)
        t = _table(config, table)
        order = _open_bill(t)
        if not order:
            raise UserError(_('This table has no open bill.'))
        room = order.gebeta_due_cents() - order.gebeta_paid_cents(('confirmed', 'initiated'))
        amount = min(int(amount or 0), room)
        if amount <= 0:
            raise UserError(_('Nothing is left to pay.'))
        ref = f'TX-{config.gebeta_new_token()[:6].upper()}'
        request.env['gebeta.payment'].sudo().create({'order_id': order.id, 'key': f'{order.gebeta_ref}:guest:{ref}', 'payer': 'guest', 'amount': amount, 'method': 'digital', 'status': 'initiated', 'ref': ref})
        request.env['gebeta.request'].sudo().create({'config_id': config.id, 'table_id': t.id, 'kind': 'paid', 'amount': amount})
        return {**self._answer(config, table=t), 'ref': ref}

    @http.route('/gebeta/guest/pay/cancel', type='json', auth='public', methods=['POST'], csrf=False)
    def guest_pay_cancel(self, branch, table, ref):
        """The guest tapped "I've paid" by mistake: they take it back before the waiter checks it."""
        config = _branch(branch)
        t = _table(config, table)
        order = _open_bill(t)
        p = order.gebeta_payment_ids.filtered(lambda p: p.ref == ref and p.payer == 'guest') if order and ref else None
        if not p or p.status != 'initiated':
            raise UserError(_('This payment has already been checked by the staff. Ask your waiter.'))
        p.write({'status': 'void', 'reason': 'Taken back by the guest'})
        # The "paid by phone" notice for the waiter goes too
        request.env['gebeta.request'].sudo().search([('table_id', '=', t.id), ('kind', '=', 'paid'), ('amount', '=', p.amount), ('done', '=', False)], limit=1).write({'done': True})
        return self._answer(config, table=t)

    @http.route('/gebeta/guest/call', type='json', auth='public', methods=['POST'], csrf=False)
    def guest_call(self, branch, table):
        config = _branch(branch)
        t = _table(config, table)
        Request = request.env['gebeta.request'].sudo()
        if not Request.search_count([('table_id', '=', t.id), ('kind', '=', 'call'), ('done', '=', False)]):
            Request.create({'config_id': config.id, 'table_id': t.id, 'kind': 'call'})
        return self._answer(config, table=t)

    @http.route('/gebeta/request/resolve', type='json', auth='user', methods=['POST'], csrf=False)
    def resolve(self, id):
        user, config = self._staff_branch(SERVES)
        rid = int(str(id).removeprefix('R-')) if str(id).removeprefix('R-').isdigit() else 0
        request.env['gebeta.request'].sudo().search([('id', '=', rid), ('config_id', '=', config.id)]).write({'done': True})
        return self._answer(config, user)

    # --- Tables ---------------------------------------------------------------------------------
    @http.route('/gebeta/table/clear', type='json', auth='user', methods=['POST'], csrf=False)
    def clear(self, table):
        """The guests have gone: a fully paid bill is closed and the table waits to be cleaned."""
        user, config = self._staff_branch(TAKES_PAYMENT)
        t = _table(config, table)
        order = _open_bill(t)
        if order:
            if order.gebeta_paid_cents() < order.gebeta_due_cents():
                raise UserError(_('This bill isn’t fully paid yet.'))
            if order.gebeta_payment_ids.filtered(lambda p: p.status == 'initiated'):
                raise UserError(_('Confirm or void the phone payment first.'))
            order.gebeta_refresh_totals()
            order.action_pos_order_paid()
            request.env['gebeta.fiscal.document'].gebeta_issue(order)
            _settle_calls(order)
        if t.gebeta_status == 'available':
            t.gebeta_status = 'cleaning'
        return self._answer(config, user)

    @http.route('/gebeta/table/move', type='json', auth='user', methods=['POST'], csrf=False)
    def move(self, source, target):
        """The guests change table: their bill, food and calls go with them to a free table."""
        user, config = self._staff_branch({'waiter', 'manager'})
        src, dst = _table(config, source), _table(config, target)
        if src == dst or _open_bill(dst) or request.env['gebeta.ticket'].sudo().search_count([('table_id', '=', dst.id), ('status', 'in', LIVE)]) or dst.gebeta_status == 'out':
            raise UserError(_('That table just got guests. Pick another free table.'))
        order = _open_bill(src)
        if order:
            order.table_id = dst
        _retarget(config, src, dst)
        return self._answer(config, user)

    @http.route('/gebeta/table/merge', type='json', auth='user', methods=['POST'], csrf=False)
    def merge(self, source, target):
        """Two parties become one bill; what came from `source` is remembered so it can be split again."""
        user, config = self._staff_branch({'waiter', 'manager'})
        src, dst = _table(config, source), _table(config, target)
        if src == dst:
            raise UserError(_('Pick two different tables.'))
        a, b = _open_bill(src), _open_bill(dst)
        record = {
            'fromId': src.gebeta_key,
            'itemIds': a.lines.mapped('gebeta_key') if a else [],
            'paymentKeys': a.gebeta_payment_ids.mapped('key') if a else [],
            'ticketIds': request.env['gebeta.ticket'].sudo().search([('table_id', '=', src.id), ('status', 'in', LIVE)]).mapped('name'),
            'merged': (a.gebeta_merged or []) if a else [],
        }
        if a and b:
            a.lines.write({'order_id': b.id})
            a.gebeta_payment_ids.write({'order_id': b.id})
            a.payment_ids.write({'pos_order_id': b.id})
            a.gebeta_refresh_totals()
            a.write({'state': 'cancel'})
            target_bill = b
        else:
            target_bill = a or b
            if a:
                a.table_id = dst
        if target_bill:
            target_bill.gebeta_merged = (b.gebeta_merged or [] if b else []) + [record]
            target_bill.gebeta_refresh_totals()
        _retarget(config, src, dst)
        return self._answer(config, user)

    @http.route('/gebeta/table/split', type='json', auth='user', methods=['POST'], csrf=False)
    def split(self, target, source):
        """Undoes a merge: the guests from `source` go back with their own dishes, payments and orders."""
        user, config = self._staff_branch({'waiter', 'manager'})
        dst, src = _table(config, target), _table(config, source)
        bill = _open_bill(dst)
        record = next((m for m in (bill.gebeta_merged or []) if m.get('fromId') == src.gebeta_key), None) if bill else None
        if not record:
            raise UserError(_('These tables aren’t joined.'))
        if _open_bill(src) or src.gebeta_status == 'out':
            raise UserError(_('That table has guests again. Move them first, then split.'))
        lines = bill.lines.filtered(lambda l: l.gebeta_key in record['itemIds'])
        pays = bill.gebeta_payment_ids.filtered(lambda p: p.key in record['paymentKeys'])
        if lines or pays:
            back = _new_bill(config, src, 'dinein')
            lines.write({'order_id': back.id})
            pays.write({'order_id': back.id})
            pays.mapped('pos_payment_id').write({'pos_order_id': back.id})
            back.gebeta_merged = record.get('merged') or False
            back.gebeta_refresh_totals()
        bill.gebeta_merged = [m for m in bill.gebeta_merged if m is not record and m.get('fromId') != src.gebeta_key] or False
        bill.gebeta_refresh_totals()
        request.env['gebeta.ticket'].sudo().search([('name', 'in', record['ticketIds']), ('table_id', '=', dst.id)]).write({'table_id': src.id})
        src.gebeta_status = 'available'
        return self._answer(config, user)
