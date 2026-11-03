"""Purchasing (stage 4b): suppliers, purchase orders and recording goods that arrive.

* A supplier is an Odoo contact marked as a vendor.
* Each ingredient may have a preferred supplier and a price per portion (an Odoo vendor price).
* Ingredients at or below their "low" mark are suggested for ordering, enough to fill them up to
  their "full" mark, grouped by supplier.
* A purchase order is an Odoo purchase order. Confirming it makes Odoo's incoming receipt.
* Receiving records what actually arrived. If only part came, the rest stays expected (Odoo makes a
  backorder) unless the supplier won't send more. Stock goes up through Odoo's receipt.
"""

from odoo import _, fields, models
from odoo.exceptions import UserError
from odoo.tools import html2plaintext


def ms(dt):
    return int(dt.timestamp() * 1000) if dt else None


class ResPartner(models.Model):
    _inherit = 'res.partner'

    # A supplier belongs to one branch: another branch's manager never sees or changes it
    gebeta_branch_id = fields.Many2one('pos.config', 'Gebeta branch', index=True, copy=False)

    def gebeta_supplier(self):
        self.ensure_one()
        return {'id': str(self.id), 'name': self.name, 'phone': self.phone or '', 'tin': self.vat or '', 'note': html2plaintext(self.comment) if self.comment else ''}


class ProductProduct(models.Model):
    _inherit = 'product.product'

    def gebeta_supply(self):
        """The ingredient's preferred supplier and price per portion, if set."""
        self.ensure_one()
        seller = self.seller_ids[:1]
        return {'supplier': str(seller.partner_id.id) if seller else None, 'cost': seller.price if seller else None}

    def gebeta_ingredient(self):
        return {**super().gebeta_ingredient(), **self.gebeta_supply()}

    def gebeta_set_supply(self, supplier, cost):
        self.ensure_one()
        self.seller_ids.unlink()
        if supplier:
            if cost is not None and float(cost) < 0:
                raise UserError(_('A price can’t be negative.'))
            self.env['product.supplierinfo'].sudo().create({'partner_id': supplier.id, 'product_tmpl_id': self.product_tmpl_id.id, 'product_id': self.id, 'price': float(cost or 0), 'min_qty': 0})


class PurchaseOrder(models.Model):
    _inherit = 'purchase.order'

    gebeta_config_id = fields.Many2one('pos.config', 'Gebeta branch', index=True)

    def gebeta_state(self):
        self.ensure_one()
        if self.state == 'cancel':
            return 'cancelled'
        if self.state in ('draft', 'sent', 'to approve'):
            return 'draft'
        return {'pending': 'ordered', 'partial': 'partial', 'full': 'received'}.get(self.receipt_status, 'ordered')

    def gebeta_po(self):
        self.ensure_one()
        waiting = self.picking_ids.filtered(lambda p: p.state not in ('done', 'cancel'))
        return {
            'id': self.name,
            'supplier': self.partner_id.gebeta_supplier(),
            'state': self.gebeta_state(),
            'createdAt': ms(self.create_date),
            'orderedAt': ms(self.date_approve),
            'lines': [{
                'ingredient': l.product_id.gebeta_ingredient_key,
                'name': {'en': l.product_id.name, 'am': l.product_id.gebeta_name_am or l.product_id.name},
                'qty': l.product_qty,
                'received': l.qty_received,
                'price': l.price_unit,
            } for l in self.order_line if l.product_id.gebeta_ingredient_key],
            'total': self.amount_total,
            'expecting': bool(waiting),
        }


class PosConfig(models.Model):
    _inherit = 'pos.config'

    def gebeta_purchasing(self):
        """Suppliers, recent purchase orders and what to order now, in the app's shapes."""
        self.ensure_one()
        Product = self.env['product.product'].sudo()
        suppliers = self.env['res.partner'].sudo().search([('supplier_rank', '>', 0), ('active', '=', True), ('gebeta_branch_id', '=', self.id)], order='name')
        orders = self.env['purchase.order'].sudo().search([('gebeta_config_id', '=', self.id)], order='id desc', limit=40)
        stock = Product.gebeta_stock_levels(self)
        # What's already on its way counts, so a low item isn't suggested twice
        coming = {}
        for po in orders.filtered(lambda o: o.gebeta_state() in ('draft', 'ordered', 'partial')):
            for l in po.order_line:
                key = l.product_id.gebeta_ingredient_key
                if key:
                    coming[key] = coming.get(key, 0) + max(l.product_qty - l.qty_received, 0)
        suggest = {}
        for p in Product.search([('gebeta_branch_id', '=', self.id), ('gebeta_ingredient_key', '!=', False)]):
            key = p.gebeta_ingredient_key
            have = stock.get(key, 0) + coming.get(key, 0)
            if have <= p.gebeta_low and p.gebeta_full > have:
                supply = p.gebeta_supply()
                suggest.setdefault(supply['supplier'] or '', []).append({
                    'ingredient': key, 'name': {'en': p.name, 'am': p.gebeta_name_am or p.name},
                    'onHand': stock.get(key, 0), 'coming': coming.get(key, 0), 'qty': round(p.gebeta_full - have), 'price': supply['cost'] or 0,
                })
        return {
            'suppliers': [s.gebeta_supplier() for s in suppliers],
            'orders': [o.gebeta_po() for o in orders],
            'suggestions': [{'supplier': sid or None, 'lines': lines} for sid, lines in suggest.items()],
        }

    def gebeta_find_supplier(self, sid):
        """One of this branch's suppliers. Another branch's supplier is unknown here."""
        self.ensure_one()
        partner = self.env['res.partner'].sudo().browse(int(sid)) if str(sid or '').isdigit() else self.env['res.partner']
        if not partner.exists() or partner.supplier_rank <= 0 or partner.gebeta_branch_id != self:
            raise UserError(_('Unknown supplier.'))
        return partner

    def gebeta_purchase(self, supplier, lines, confirm=False):
        """A purchase order for ingredients, from the manager's list (or a suggestion)."""
        self.ensure_one()
        Product = self.env['product.product'].sudo()
        order_lines = []
        for line in lines or []:
            product = Product.gebeta_ingredient_of(self, line.get('ingredient'))
            qty = float(line.get('qty') or 0)
            price = float(line.get('price') or 0)
            if not product:
                raise UserError(_('Unknown ingredient.'))
            if qty <= 0 or price < 0:
                raise UserError(_('Each line needs a quantity above zero and a price that isn’t negative.'))
            order_lines.append((0, 0, {'product_id': product.id, 'product_qty': qty, 'price_unit': price, 'name': product.name, 'product_uom': product.uom_po_id.id or product.uom_id.id, 'date_planned': fields.Datetime.now(), 'taxes_id': [(5, 0, 0)]}))
        if not order_lines:
            raise UserError(_('The order is empty.'))
        picking_type = self.gebeta_warehouse().in_type_id
        po = self.env['purchase.order'].sudo().create({'partner_id': supplier.id, 'gebeta_config_id': self.id, 'picking_type_id': picking_type.id, 'order_line': order_lines})
        if confirm:
            po.button_confirm()
        return po

    def gebeta_receive(self, po, lines, final=False):
        """Records what arrived. `final`: the supplier won't send the rest, so nothing more is expected."""
        self.ensure_one()
        picking = po.picking_ids.filtered(lambda p: p.state not in ('done', 'cancel'))[:1]
        if not picking:
            raise UserError(_('Nothing is expected from this order any more.'))
        got = {str(l.get('ingredient')): float(l.get('qty') or 0) for l in lines or []}
        if any(q < 0 for q in got.values()):
            raise UserError(_('A received amount can’t be negative.'))
        if not any(got.values()):
            raise UserError(_('Enter what arrived.'))
        for move in picking.move_ids:
            qty = got.get(move.product_id.gebeta_ingredient_key, 0)
            move.quantity = qty
            move.picked = qty > 0
        ctx = {'skip_backorder': True, 'skip_sms': True}
        if final:
            ctx['picking_ids_not_to_backorder'] = picking.ids
        result = picking.with_context(**ctx).button_validate()
        if isinstance(result, dict) and result.get('res_model'):
            raise UserError(_('Odoo needs more details to accept these goods.'))
        return po
