"""Joining a table, trusted devices and PINs. See models/access.py."""

from datetime import timedelta

from odoo import _, fields, http
from odoo.exceptions import AccessDenied, AccessError, UserError
from odoo.http import request

from ..models.access import VISIT_MAX_AGE, client_ip, same
from .main import _branch, _staff, public_input
from .service import _hit, _need, _table


class GebetaAccess(http.Controller):
    # --- Guests ----------------------------------------------------------------------------------
    @http.route('/gebeta/table/join', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def join(self, branch, table, secret=None, code=None, visit=None):
        """A phone scanned the table's QR code. Answers with its visit, or `needCode` if the table
        already has an order and this phone isn't part of it."""
        ip = client_ip()
        _hit(f'join:{ip}', 120, 600)
        config = _branch(branch)
        config.gebeta_lock_branch()
        t = _table(config, table, staff=False)
        closing = t.gebeta_visit_state == 'closing'
        busy = t.gebeta_busy()
        reserved = t.gebeta_visit_reserved()
        if closing and busy:
            # A table with an unsettled bill cannot remain freed, even if it was marked
            # closing before the unpaid-bill reservation rule was applied.
            t.write({'gebeta_visit_state': 'active', 'gebeta_freed_at': False})
            closing = False
        if same(t.gebeta_visit, visit) and t.gebeta_visit_visible(visit):
            return {
                'visit': t.gebeta_visit,
                'code': t.gebeta_visit_code,
                'closing': closing,
                'service': config.gebeta_service(staff=False, table=t, tickets=[]),
            }
        if not same(t.gebeta_secret, secret):
            raise AccessError(_('This QR code isn’t valid. Ask your waiter.'))
        returning_guest = closing and same(t.gebeta_visit, visit) and t.gebeta_visit_visible(visit)
        if returning_guest:
            return {
                'visit': t.gebeta_visit,
                'code': t.gebeta_visit_code,
                'closing': True,
                'service': config.gebeta_service(staff=False, table=t, tickets=[]),
            }
        takeover = closing
        expired = bool(t.gebeta_visit_at and fields.Datetime.now() - t.gebeta_visit_at > VISIT_MAX_AGE and not reserved)
        mismatched_existing_visit = bool(not expired and t.gebeta_visit and visit and not same(t.gebeta_visit, visit))
        if closing or expired:
            # A new seated party replaces the previous visit immediately. Its open work
            # remains in the staff history, but the new guest gets a separate bill.
            t.gebeta_end_visit()
            takeover = True
        same_visit = same(t.gebeta_visit, visit)
        visit_age = fields.Datetime.now() - t.gebeta_visit_at if t.gebeta_visit_at else None
        if same_visit and visit_age and (visit_age <= timedelta(hours=6) or reserved):
            return {
                'visit': t.gebeta_visit,
                'code': t.gebeta_visit_code,
                'service': config.gebeta_service(staff=False, table=t, tickets=[]),
            }
        t.gebeta_open_visit()
        if (reserved or mismatched_existing_visit) and not takeover:
            if not code:
                return {'needCode': True}
            _hit(f'code:{t.id}:{ip}', 8, 600)
            if not same(t.gebeta_visit_code, code):
                return {'needCode': True, 'wrong': True}
        return {
            'visit': t.gebeta_visit,
            'code': t.gebeta_visit_code,
            'service': config.gebeta_service(staff=False, table=t, tickets=[]),
        }

    # --- Trusted devices and PINs ----------------------------------------------------------------
    @http.route('/gebeta/device/trust', type='json', auth='user', methods=['POST'], csrf=False)
    def trust(self, name=None):
        """A manager marks the device in their hand as a shared staff device."""
        user = _staff()
        _need(user, {'manager'})
        return {'device': request.env['gebeta.device'].gebeta_enrol(user.gebeta_branch_id.sudo(), name, user)}

    @http.route('/gebeta/devices', type='json', auth='user', methods=['POST'], csrf=False)
    def devices(self):
        """The branch's trusted devices, with when each was last used."""
        user = _staff()
        _need(user, {'manager'})
        return {'devices': request.env['gebeta.device'].gebeta_list(user.gebeta_branch_id.sudo())}

    @http.route('/gebeta/device/revoke', type='json', auth='user', methods=['POST'], csrf=False)
    def revoke(self, id):
        """A lost or replaced tablet stops being trusted: PINs no longer work on it."""
        user = _staff()
        _need(user, {'manager'})
        config = user.gebeta_branch_id.sudo()
        device = request.env['gebeta.device'].sudo().search([('id', '=', int(id) if str(id).isdigit() else 0), ('config_id', '=', config.id)], limit=1)
        if not device:
            raise UserError(_('Unknown device.'))
        device.active = False
        return {'devices': request.env['gebeta.device'].gebeta_list(config)}

    @http.route('/gebeta/pin/set', type='json', auth='user', methods=['POST'], csrf=False)
    def set_pin(self, pin):
        _staff().gebeta_set_pin(pin)
        return True

    @http.route('/gebeta/login/pin', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def login_pin(self, staff_id='', pin='', device=''):
        """Staff switching user on a trusted device."""
        login = (staff_id or '').strip().upper()
        if not login or not pin or not device:
            return None
        try:
            request.session.authenticate(request.db, {'login': login, 'pin': pin, 'device': device, 'type': 'gebeta_pin'})
        except AccessDenied:
            return None
        request.update_env(user=request.session.uid)
        user = request.env.user
        if not user.gebeta_roles():
            request.session.logout(keep_db=True)
            return None
        return user.gebeta_profile()
