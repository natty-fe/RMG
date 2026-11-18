"""Who may do what without a staff password.

* **Table visits.** The QR code on a table carries a long secret, so table addresses can't be guessed.
  Scanning it joins the table's current visit and gives the phone a visit token, which every guest
  action needs. The first guest receives a four-digit party code; later guests need it to join.
  Clearing the table ends the visit and its code.
* **Rate limits.** Counted in the database so every Odoo worker shares them.
* **Trusted devices and PINs.** A manager marks a shared tablet as trusted. On it, staff switch
  user with their PIN; a PIN is useless on any other device. A device unused for 180 days has to be
  trusted again, and a manager can take the trust away at any time.
"""

import hashlib
import hmac
import json
import re
import secrets
import time
from datetime import timedelta

from odoo import _, api, fields, http, models
from odoo.exceptions import AccessDenied, UserError
from odoo.http import request

PIN_LENGTHS = (4, 6)
VISIT_IDLE = timedelta(hours=6)  # a phone that joined but never ordered
VISIT_MAX_AGE = timedelta(hours=24)  # idle visits with no open work must not revive indefinitely
VISIT_RETURN_WINDOW = timedelta(minutes=30)  # a freed table stays visible to its last guest briefly
DEVICE_IDLE = timedelta(days=180)  # a trusted device unused this long must be trusted again

COMMON_STAFF_PASSWORDS = {
    'password', 'password123', 'password1234', 'passw0rd123', '1234567890', '0123456789',
    '1234512345', '0987654321', '1111111111', '0000000000', 'qwertyuiop', 'qwerty12345',
    '1q2w3e4r5t', 'asdfghjkl1', 'iloveyou12', 'letmein123', 'welcome1234', 'admin12345',
    'administrator', 'abcdefghij', 'changeme123', 'ethiopia1234', 'addisababa1',
    'habesha1234', 'gebeta12345', 'rmg1234567', 'restaurant123', 'manager1234',
    'waiter1234', 'kitchen123', 'cashier123', 'staff12345',
}


def password_problem(password, staff_id=''):
    """Password policy shared by staff account creation and password changes."""
    value = str(password or '')
    lowered = value.lower()
    if len(value) < 6:
        return _('Use a password of at least 6 characters.')
    if len(value) > 72:
        return _('Use a password of at most 72 characters.')
    identifier = str(staff_id or '').strip().lower()
    if identifier and (identifier in lowered or identifier.replace('-', '') in lowered):
        return _('Don’t put the staff ID in the password.')
    if lowered in COMMON_STAFF_PASSWORDS or re.fullmatch(r'(.)\1+', lowered):
        return _('This password is too easy to guess. Pick another.')
    return None


def same(a, b):
    """Constant-time comparison of two secrets."""
    return bool(a) and bool(b) and hmac.compare_digest(str(a), str(b))


def client_ip():
    return request.httprequest.remote_addr or 'unknown'


class IrHttp(models.AbstractModel):
    _inherit = 'ir.http'

    @classmethod
    def _handle_error(cls, exception):
        """RMG's API answers errors with their name and message only. Odoo also sends the Python
        traceback, which tells a stranger how the server is built; it stays in the server log."""
        response = super()._handle_error(exception)
        if request.httprequest.path.startswith('/gebeta/') and isinstance(request.dispatcher, http.JsonRPCDispatcher):
            try:
                body = json.loads(response.get_data())
                body['error']['data']['debug'] = ''
                response.set_data(json.dumps(body))
            except (ValueError, KeyError, TypeError, AttributeError):
                pass
        return response


class GebetaThrottle(models.Model):
    """One row per key and time window; old rows are removed by a scheduled job."""

    _name = 'gebeta.throttle'
    _description = 'Rate limit counter'
    _log_access = False

    key = fields.Char(required=True)
    bucket = fields.Integer(required=True)
    hits = fields.Integer(default=0)

    _sql_constraints = [('key_bucket_unique', 'unique(key, bucket)', 'One counter per key and window.')]

    @api.model
    def gebeta_hit(self, key, limit, seconds, count=True):
        """Counts one attempt, on its own cursor so a refused request still counts. With
        `count=False` it only refuses if one more attempt would be over the limit."""
        if self.env['ir.config_parameter'].sudo().get_param('gebeta.throttle_off'):
            return
        bucket = int(time.time() // seconds) * seconds  # when the window started, in Unix seconds
        with self.env.registry.cursor() as cr:
            if count:
                cr.execute(
                    'INSERT INTO gebeta_throttle (key, bucket, hits) VALUES (%s, %s, 1) '
                    'ON CONFLICT (key, bucket) DO UPDATE SET hits = gebeta_throttle.hits + 1 RETURNING hits',
                    [key[:200], bucket],
                )
                hits = cr.fetchone()[0]
            else:
                cr.execute('SELECT hits FROM gebeta_throttle WHERE key = %s AND bucket = %s', [key[:200], bucket])
                row = cr.fetchone()
                hits = (row[0] if row else 0) + 1
        if hits > limit:
            raise UserError(_('Too many tries. Please wait a few minutes.'))

    @api.model
    def gebeta_prune(self):
        """Scheduled job. Windows are at most an hour, so a window that started over two hours ago
        is finished with."""
        self.env.cr.execute('DELETE FROM gebeta_throttle WHERE bucket < %s', [int(time.time()) - 7200])


class RestaurantTable(models.Model):
    _inherit = 'restaurant.table'

    gebeta_secret = fields.Char('QR secret', copy=False, default=lambda self: secrets.token_urlsafe(16), help='In the table’s QR code')
    gebeta_visit = fields.Char('Current visit', copy=False, index=True)
    gebeta_visit_code = fields.Char('Party join code', copy=False)
    gebeta_shared = fields.Boolean('Shared by separate parties', default=False, copy=False)
    gebeta_visit_at = fields.Datetime('Visit started', copy=False)
    gebeta_visit_state = fields.Selection([('active', 'Active'), ('closing', 'Freed')], default='active', copy=False)
    gebeta_freed_at = fields.Datetime('Visit freed at', copy=False)

    def gebeta_busy(self):
        self.ensure_one()
        # An open draft bill (including a partly paid bill) reserves its table until settled.
        return bool(
            self.env['pos.order'].sudo().search_count([('table_id', '=', self.id), ('state', '=', 'draft'), ('gebeta_ref', '!=', False)])
            or self.env['gebeta.ticket'].sudo().search_count([('table_id', '=', self.id), ('status', 'in', ('pending', 'accepted', 'preparing', 'ready'))])
        )

    def gebeta_visit_reserved(self):
        """A visit with any bill stays reserved until staff explicitly frees the table."""
        self.ensure_one()
        has_bill = self.gebeta_visit and self.env['pos.order'].sudo().search_count([
            ('table_id', '=', self.id), ('gebeta_visit_token', '=', self.gebeta_visit),
            ('gebeta_ref', '!=', False), ('state', '!=', 'cancel'),
        ])
        return bool(self.gebeta_busy() or has_bill)

    def gebeta_open_visit(self):
        """Makes sure the table has a visit; an idle one nobody ordered on is replaced."""
        self.ensure_one()
        stale = self.gebeta_visit_at and fields.Datetime.now() - self.gebeta_visit_at > VISIT_IDLE and not self.gebeta_visit_reserved()
        if not self.gebeta_visit or stale:
            self.write({
                'gebeta_visit': secrets.token_urlsafe(16),
                'gebeta_visit_code': self.gebeta_visit_code if not self.gebeta_visit else f'{secrets.randbelow(10000):04d}',
                'gebeta_visit_at': fields.Datetime.now(),
                'gebeta_visit_state': 'active',
                'gebeta_freed_at': False,
            })

    def gebeta_end_visit(self):
        self.write({'gebeta_visit': False, 'gebeta_visit_code': False, 'gebeta_visit_at': False, 'gebeta_visit_state': 'active', 'gebeta_freed_at': False})

    def gebeta_prepare_next_visit(self):
        """End the old visit and give the freshly cleaned table a new party code."""
        self.ensure_one()
        code = f'{secrets.randbelow(10000):04d}'
        while self.gebeta_visit_code and code == self.gebeta_visit_code:
            code = f'{secrets.randbelow(10000):04d}'
        self.write({
            'gebeta_visit': False,
            'gebeta_visit_code': code,
            'gebeta_visit_at': False,
            'gebeta_visit_state': 'active',
            'gebeta_freed_at': False,
        })
        self.env['gebeta.party'].sudo().search([('table_id', '=', self.id), ('state', '=', 'closing')]).write({'state': 'closed'})

    def gebeta_close_visit(self):
        self.ensure_one()
        self.write({'gebeta_visit_state': 'closing', 'gebeta_freed_at': fields.Datetime.now()})

    def gebeta_visit_visible(self, visit):
        self.ensure_one()
        party = self.env['gebeta.party'].sudo().search([('table_id', '=', self.id), ('token', '=', visit), ('state', 'in', ('active', 'closing'))], limit=1) if visit else self.env['gebeta.party']
        if party:
            if party.state == 'closing':
                return bool(self.gebeta_busy() or (party.closed_at and fields.Datetime.now() - party.closed_at <= VISIT_RETURN_WINDOW))
            return self.gebeta_visit_ok(visit)
        if not same(self.gebeta_visit, visit):
            return False
        if self.gebeta_visit_state == 'closing':
            return bool(
                self.gebeta_busy()
                or (self.gebeta_freed_at and fields.Datetime.now() - self.gebeta_freed_at <= VISIT_RETURN_WINDOW)
            )
        return self.gebeta_visit_ok(visit)

    def gebeta_visit_ok(self, visit):
        self.ensure_one()
        party = self.env['gebeta.party'].sudo().search([('table_id', '=', self.id), ('token', '=', visit), ('state', '=', 'active')], limit=1) if visit else self.env['gebeta.party']
        if party:
            return True
        return bool(
            same(self.gebeta_visit, visit)
            and self.gebeta_visit_state != 'closing'
            and self.gebeta_visit_at
            and (
                fields.Datetime.now() - self.gebeta_visit_at <= VISIT_IDLE
                or self.gebeta_visit_reserved()
            )
        )


class GebetaParty(models.Model):
    """A private guest group at a physical table. Its bearer token scopes orders and bills."""

    _name = 'gebeta.party'
    _description = 'Guest party at a shared table'
    _order = 'id'

    config_id = fields.Many2one('pos.config', required=True, index=True, ondelete='cascade')
    table_id = fields.Many2one('restaurant.table', required=True, index=True, ondelete='cascade')
    token = fields.Char(required=True, index=True, copy=False)
    label = fields.Char(required=True, copy=False)
    device_hash = fields.Char(index=True, copy=False)
    state = fields.Selection([('active', 'Active'), ('closing', 'Closing'), ('closed', 'Closed'), ('merged', 'Merged')], default='active', required=True, index=True)
    closed_at = fields.Datetime(copy=False)
    merged_into = fields.Char(copy=False, index=True)

    _sql_constraints = [('token_unique', 'unique(token)', 'This party token is already in use.')]


class GebetaDevice(models.Model):
    """A shared tablet a manager has trusted, so staff may sign in on it with a PIN."""

    _name = 'gebeta.device'
    _description = 'Trusted staff device'

    name = fields.Char(required=True)
    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    token_hash = fields.Char(required=True, index=True, copy=False)
    enrolled_by = fields.Many2one('res.users')
    active = fields.Boolean(default=True)
    last_used = fields.Datetime(default=fields.Datetime.now, copy=False)

    @api.model
    def gebeta_enrol(self, config, name, user):
        token = secrets.token_urlsafe(32)
        self.sudo().create({'name': str(name or 'Tablet')[:60], 'config_id': config.id, 'token_hash': self._gebeta_hash(token), 'enrolled_by': user.id})
        return token

    @api.model
    def gebeta_find(self, token):
        """The trusted device holding `token`, if it is still trusted. Using it keeps it trusted."""
        if not token or not isinstance(token, str):
            return self.browse()
        now = fields.Datetime.now()
        device = self.sudo().search([('token_hash', '=', self._gebeta_hash(token)), ('last_used', '>=', now - DEVICE_IDLE)], limit=1)
        if device and device.last_used < now - timedelta(hours=1):  # not on every call: this is polled
            device.last_used = now
        return device

    @api.model
    def gebeta_list(self, config):
        """A branch's trusted devices, for its manager."""
        cut = fields.Datetime.now() - DEVICE_IDLE
        devices = self.sudo().search([('config_id', '=', config.id)], order='last_used desc, id desc')
        return [{
            'id': d.id, 'name': d.name, 'enrolledBy': d.enrolled_by.name or '',
            'enrolledAt': fields.Datetime.to_string(d.create_date), 'lastUsed': fields.Datetime.to_string(d.last_used),
            'expired': bool(d.last_used and d.last_used < cut),
        } for d in devices]

    @staticmethod
    def _gebeta_hash(token):
        # The token is 256 random bits, so a plain fast hash is enough to keep it out of the database
        return hashlib.sha256(str(token).encode()).hexdigest()


class ResUsers(models.Model):
    _inherit = 'res.users'

    gebeta_pin = fields.Char('PIN hash', copy=False, groups='base.group_system')

    def gebeta_set_pin(self, pin):
        self.ensure_one()
        pin = str(pin or '')
        if not (pin.isdigit() and len(pin) in PIN_LENGTHS):
            raise UserError(_('A PIN is 4 or 6 digits.'))
        if len(set(pin)) == 1 or pin in ('1234', '123456'):
            raise UserError(_('Pick a PIN that is harder to guess.'))
        self.sudo().gebeta_pin = self._crypt_context().hash(pin)

    def _check_credentials(self, credential, env):
        """A PIN only counts on a trusted device of the person's own branch."""
        if credential.get('type') != 'gebeta_pin':
            return super()._check_credentials(credential, env)
        user = self.env.user.sudo()
        device = self.env['gebeta.device'].gebeta_find(credential.get('device'))
        # Only wrong PINs count, per person and device: staff switching user all day aren't locked out
        Throttle, key = self.env['gebeta.throttle'], f'pin:{device.id or 0}:{user.id}'
        Throttle.gebeta_hit(key, 5, 600, count=False)
        ok = (device and device.config_id == user.gebeta_branch_id and user.gebeta_pin
              and self._crypt_context().verify(str(credential.get('pin') or ''), user.gebeta_pin))
        if not ok:
            Throttle.gebeta_hit(key, 5, 600)
            raise AccessDenied()
        return {'uid': user.id, 'auth_method': 'gebeta_pin', 'mfa': 'default'}
