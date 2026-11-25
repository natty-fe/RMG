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
* A discount is a negative line on the bill; a comped dish keeps its line at no charge. Both need a
  manager and a reason, and are logged as a `gebeta.adjustment`.
"""

import secrets
import json
import os
from urllib.request import Request, urlopen
from datetime import timedelta, timezone

from odoo import _, api, fields, models
from odoo.exceptions import AccessError, UserError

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
    """Convert Odoo's naive UTC datetime to JavaScript milliseconds without server-TZ drift."""
    return int(dt.replace(tzinfo=timezone.utc).timestamp() * 1000) if dt else None


class ProductProduct(models.Model):
    _inherit = 'product.product'

    gebeta_key = fields.Char('Gebeta dish key', index=True, copy=False)
    gebeta_menu = fields.Json('Gebeta menu details', copy=False)

    @api.model
    def gebeta_service_product(self):
        product = self.sudo().with_context(active_test=False).search([('gebeta_key', '=', 'service-charge')], limit=1)
        if not product:
            product = self.sudo().create({'name': 'Service charge', 'type': 'service', 'list_price': 0, 'available_in_pos': True, 'taxes_id': [(5, 0, 0)], 'gebeta_key': 'service-charge'})
        return product

    @api.model
    def gebeta_discount_product(self):
        product = self.sudo().with_context(active_test=False).search([('gebeta_key', '=', 'discount')], limit=1)
        if not product:
            product = self.sudo().create({'name': 'Discount', 'type': 'service', 'list_price': 0, 'available_in_pos': True, 'taxes_id': [(5, 0, 0)], 'gebeta_key': 'discount'})
        return product

    @api.model
    def gebeta_price_line(self, line, config):
        """Checks one order line against the branch's menu on the server and prices it.
        Returns (product, unit price, names) or raises UserError."""
        product = self.sudo().search([('gebeta_key', '=', line.get('itemId')), ('gebeta_branch_id', '=', config.id)], limit=1)
        menu = product.gebeta_menu or {}
        if not product or not menu.get('available', True):
            raise UserError(_('A dish in this order is no longer on the menu.'))
        qty = int(line.get('qty') or 0)
        most = config.gebeta_get_settings()['maxQty']
        if qty < 1 or qty > most:
            raise UserError(_('Order between 1 and %s of each dish.', most))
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
    gebeta_visit_token = fields.Char('Gebeta table visit', index=True, copy=False)
    gebeta_type = fields.Selection([('dinein', 'Dine-in'), ('takeaway', 'Takeaway')], default='dinein')
    gebeta_merged = fields.Json('Tables joined into this bill', copy=False)
    gebeta_discount = fields.Json('Discount on this bill', copy=False, help='{ kind: percent | amount, value, reason }')
    gebeta_invoice_buyer = fields.Json('Tax invoice recipient', copy=False, help='Entered by the guest only when requesting a tax invoice')
    gebeta_payment_ids = fields.One2many('gebeta.payment', 'order_id', 'Gebeta payments')

    def gebeta_set_line_tax(self, line_vals, price):
        """Fills a new line's tax and totals from the branch's VAT setting (Odoo's tax engine)."""
        self.ensure_one()
        tax = self.session_id.config_id.gebeta_vat_tax()
        amounts = tax.compute_all(price, self.currency_id, 1.0) if tax else {'total_excluded': price, 'total_included': price}
        return {**line_vals, 'price_unit': price, 'tax_ids': [(6, 0, tax.ids)], 'price_subtotal': amounts['total_excluded'], 'price_subtotal_incl': amounts['total_included']}

    def gebeta_discount_line(self):
        """Keeps the discount line in step with the food on the bill. Taken off the food, before the
        service charge, with VAT worked out the same way as the food's."""
        for order in self.filtered(lambda o: o.state == 'draft'):
            line = order.lines.filtered(lambda l: l.gebeta_key == 'discount')
            if len(line) > 1:  # two bills merged: keep one line, worked out again below
                line[1:].unlink()
                line = line[:1]
            food = order.lines.filtered(lambda l: l.gebeta_key not in ('discount', 'service-charge'))
            discount = order.gebeta_discount
            if not discount or not food:
                line.unlink()
                continue
            tax = order.session_id.config_id.gebeta_vat_tax()
            base = sum(food.mapped('price_subtotal' if tax and not tax.price_include else 'price_subtotal_incl'))
            off = round(base * discount['value'] / 100, 2) if discount['kind'] == 'percent' else min(discount['value'], round(base, 2))
            amounts = tax.compute_all(-off, order.currency_id, 1.0) if tax else {'total_excluded': -off, 'total_included': -off}
            label = f"{discount['value']:g}%" if discount['kind'] == 'percent' else f"ETB {discount['value']:g}"
            vals = {
                'price_unit': -off, 'qty': 1, 'tax_ids': [(6, 0, tax.ids)],
                'price_subtotal': amounts['total_excluded'], 'price_subtotal_incl': amounts['total_included'],
                'gebeta_label': {'en': f'Discount {label}', 'am': f'ቅናሽ {label}'},
                'full_product_name': f'Discount {label}',
            }
            if line:
                line.write(vals)
            else:
                self.env['pos.order.line'].sudo().create({**vals, 'order_id': order.id, 'product_id': self.env['product.product'].gebeta_discount_product().id, 'name': f'{order.gebeta_ref}-discount', 'gebeta_key': 'discount'})

    def gebeta_service_charge(self):
        """Keeps the service charge line in step with the food on the bill. It is a share of the food
        (after any discount) before VAT, and VAT is added to it."""
        for order in self.filtered(lambda o: o.state == 'draft'):
            config = order.session_id.config_id
            charge = order.lines.filtered(lambda l: l.gebeta_key == 'service-charge')
            if len(charge) > 1:  # two bills merged: keep one charge, worked out again below
                charge[1:].unlink()
                charge = charge[:1]
            food = order.lines - charge
            pct = config.gebeta_service_charge or 0.0
            if not pct or not food.filtered(lambda l: l.gebeta_key != 'discount'):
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
        self.gebeta_discount_line()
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
            # Food after any discount
            'net': round(sum((self.lines - charge).mapped('price_subtotal')), 2),
            'service': round(sum(charge.mapped('price_subtotal')), 2),
            'vat': round(sum(self.lines.mapped('price_subtotal_incl')) - sum(self.lines.mapped('price_subtotal')), 2),
            'total': round(sum(self.lines.mapped('price_subtotal_incl')), 2),
        }

    def gebeta_bill(self, show_verification=False):
        self.ensure_one()
        table = self.table_id
        visit_token = self.gebeta_visit_token
        if table and not visit_token:
            # Older bills may predate the visit token on pos.order. Recover their seat
            # only when every linked kitchen ticket points to the same visit.
            ticket_visits = set(self.lines.mapped('gebeta_ticket_id.visit_token')) - {False, None, ''}
            if len(ticket_visits) == 1:
                visit_token = ticket_visits.pop()
        party = self.env['gebeta.party'].sudo().search([('table_id', '=', table.id), ('token', '=', visit_token)], limit=1) if table and visit_token else self.env['gebeta.party']
        return {
            'id': self.gebeta_ref,
            'tableId': table.gebeta_key or None,
            'label': f'T{table.gebeta_name}' if table else (self.gebeta_type or 'takeaway').capitalize() + ' ' + (self.gebeta_ref or ''),
            **({'partyLabel': party.label} if party else {}),
            'items': [line.gebeta_item() for line in self.lines.sorted('id')],
            'payments': [p.gebeta_payment(show_verification=show_verification) for p in self.gebeta_payment_ids.sorted('id')],
            'closed': self.state != 'draft',
            'tax': self.gebeta_tax_breakdown(),
            **({'invoiceBuyer': self.gebeta_invoice_buyer} if self.gebeta_invoice_buyer else {}),
            **({'discount': self.gebeta_discount} if self.gebeta_discount else {}),
            **({'merged': self.gebeta_merged} if self.gebeta_merged else {}),
            **({'receipt': receipt.gebeta_doc()} if (receipt := self.env['gebeta.fiscal.document'].sudo().search([('order_id', '=', self.id), ('kind', '=', 'receipt')], limit=1)) else {}),
        }


class PosOrderLine(models.Model):
    _inherit = 'pos.order.line'

    gebeta_key = fields.Char('Gebeta item key', index=True, copy=False, help='One portion on the bill, e.g. A-1045-doro|mild-0')
    gebeta_label = fields.Json('Name in both languages', copy=False)
    gebeta_ticket_id = fields.Many2one('gebeta.ticket', 'Kitchen ticket', index=True, ondelete='set null')
    gebeta_comp_price = fields.Float('Price before it was comped', copy=False)
    gebeta_comp_reason = fields.Char('Why it was comped', copy=False)

    def gebeta_item(self):
        self.ensure_one()
        # The price a guest pays for the portion, VAT included
        tax_amount = round(self.price_subtotal_incl - self.price_subtotal, 2)
        tax_rate = round(sum(self.tax_ids.mapped('amount')), 2)
        item = {
            'id': self.gebeta_key,
            'name': self.gebeta_label or {'en': self.full_product_name, 'am': self.full_product_name},
            'price': round(self.price_subtotal_incl, 2),
            'netPrice': round(self.price_subtotal, 2),
            'taxAmount': tax_amount,
            'taxRate': tax_rate,
            'taxIncluded': any(tax.price_include for tax in self.tax_ids),
        }
        if self.gebeta_ticket_id:
            item['orderedBy'] = self.gebeta_ticket_id.taken_by.gebeta_staff_id or None
            item['orderSource'] = 'staff' if self.gebeta_ticket_id.taken_by else 'guest'
        if self.gebeta_comp_reason:
            item['comped'] = self.gebeta_comp_reason
        if self.gebeta_key in ('discount', 'service-charge'):
            item['fixed'] = True  # worked out by the server, so it can't be comped or assigned to a payer
        return item

    def gebeta_comp(self, reason):
        """The house pays for this portion. The original price is kept, so it can be undone."""
        self.ensure_one()
        self.write({'gebeta_comp_price': self.price_unit, 'gebeta_comp_reason': reason, 'price_unit': 0, 'price_subtotal': 0, 'price_subtotal_incl': 0})

    def gebeta_uncomp(self):
        self.ensure_one()
        self.write(self.order_id.gebeta_set_line_tax({'gebeta_comp_reason': False, 'gebeta_comp_price': 0}, self.gebeta_comp_price))


class GebetaAdjustment(models.Model):
    """Who gave what away, and why. Shown with the corrections in the manager's report."""

    _name = 'gebeta.adjustment'
    _description = 'Discount or comp'
    _order = 'id desc'

    order_id = fields.Many2one('pos.order', 'Bill', required=True, index=True, ondelete='cascade')
    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    kind = fields.Selection([('discount', 'Discount'), ('comp', 'Comped dish'), ('undone', 'Undone')], required=True)
    amount = fields.Float('Amount (birr)')
    reason = fields.Char(required=True)


class GebetaTicket(models.Model):
    _name = 'gebeta.ticket'
    _description = 'Kitchen ticket'
    _order = 'id'

    name = fields.Char('Ticket number', required=True, index=True, copy=False)
    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    order_id = fields.Many2one('pos.order', 'Bill', index=True, ondelete='set null')
    table_id = fields.Many2one('restaurant.table', 'Table', index=True, ondelete='set null')
    visit_token = fields.Char(copy=False, index=True)
    type = fields.Selection([('dinein', 'Dine-in'), ('takeaway', 'Takeaway')], required=True, default='dinein')
    status = fields.Selection([(s, s.capitalize()) for s in ('pending', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled')], required=True, default='pending', index=True)
    rejected_from_status = fields.Char('Status before rejection', copy=False)
    rejected_bill_lines = fields.Json('Bill lines before rejection', copy=False)
    items = fields.Json('Dishes for the kitchen', required=True)
    note = fields.Char()
    customer = fields.Json()
    used = fields.Json('Ingredients used', help='Kept for the app, which still keeps stock in the browser')
    guest_token = fields.Char(copy=False, groups='base.group_system', help='Lets the guest who placed it follow and cancel it')
    request_key = fields.Char(copy=False, help='The same key again is a retry, not a second order')
    restaurant_key = fields.Char()

    _sql_constraints = [('request_key_unique', 'unique(config_id, request_key)', 'This order has already been placed.')]

    def gebeta_ticket(self, guest=False):
        self.ensure_one()
        table = self.table_id
        party = self.env['gebeta.party'].sudo().search([('table_id', '=', table.id), ('token', '=', self.visit_token)], limit=1) if table and self.visit_token else self.env['gebeta.party']
        ticket_items = [dict(item) for item in (self.items or [])]
        # Older tickets may not have stored the validated menu price in their JSON payload.
        # Recover it from the bill lines linked to this ticket so staff history can still show it.
        fallback_lines = self.env['pos.order.line']
        if self.order_id:
            order_lines = self.order_id.lines
            fallback_lines = order_lines.filtered(lambda line: line.gebeta_ticket_id == self)
            if not fallback_lines:
                prefix = f'{self.name}-'
                fallback_lines = order_lines.filtered(lambda line: (line.name or '').startswith(prefix) or (line.gebeta_key or '').startswith(prefix))
            fallback_lines = fallback_lines.sorted('id')
        remaining_lines = {}
        for line in fallback_lines:
            key = line.product_id.gebeta_key
            remaining_lines.setdefault(key, []).append(line)
        for item in ticket_items:
            has_price = item.get('unitPrice') is not None or item.get('price') is not None
            product_key = item.get('itemId')
            matches = remaining_lines.get(product_key, [])
            if not matches:
                item_names = item.get('name') or {}
                if isinstance(item_names, str):
                    item_names = {'en': item_names}
                names = [str(value).strip().casefold() for value in item_names.values() if value]
                matches = [line for line in fallback_lines if line not in sum(remaining_lines.values(), []) and any(
                    (line.full_product_name or '').strip().casefold().startswith(name) for name in names
                )]
            quantity = max(1, int(item.get('qty') or 1))
            if matches:
                matched = matches[:quantity]
                if product_key in remaining_lines and remaining_lines[product_key] is matches:
                    del matches[:quantity]
                else:
                    for line in matched:
                        for lines in remaining_lines.values():
                            if line in lines:
                                lines.remove(line)
                item['totalPrice'] = round(sum(line.price_subtotal_incl for line in matched), 2)
                if not has_price:
                    item['unitPrice'] = round(sum(line.price_subtotal_incl / (line.qty or 1) for line in matched) / len(matched), 2)
        data = {
            'id': self.name,
            'type': self.type,
            'table': f'T{table.gebeta_name}' if table else None,
            'tableId': table.gebeta_key or None,
            **({'partyLabel': party.label} if party else {}),
            'restaurantId': self.restaurant_key or None,
            'status': self.status,
            'createdAt': ms(self.create_date),
            'updatedAt': ms(self.write_date),
            **({'acceptedAt': ms(self.accepted_at)} if self.accepted_at else {}),
            **({'readyAt': ms(self.ready_at)} if self.ready_at else {}),
            **({'completedAt': ms(self.completed_at)} if self.completed_at else {}),
            'items': ticket_items,
            'totalPrice': round(sum(fallback_lines.mapped('price_subtotal_incl')), 2) if fallback_lines else None,
            'used': self.used or {},
        }
        if self.note:
            data['note'] = self.note
        if self.accepted_by:
            worker = self.accepted_by.sudo()
            photo = worker.gebeta_photo
            if photo and not photo.startswith('data:'):
                photo = f'data:image/webp;base64,{photo}'
            data['acceptedBy'] = {
                'id': worker.gebeta_staff_id,
                'name': worker.name,
                'photo': photo or None,
                'roles': worker.gebeta_roles(),
            }
        # A guest's phone never gets other people's names, phones or addresses
        if self.customer and not guest:
            data['customer'] = self.customer
        # Staff see who sent it: a staff ID when a waiter entered it, None when the guest ordered
        if not guest:
            data['by'] = self.taken_by.gebeta_staff_id or None
            if self.status == 'rejected' and self.rejected_from_status:
                data['rejectedFromStatus'] = self.rejected_from_status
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
    provider = fields.Char(help='Which of the branch’s payment services it came through')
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
    receipt_url = fields.Char('Provider receipt URL', size=300)
    receipt_transaction_id = fields.Char('Transaction ID from receipt', index=True)
    pos_payment_id = fields.Many2one('pos.payment', 'POS payment', ondelete='set null')

    verification_status = fields.Selection(
        [('queued', 'Waiting for automatic check'), ('checking', 'Checking'),
         ('verified', 'Receipt matched'), ('failed', 'Receipt details did not match'),
         ('manual', 'Manual check required')],
        default='manual', required=True, index=True,
    )
    verification_message = fields.Char('Verification result')
    verification_checked_at = fields.Datetime('Last checked')

    _sql_constraints = [('key_unique', 'unique(order_id, key)', 'This payment is already recorded.')]

    def gebeta_payment(self, show_verification=False):
        self.ensure_one()
        data = {'key': self.key, 'payer': self.payer, 'amount': self.amount, 'method': self.method, 'status': self.status, 'ref': self.ref, 'provider': self.provider or None}
        if show_verification:
            data.update({
                'verificationStatus': self.verification_status,
                'verificationMessage': self.verification_message,
                'verificationCheckedAt': ms(self.verification_checked_at),
                'receiptTransactionId': self.receipt_transaction_id,
            })
        if self.confirmed_at:
            data['confirmedAt'] = int(self.confirmed_at.timestamp() * 1000)
        if self.confirmed_by.gebeta_staff_id:
            data['confirmedBy'] = self.confirmed_by.gebeta_staff_id
        if self.reason:
            data['reason'] = self.reason
        return data

    @api.model
    def gebeta_verify_queue(self):
        """Check queued phone payments. A passing receipt never confirms a POS payment."""
        if not self.env.user.has_group('base.group_system'):
            raise AccessError(_('Only the scheduled system job can run the verification queue.'))
        payments = self.sudo().search([
            ('method', '=', 'digital'), ('status', '=', 'initiated'),
            ('verification_status', '=', 'queued'),
        ], order='id', limit=20)
        for payment in payments:
            payment.gebeta_verify_receipt()

    def gebeta_verify_receipt(self):
        self.ensure_one()
        if self.method != 'digital' or self.status != 'initiated':
            return
        settings = self.order_id.config_id.gebeta_get_settings()
        provider = next((row for row in settings['providers'] if row.get('id') == self.provider), {})
        label = (provider.get('name') or '').lower()
        provider_key = (self.provider or '').lower()
        if provider_key == 'telebirr' or 'telebirr' in label:
            bank = 'TELEBIRR'
        elif provider_key in ('cbe', 'cbe-bank', 'cbe_bank') or 'cbe bank' in label:
            bank = 'CBE'
        else:
            self.write({'verification_status': 'manual', 'verification_message': 'Automatic receipt checks support Telebirr and CBE Bank only. Check this payment in the provider app.', 'verification_checked_at': fields.Datetime.now()})
            return
        expected_account = str(provider.get('account') or '').strip()
        if not expected_account:
            self.write({'verification_status': 'manual', 'verification_message': 'Set the branch receiving account in payment settings before automatic checks.', 'verification_checked_at': fields.Datetime.now()})
            return
        endpoint = os.environ.get('GEBETA_PAYMENT_VERIFIER_URL', '').strip()
        if not endpoint:
            self.write({'verification_status': 'manual', 'verification_message': 'Automatic receipt checking is not configured; cashier review is required.', 'verification_checked_at': fields.Datetime.now()})
            return
        self.write({'verification_status': 'checking', 'verification_message': 'Checking the provider receipt…'})
        payload = json.dumps({
            'bank': bank, 'reference': self.ref, 'amountCents': self.amount,
            'expectedAccount': expected_account, 'receiptUrl': self.receipt_url or '',
        }).encode('utf-8')
        try:
            req = Request(endpoint, data=payload, headers={'Content-Type': 'application/json'}, method='POST')
            with urlopen(req, timeout=75) as response:
                result = json.loads(response.read(8192).decode('utf-8'))
            state = result.get('status')
            if state not in ('verified', 'failed', 'manual'):
                state = 'manual'
            message = str(result.get('message') or 'The receipt could not be confirmed automatically.')[:240]
            receipt_transaction_id = str(result.get('transactionNumber') or '').strip()
        except Exception:
            state = 'manual'
            message = 'Automatic check could not reach the receipt service; cashier review is required.'
            receipt_transaction_id = ''
        self.write({
            'verification_status': state, 'verification_message': message,
            'verification_checked_at': fields.Datetime.now(),
            'receipt_transaction_id': receipt_transaction_id[:60] or False,
        })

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
    _description = 'Table service request'
    _order = 'id'

    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    table_id = fields.Many2one('restaurant.table', 'Table', required=True, index=True, ondelete='cascade')
    visit_token = fields.Char(index=True, copy=False)
    source_table_id = fields.Many2one('restaurant.table', 'Source table', ondelete='set null')
    kind = fields.Selection([('call', 'Calls the waiter'), ('paid', 'Paid by phone'), ('move', 'Guests moved tables'), ('seat', 'New guest seat')], required=True)
    amount = fields.Integer('Amount (santim)')
    done = fields.Boolean(index=True)

    def gebeta_request(self):
        self.ensure_one()
        data = {'id': f'R-{self.id}', 'tableId': self.table_id.gebeta_key, 'kind': self.kind, 'at': ms(self.create_date), 'done': self.done}
        party = self.env['gebeta.party'].sudo().search([('table_id', '=', self.table_id.id), ('token', '=', self.visit_token)], limit=1) if self.visit_token else self.env['gebeta.party']
        if party:
            data['partyLabel'] = party.label
        if self.source_table_id:
            data['sourceTableId'] = self.source_table_id.gebeta_key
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

    def gebeta_service(self, staff=True, table=None, tickets=None, visit=None, show_verification=False):
        """Orders, bills and calls in the app's shapes. Staff get the whole branch (live work and the
        last day); a guest only gets their table's bill and calls and the tickets they placed.
        `tickets` are ticket numbers whose token the caller has already checked."""
        self.ensure_one()
        since = fields.Datetime.now() - timedelta(hours=24)
        Ticket = self.env['gebeta.ticket'].sudo()
        Order = self.env['pos.order'].sudo()
        Request = self.env['gebeta.request'].sudo()
        Party = self.env['gebeta.party'].sudo()
        visit_token = visit or (table.gebeta_visit if table else False)
        if staff:
            t = Ticket.search([('config_id', '=', self.id), '|', ('status', 'in', LIVE), ('create_date', '>=', since)])
            o = Order.search([('config_id', '=', self.id), ('gebeta_ref', '!=', False), '|', ('state', '=', 'draft'), ('write_date', '>=', since)])
            r = Request.search([('config_id', '=', self.id), '|', ('done', '=', False), ('create_date', '>=', since)])
            parties = Party.search([('config_id', '=', self.id), ('state', '=', 'active')])
        else:
            t = Ticket.search([
                ('config_id', '=', self.id), ('name', 'in', tickets or []),
                ('visit_token', '=', visit_token if table else False),
            ]) if tickets else Ticket
            if table:
                ticket_domain = [('config_id', '=', self.id), ('table_id', '=', table.id), ('visit_token', '=', visit_token)]
                # The guest order page is the visit history, including dishes already served.
                # The visit token prevents tickets from a previous party appearing here.
                visit_tickets = Ticket.search(ticket_domain)
                t |= visit_tickets
                order_domain = [('config_id', '=', self.id), ('table_id', '=', table.id), ('gebeta_visit_token', '=', visit_token)]
                # A guest can inspect the settled receipt throughout this visit. The visit token
                # keeps closed bills from a previous party out after the table is taken over.
                o = Order.search(order_domain + [('state', 'in', ('draft', 'paid'))])
                if table.gebeta_visit_state == 'closing':
                    o |= visit_tickets.mapped('order_id').filtered(lambda order: order.state == 'paid')
                r = Request.search([('config_id', '=', self.id), ('table_id', '=', table.id), ('visit_token', '=', visit_token), ('done', '=', False)])
            else:
                o, r = Order, Request
            parties = Party
        waiter = table.sudo().gebeta_waiter_id if not staff and table else self.env['res.users']
        return {
            'tickets': [x.gebeta_ticket(guest=not staff) for x in t.sorted('id')],
            'bills': [x.gebeta_bill(show_verification=show_verification) for x in o.sorted('id')],
            'requests': [x.gebeta_request() for x in r.sorted('id')],
            'parties': [{'tableId': party.table_id.gebeta_key, 'label': party.label} for party in parties.sorted('id')],
            **({'waiter': waiter.gebeta_public_profile()} if waiter and waiter.gebeta_staff_id and waiter.active else ({'waiter': None} if not staff and table else {})),
        }

    @api.model
    def gebeta_new_token(self):
        return secrets.token_urlsafe(16)
