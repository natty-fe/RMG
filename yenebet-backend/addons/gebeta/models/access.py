"""Who may do what without a staff password.

* **Table visits.** The QR code on a table carries a long secret, so table addresses can't be guessed.
  Scanning it joins the table's current visit and gives the phone a visit token, which every guest
  action needs. Once a table has an order, a new phone also needs the table's 4-digit code (shown to
  the guests already seated and to staff). Clearing the table ends the visit, so a photo of the QR
  code taken yesterday can't add to tonight's bill.
* **Rate limits.** Counted in the database so every Odoo worker shares them.
* **Trusted devices and PINs.** A manager marks a shared tablet as trusted once. On it, staff switch
  user with their PIN; a PIN is useless on any other device.
"""

import hashlib
import hmac
import secrets
import time
from datetime import timedelta

from odoo import _, api, fields, models
from odoo.exceptions import AccessDenied, UserError
from odoo.http import request

PIN_LENGTHS = (4, 6)
VISIT_IDLE = timedelta(hours=6)  # a phone that joined but never ordered


def same(a, b):
    """Constant-time comparison of two secrets."""
    return bool(a) and bool(b) and hmac.compare_digest(str(a), str(b))


def client_ip():
    return request.httprequest.remote_addr or 'unknown'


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
    def gebeta_hit(self, key, limit, seconds):
        """Counts one attempt, on its own cursor so a refused request still counts."""
        if self.env['ir.config_parameter'].sudo().get_param('gebeta.throttle_off'):
            return
        bucket = int(time.time() // seconds)
        with self.env.registry.cursor() as cr:
            cr.execute(
                'INSERT INTO gebeta_throttle (key, bucket, hits) VALUES (%s, %s, 1) '
                'ON CONFLICT (key, bucket) DO UPDATE SET hits = gebeta_throttle.hits + 1 RETURNING hits',
                [key[:200], bucket],
            )
            hits = cr.fetchone()[0]
        if hits > limit:
            raise UserError(_('Too many tries. Please wait a few minutes.'))

    @api.model
    def gebeta_prune(self):
        """Scheduled job. Windows are at most an hour, so anything old is finished with."""
        self.env.cr.execute('DELETE FROM gebeta_throttle WHERE bucket < %s', [int(time.time() // 3600) - 2])


class RestaurantTable(models.Model):
    _inherit = 'restaurant.table'

    gebeta_secret = fields.Char('QR secret', copy=False, default=lambda self: secrets.token_urlsafe(16), help='In the table’s QR code')
    gebeta_visit = fields.Char('Current visit', copy=False, index=True)
    gebeta_visit_code = fields.Char('Table code', copy=False, help='Lets another phone join a table that has already ordered')
    gebeta_visit_at = fields.Datetime('Visit started', copy=False)

    def gebeta_busy(self):
        self.ensure_one()
        return bool(
            self.env['pos.order'].sudo().search_count([('table_id', '=', self.id), ('state', '=', 'draft'), ('gebeta_ref', '!=', False)])
            or self.env['gebeta.ticket'].sudo().search_count([('table_id', '=', self.id), ('status', 'in', ('pending', 'accepted', 'preparing', 'ready'))])
        )

    def gebeta_open_visit(self):
        """Makes sure the table has a visit; an idle one nobody ordered on is replaced."""
        self.ensure_one()
        stale = self.gebeta_visit_at and fields.Datetime.now() - self.gebeta_visit_at > VISIT_IDLE and not self.gebeta_busy()
        if not self.gebeta_visit or stale:
            self.write({
                'gebeta_visit': secrets.token_urlsafe(16),
                'gebeta_visit_code': f'{secrets.randbelow(10000):04d}',
                'gebeta_visit_at': fields.Datetime.now(),
            })

    def gebeta_end_visit(self):
        self.write({'gebeta_visit': False, 'gebeta_visit_code': False, 'gebeta_visit_at': False})

    def gebeta_visit_ok(self, visit):
        self.ensure_one()
        return same(self.gebeta_visit, visit)


class GebetaDevice(models.Model):
    """A shared tablet a manager has trusted, so staff may sign in on it with a PIN."""

    _name = 'gebeta.device'
    _description = 'Trusted staff device'

    name = fields.Char(required=True)
    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    token_hash = fields.Char(required=True, index=True, copy=False)
    enrolled_by = fields.Many2one('res.users')
    active = fields.Boolean(default=True)

    @api.model
    def gebeta_enrol(self, config, name, user):
        token = secrets.token_urlsafe(32)
        self.sudo().create({'name': (name or 'Tablet')[:60], 'config_id': config.id, 'token_hash': self._gebeta_hash(token), 'enrolled_by': user.id})
        return token

    @api.model
    def gebeta_find(self, token):
        if not token:
            return self.browse()
        return self.sudo().search([('token_hash', '=', self._gebeta_hash(token))], limit=1)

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
        self.env['gebeta.throttle'].gebeta_hit(f'pin:{user.id}', 5, 600)
        if not device or device.config_id != user.gebeta_branch_id or not user.gebeta_pin:
            raise AccessDenied()
        if not self._crypt_context().verify(str(credential.get('pin') or ''), user.gebeta_pin):
            raise AccessDenied()
        return {'uid': user.id, 'auth_method': 'gebeta_pin', 'mfa': 'default'}
