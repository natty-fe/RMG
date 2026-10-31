"""Orders and bills (stage 2).

How Gebeta's ideas sit on Odoo:

* A dish on the menu is a POS product. Its Gebeta details (both names, options, extras,
  category, available) are kept in `gebeta_menu`; the server prices every line from them, so a
  browser can't choose its own prices.
* A bill is a POS order (one open order per table visit, or per takeaway order). Each dish
  portion on it is an order line, so splitting by item and moving dishes between tables are simple.
* A confirmed payment is a POS payment (Cash or Card method), which is what Odoo's accounting
  uses. A phone payment the waiter hasn't checked yet is a `gebeta.payment` without a POS payment.
* A kitchen ticket is a `gebeta.ticket`: one batch of dishes sent to the kitchen, linked to its
  bill. Odoo Community has no kitchen display, so the states follow URY's kitchen screen.
* A guest calling the waiter, or saying they've paid, is a `gebeta.request`.
"""

import hashlib
import json
import secrets
from datetime import timedelta

from odoo import _, api, fields, models
from odoo.exceptions import UserError

LIVE = ('pending', 'accepted', 'preparing', 'ready')
MAX_EXTRA = 10  # of one extra on one portion
# Which ticket moves are allowed, and who may make them
MOVES = {
    'pending': {'accepted', 'rejected', 'cancelled'},
    'accepted': {'preparing', 'ready', 'rejected'},
    'preparing': {'ready'},
    'ready': {'completed'},
}
KITCHEN_MOVES = {'accepted', 'rejected', 'preparing', 'ready'}


def ms(dt):
    """Odoo datetime -> JavaScript milliseconds"""
    return int(dt.timestamp() * 1000) if dt else None


class ProductProduct(models.Model):
    _inherit = 'product.product'

    gebeta_key = fields.Char('Gebeta dish key', index=True, copy=False)
    gebeta_menu = fields.Json('Gebeta menu details', copy=False)

    @api.model
    def gebeta_sync_menu(self, items):
        """Creates or updates one POS product per dish; dishes no longer on the menu are archived.
        `items` are the app's menu items (photos are not sent)."""
        Product = self.sudo().with_context(active_test=False)
        keep = set()
        for item in items:
            keep.add(item['id'])
            self.gebeta_save_dish(item)
        Product.search([('gebeta_key', '!=', False), ('gebeta_key', 'not in', list(keep | {'service-charge'})), ('active', '=', True)]).write({'active': False})
        return len(keep)

    @api.model
    def gebeta_service_product(self):
        product = self.sudo().with_context(active_test=False).search([('gebeta_key', '=', 'service-charge')], limit=1)
        if not product:
            product = self.sudo().create({'name': 'Service charge', 'type': 'service', 'list_price': 0, 'available_in_pos': True, 'taxes_id': [(5, 0, 0)], 'gebeta_key': 'service-charge'})
        return product

    @api.model
    def gebeta_menu_stamp(self):
        """A fingerprint of the server's menu, so a manager's app knows when to send its own."""
        rows = self.sudo().search_read([('gebeta_key', 'not in', (False, 'service-charge'))], ['gebeta_key', 'gebeta_menu'], order='gebeta_key')
        return hashlib.sha1(json.dumps([(r['gebeta_key'], r['gebeta_menu']) for r in rows], sort_keys=True).encode()).hexdigest()

    @api.model
    def gebeta_price_line(self, line):
        """Checks one order line against the menu on the server and prices it.
        Returns (product, unit price, names) or raises UserError."""
        product = self.sudo().search([('gebeta_key', '=', line.get('itemId'))], limit=1)
        menu = product.gebeta_menu or {}
        if not product or not menu.get('available', True):
            raise UserError(_('A dish in this order is no longer on the menu.'))
        qty = int(line.get('qty') or 0)
        if qty < 1 or qty > 50:
            raise UserError(_('Order between 1 and 50 of each dish.'))
        price = float(menu.get('price') or 0)
        option = None
        if line.get('optionId'):
            choices = (menu.get('options') or {}).get('choices') or []
            option = next((c for c in choices if c.get('id') == line['optionId']), None)
            if not option:
                raise UserError(_('That choice is not on the menu.'))
            price += float(option.get('price') or 0)
        extras = []
        ids = line.get('upgradeIds') or []
        if any(ids.count(x) > MAX_EXTRA for x in set(ids)):
            raise UserError(_('At most %s of each extra.', MAX_EXTRA))
        for up_id in ids:
            up = next((u for u in menu.get('upgrades') or [] if u.get('id') == up_id), None)
            if not up:
                raise UserError(_('That extra is not on the menu.'))
            price += float(up.get('price') or 0)
            extras.append(up)
        return product, max(price, 0), menu.get('name') or {'en': product.name, 'am': product.name}, option, extras, qty


class PosOrder(models.Model):
    _inherit = 'pos.order'

    gebeta_ref = fields.Char('Gebeta bill number', index=True, copy=False)
    gebeta_type = fields.Selection([('dinein', 'Dine-in'), ('takeaway', 'Takeaway')], default='dinein')
    gebeta_merged = fields.Json('Tables joined into this bill', copy=False)
    gebeta_payment_ids = fields.One2many('gebeta.payment', 'order_id', 'Gebeta payments')

    def gebeta_set_line_tax(self, line_vals, price):
        """Fills a new line's tax and totals from the branch's VAT setting (Odoo's tax engine)."""
        self.ensure_one()
        tax = self.session_id.config_id.gebeta_vat_tax()
        amounts = tax.compute_all(price, self.currency_id, 1.0) if tax else {'total_excluded': price, 'total_included': price}
        return {**line_vals, 'price_unit': price, 'tax_ids': [(6, 0, tax.ids)], 'price_subtotal': amounts['total_excluded'], 'price_subtotal_incl': amounts['total_included']}

    def gebeta_service_charge(self):
        """Keeps the service charge line in step with the food on the bill. It is a share of the food
        before VAT, and VAT is added to it."""
        for order in self.filtered(lambda o: o.state == 'draft'):
            config = order.session_id.config_id
            charge = order.lines.filtered(lambda l: l.gebeta_key == 'service-charge')
            if len(charge) > 1:  # two bills merged: keep one charge, worked out again below
                charge[1:].unlink()
                charge = charge[:1]
            food = order.lines - charge
            pct = config.gebeta_service_charge or 0.0
            if not pct or not food:
                charge.unlink()
                continue
            net = round(sum(food.mapped('price_subtotal')) * pct / 100, 2)
            tax = config.gebeta_vat_tax()
            if tax and tax.price_include:
                tax = tax.gebeta_vat_included_of or tax  # the charge is a net amount, so VAT goes on top
            amounts = tax.compute_all(net, order.currency_id, 1.0) if tax else {'total_excluded': net, 'total_included': net}
            vals = {
                'price_unit': net, 'qty': 1, 'tax_ids': [(6, 0, tax.ids)],
                'price_subtotal': amounts['total_excluded'], 'price_subtotal_incl': amounts['total_included'],
                'gebeta_label': {'en': f'Service charge {pct:g}%', 'am': f'የአገልግሎት ክፍያ {pct:g}%'},
                'full_product_name': f'Service charge {pct:g}%',
            }
            if charge:
                charge.write(vals)
            else:
                self.env['pos.order.line'].sudo().create({**vals, 'order_id': order.id, 'product_id': self.env['product.product'].gebeta_service_product().id, 'name': f'{order.gebeta_ref}-service', 'gebeta_key': 'service-charge'})

    def gebeta_due_cents(self):
        self.ensure_one()
        return round(round(sum(self.lines.mapped('price_subtotal_incl')), 2) * 100)

    def gebeta_paid_cents(self, status=('confirmed',)):
        self.ensure_one()
        return sum(p.amount for p in self.gebeta_payment_ids if p.status in status)

    def gebeta_refresh_totals(self):
        self.gebeta_service_charge()
        for order in self:
            total = sum(order.lines.mapped('price_subtotal_incl'))
            net = sum(order.lines.mapped('price_subtotal'))
            order.write({'amount_total': total, 'amount_tax': total - net, 'amount_paid': sum(order.payment_ids.mapped('amount')), 'amount_return': 0.0})

    def gebeta_tax_breakdown(self):
        """What the bill is made of, in birr: food and service before VAT, the VAT, and the total."""
        self.ensure_one()
        charge = self.lines.filtered(lambda l: l.gebeta_key == 'service-charge')
        return {
            'net': round(sum((self.lines - charge).mapped('price_subtotal')), 2),
            'service': round(sum(charge.mapped('price_subtotal')), 2),
            'vat': round(sum(self.lines.mapped('price_subtotal_incl')) - sum(self.lines.mapped('price_subtotal')), 2),
            'total': round(sum(self.lines.mapped('price_subtotal_incl')), 2),
        }

    def gebeta_bill(self):
        self.ensure_one()
        table = self.table_id
        return {
            'id': self.gebeta_ref,
            'tableId': table.gebeta_key or None,
            'label': f'T{table.gebeta_name}' if table else (self.gebeta_type or 'takeaway').capitalize() + ' ' + (self.gebeta_ref or ''),
            'items': [line.gebeta_item() for line in self.lines.sorted('id')],
            'payments': [p.gebeta_payment() for p in self.gebeta_payment_ids.sorted('id')],
            'closed': self.state != 'draft',
            'tax': self.gebeta_tax_breakdown(),
            **({'merged': self.gebeta_merged} if self.gebeta_merged else {}),
            **({'receipt': receipt.gebeta_doc()} if (receipt := self.env['gebeta.fiscal.document'].sudo().search([('order_id', '=', self.id), ('kind', '=', 'receipt')], limit=1)) else {}),
        }


class PosOrderLine(models.Model):
    _inherit = 'pos.order.line'

    gebeta_key = fields.Char('Gebeta item key', index=True, copy=False, help='One portion on the bill, e.g. A-1045-doro|mild-0')
    gebeta_label = fields.Json('Name in both languages', copy=False)
    gebeta_ticket_id = fields.Many2one('gebeta.ticket', 'Kitchen ticket', index=True, ondelete='set null')

    def gebeta_item(self):
        self.ensure_one()
        # The price a guest pays for the portion, VAT included
        return {'id': self.gebeta_key, 'name': self.gebeta_label or {'en': self.full_product_name, 'am': self.full_product_name}, 'price': round(self.price_subtotal_incl, 2)}


class GebetaTicket(models.Model):
    _name = 'gebeta.ticket'
    _description = 'Kitchen ticket'
    _order = 'id'

    name = fields.Char('Ticket number', required=True, index=True, copy=False)
    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    order_id = fields.Many2one('pos.order', 'Bill', index=True, ondelete='set null')
    table_id = fields.Many2one('restaurant.table', 'Table', index=True, ondelete='set null')
    type = fields.Selection([('dinein', 'Dine-in'), ('takeaway', 'Takeaway')], required=True, default='dinein')
    status = fields.Selection([(s, s.capitalize()) for s in ('pending', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled')], required=True, default='pending', index=True)
    items = fields.Json('Dishes for the kitchen', required=True)
    note = fields.Char()
    customer = fields.Json()
    used = fields.Json('Ingredients used', help='Kept for the app, which still keeps stock in the browser')
    guest_token = fields.Char(copy=False, groups='base.group_system', help='Lets the guest who placed it cancel it')
    restaurant_key = fields.Char()

    def gebeta_ticket(self):
        self.ensure_one()
        table = self.table_id
        data = {
            'id': self.name,
            'type': self.type,
            'table': f'T{table.gebeta_name}' if table else None,
            'tableId': table.gebeta_key or None,
            'restaurantId': self.restaurant_key or None,
            'status': self.status,
            'createdAt': ms(self.create_date),
            'items': self.items or [],
            'used': self.used or {},
        }
        if self.note:
            data['note'] = self.note
        if self.customer:
            data['customer'] = self.customer
        return data


class GebetaPayment(models.Model):
    """Every payment the app records. Confirmed ones are also an Odoo POS payment."""

    _name = 'gebeta.payment'
    _description = 'Bill payment'
    _order = 'id'

    order_id = fields.Many2one('pos.order', 'Bill', required=True, index=True, ondelete='cascade')
    key = fields.Char(required=True, index=True, help='Same key means the same payment, so a retry is not recorded twice')
    payer = fields.Char()
    amount = fields.Integer('Amount (santim)', required=True)
    method = fields.Selection([('cash', 'Cash'), ('digital', 'Digital')], required=True)
    status = fields.Selection(
        [('initiated', 'Waiting to be checked'), ('confirmed', 'Confirmed'), ('void', 'Void'), ('reversed', 'Reversed')],
        required=True, default='initiated',
    )
    taken_by = fields.Many2one('res.users', 'Recorded by', default=lambda self: self.env.user if not self.env.user._is_public() else False)
    confirmed_by = fields.Many2one('res.users', 'Confirmed by')
    confirmed_at = fields.Datetime()
    reversed_by = fields.Many2one('res.users', 'Reversed by')
    reversed_at = fields.Datetime()
    reason = fields.Char('Why it was reversed or voided')
    reversal_id = fields.Many2one('pos.payment', 'Reversing POS payment', ondelete='set null')
    ref = fields.Char('Reference')
    pos_payment_id = fields.Many2one('pos.payment', 'POS payment', ondelete='set null')

    _sql_constraints = [('key_unique', 'unique(order_id, key)', 'This payment is already recorded.')]

    def gebeta_payment(self):
        self.ensure_one()
        data = {'key': self.key, 'payer': self.payer, 'amount': self.amount, 'method': self.method, 'status': self.status, 'ref': self.ref}
        if self.confirmed_at:
            data['confirmedAt'] = int(self.confirmed_at.timestamp() * 1000)
        if self.confirmed_by.gebeta_staff_id:
            data['confirmedBy'] = self.confirmed_by.gebeta_staff_id
        if self.reason:
            data['reason'] = self.reason
        return data

    def gebeta_reverse(self, reason):
        """Undoes a confirmed payment that was recorded by mistake. Nothing is deleted: Odoo gets a
        matching negative POS payment, so the accounts show both, and the bill is owed again."""
        for p in self:
            if p.pos_payment_id:
                original = p.pos_payment_id
                p.reversal_id = self.env['pos.payment'].sudo().create({
                    'pos_order_id': p.order_id.id,
                    'payment_method_id': original.payment_method_id.id,
                    'amount': -original.amount,
                    'payment_date': fields.Datetime.now(),
                    'transaction_id': f'reversal of {original.transaction_id or p.key}'[:60],
                })
            p.write({'status': 'reversed', 'reversed_by': self.env.user.id, 'reversed_at': fields.Datetime.now(), 'reason': reason})
        self.mapped('order_id').gebeta_refresh_totals()

    def gebeta_confirm(self):
        """Turns the payment into a real POS payment on the bill."""
        for p in self.filtered(lambda p: p.status == 'initiated'):
            config = p.order_id.session_id.config_id
            method = config.payment_method_ids.filtered(lambda m: m.is_cash_count if p.method == 'cash' else m.type == 'bank')[:1]
            if not method:
                raise UserError(_('This branch has no %s payment method.', p.method))
            pos_payment = self.env['pos.payment'].sudo().create({
                'pos_order_id': p.order_id.id,
                'payment_method_id': method.id,
                'amount': p.amount / 100,
                'payment_date': fields.Datetime.now(),
                'transaction_id': p.ref or False,
            })
            p.write({'status': 'confirmed', 'pos_payment_id': pos_payment.id, 'confirmed_by': self.env.user.id if not self.env.user._is_public() else False, 'confirmed_at': fields.Datetime.now()})
        self.mapped('order_id').gebeta_refresh_totals()


class GebetaRequest(models.Model):
    _name = 'gebeta.request'
    _description = 'Guest call'
    _order = 'id'

    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    table_id = fields.Many2one('restaurant.table', 'Table', required=True, index=True, ondelete='cascade')
    kind = fields.Selection([('call', 'Calls the waiter'), ('paid', 'Paid by phone')], required=True)
    amount = fields.Integer('Amount (santim)')
    done = fields.Boolean(index=True)

    def gebeta_request(self):
        self.ensure_one()
        data = {'id': f'R-{self.id}', 'tableId': self.table_id.gebeta_key, 'kind': self.kind, 'at': ms(self.create_date), 'done': self.done}
        if self.amount:
            data['amount'] = self.amount
        return data


class PosConfig(models.Model):
    _inherit = 'pos.config'

    def gebeta_session(self):
        """The branch's open POS session, opened automatically for the first order of the day."""
        self.ensure_one()
        session = self.current_session_id
        if not session:
            session = self.env['pos.session'].sudo().create({'config_id': self.id, 'user_id': self.env.uid})
        if session.state == 'opening_control':
            session.set_opening_control(0, '')
        return session

    def gebeta_service(self, staff=True, table=None, tickets=None):
        """Orders, bills and calls in the app's shapes. Staff get the whole branch (live work and the
        last day); a guest only gets their table's bill and calls and the tickets they placed."""
        self.ensure_one()
        since = fields.Datetime.now() - timedelta(hours=24)
        Ticket = self.env['gebeta.ticket'].sudo()
        Order = self.env['pos.order'].sudo()
        Request = self.env['gebeta.request'].sudo()
        if staff:
            t = Ticket.search([('config_id', '=', self.id), '|', ('status', 'in', LIVE), ('create_date', '>=', since)])
            o = Order.search([('config_id', '=', self.id), ('gebeta_ref', '!=', False), '|', ('state', '=', 'draft'), ('write_date', '>=', since)])
            r = Request.search([('config_id', '=', self.id), '|', ('done', '=', False), ('create_date', '>=', since)])
        else:
            t = Ticket.search([('config_id', '=', self.id), ('name', 'in', tickets or [])]) if tickets else Ticket
            if table:
                t |= Ticket.search([('config_id', '=', self.id), ('table_id', '=', table.id), ('status', 'in', LIVE)])
                o = Order.search([('config_id', '=', self.id), ('table_id', '=', table.id), ('state', '=', 'draft')])
                r = Request.search([('config_id', '=', self.id), ('table_id', '=', table.id), ('done', '=', False)])
            else:
                o, r = Order, Request
        return {
            'tickets': [x.gebeta_ticket() for x in t.sorted('id')],
            'bills': [x.gebeta_bill() for x in o.sorted('id')],
            'requests': [x.gebeta_request() for x in r.sorted('id')],
        }

    @api.model
    def gebeta_new_token(self):
        return secrets.token_urlsafe(16)
