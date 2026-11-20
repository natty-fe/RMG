"""Joining a table, trusted devices and PINs. See models/access.py."""

import hashlib
import secrets
from datetime import timedelta

from odoo import _, fields, http
from odoo.exceptions import AccessDenied, AccessError, UserError
from odoo.http import request

from ..models.access import VISIT_MAX_AGE, client_ip, same
from .main import _branch, _staff, public_input
from .service import _hit, _need, _table


class GebetaAccess(http.Controller):
    # --- Guests ----------------------------------------------------------------------------------
    @http.route('/gebeta/table/status', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def table_status(self, branch, table, secret=None):
        """Tell a freshly scanned guest whether another party is already at this table."""
        ip = client_ip()
        _hit(f'join:{ip}', 120, 600)
        config = _branch(branch)
        t = _table(config, table, staff=False)
        if not same(t.gebeta_secret, secret):
            raise AccessError(_('This QR code is not valid. Ask your waiter.'))
        parties = request.env['gebeta.party'].sudo().search([
            ('table_id', '=', t.id), ('state', 'in', ('active', 'closing')),
        ])
        has_active_visit = t.gebeta_status not in ('cleaning', 'out') and any(
            t.gebeta_visit_visible(party.token) for party in parties
        )
        if not has_active_visit and t.gebeta_visit and t.gebeta_status not in ('cleaning', 'out'):
            has_active_visit = t.gebeta_visit_visible(t.gebeta_visit)
        return {'hasActiveVisit': bool(has_active_visit)}

    @http.route('/gebeta/table/join', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def join(self, branch, table, secret=None, visit=None, code=None, device_key=None, separate=False):
        """A phone scanned the table's QR code and joins its current visit."""
        ip = client_ip()
        _hit(f'join:{ip}', 120, 600)
        config = _branch(branch)
        config.gebeta_lock_branch()
        t = _table(config, table, staff=False)
        request.env.cr.execute('SELECT id FROM restaurant_table WHERE id = %s FOR UPDATE', [t.id])
        t.invalidate_recordset()
        closing = t.gebeta_visit_state == 'closing'
        busy = t.gebeta_busy()
        reserved = t.gebeta_visit_reserved()
        if closing and busy:
            # A table with an unsettled bill cannot remain freed, even if it was marked
            # closing before the unpaid-bill reservation rule was applied.
            t.write({'gebeta_visit_state': 'active', 'gebeta_freed_at': False})
            closing = False
        if not same(t.gebeta_secret, secret):
            raise AccessError(_('This QR code isn’t valid. Ask your waiter.'))
        Party = request.env['gebeta.party'].sudo()
        existing_party = Party.search([('table_id', '=', t.id), ('token', '=', visit), ('state', 'in', ('active', 'closing'))], limit=1) if visit else Party
        if existing_party and t.gebeta_shared and t.gebeta_visit_visible(existing_party.token):
            return {
                'visit': existing_party.token,
                'partyLabel': existing_party.label,
                'shared': True,
                'closing': existing_party.state == 'closing',
                'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=existing_party.token),
            }
        if visit and t.gebeta_shared:
            merged_party = Party.search([('table_id', '=', t.id), ('token', '=', visit), ('state', '=', 'merged')], limit=1)
            if merged_party and merged_party.merged_into:
                target_party = Party.search([('table_id', '=', t.id), ('token', '=', merged_party.merged_into), ('state', 'in', ('active', 'closing'))], limit=1)
                if target_party and t.gebeta_visit_visible(target_party.token):
                    return {
                        'visit': target_party.token,
                        'partyLabel': target_party.label,
                        'shared': True,
                        'closing': target_party.state == 'closing',
                        'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=target_party.token),
                    }
        if not separate and same(t.gebeta_visit, visit) and t.gebeta_visit_visible(visit):
            return {
                'visit': t.gebeta_visit,
                'code': t.gebeta_visit_code,
                'closing': closing,
                'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=t.gebeta_visit),
            }
        if t.gebeta_status == 'cleaning':
            raise UserError(_('This table is being prepared. Please ask the waiter.'))
        existing_visit = bool(t.gebeta_visit)
        expired = bool(t.gebeta_visit_at and fields.Datetime.now() - t.gebeta_visit_at > VISIT_MAX_AGE and not reserved)
        if closing or expired:
            # A new seated party replaces the previous visit immediately. Its open work
            # remains in the staff history, but the new guest gets a separate bill.
            t.gebeta_end_visit()
            existing_visit = False
        if t.gebeta_shared:
            if separate:
                t.gebeta_open_visit()
                return self._create_separate_party(Party, config, t, device_key)
            if code:
                if not same(t.gebeta_visit_code, str(code).strip()):
                    return {'needCode': True, 'wrong': True}
                _hit(f'code:{t.id}:{ip}', 8, 600)
                if not t.gebeta_visit:
                    t.gebeta_open_visit()
                return {'visit': t.gebeta_visit, 'code': t.gebeta_visit_code,
                        'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=t.gebeta_visit)}
            if not t.gebeta_visit:
                t.gebeta_open_visit()
                return {'visit': t.gebeta_visit, 'code': t.gebeta_visit_code,
                        'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=t.gebeta_visit)}
            return {'needCode': True}
        same_visit = same(t.gebeta_visit, visit)
        visit_age = fields.Datetime.now() - t.gebeta_visit_at if t.gebeta_visit_at else None
        if same_visit and visit_age and (visit_age <= timedelta(hours=6) or reserved):
            return {
                'visit': t.gebeta_visit,
                'code': t.gebeta_visit_code,
                'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=t.gebeta_visit),
            }
        t.gebeta_open_visit()
        if separate:
            t.write({'gebeta_shared': True})
            return self._create_separate_party(Party, config, t, device_key)
        if existing_visit:
            if not code:
                return {'needCode': True}
            _hit(f'code:{t.id}:{ip}', 8, 600)
            if not same(t.gebeta_visit_code, str(code).strip()):
                return {'needCode': True, 'wrong': True}
        return {
            'visit': t.gebeta_visit,
            'code': t.gebeta_visit_code,
            'service': config.gebeta_service(staff=False, table=t, tickets=[], visit=t.gebeta_visit),
        }

    @staticmethod
    def _create_separate_party(Party, config, table, device_key):
        """Create a private numbered seat only for a guest who chooses separate ordering."""
        raw_device_key = str(device_key or '').strip()
        if not raw_device_key or len(raw_device_key) < 20 or len(raw_device_key) > 100:
            raise UserError(_('Reload the page and scan the table QR code again.'))
        device_hash = hashlib.sha256(raw_device_key.encode('utf-8')).hexdigest()
        party = Party.search([('table_id', '=', table.id), ('device_hash', '=', device_hash), ('state', '=', 'active')], limit=1)
        if not party:
            active_parties = Party.search([('table_id', '=', table.id), ('state', '=', 'active')])
            used = {int(item.label[5:]) for item in active_parties if item.label.startswith('Seat ') and item.label[5:].isdigit()}
            index = 1
            while index in used:
                index += 1
            party = Party.create({
                'config_id': config.id,
                'table_id': table.id,
                'token': secrets.token_urlsafe(24),
                'label': f'Seat {index}',
                'device_hash': device_hash,
            })
            request.env['gebeta.request'].sudo().create({
                'config_id': config.id,
                'table_id': table.id,
                'visit_token': party.token,
                'kind': 'seat',
            })
        return {
            'visit': party.token,
            'partyLabel': party.label,
            'shared': True,
            'service': config.gebeta_service(staff=False, table=table, tickets=[], visit=party.token),
        }

    @http.route('/gebeta/table/shared', type='json', auth='user', methods=['POST'], csrf=False)
    def set_shared(self, table, shared=False):
        """Waiters mark a physical table as shared when separate parties sit together."""
        user = _staff()
        _need(user, {'waiter'})
        if set(user.gebeta_roles()) & {'manager', 'owner'}:
            raise AccessError(_('Only a waiter can change shared-table mode.'))
        config = user.gebeta_branch_id.sudo()
        t = _table(config, table)
        config.gebeta_lock_branch()
        request.env.cr.execute('SELECT id FROM restaurant_table WHERE id = %s FOR UPDATE', [t.id])
        t.invalidate_recordset()
        if shared and t.gebeta_status in ('cleaning', 'out'):
            raise UserError(_('A table must be available before it can be marked shared.'))
        Party = request.env['gebeta.party'].sudo()
        active_parties = Party.search_count([('table_id', '=', t.id), ('state', 'in', ('active', 'closing'))])
        if shared and not t.gebeta_shared and (t.gebeta_visit or t.gebeta_busy() or active_parties):
            raise UserError(_('Start shared mode before guests scan the QR code. Clear the current visit first.'))
        if not shared and t.gebeta_shared and active_parties:
            raise UserError(_('Keep shared mode on until all guest parties have paid and the table is cleared.'))
        t.write({'gebeta_shared': bool(shared)})
        return {'shared': t.gebeta_shared, 'table': t.gebeta_table()}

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
