"""Menu and stock API (stage 4).

* Anyone may read the menu, the ingredients and how much of each is left (guests see what's sold out).
* Managers edit dishes (with photos) and ingredients.
* Managers adjust stock; kitchen staff and baristas submit physical counts and issue reports for managers.
Every change answers with the whole catalogue, so the app simply replaces its copy.
"""

from odoo import _, http
from odoo.exceptions import UserError
from odoo.http import request

from ..models.kitchen_stock import b64_image
from .main import _branch, _is_staff, _staff, public_input
from .service import _need


class GebetaMenuStock(http.Controller):
    def _branch_for(self, roles):
        user = _staff()
        _need(user, roles)
        return user.gebeta_branch_id.sudo()

    @http.route('/gebeta/menu', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def menu(self, branch=None):
        user = request.env.user
        config = user.gebeta_branch_id.sudo() if _is_staff(user) and not branch else _branch(branch or '')
        return config.gebeta_catalogue()

    @http.route(['/gebeta/menu/photo/<string:branch>/<string:key>', '/gebeta/menu/photo/<string:branch>/<string:key>/<int:index>'], type='http', auth='public', methods=['GET'])
    def photo(self, branch, key, index=None, **_kw):
        config = request.env['pos.config'].sudo().search([('gebeta_key', '=', branch)], limit=1)
        product = request.env['product.product'].sudo().with_context(active_test=False).search([('gebeta_key', '=', key), ('gebeta_branch_id', '=', config.id)], limit=1) if config else None
        data = b64_image(product, index) if product else None
        if not data:
            return request.not_found()
        kind = 'image/png' if data[:8] == b'\x89PNG\r\n\x1a\n' else 'image/webp' if data[8:12] == b'WEBP' else 'image/jpeg'
        # The address carries a version, so browsers may keep the photo for a long time
        return request.make_response(data, [('Content-Type', kind), ('Cache-Control', 'public, max-age=31536000, immutable')])

    @http.route('/gebeta/menu/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_dish(self, item):
        config = self._branch_for({'manager'})
        request.env['product.product'].gebeta_save_dish(item, config)
        return config.gebeta_catalogue()

    @http.route('/gebeta/menu/delete', type='json', auth='user', methods=['POST'], csrf=False)
    def delete_dish(self, id):
        config = self._branch_for({'manager'})
        request.env['product.product'].gebeta_delete_dish(id, config)
        return config.gebeta_catalogue()

    @http.route('/gebeta/ingredient/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_ingredient(self, ingredient, start=None):
        config = self._branch_for({'manager'})
        request.env['product.product'].gebeta_save_ingredient(ingredient, config, start=start)
        return config.gebeta_catalogue()

    @http.route('/gebeta/ingredient/delete', type='json', auth='user', methods=['POST'], csrf=False)
    def delete_ingredient(self, id):
        config = self._branch_for({'manager'})
        users = request.env['product.product'].gebeta_delete_ingredient(id, config)
        return {**config.gebeta_catalogue(), 'usedBy': users}

    @http.route('/gebeta/stock/set', type='json', auth='user', methods=['POST'], csrf=False)
    def set_stock(self, ingredient, qty):
        """Only managers may post a physical stock adjustment."""
        config = self._branch_for({'manager'})
        product = request.env['product.product'].gebeta_ingredient_of(config, ingredient)
        if not product:
            raise UserError(_('Unknown ingredient.'))
        product.gebeta_count(float(qty), config.gebeta_warehouse())
        return config.gebeta_catalogue()

    @http.route('/gebeta/stock/report', type='json', auth='user', methods=['POST'], csrf=False)
    def report_stock(self, ingredient, kind, counted=None, note=''):
        config = self._branch_for({'kitchen', 'barista', 'manager'})
        product = request.env['product.product'].gebeta_ingredient_of(config, ingredient)
        if not product:
            raise UserError(_('Unknown ingredient.'))
        if kind not in {'low', 'missing', 'damaged', 'other'}:
            raise UserError(_('Choose a valid report type.'))
        qty = max(0, float(counted or 0))
        report = request.env['gebeta.stock.report'].sudo().create({
            'config_id': config.id, 'product_id': product.id, 'kind': kind,
            'counted_qty': qty, 'note': (note or '')[:500], 'reported_by': request.env.user.id,
        })
        return report.gebeta_data()

    @http.route('/gebeta/stock/reports', type='json', auth='user', methods=['POST'], csrf=False)
    def stock_reports(self, state='open'):
        config = self._branch_for({'manager'})
        reports = request.env['gebeta.stock.report'].sudo().search([
            ('config_id', '=', config.id), ('state', '=', state)
        ], limit=100)
        return {'reports': [r.gebeta_data() for r in reports]}

    @http.route('/gebeta/stock/report/resolve', type='json', auth='user', methods=['POST'], csrf=False)
    def resolve_stock_report(self, report):
        config = self._branch_for({'manager'})
        row = request.env['gebeta.stock.report'].sudo().search([('id', '=', int(report)), ('config_id', '=', config.id)], limit=1)
        if not row:
            raise UserError(_('Report not found.'))
        row.state = 'resolved'
        return {'reports': [r.gebeta_data() for r in request.env['gebeta.stock.report'].sudo().search([('config_id', '=', config.id), ('state', '=', 'open')], limit=100)]}
