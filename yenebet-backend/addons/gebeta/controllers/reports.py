"""Reports API (stage 5). Managers only."""

from odoo import http

from .main import _staff
from .service import _need


class GebetaReports(http.Controller):
    @http.route('/gebeta/report', type='json', auth='user', methods=['POST'], csrf=False)
    def report(self, days=1):
        user = _staff()
        _need(user, {'manager'})
        return user.gebeta_branch_id.sudo().gebeta_report(days)
