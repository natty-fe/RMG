"""What every open screen asks for every few seconds.

One request instead of three: the app says which versions it already has and gets back only what
changed, so a phone on mobile data sends a few hundred bytes while nothing is happening.
"""

from odoo import http
from odoo.http import request

from ..models.access import same
from ..models.kitchen_stock import fingerprint
from .main import _branch, _floor, _is_staff, _staff, public_input
from .service import _guest_tickets, _need, _table, answer


class GebetaSync(http.Controller):
    @http.route('/gebeta/poll', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def poll(self, branch=None, table=None, visit=None, tickets=None, stamps=None):
        """`who` lets a device that thinks it is signed in find out that its session has ended."""
        user = request.env.user
        staff = _is_staff(user)
        config = user.gebeta_branch_id.sudo() if staff else _branch(branch or '')
        stamps = stamps if isinstance(stamps, dict) else {}
        out = {'who': 'staff' if staff else 'public', 'stamps': {}}

        guest_table, mine = None, []
        if not staff:
            mine = _guest_tickets(config, tickets)
            if table:
                guest_table = _table(config, table)
                if not guest_table.gebeta_visit_visible(visit):
                    moved_to = config.floor_ids.mapped('table_ids').filtered(
                        lambda candidate: candidate.id != guest_table.id
                        and candidate.active
                        and candidate.gebeta_visit_state == 'active'
                        and same(candidate.gebeta_visit, visit)
                    )[:1]
                    if moved_to:
                        out.update({'visit': 'moved', 'movedTo': moved_to.gebeta_key})
                    else:
                        out['visit'] = 'ended'
                    guest_table = None
                elif guest_table.gebeta_visit_state == 'closing':
                    out['visit'] = 'closing'
                else:
                    out['visit'] = 'active'
        floor = _floor(config, user if staff else None, guest_table=guest_table if not staff else None)
        out['stamps']['floor'] = floor['stamp']
        if floor['stamp'] != stamps.get('floor'):
            out['floor'] = floor
        if staff or guest_table or mine:
            service = answer(config, user)['service'] if staff else answer(config, table=guest_table, tickets=mine)['service']
            stamp = fingerprint(service)
            out['stamps']['service'] = stamp
            if stamp != stamps.get('service'):
                out['service'] = service

        catalogue = config.gebeta_catalogue()
        out['stamps']['catalogue'] = catalogue['stamp']
        if catalogue['stamp'] != stamps.get('catalogue'):
            out['catalogue'] = catalogue
        return out

    @http.route('/gebeta/branches', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def branches(self, key=None):
        """The public directory, or public profile for an active restaurant QR link."""
        if isinstance(key, str) and key and len(key) <= 40:
            branch = request.env['pos.config'].sudo().search([
                ('gebeta_key', '=', key), ('module_pos_restaurant', '=', True),
            ], limit=1)
            return [branch.gebeta_public()] if branch and branch.active else []
        found = request.env['pos.config'].sudo().search([('gebeta_key', '!=', False), ('module_pos_restaurant', '=', True), ('gebeta_listed', '=', True)], order='name')
        return [b.gebeta_public() for b in found]

    @http.route('/gebeta/settings/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_settings(self, settings):
        user = _staff()
        _need(user, {'manager'})
        return user.gebeta_branch_id.sudo().gebeta_save_settings(settings)

    @http.route('/gebeta/stations/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_stations(self, stations):
        user = _staff()
        _need(user, {'manager'})
        return user.gebeta_branch_id.sudo().gebeta_save_stations(stations)

    @http.route('/gebeta/health', type='http', auth='public', methods=['GET'], csrf=False)
    def health(self):
        """For uptime monitoring: a database failure makes this fail too, with a 500."""
        request.env.cr.execute('SELECT 1')
        return request.make_response('{"ok": true}', [('Content-Type', 'application/json')])
