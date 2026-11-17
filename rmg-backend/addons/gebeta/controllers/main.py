"""JSON API for the Gebeta app.

Every route takes and returns JSON-RPC (Odoo's `type='json'`). The app reaches them through its
own site at /odoo/gebeta/..., so Odoo's session cookie is first-party.

Permissions are decided here and in the models, never in the browser:
* anyone (guests scanning a table QR code) may read a branch's areas and tables;
* signed-in staff also get waiter assignments, the staff list and active table party codes;
* only managers get each table's QR secret, which they print on the table's card;
* waiters, kitchen and cashiers may only mark tables for cleaning or clean again;
* managers may change everything on their own branch's floor.
"""

import functools
import base64
import hashlib
import json
import logging
import re
import secrets

import psycopg2

from odoo import _, http
from odoo.exceptions import AccessDenied, AccessError, UserError, ValidationError
from odoo.http import request

_logger = logging.getLogger(__name__)

STAFF_SERVICE = {None, 'available', 'cleaning'}  # what non-managers may set a table to


def public_input(endpoint):
    """For routes anyone can call: input of the wrong shape (a list where a word belongs, a missing
    field) is answered with a plain error rather than whatever Python raised deep inside."""
    @functools.wraps(endpoint)
    def wrapper(*args, **kwargs):
        try:
            return endpoint(*args, **kwargs)
        except (TypeError, ValueError, AttributeError, KeyError, IndexError, psycopg2.ProgrammingError, psycopg2.DataError) as e:
            _logger.warning('Gebeta: %s refused malformed input: %r', endpoint.__name__, e)
            raise UserError(_('Check what was sent and try again.')) from None
    return wrapper


def _branch(key):
    if not isinstance(key, str):
        raise UserError(_('Unknown branch.'))
    config = request.env['pos.config'].sudo().search([('gebeta_key', '=', key), ('module_pos_restaurant', '=', True)], limit=1)
    if not config:
        raise UserError(_('Unknown branch.'))
    return config


def _staff():
    """The signed-in Gebeta staff member, or an AccessError."""
    user = request.env.user
    if user._is_public() or not user.gebeta_staff_id or not user.gebeta_branch_id:
        raise AccessError(_('This account is not set up as Gebeta staff.'))
    return user


def staff_branch(required_roles=None):
    """Single gate for staff access to the current user's branch."""
    user = _staff()
    if required_roles:
        allowed = set(user.gebeta_roles())
        if not allowed.intersection(required_roles):
            raise AccessError(_('Your role can’t do this.'))
    return user, user.gebeta_branch_id.sudo()


def _is_staff(user):
    return not user._is_public() and bool(user.gebeta_staff_id and user.gebeta_branch_id)


def _floor(config, user=None, guest_table=None):
    """The branch's floor in the shapes the app's store uses."""
    floors = config.floor_ids.filtered('active').sorted(lambda f: (f.sequence, f.id))
    tables = floors.mapped('table_ids').filtered('active').sorted(lambda t: (t.floor_id.sequence, t.table_number, t.id))
    data = {
        'areas': [f.gebeta_area() for f in floors if f.gebeta_key],
        'tables': [t.gebeta_table() for t in tables if t.gebeta_key],
        'assignments': {},
        'staff': None,
    }
    # Who serves which table, and the staff list, are for the branch's own staff only
    if user and user.gebeta_branch_id == config:
        for t in tables.filtered(lambda t: t.gebeta_key and t.gebeta_waiter_id.gebeta_staff_id):
            data['assignments'].setdefault(t.gebeta_waiter_id.gebeta_staff_id, []).append(t.gebeta_key)
        data['staff'] = request.env['res.users'].gebeta_directory(config)
        data['stations'] = config.gebeta_station_map()
        # Managers print each table's QR secret
        manager = 'manager' in user.gebeta_roles()
        by_key = {t.gebeta_key: t for t in tables if t.gebeta_key}
        for t in data['tables']:
            record = by_key[t['id']]
            if manager:
                # Older Odoo databases may not have passed through the table-secret migration.
                # Give those tables a stable secret before rendering their QR codes.
                if not record.gebeta_secret:
                    record.sudo().write({'gebeta_secret': secrets.token_urlsafe(16)})
                t['secret'] = record.gebeta_secret
            if record.gebeta_visit_code and record.gebeta_status == 'available':
                t['code'] = record.gebeta_visit_code
    elif guest_table and guest_table.gebeta_waiter_id:
        # A guest gets only the profile of the waiter assigned to their own table.
        waiter = guest_table.sudo().gebeta_waiter_id
        if waiter.active and waiter.gebeta_staff_id:
            data['assignments'] = {waiter.gebeta_staff_id: [guest_table.gebeta_key]}
            data['staff'] = [waiter.gebeta_public_profile()]
    # A fingerprint of the answer, so the app only redraws when something really changed
    data['stamp'] = hashlib.sha1(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()
    return data


class GebetaController(http.Controller):
    # ----------------------------------------------------------------------------------------
    # Sign-in
    # ----------------------------------------------------------------------------------------
    @http.route('/gebeta/login', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def login(self, staff_id='', password=''):
        """Staff ID + password. Returns the person's profile, or None if either is wrong.
        Odoo's own login throttling applies, so repeated wrong passwords are slowed down."""
        login = (staff_id or '').strip().upper()
        if not login or not password:
            return None
        try:
            request.session.authenticate(request.db, {'login': login, 'password': password, 'type': 'password'})
        except AccessDenied:
            return None
        request.update_env(user=request.session.uid)
        user = request.env.user
        if not user.gebeta_staff_id or not user.gebeta_branch_id or not user.gebeta_roles():
            # A real Odoo user, but not Gebeta staff: don't leave them signed in here
            request.session.logout(keep_db=True)
            return None
        return user.gebeta_profile()

    @http.route('/gebeta/logout', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def logout(self):
        request.session.logout(keep_db=True)
        return True

    @http.route('/gebeta/me', type='json', auth='user', methods=['POST'], csrf=False)
    def me(self):
        return _staff().gebeta_profile()

    @http.route('/gebeta/me/update', type='json', auth='user', methods=['POST'], csrf=False)
    def update_me(self, name=''):
        user = _staff()
        clean = re.sub(r'\s+', ' ', str(name or '').strip())
        if not clean or len(clean) > 60:
            raise UserError(_('Use a name of 1 to 60 characters.'))
        if clean != user.name:
            user.sudo().write({'name': clean})
        return {'name': user.name}

    @http.route('/gebeta/me/photo', type='json', auth='user', methods=['POST'], csrf=False)
    def update_my_photo(self, photo=None):
        user = _staff()
        encoded = None
        if photo is not None:
            match = re.fullmatch(r'data:image/webp;base64,([A-Za-z0-9+/=]+)', str(photo))
            if not match or len(photo) > 220000:
                raise UserError(_('Profile photos must be small WebP images.'))
            try:
                raw = base64.b64decode(match.group(1), validate=True)
            except (ValueError, TypeError):
                raise UserError(_('Choose a valid profile photo.')) from None
            if len(raw) > 160000 or not raw.startswith(b'RIFF') or raw[8:12] != b'WEBP':
                raise UserError(_('Choose a valid profile photo.'))
            encoded = match.group(1)
        user.sudo().write({'gebeta_photo': encoded})
        return {'photo': f'data:image/webp;base64,{encoded}' if encoded else None}

    # ----------------------------------------------------------------------------------------
    # Floor
    # ----------------------------------------------------------------------------------------
    @http.route('/gebeta/floor', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def floor(self, branch=None):
        user = request.env.user
        staff = _is_staff(user)
        config = user.gebeta_branch_id.sudo() if staff and not branch else _branch(branch or '')
        return _floor(config, user if staff else None)

    @http.route('/gebeta/floor/apply', type='json', auth='user', methods=['POST'], csrf=False)
    def floor_apply(self, changes=None):
        """Applies a batch of floor changes from the app. Each change is tried on its own, so one
        refused change doesn't block the rest. Answers with the floor as it now is and the
        reasons for anything refused."""
        user = _staff()
        config = user.gebeta_branch_id.sudo()
        manager = 'manager' in user.gebeta_roles()
        changes = changes or {}
        refused = []

        Floor = request.env['restaurant.floor'].sudo()
        Table = request.env['restaurant.table'].sudo()
        floors = lambda: config.floor_ids.filtered('active')  # noqa: E731
        floor_by_key = lambda key: floors().filtered(lambda f: f.gebeta_key == key)[:1]  # noqa: E731
        table_by_key = lambda key: floors().mapped('table_ids').filtered(lambda t: t.gebeta_key == key)[:1]  # noqa: E731

        def attempt(fn, what):
            try:
                with request.env.cr.savepoint():
                    fn()
            except (UserError, ValidationError, AccessError) as e:
                refused.append(f'{what}: {e.args[0] if e.args else e}')
            except Exception:
                _logger.exception('Gebeta floor change failed: %s', what)
                refused.append(f'{what}: {_("could not be saved")}')

        def manager_only():
            if not manager:
                raise AccessError(_('Only a manager can do this.'))

        # Areas first, so new tables can go into new areas
        areas = changes.get('areas') or {}
        for area in areas.get('upsert') or []:
            def save_area(area=area):
                manager_only()
                name = area.get('name') or None
                existing = floor_by_key(area['id'])
                vals = {'gebeta_custom': bool(name)}
                if name:
                    vals.update(name=name.get('en') or area['id'], gebeta_name_am=name.get('am') or name.get('en'))
                if existing:
                    existing.write(vals)
                else:
                    vals.setdefault('name', area['id'])
                    Floor.create({**vals, 'gebeta_key': area['id'], 'pos_config_ids': [(4, config.id)], 'sequence': len(floors()) + 1})
            attempt(save_area, _('Area %s', area.get('id')))

        # Tables
        tables = changes.get('tables') or {}
        for t in tables.get('upsert') or []:
            def save_table(t=t):
                existing = table_by_key(t['id'])
                if not manager:
                    # Staff may only switch a table between available and cleaning
                    if not existing:
                        raise AccessError(_('Only a manager can add tables.'))
                    before = existing.gebeta_table()
                    others_changed = any(before.get(k) != t.get(k) for k in ('name', 'area', 'seats', 'shape', 'x', 'y', 'w', 'h'))
                    if others_changed or t.get('service') not in STAFF_SERVICE or before['service'] not in STAFF_SERVICE:
                        raise AccessError(_('Only a manager can change this table.'))
                    previous_service = existing.gebeta_status
                    next_service = t.get('service') or 'available'
                    existing.write({'gebeta_status': next_service})
                    if previous_service == 'cleaning' and next_service == 'available':
                        existing.gebeta_prepare_next_visit()
                    return
                floor = floor_by_key(t.get('area'))
                if not floor:
                    raise UserError(_('Unknown area.'))
                vals = {
                    'gebeta_name': t.get('name'),
                    'table_number': Table.gebeta_number(t.get('name')),
                    'floor_id': floor.id,
                    'seats': int(t.get('seats') or 1),
                    'shape': t.get('shape') or 'square',
                    'gebeta_status': t.get('service') or 'available',
                }
                if t.get('x') is not None and t.get('y') is not None and t.get('w') and t.get('h'):
                    vals.update(position_h=t['x'], position_v=t['y'], width=t['w'], height=t['h'], gebeta_placed=True)
                else:
                    vals['gebeta_placed'] = False
                if existing:
                    previous_service = existing.gebeta_status
                    existing.write(vals)
                    if previous_service == 'cleaning' and vals['gebeta_status'] == 'available':
                        existing.gebeta_prepare_next_visit()
                else:
                    Table.create({**vals, 'gebeta_key': t['id'], 'gebeta_secret': secrets.token_urlsafe(16)})
            attempt(save_table, _('Table %s', t.get('name') or t.get('id')))

        for key in tables.get('remove') or []:
            def remove_table(key=key):
                manager_only()
                table = table_by_key(key)
                if not table:
                    return
                # Guests still at the table (an open bill or food on its way) keep it in place
                busy = request.env['pos.order'].sudo().search_count([('table_id', '=', table.id), ('state', '=', 'draft')]) or                     request.env['gebeta.ticket'].sudo().search_count([('table_id', '=', table.id), ('status', 'in', ('pending', 'accepted', 'preparing', 'ready'))])
                if busy:
                    raise UserError(_('This table has an open order. Settle it first.'))
                # Archived, not deleted: past bills and the accounts still point at it, and Odoo
                # won't delete a table while the day's POS session is open
                table.write({'active': False, 'gebeta_waiter_id': False})
            attempt(remove_table, _('Remove table %s', key))

        for key in areas.get('remove') or []:
            def remove_area(key=key):
                manager_only()
                floor = floor_by_key(key)
                if not floor:
                    return
                if floor.table_ids.filtered('active'):
                    raise UserError(_('Move its tables to another area first.'))
                if len(floors()) < 2:
                    raise UserError(_('A branch needs at least one area.'))
                floor.active = False  # archived for the same reason as tables
            attempt(remove_area, _('Remove area %s', key))

        # Waiter assignments: { table key: staff ID or null }
        for key, staff_id in (changes.get('assignments') or {}).items():
            def assign(key=key, staff_id=staff_id):
                manager_only()
                table = table_by_key(key)
                if not table:
                    raise UserError(_('Unknown table.'))
                waiter = request.env['res.users'].sudo()
                if staff_id:
                    waiter = waiter.search([('gebeta_staff_id', '=', staff_id), ('gebeta_branch_id', '=', config.id)], limit=1)
                    if not waiter or 'waiter' not in waiter.gebeta_roles():
                        raise UserError(_('That person is not a waiter in this branch.'))
                table.gebeta_waiter_id = waiter
            attempt(assign, _('Assign table %s', key))

        return {'floor': _floor(config, user), 'refused': refused}
