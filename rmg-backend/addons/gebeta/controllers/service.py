"""Orders, kitchen tickets, bills, payments and guest calls (stage 2).

Every action answers with the branch's service state, `{tickets, bills, requests}`, in the shapes
the app's store uses, so the app simply replaces its copy. Staff get the whole branch; a guest
gets their own table's bill and calls and the tickets they placed.

Who may do what:
* guests: place an order (at a table they have joined, or takeaway), cancel their own order while the
  kitchen hasn't accepted it, call the waiter, and say they've paid by phone, within what the
  branch's manager allows and within the rate limits;
* kitchen and barista: accept, reject, start and finish tickets;
* waiters and managers: send orders, mark food served, move, merge and split tables;
* waiters: free a table after guests leave, then mark it clean;
* waiters: record payments for their assigned tables; cashiers verify, void, and reverse payments;
* managers: discounts and comps, with a reason.
"""

import re
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

from odoo import _, fields, http
from odoo.exceptions import AccessError, UserError
from odoo.http import request

from ..models.access import client_ip, same
from ..models.service import KITCHEN_MOVES, LIVE, MOVES
from .main import _branch, _is_staff, _staff, public_input, staff_branch

TAKES_PAYMENT = {'cashier'}
RECORDS_PAYMENT = {'waiter', 'cashier'}
SERVES = {'waiter', 'cashier', 'manager', 'kitchen', 'barista'}
KEY = re.compile(r'^[\w|:.\-"\s]{1,160}$')
REF = re.compile(r'^[A-Za-z0-9_-]{4,40}$')  # a telebirr or bank transaction number
MAX_LINES = 30  # different dishes in one order
MAX_PORTIONS = 100  # portions in one order, all dishes together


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
    if not isinstance(key, str):
        raise UserError(_('Unknown table.'))
    table = config.floor_ids.filtered('active').mapped('table_ids').filtered(lambda t: t.active and t.gebeta_key == key)[:1]
    if not table:
        raise UserError(_('Unknown table.'))
    if not staff and table.gebeta_status == 'out':
        raise UserError(_('This table is out of service.'))
    return table


def _guest_table(config, key, visit, allow_closing=False):
    """The table a guest is at. Their phone must hold the table's current visit."""
    table = _table(config, key, staff=False)
    valid = table.gebeta_visit_visible(visit) if allow_closing else table.gebeta_visit_ok(visit)
    if not valid and visit:
        # A waiter merge keeps the old phone token as an alias, so the guest can
        # continue without rescanning or entering the table code again.
        merged = request.env['gebeta.party'].sudo().search([('table_id', '=', table.id), ('token', '=', visit), ('state', '=', 'merged')], limit=1)
        target = request.env['gebeta.party'].sudo().search([('table_id', '=', table.id), ('token', '=', merged.merged_into), ('state', 'in', ('active', 'closing'))], limit=1) if merged and merged.merged_into else request.env['gebeta.party']
        valid = bool(target and (target.state == 'active' or allow_closing and table.gebeta_visit_visible(target.token)))
    if not valid:
        raise AccessError(_('Scan the QR code on your table again.'))
    return table


def _canonical_visit(table, visit):
    """A party token merged by a waiter continues as the surviving party token."""
    if not table or not visit:
        return visit
    Party = request.env['gebeta.party'].sudo()
    current = visit
    seen = set()
    for _ in range(10):
        if current in seen:
            break
        seen.add(current)
        merged = Party.search([('table_id', '=', table.id), ('token', '=', current), ('state', '=', 'merged')], limit=1)
        if not merged or not merged.merged_into:
            break
        current = merged.merged_into
    return current


def _guest_tickets(config, tickets):
    """Ticket numbers from [{id, token}], keeping only those the caller holds the token for."""
    wanted = [t for t in (tickets if isinstance(tickets, list) else [])[:20] if isinstance(t, dict) and t.get('id') and t.get('token')]
    if not wanted:
        return []
    found = request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('name', 'in', [str(t['id'])[:20] for t in wanted])])
    tokens = {t.name: t.guest_token for t in found}
    return [str(t['id']) for t in wanted if same(tokens.get(str(t['id'])), t['token'])]


def _hit(key, limit, seconds):
    request.env['gebeta.throttle'].sudo().gebeta_hit(key, limit, seconds)


def _queue_payment_check(payment):
    if payment.method != 'digital' or payment.status != 'initiated':
        return
    payment.write({'verification_status': 'queued', 'verification_message': 'Automatic receipt check queued.'})
    try:
        request.env.ref('gebeta.cron_payment_verify').sudo()._trigger()
    except Exception:
        # The regular one-minute queue run remains a fallback if a trigger is unavailable.
        pass


def _reference(ref, provider, config):
    """A digital payment needs the real transaction number, once. Reusing one is how the same
    transfer gets shown to two waiters."""
    ref = str(ref or '').strip()
    if not REF.match(ref):
        raise UserError(_('Enter the transaction number from the payment message.'))
    if provider not in {p['id'] for p in config.gebeta_get_settings()['providers']}:
        raise UserError(_('Choose how it was paid.'))
    used = request.env['gebeta.payment'].sudo().search_count([
        ('method', '=', 'digital'), ('provider', '=', provider),
        ('status', 'in', ('initiated', 'confirmed')), ('order_id.config_id', '=', config.id),
        '|', ('ref', '=', ref), ('receipt_transaction_id', '=', ref),
    ])
    if used:
        raise UserError(_('That transaction number has already been used.'))
    return ref


def _receipt_url(value, ref, provider, config):
    value = str(value or '').strip()
    if not value:
        return False
    if len(value) > 300:
        raise UserError(_('That receipt link is too long.'))
    provider_row = next((row for row in config.gebeta_get_settings()['providers'] if row.get('id') == provider), {})
    provider_name = str(provider_row.get('name') or '').lower()
    provider_key = str(provider or '').lower()
    try:
        parsed = urlsplit(value)
        if parsed.scheme != 'https' or parsed.username or parsed.password or parsed.fragment:
            raise ValueError()
        host = (parsed.hostname or '').lower()
        if (provider_key == 'telebirr' or 'telebirr' in provider_name) and host == 'transactioninfo.ethiotelecom.et':
            parts = [part for part in parsed.path.split('/') if part]
            linked_ref = parts[1] if len(parts) == 2 and parts[0].lower() == 'receipt' else ''
        elif (provider_key in ('cbe', 'cbe-bank', 'cbe_bank') or 'cbe bank' in provider_name) and host == 'mbreciept.cbe.com.et':
            parts = [part for part in parsed.path.split('/') if part]
            linked_ref = parts[0] if len(parts) == 1 else ''
        elif (provider_key in ('cbe', 'cbe-bank', 'cbe_bank') or 'cbe bank' in provider_name) and host == 'apps.cbe.com.et' and parsed.port == 100:
            linked_ref = parse_qs(parsed.query).get('id', [''])[0]
        else:
            raise ValueError()
        if linked_ref != ref or not REF.fullmatch(linked_ref):
            raise ValueError()
        return value
    except (ValueError, TypeError):
        raise UserError(_('Use a valid receipt link for the selected payment provider.'))


def _open_bill(table, visit_scoped=False, visit_token=None):
    domain = [('table_id', '=', table.id), ('state', '=', 'draft'), ('gebeta_ref', '!=', False)]
    if visit_scoped:
        domain.append(('gebeta_visit_token', '=', visit_token or table.gebeta_visit))
    return request.env['pos.order'].sudo().search(domain, limit=1)


def _bill(config, ref):
    order = request.env['pos.order'].sudo().search([('config_id', '=', config.id), ('gebeta_ref', '=', ref)], limit=1)
    if not order:
        raise UserError(_('Unknown bill.'))
    return order


def _new_bill(config, table, kind, visit_token=None):
    session = config.gebeta_session()
    ref = request.env['ir.sequence'].sudo().next_by_code('gebeta.bill')
    return request.env['pos.order'].sudo().create({
        'session_id': session.id,
        'company_id': config.company_id.id,
        'name': ref,
        'gebeta_ref': ref,
        'gebeta_type': kind,
        'table_id': table.id if table else False,
        'gebeta_visit_token': (visit_token or table.gebeta_visit) if table else False,
        'gebeta_waiter_id': table.gebeta_waiter_id.id if table and table.gebeta_waiter_id else False,
        'pricelist_id': config.pricelist_id.id or False,
        'amount_tax': 0.0, 'amount_total': 0.0, 'amount_paid': 0.0, 'amount_return': 0.0,
    })


class Shortage(Exception):
    """Something in the order ran out; carries the ingredient ids so the app can say what."""

    def __init__(self, missing):
        super().__init__(missing)
        self.missing = missing


def _check_size(lines):
    """An order is checked under the branch's lock, so a huge one would hold up everyone else."""
    def names(value):
        return isinstance(value or [], list) and all(isinstance(x, str) for x in value or [])

    def well_formed(line):
        return (isinstance(line, dict) and isinstance(line.get('itemId'), str) and isinstance(line.get('optionId') or '', str)
                and names(line.get('upgradeIds')) and names(line.get('removed')))

    if not isinstance(lines, list) or not all(well_formed(line) for line in lines):
        raise UserError(_('Check the order and try again.'))
    if len(lines) > MAX_LINES:
        raise UserError(_('An order can have at most %s different dishes. Send the rest as another order.', MAX_LINES))
    try:
        portions = sum(int(line.get('qty') or 0) for line in lines)
    except (TypeError, ValueError):
        raise UserError(_('Check the order and try again.')) from None
    if portions > MAX_PORTIONS:
        raise UserError(_('An order can have at most %s portions. Send the rest as another order.', MAX_PORTIONS))


def _place(config, kind, table, lines, note=None, customer=None, restaurant=None, guest=False, key=None, staff=None, account=None, visit_token=None):
    """Checks and prices the lines on the server, checks the stock, then adds a kitchen ticket and
    its dishes to the bill and takes the ingredients out of stock. A repeat of `key` answers with the
    order already made, so a guest re-tapping after a timeout doesn't order twice."""
    if not lines:
        raise UserError(_('The order is empty.'))
    _check_size(lines)
    config.gebeta_lock_branch()
    key = _text(key, 80)
    if key:
        again = request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('request_key', '=', key)], limit=1)
        if again:
            # A request key is supplied by the caller, so it is only idempotent inside the
            # same table visit or for the same verified takeaway account.
            if table:
                same_context = again.table_id == table and bool((visit_token or table.gebeta_visit) and again.visit_token == (visit_token or table.gebeta_visit))
            elif account:
                same_context = bool(again.account_id and again.account_id == account)
            else:
                same_context = False
            if same_context:
                return again
            raise AccessError(_('That order key is already in use.'))
    Product = request.env['product.product']
    priced = [(line, *Product.gebeta_price_line(line, config)) for line in lines]
    needs = config.gebeta_order_needs(lines)
    missing = config.gebeta_shortages(needs)
    if missing:
        raise Shortage(missing)
    if table and not (table.gebeta_shared and visit_token):
        table.gebeta_open_visit()
    effective_visit = visit_token or (table.gebeta_visit if table else False)
    order = (_open_bill(table, visit_scoped=True, visit_token=effective_visit) if table else None) or _new_bill(config, table, kind, effective_visit)
    ticket = request.env['gebeta.ticket'].sudo().create({
        'name': request.env['ir.sequence'].sudo().next_by_code('gebeta.ticket'),
        'config_id': config.id,
        'order_id': order.id,
        'table_id': table.id if table else False,
        'visit_token': effective_visit if table else False,
        'type': kind,
        'items': [{
            'itemId': product.gebeta_key,
            'name': names,
            'qty': qty,
            # These prices come from the same validated menu options and extras used on the bill.
            'unitPrice': round(price, 2),
            **({'option': _label(option.get('name'))} if option else {}),
            **({'extras': [{'name': _label(extra.get('name')), 'price': float(extra.get('price') or 0)} for extra in extras]} if extras else {}),
            **({'note': _text(line['note'])} if line.get('note') else {}),
        } for line, product, price, names, option, extras, qty in priced],
        'note': _text(note),
        'customer': {'name': _text(customer.get('name'), 80), 'phone': _text(customer.get('phone'), 30), 'address': _text(customer.get('address'), 200)} if isinstance(customer, dict) else ({'name': _text(customer, 80)} if customer else None),
        'used': needs,
        'used_stock': needs,
        'guest_token': config.gebeta_new_token() if guest else False,
        'request_key': key or False,
        'taken_by': staff.id if staff else False,
        'customer_id': request.env['gebeta.customer'].gebeta_for(_text(customer.get('name'), 80), customer.get('phone')).id if isinstance(customer, dict) else False,
        'account_id': account.id if account else False,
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
    if table:
        if table.gebeta_status == 'cleaning':
            table.gebeta_status = 'available'  # new guests ordering means the table was clean after all
    return ticket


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
        request.env['gebeta.request'].sudo().search([('table_id', '=', order.table_id.id), ('visit_token', '=', order.gebeta_visit_token), ('done', '=', False)]).write({'done': True})


def _close_if_done(order):
    """Close a fully paid bill after all food is served; waiters clear the table separately."""
    if not order or order.state != 'draft':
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
    src.gebeta_status = 'available'
    # The phones at the table come with the guests; the old table starts clean
    if not dst.gebeta_visit:
        dst.write({
            'gebeta_visit': src.gebeta_visit,
            'gebeta_visit_at': src.gebeta_visit_at,
            'gebeta_visit_state': 'active',
            'gebeta_freed_at': False,
        })
    src.gebeta_end_visit()


def answer(config, user=None, **guest):
    """The branch's service state. Every action replies with this."""
    tax = config.gebeta_tax_settings()
    if user:
        roles = _roles(user)
        cashier_review = 'cashier' in roles and not roles.intersection({'manager', 'owner'})
        return {'service': {**config.gebeta_service(staff=True, show_verification=cashier_review), 'tax': tax}}
    return {'service': {**config.gebeta_service(staff=False, **guest), 'tax': tax}}


class GebetaService(http.Controller):
    def _answer(self, config, user=None, **guest):
        return answer(config, user, **guest)

    def _staff_branch(self, roles=None):
        return staff_branch(roles)

    def _cashier_branch(self):
        user, config = self._staff_branch(TAKES_PAYMENT)
        if _roles(user) & {'manager', 'owner'}:
            raise AccessError(_('Payment actions are available to cashiers only.'))
        return user, config

    @http.route('/gebeta/table/party/merge', type='json', auth='user', methods=['POST'], csrf=False)
    def merge_parties(self, table, source, target):
        """A waiter combines two still-unpaid parties after guests confirm they are together."""
        user, config = self._staff_branch({'waiter'})
        if _roles(user) & {'manager', 'owner'}:
            raise AccessError(_('Only a waiter can merge guest parties.'))
        config.gebeta_lock_branch()
        t = _table(config, table)
        request.env.cr.execute('SELECT id FROM restaurant_table WHERE id = %s FOR UPDATE', [t.id])
        t.invalidate_recordset()
        if not t.gebeta_shared or source == target:
            raise UserError(_('Choose two different parties at a shared table.'))
        Party = request.env['gebeta.party'].sudo()
        parties = Party.search([('table_id', '=', t.id), ('label', 'in', [source, target]), ('state', '=', 'active')])
        src = parties.filtered(lambda party: party.label == source)[:1]
        dst = parties.filtered(lambda party: party.label == target)[:1]
        if not src or not dst:
            raise UserError(_('One of these parties is no longer active. Refresh and try again.'))
        Order = request.env['pos.order'].sudo()
        source_orders = Order.search([('table_id', '=', t.id), ('gebeta_visit_token', '=', src.token), ('gebeta_ref', '!=', False)])
        target_orders = Order.search([('table_id', '=', t.id), ('gebeta_visit_token', '=', dst.token), ('gebeta_ref', '!=', False)])
        if any(order.state != 'draft' or order.gebeta_payment_ids.filtered(lambda payment: payment.status not in ('void', 'reversed')) for order in source_orders | target_orders):
            raise UserError(_('Only unpaid, open parties can be merged. Finish or review their bills first.'))
        if len(source_orders) > 1 or len(target_orders) > 1:
            raise UserError(_('These parties have more than one open bill. Ask a manager to review them before merging.'))
        source_order = source_orders[:1]
        target_order = target_orders[:1]
        if source_order and target_order:
            source_order.lines.write({'order_id': target_order.id})
            source_order.write({'state': 'cancel'})
            target_order.gebeta_refresh_totals()
        elif source_order:
            source_order.write({'gebeta_visit_token': dst.token})
        request.env['gebeta.ticket'].sudo().search([('table_id', '=', t.id), ('visit_token', '=', src.token)]).write({'visit_token': dst.token, **({'order_id': target_order.id} if source_order and target_order else {})})
        request.env['gebeta.request'].sudo().search([('table_id', '=', t.id), ('visit_token', '=', src.token), ('done', '=', False)]).write({'visit_token': dst.token})
        src.write({'state': 'merged', 'merged_into': dst.token})
        return self._answer(config, user)

    # --- Reading --------------------------------------------------------------------------------
    @http.route('/gebeta/service', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def service(self, branch=None, table=None, visit=None, tickets=None):
        user = request.env.user
        if _is_staff(user):
            return self._answer(user.gebeta_branch_id.sudo(), user)
        config = _branch(branch or '')
        t = _guest_table(config, table, visit, allow_closing=True) if table else None
        visit = _canonical_visit(t, visit)
        return self._answer(config, table=t, visit=visit, tickets=_guest_tickets(config, tickets))

    # --- Ordering -------------------------------------------------------------------------------
    @http.route('/gebeta/order/send', type='json', auth='user', methods=['POST'], csrf=False)
    def send(self, table, lines, key=None, party=None):
        """A waiter (or manager) sends a table's unsent dishes to the kitchen."""
        user, config = self._staff_branch({'waiter', 'manager'})
        t = _table(config, table)
        visit_token = None
        if t.gebeta_shared:
            if not party:
                raise UserError(_('Choose which guest party this order belongs to.'))
            party_record = request.env['gebeta.party'].sudo().search([('table_id', '=', t.id), ('label', '=', str(party)), ('state', '=', 'active')], limit=1)
            if not party_record:
                raise UserError(_('That guest party is no longer active. Refresh and choose an active party.'))
            visit_token = party_record.token
        try:
            ticket = _place(config, 'dinein', t, lines, key=key, staff=user, visit_token=visit_token)
        except Shortage as e:
            return {**self._answer(config, user), 'missing': e.missing}
        return {**self._answer(config, user), 'ticket': ticket.name}

    @http.route('/gebeta/order/place', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def place(self, branch, type='dinein', table=None, visit=None, lines=None, note=None, customer=None, restaurant=None, key=None, account_token=None):
        """A guest orders at the table they joined, or takeaway."""
        config = _branch(branch)
        settings = config.gebeta_get_settings()
        if not settings['open']:
            raise UserError(_('This restaurant isn’t taking orders right now.'))
        # Dine-in (from a table's QR code) or takeaway
        if type not in ('dinein', 'takeaway'):
            raise UserError(_('Orders are dine-in or takeaway.'))
        kind = type
        # A guest's order is unpaid and takes real stock, so there are limits on how fast they arrive.
        # Everyone in a restaurant may share one address, so the dine-in limit is generous.
        ip = client_ip()
        _hit(f'order:{ip}', 60, 600)
        if kind == 'takeaway':
            if not settings['takeaway']:
                raise UserError(_('This restaurant isn’t taking takeaway orders.'))
            _hit(f'takeaway:{ip}', 10, 600)
            account = request.env['gebeta.customer.session'].gebeta_account_for_token(account_token)
            if not account:
                raise AccessError(_('Sign in to place a takeaway order.'))
            if not _text(account.phone, 30):
                raise UserError(_('Add a phone number to your account before ordering takeaway.'))
            # Never accept a claimed name or phone from the browser for a takeaway ticket.
            customer = {'name': account.name, 'phone': account.phone}
        t = _guest_table(config, table, visit) if kind == 'dinein' else None
        visit = _canonical_visit(t, visit)
        if kind == 'dinein' and not t:
            raise UserError(_('Dine-in orders need a table.'))
        limits_off = request.env['ir.config_parameter'].sudo().get_param('gebeta.throttle_off')
        if t and not limits_off and request.env['gebeta.ticket'].sudo().search_count([('table_id', '=', t.id), ('status', '=', 'pending'), ('guest_token', '!=', False)]) >= settings['maxWaiting']:
            raise UserError(_('Your table has several orders waiting for the kitchen. Please wait a moment.'))
        try:
            if kind != 'takeaway':
                account = request.env['gebeta.customer.session'].gebeta_account_for_token(account_token) if account_token else None
            ticket = _place(config, kind, t, lines, note, customer, restaurant, guest=True, key=key, account=account or None, visit_token=visit)
        except Shortage as e:
            return {**self._answer(config, table=t, visit=visit), 'missing': e.missing}
        return {**self._answer(config, table=t, visit=visit, tickets=[ticket.name]), 'ticket': ticket.name, 'token': ticket.sudo().guest_token}

    @http.route('/gebeta/ticket/cancel', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def cancel(self, branch, ticket, token):
        """The guest who placed an order cancels it, until the kitchen accepts and within the window."""
        config = _branch(branch)
        t = request.env['gebeta.ticket'].sudo().search([('config_id', '=', config.id), ('name', '=', ticket)], limit=1)
        minutes = config.gebeta_get_settings()['cancelMinutes']
        if not t or not same(t.guest_token, token):
            raise AccessError(_('This order can’t be cancelled from here.'))
        if t.table_id and not t.table_id.gebeta_visit_ok(t.visit_token):
            raise AccessError(_('This table visit is closed. Ask your waiter for help.'))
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
        if t.status == status:  # a device that was offline sending its tap again
            return self._answer(config, user)
        roles = _roles(user)
        if t.status == 'rejected' and status == t.rejected_from_status:
            if not roles & {'kitchen', 'barista'}:
                raise AccessError(_('Only kitchen staff can restore a rejected ticket.'))
            if not t.rejected_bill_lines:
                raise UserError(_('This older rejected ticket cannot be restored. Ask a manager to resend the dishes.'))
            order = t.order_id
            if not order or order.state not in ('draft', 'cancel'):
                raise UserError(_('This bill can no longer be reopened. Ask a manager to resend the dishes.'))
            if order.gebeta_payment_ids.filtered(lambda p: p.status not in ('void', 'reversed')):
                raise UserError(_('This bill has a payment recorded. Ask a manager to restore the dishes.'))
            needs = t.rejected_stock or {}
            if config.gebeta_shortages(needs):
                raise UserError(_('There is not enough stock to restore this order. Ask a manager for help.'))
            if order.state == 'cancel':
                order.write({'state': 'draft'})
            values = []
            for line in t.rejected_bill_lines:
                vals = dict(line)
                vals.pop('id', None)
                vals['order_id'] = order.id
                vals['gebeta_ticket_id'] = t.id
                values.append(vals)
            order.lines.create(values)
            if needs:
                config.gebeta_move_stock(needs, f'{t.name} restored')
            t.write({'status': status, 'used_stock': needs, 'rejected_from_status': False, 'rejected_bill_lines': False, 'rejected_stock': False})
            order.gebeta_refresh_totals()
            request.env['gebeta.audit'].gebeta_log(user, 'ticket.reinstated', t.name)
            return self._answer(config, user)
        if status not in MOVES.get(t.status, set()):
            raise UserError(_('This ticket is already %s.', t.status))
        if status in KITCHEN_MOVES and not roles & {'kitchen', 'barista', 'manager'}:
            raise AccessError(_('Only the kitchen can do this.'))
        if status == 'cancelled' and 'manager' not in roles:
            raise AccessError(_('Only a manager can cancel an order.'))
        if status == 'rejected':
            order = t.order_id
            lines = order.lines.filtered(lambda line: line.gebeta_ticket_id == t) if order else request.env['pos.order.line']
            t.write({
                'rejected_from_status': t.status,
                'rejected_bill_lines': [line.copy_data()[0] for line in lines],
                'rejected_stock': t.used_stock or {},
                'status': status,
            })
        else:
            t.status = status
        if status == 'accepted':
            t.accepted_by = user
        if status in ('rejected', 'cancelled'):
            _drop_ticket_lines(t)
        _close_if_done(t.order_id)
        return self._answer(config, user)

    # --- Paying ---------------------------------------------------------------------------------
    @http.route('/gebeta/payment/add', type='json', auth='user', methods=['POST'], csrf=False)
    def add_payment(self, bill, payment):
        user, config = self._staff_branch(RECORDS_PAYMENT)
        roles = _roles(user)
        if roles & {'manager', 'owner'}:
            raise AccessError(_('Payment actions are available to waiters and cashiers only.'))
        is_cashier = 'cashier' in roles
        config.gebeta_lock_branch()
        order = _bill(config, bill)
        if not is_cashier and (not order.table_id or order.table_id.gebeta_waiter_id.gebeta_staff_id != user.gebeta_staff_id):
            raise AccessError(_('Waiters can only record payments for their assigned tables.'))
        if order.state != 'draft':
            raise UserError(_('This bill is already closed.'))
        key = str(payment.get('key') or '')[:160]
        amount = int(payment.get('amount') or 0)
        method = payment.get('method')
        settings = config.gebeta_get_settings()
        if not key or amount <= 0 or method not in ('cash', 'digital'):
            raise UserError(_('Check the payment amount and method.'))
        if not settings[method]:
            raise UserError(_('This branch doesn’t take this kind of payment.'))
        existing = order.gebeta_payment_ids.filtered(lambda p: p.key == key)
        if existing.status in ('void', 'reversed'):
            # Never swallow this: a cashier who sees nothing happen thinks the money was recorded
            raise UserError(_('That payment was cancelled. Record the new one again.'))
        if not existing:  # the same key again is a retry, not a second payment
            room = order.gebeta_due_cents() - order.gebeta_paid_cents(('confirmed', 'initiated'))
            if amount > room:
                raise UserError(_('That is more than is left to pay.'))
            digital = method == 'digital'
            p = request.env['gebeta.payment'].sudo().create({
                'order_id': order.id, 'key': key, 'payer': _text(payment.get('payer'), 40), 'amount': amount,
                'method': method, 'status': 'initiated',
                'ref': _reference(payment.get('ref'), payment.get('provider'), config) if digital else None,
                'receipt_url': _receipt_url(payment.get('receiptUrl'), str(payment.get('ref') or '').strip(), payment.get('provider'), config) if digital else False,
                'provider': payment.get('provider') if digital else False,
                'verification_status': 'queued' if digital else 'manual',
            })
            if digital:
                _queue_payment_check(p)
            if method == 'cash' and is_cashier:  # a waiter records cash; the cashier confirms it at the till
                p.gebeta_confirm()
            _settle_calls(order)
            _close_if_done(order)
        return self._answer(config, user)

    @http.route('/gebeta/payment/confirm', type='json', auth='user', methods=['POST'], csrf=False)
    def confirm_payment(self, bill, key):
        user, config = self._cashier_branch()
        order = _bill(config, bill)
        order.gebeta_payment_ids.filtered(lambda p: p.key == key and p.status == 'initiated').gebeta_confirm()
        _settle_calls(order)
        _close_if_done(order)
        return self._answer(config, user)

    @http.route('/gebeta/payment/recheck', type='json', auth='user', methods=['POST'], csrf=False)
    def recheck_payment(self, bill, key):
        user, config = self._cashier_branch()
        order = _bill(config, bill)
        payment = order.gebeta_payment_ids.filtered(lambda p: p.key == key)[:1]
        if not payment or payment.method != 'digital' or payment.status != 'initiated':
            raise UserError(_('Only a waiting digital payment can be checked again.'))
        _queue_payment_check(payment)
        return self._answer(config, user)

    @http.route('/gebeta/payment/void', type='json', auth='user', methods=['POST'], csrf=False)
    def void_payment(self, bill, key, reason=None):
        """A phone payment that never arrived is voided, so the money can be taken another way."""
        user, config = self._cashier_branch()
        order = _bill(config, bill)
        p = order.gebeta_payment_ids.filtered(lambda p: p.key == key)
        if p.status != 'initiated':
            raise UserError(_('Only a payment that hasn’t been confirmed can be voided.'))
        p.write({'status': 'void', 'reason': _text(reason, 120)})
        return self._answer(config, user)

    @http.route('/gebeta/payment/unvoid', type='json', auth='user', methods=['POST'], csrf=False)
    def unvoid_payment(self, bill, key):
        """A phone payment marked "didn't arrive" by mistake goes back to waiting to be checked."""
        user, config = self._cashier_branch()
        config.gebeta_lock_branch()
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
        it may undo it within the cashier's undo window."""
        user, config = self._cashier_branch()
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
        recent = (p.confirmed_at or p.create_date) >= fields.Datetime.now() - timedelta(minutes=config.gebeta_get_settings()['undoMinutes'])
        if 'manager' not in _roles(user) and not (own and recent):
            raise AccessError(_('Only the cashier who handled this payment can undo it within the undo window.'))
        p.gebeta_reverse(reason)
        return self._answer(config, user)

    @http.route('/gebeta/guest/pay', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def guest_pay(self, branch, table, visit, amount, ref=None, provider=None, receiptUrl=None):
        """A guest says they paid from their phone. A cashier checks and confirms it."""
        config = _branch(branch)
        settings = config.gebeta_get_settings()
        if not (settings['guestPay'] and settings['digital']):
            raise UserError(_('This restaurant takes payment at the table. Ask your waiter.'))
        config.gebeta_lock_branch()
        t = _guest_table(config, table, visit)
        visit = _canonical_visit(t, visit)
        _hit(f'pay:{t.id}', 10, 600)
        order = _open_bill(t, visit_scoped=True, visit_token=visit)
        if not order:
            raise UserError(_('This table has no open bill.'))
        room = order.gebeta_due_cents() - order.gebeta_paid_cents(('confirmed', 'initiated'))
        amount = min(int(amount or 0), room)
        if amount <= 0:
            raise UserError(_('Nothing is left to pay.'))
        ref = _reference(ref, provider, config)
        receipt_url = _receipt_url(receiptUrl, ref, provider, config)
        payment = request.env['gebeta.payment'].sudo().create({'order_id': order.id, 'key': f'{order.gebeta_ref}:guest:{ref}', 'payer': 'guest', 'amount': amount, 'method': 'digital', 'provider': provider, 'status': 'initiated', 'ref': ref, 'receipt_url': receipt_url, 'verification_status': 'queued'})
        _queue_payment_check(payment)
        request.env['gebeta.request'].sudo().create({'config_id': config.id, 'table_id': t.id, 'visit_token': visit, 'kind': 'paid', 'amount': amount})
        return {**self._answer(config, table=t, visit=visit), 'ref': ref}

    @http.route('/gebeta/guest/invoice-request', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def guest_invoice_request(self, branch, table, visit, buyer):
        """Save recipient details only after the guest explicitly asks for a tax invoice."""
        config = _branch(branch)
        config.gebeta_lock_branch()
        if not config.gebeta_vat_registered:
            raise UserError(_('This restaurant is not set up to issue a VAT tax invoice.'))
        t = _guest_table(config, table, visit)
        visit = _canonical_visit(t, visit)
        _hit(f'invoice:{t.id}', 6, 600)
        order = _open_bill(t, visit_scoped=True, visit_token=visit)
        if not order:
            raise UserError(_('Request a tax invoice before the bill is paid. Please ask the waiter if it is already paid.'))
        if not isinstance(buyer, dict):
            raise UserError(_('Enter the invoice recipient details.'))
        name = _text(buyer.get('name'), 120)
        address = _text(buyer.get('address'), 200)
        tin = str(buyer.get('tin') or '').strip()
        vat_registration = _text(buyer.get('vatRegistrationNumber'), 80)
        if not name or not address or not re.fullmatch(r'\d{10}', tin):
            raise UserError(_('Enter the recipient name, address and 10-digit TIN.'))
        order.write({'gebeta_invoice_buyer': {
            'type': 'tax_invoice', 'name': name, 'address': address, 'tin': tin,
            'vatRegistrationNumber': vat_registration or '',
        }})
        return self._answer(config, table=t, visit=visit)

    @http.route('/gebeta/guest/pay/cancel', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def guest_pay_cancel(self, branch, table, visit, ref):
        """The guest tapped "I've paid" by mistake: they take it back before the cashier checks it."""
        config = _branch(branch)
        t = _guest_table(config, table, visit)
        visit = _canonical_visit(t, visit)
        order = _open_bill(t, visit_scoped=True, visit_token=visit)
        p = order.gebeta_payment_ids.filtered(lambda p: p.ref == ref and p.payer == 'guest') if order and ref else None
        if not p or p.status != 'initiated':
            raise UserError(_('This payment has already been checked by the staff. Ask your waiter.'))
        p.write({'status': 'void', 'reason': 'Taken back by the guest'})
        # The "paid by phone" notice for the waiter goes too
        request.env['gebeta.request'].sudo().search([('table_id', '=', t.id), ('visit_token', '=', visit), ('kind', '=', 'paid'), ('amount', '=', p.amount), ('done', '=', False)], limit=1).write({'done': True})
        return self._answer(config, table=t, visit=visit)

    @http.route('/gebeta/guest/call', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def guest_call(self, branch, table, visit=None, secret=None, returning=False):
        config = _branch(branch)
        if not returning and not config.gebeta_get_settings()['guestCall']:
            raise UserError(_('Please ask a member of staff.'))
        t = _table(config, table, staff=False)
        visit = _canonical_visit(t, visit)
        valid_visit = t.gebeta_visit_visible(visit)
        qr_only = not visit and same(t.gebeta_secret, secret)
        if not (valid_visit or qr_only):
            raise AccessError(_('Scan the QR code on your table again.'))
        if returning and (not valid_visit or t.gebeta_visit_state != 'closing'):
            raise AccessError(_('This table visit is no longer waiting to be restored.'))
        _hit(f'call:{client_ip()}', 60, 600)
        Request = request.env['gebeta.request'].sudo()
        pending = Request.search([
            ('config_id', '=', config.id), ('table_id', '=', t.id), ('visit_token', '=', visit or False), ('kind', '=', 'call'), ('done', '=', False),
        ], order='create_date desc, id desc', limit=1)
        if pending and pending.create_date >= fields.Datetime.now() - timedelta(minutes=1):
            return self._answer(config, table=t, visit=visit)
        if pending:
            # A repeat call replaces the stale unanswered notice so staff see one current request.
            pending.write({'done': True})
        Request.create({'config_id': config.id, 'table_id': t.id, 'visit_token': visit or False, 'kind': 'call'})
        return self._answer(config, table=t, visit=visit)

    @http.route('/gebeta/guest/call/cancel', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def guest_call_cancel(self, branch, table, visit=None, secret=None):
        """A guest takes back their waiter call before it has been answered."""
        config = _branch(branch)
        _hit(f'call:{client_ip()}', 60, 600)
        t = _table(config, table, staff=False)
        visit = _canonical_visit(t, visit)
        valid_visit = t.gebeta_visit_visible(visit)
        qr_only = not visit and same(t.gebeta_secret, secret)
        if not (valid_visit or qr_only):
            raise AccessError(_('Scan the QR code on your table again.'))
        request.env['gebeta.request'].sudo().search([
            ('config_id', '=', config.id), ('table_id', '=', t.id), ('visit_token', '=', visit or False), ('kind', '=', 'call'), ('done', '=', False),
        ]).write({'done': True})
        return self._answer(config, table=t, visit=visit)

    @http.route('/gebeta/request/resolve', type='json', auth='user', methods=['POST'], csrf=False)
    def resolve(self, id):
        user, config = self._staff_branch(SERVES)
        rid = int(str(id).removeprefix('R-')) if str(id).removeprefix('R-').isdigit() else 0
        item = request.env['gebeta.request'].sudo().search([('id', '=', rid), ('config_id', '=', config.id)], limit=1)
        if item.kind == 'paid' and (not (_roles(user) & {'cashier'}) or (_roles(user) & {'manager', 'owner'})):
            raise AccessError(_('Only a cashier can verify a payment.'))
        item.write({'done': True})
        return self._answer(config, user)

    # --- Giving something away ------------------------------------------------------------------
    def _manager_bill(self, bill):
        user, config = self._staff_branch({'manager'})
        config.gebeta_lock_branch()
        order = _bill(config, bill)
        if order.state != 'draft':
            raise UserError(_('This bill is already closed.'))
        return user, config, order

    def _check_not_overpaid(self, order):
        if order.gebeta_paid_cents(('confirmed', 'initiated')) > order.gebeta_due_cents():
            raise UserError(_('More than that has already been paid on this bill.'))

    @http.route('/gebeta/bill/discount', type='json', auth='user', methods=['POST'], csrf=False)
    def discount(self, bill, kind=None, value=0, reason=''):
        """A manager's discount on a whole bill, in percent or birr. No `kind` takes it off again."""
        user, config, order = self._manager_bill(bill)
        reason = _text(reason, 120)
        if not reason:
            raise UserError(_('Say why.'))
        Adjustment = request.env['gebeta.adjustment'].sudo()
        if not kind:
            order.gebeta_discount = False
            order.gebeta_refresh_totals()
            Adjustment.create({'order_id': order.id, 'config_id': config.id, 'kind': 'undone', 'amount': 0, 'reason': reason})
        else:
            value = float(value or 0)
            if kind not in ('percent', 'amount') or value <= 0 or (kind == 'percent' and value > 100):
                raise UserError(_('Check the discount.'))
            before = order.gebeta_due_cents()
            order.gebeta_discount = {'kind': kind, 'value': value, 'reason': reason}
            order.gebeta_refresh_totals()
            self._check_not_overpaid(order)
            Adjustment.create({'order_id': order.id, 'config_id': config.id, 'kind': 'discount', 'amount': (before - order.gebeta_due_cents()) / 100, 'reason': reason})
        _settle_calls(order)
        _close_if_done(order)
        return self._answer(config, user)

    @http.route('/gebeta/bill/comp', type='json', auth='user', methods=['POST'], csrf=False)
    def comp(self, bill, item, reason='', undo=False):
        """The house pays for one portion, or that is undone."""
        user, config, order = self._manager_bill(bill)
        line = order.lines.filtered(lambda l: l.gebeta_key == item)[:1]
        if not line or line.gebeta_key in ('discount', 'service-charge'):
            raise UserError(_('That isn’t a dish on this bill.'))
        reason = _text(reason, 120)
        if not reason:
            raise UserError(_('Say why.'))
        if undo:
            if not line.gebeta_comp_reason:
                raise UserError(_('This dish wasn’t comped.'))
            line.gebeta_uncomp()
            kind, amount = 'undone', 0
        else:
            if line.gebeta_comp_reason:
                raise UserError(_('This dish is already comped.'))
            amount = line.price_subtotal_incl
            line.gebeta_comp(reason)
            kind = 'comp'
        order.gebeta_refresh_totals()
        self._check_not_overpaid(order)
        request.env['gebeta.adjustment'].sudo().create({'order_id': order.id, 'config_id': config.id, 'kind': kind, 'amount': amount, 'reason': reason})
        _settle_calls(order)
        _close_if_done(order)
        return self._answer(config, user)

    # --- Tables ---------------------------------------------------------------------------------
    @http.route('/gebeta/table/clear', type='json', auth='user', methods=['POST'], csrf=False)
    def clear(self, table):
        """The guests have gone: a fully paid bill is closed and the table waits to be cleaned."""
        user, config = self._staff_branch({'waiter'})
        if _roles(user) & {'manager', 'owner'}:
            raise AccessError(_('Only a waiter can free a table.'))
        config.gebeta_lock_branch()
        t = _table(config, table)
        orders = request.env['pos.order'].sudo().search([('table_id', '=', t.id), ('state', '=', 'draft'), ('gebeta_ref', '!=', False)])
        live_tickets = request.env['gebeta.ticket'].sudo().search_count([
            ('table_id', '=', t.id), ('status', 'in', LIVE),
        ])
        if live_tickets:
            raise UserError(_('Wait until all food has been served before freeing this table.'))
        for order in orders:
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
        # Clearing the whole visit dismisses every outstanding staff alert for it
        # (guest joined, waiter call, payment, or table move), not just waiter calls.
        request.env['gebeta.request'].sudo().search([
            ('config_id', '=', config.id), ('table_id', '=', t.id), ('done', '=', False),
        ]).write({'done': True})
        request.env['gebeta.party'].sudo().search([('table_id', '=', t.id), ('state', '=', 'active')]).write({'state': 'closing', 'closed_at': fields.Datetime.now()})
        t.gebeta_shared = False
        t.gebeta_close_visit()  # old guest can view their order and call for 30 minutes
        return self._answer(config, user)

    @http.route('/gebeta/table/party/clear', type='json', auth='user', methods=['POST'], csrf=False)
    def clear_party(self, table, party):
        """Close one guest seat after its food is served and its own bill is settled."""
        user, config = self._staff_branch({'waiter'})
        if _roles(user) & {'manager', 'owner'}:
            raise AccessError(_('Only a waiter can free a guest seat.'))
        config.gebeta_lock_branch()
        t = _table(config, table)
        request.env.cr.execute('SELECT id FROM restaurant_table WHERE id = %s FOR UPDATE', [t.id])
        t.invalidate_recordset()
        seat = request.env['gebeta.party'].sudo().search([
            ('table_id', '=', t.id), ('label', '=', str(party)), ('state', '=', 'active'),
        ], limit=1)
        if not seat:
            raise UserError(_('That seat is no longer active. Refresh the table.'))

        live_tickets = request.env['gebeta.ticket'].sudo().search_count([
            ('table_id', '=', t.id), ('visit_token', '=', seat.token), ('status', 'in', LIVE),
        ])
        if live_tickets:
            raise UserError(_('Wait until this seat’s food has been served before freeing it.'))

        orders = request.env['pos.order'].sudo().search([
            ('table_id', '=', t.id), ('gebeta_visit_token', '=', seat.token), ('gebeta_ref', '!=', False),
        ])
        for order in orders:
            if order.state != 'draft':
                continue
            if order.gebeta_paid_cents() < order.gebeta_due_cents():
                raise UserError(_('Settle this seat’s bill before freeing it.'))
            if order.gebeta_payment_ids.filtered(lambda payment: payment.status == 'initiated'):
                raise UserError(_('Confirm or void this seat’s pending phone payment first.'))
            order.gebeta_refresh_totals()
            order.action_pos_order_paid()
            request.env['gebeta.fiscal.document'].gebeta_issue(order)
            _settle_calls(order)

        seat.write({'state': 'closed', 'closed_at': fields.Datetime.now()})
        request.env['gebeta.request'].sudo().search([
            ('table_id', '=', t.id), ('visit_token', '=', seat.token), ('done', '=', False),
        ]).write({'done': True})
        remaining_seats = request.env['gebeta.party'].sudo().search_count([
            ('table_id', '=', t.id), ('state', '=', 'active'),
        ])
        if not remaining_seats:
            if t.gebeta_status == 'available':
                t.gebeta_status = 'cleaning'
            t.write({'gebeta_shared': False})
            t.gebeta_close_visit()
        return self._answer(config, user)

    @http.route('/gebeta/table/restore', type='json', auth='user', methods=['POST'], csrf=False)
    def restore(self, table):
        """Restore a freed table for its previous party, before a new guest claims it."""
        user, config = self._staff_branch({'waiter'})
        if _roles(user) & {'manager', 'owner'}:
            raise AccessError(_('Only a waiter can restore a table visit.'))
        config.gebeta_lock_branch()
        t = _table(config, table)
        if t.gebeta_visit_state != 'closing' or not t.gebeta_visit_visible(t.gebeta_visit):
            raise UserError(_('This table can no longer be restored for the previous visit.'))
        t.write({'gebeta_visit_state': 'active', 'gebeta_freed_at': False, 'gebeta_visit_at': fields.Datetime.now(), 'gebeta_status': 'available'})
        return self._answer(config, user)

    @http.route('/gebeta/table/move', type='json', auth='user', methods=['POST'], csrf=False)
    def move(self, source, target):
        """The guests change table: their bill, food and calls go with them to a free table."""
        user, config = self._staff_branch({'waiter', 'manager'})
        config.gebeta_lock_branch()
        src, dst = _table(config, source), _table(config, target)
        Request = request.env['gebeta.request'].sudo()
        destination_waiter = dst.gebeta_waiter_id
        if (
            src == dst
            or dst.gebeta_status != 'available'
            or dst.gebeta_visit
            or _open_bill(dst)
            or request.env['gebeta.ticket'].sudo().search_count([('table_id', '=', dst.id), ('status', 'in', LIVE)])
            or Request.search_count([('table_id', '=', dst.id), ('done', '=', False)])
        ):
            raise UserError(_('That table just got guests. Pick another free table.'))
        order = _open_bill(src)
        if order:
            order.table_id = dst
        _retarget(config, src, dst)
        if destination_waiter and destination_waiter != user and destination_waiter.active and 'waiter' in destination_waiter.gebeta_roles():
            Request.create({
                'config_id': config.id,
                'table_id': dst.id,
                'source_table_id': src.id,
                'kind': 'move',
            })
        return self._answer(config, user)

    @http.route('/gebeta/table/merge', type='json', auth='user', methods=['POST'], csrf=False)
    def merge(self, source, target):
        """Two parties become one bill; what came from `source` is remembered so it can be split again."""
        user, config = self._staff_branch({'waiter', 'manager'})
        config.gebeta_lock_branch()
        src, dst = _table(config, source), _table(config, target)
        if src == dst:
            raise UserError(_('Pick two different tables.'))
        a, b = _open_bill(src), _open_bill(dst)
        if a and b and (a.gebeta_discount or b.gebeta_discount):
            # A bill's discount was given for that party; on the joined bill it would grow or shrink
            raise UserError(_('One of these bills has a discount. A manager takes it off first, then gives it again on the joined bill.'))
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
            self._check_not_overpaid(target_bill)
        _retarget(config, src, dst)
        return self._answer(config, user)

    @http.route('/gebeta/table/split', type='json', auth='user', methods=['POST'], csrf=False)
    def split(self, target, source):
        """Undoes a merge: the guests from `source` go back with their own dishes, payments and orders."""
        user, config = self._staff_branch({'waiter', 'manager'})
        config.gebeta_lock_branch()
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
