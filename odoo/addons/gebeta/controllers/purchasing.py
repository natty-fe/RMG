"""Purchasing API (stage 4b).

* Managers keep suppliers, set each ingredient's supplier and price, and create, confirm and cancel
  purchase orders.
* Kitchen staff and managers see orders and record the goods that arrive (that is when stock goes up).
Every call answers with { purchasing: { suppliers, orders, suggestions }, stock }.
"""

import re

from odoo import _, http
from odoo.exceptions import UserError
from odoo.http import request

from .main import _staff
from .service import _need

TIN = re.compile(r'^\d{10}$')


class GebetaPurchasing(http.Controller):
    def _branch(self, roles):
        user = _staff()
        _need(user, roles)
        return user.gebeta_branch_id.sudo()

    def _answer(self, config):
        return {'purchasing': config.gebeta_purchasing(), 'stock': request.env['product.product'].gebeta_stock_levels(config.gebeta_warehouse())}

    def _order(self, config, ref):
        po = request.env['purchase.order'].sudo().search([('gebeta_config_id', '=', config.id), ('name', '=', ref)], limit=1)
        if not po:
            raise UserError(_('Unknown purchase order.'))
        return po

    @http.route('/gebeta/purchasing', type='json', auth='user', methods=['POST'], csrf=False)
    def state(self):
        return self._answer(self._branch({'kitchen', 'manager'}))

    @http.route('/gebeta/supplier/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_supplier(self, supplier):
        config = self._branch({'manager'})
        name = (supplier.get('name') or '').strip()
        if not name:
            raise UserError(_('A supplier needs a name.'))
        tin = (supplier.get('tin') or '').strip()
        if tin and not TIN.match(tin):
            raise UserError(_('A TIN is 10 digits.'))
        vals = {'name': name[:80], 'phone': (supplier.get('phone') or '').strip()[:30] or False, 'vat': tin or False, 'comment': (supplier.get('note') or '').strip()[:300] or False, 'supplier_rank': 1, 'is_company': True}
        if supplier.get('id'):
            config.gebeta_find_supplier(supplier['id']).write(vals)
        else:
            request.env['res.partner'].sudo().create(vals)
        return self._answer(config)

    @http.route('/gebeta/supplier/archive', type='json', auth='user', methods=['POST'], csrf=False)
    def archive_supplier(self, id):
        config = self._branch({'manager'})
        partner = config.gebeta_find_supplier(id)
        if request.env['purchase.order'].sudo().search_count([('partner_id', '=', partner.id), ('state', 'in', ('draft', 'sent', 'purchase')), ('receipt_status', '!=', 'full')]):
            raise UserError(_('This supplier still has open orders.'))
        partner.active = False
        return self._answer(config)

    @http.route('/gebeta/ingredient/supply', type='json', auth='user', methods=['POST'], csrf=False)
    def set_supply(self, ingredient, supplier=None, cost=None):
        """An ingredient's preferred supplier and price per portion."""
        config = self._branch({'manager'})
        product = request.env['product.product'].sudo().search([('gebeta_ingredient_key', '=', ingredient)], limit=1)
        if not product:
            raise UserError(_('Unknown ingredient.'))
        product.gebeta_set_supply(config.gebeta_find_supplier(supplier) if supplier else None, cost)
        return self._answer(config)

    @http.route('/gebeta/purchase/create', type='json', auth='user', methods=['POST'], csrf=False)
    def create(self, supplier, lines, confirm=False):
        config = self._branch({'manager'})
        po = config.gebeta_purchase(config.gebeta_find_supplier(supplier), lines, confirm=bool(confirm))
        return {**self._answer(config), 'order': po.name}

    @http.route('/gebeta/purchase/confirm', type='json', auth='user', methods=['POST'], csrf=False)
    def confirm(self, id):
        config = self._branch({'manager'})
        po = self._order(config, id)
        if po.gebeta_state() != 'draft':
            raise UserError(_('This order is already confirmed or cancelled.'))
        po.button_confirm()
        return self._answer(config)

    @http.route('/gebeta/purchase/cancel', type='json', auth='user', methods=['POST'], csrf=False)
    def cancel(self, id):
        config = self._branch({'manager'})
        po = self._order(config, id)
        if any(l.qty_received for l in po.order_line):
            raise UserError(_('Part of this order has arrived, so it can’t be cancelled. Record that nothing more is coming instead.'))
        po.button_cancel()
        return self._answer(config)

    @http.route('/gebeta/purchase/receive', type='json', auth='user', methods=['POST'], csrf=False)
    def receive(self, id, lines, final=False):
        """Goods arrived: what came in goes into stock."""
        config = self._branch({'kitchen', 'manager'})
        po = self._order(config, id)
        if po.gebeta_state() not in ('ordered', 'partial'):
            raise UserError(_('Only a confirmed order can be received.'))
        config.gebeta_receive(po, lines, final=bool(final))
        return self._answer(config)
