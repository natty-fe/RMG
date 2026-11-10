"""The report chain, and the admin and moderator console. See models/platform.py for who does what."""

import base64

from odoo import _, fields, http
from odoo.exceptions import AccessDenied, AccessError, UserError
from odoo.http import request

from ..models.access import client_ip
from .main import _branch, _staff, public_input, staff_branch
from .service import _guest_table, _hit, _text
from .customer_account import _account

MANAGERS = {'manager', 'owner'}


def _reports():
    return request.env['gebeta.report'].sudo()


def _platform(*roles):
    """The signed-in admin or moderator. Restaurant staff never pass, whatever their role."""
    user = request.env.user
    role = None if user._is_public() else user.sudo().gebeta_platform_role()
    if not role or (roles and role not in roles):
        raise AccessError(_('This is for Gebeta’s admins.'))
    return user


def _log(user, action, target=None):
    request.env['gebeta.audit'].gebeta_log(user, action, target)


class GebetaReports(http.Controller):
    """From the restaurant's side."""

    def _manager(self):
        return staff_branch(MANAGERS)

    @http.route('/gebeta/report/guest', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def guest(self, branch, text='', contact=None, table=None, visit=None, account_token=None):
        """A guest tells the restaurant's manager about a problem."""
        _hit(f'report:{client_ip()}', 5, 600)
        config = _branch(branch)
        text = _text(text, 500)
        if not text:
            raise UserError(_('Say what went wrong.'))
        t = _guest_table(config, table, visit) if table else None
        if table and not t:
            raise AccessError(_('Join a table or sign in before sending a report.'))
        account = _account(account_token)[0] if account_token else request.env['gebeta.customer.account']
        if not t and not account:
            raise AccessError(_('Sign in before sending a report.'))
        # A table visit identifies an anonymous guest; account details come only from its session.
        contact = (account.phone or account.email or False) if account else False
        customer = request.env['gebeta.customer'].gebeta_for(account.name, account.phone) if account else request.env['gebeta.customer']
        _reports().create({
            'config_id': config.id,
            'kind': 'complaint',
            'source': 'guest',
            'author': account.name if account else _('Guest at table %s', t.gebeta_name),
            'author_id': False,
            'customer_id': customer.id if account else False,
            'customer_account_id': account.id if account else False,
            'contact': contact,
            'service_mode': 'dinein' if t else 'takeaway',
            'table_name': t.gebeta_name if t else False,
            'text': text,
        })
        return True

    @http.route('/gebeta/report/send', type='json', auth='user', methods=['POST'], csrf=False)
    def send(self, text=''):
        """Staff report a problem to their manager. Managers and owners reach the admins directly."""
        user = _staff()
        roles = user.gebeta_roles()
        text = _text(text, 500)
        if not text:
            raise UserError(_('Say what went wrong.'))
        direct = bool(MANAGERS & set(roles))
        source = 'owner' if 'owner' in roles else roles[-1] if 'manager' in roles else roles[0]
        vals = {'config_id': user.gebeta_branch_id.id, 'source': source, 'author': user.name, 'author_id': user.id, 'text': text}
        if direct:
            vals.update(status='forwarded', forwarded_by=user.name, forwarded_by_id=user.id, forwarded_at=fields.Datetime.now())
        return _reports().create(vals).gebeta_report()

    @http.route('/gebeta/report/inbox', type='json', auth='user', methods=['POST'], csrf=False)
    def inbox(self):
        """Everything raised at the manager's branch, with what the admins answered."""
        user, config = self._manager()
        return [r.gebeta_report() for r in _reports().search([('config_id', '=', config.id)], limit=200)]

    def _own(self, config, rid):
        report = _reports().search([('id', '=', int(rid)), ('config_id', '=', config.id)], limit=1)
        if not report:
            raise UserError(_('Unknown report.'))
        return report

    @http.route('/gebeta/report/forward', type='json', auth='user', methods=['POST'], csrf=False)
    def forward(self, id, note=''):
        """The manager passes it up to the admins and moderators."""
        user, config = self._manager()
        report = self._own(config, id)
        if report.status not in ('new', 'handled'):
            raise UserError(_('This has already gone to the admins.'))
        report.write({'status': 'forwarded', 'note': _text(note, 300), 'forwarded_by': user.name, 'forwarded_by_id': user.id, 'forwarded_at': fields.Datetime.now()})
        return report.gebeta_report()

    @http.route('/gebeta/report/handled', type='json', auth='user', methods=['POST'], csrf=False)
    def handled(self, id, note=''):
        user, config = self._manager()
        report = self._own(config, id)
        if report.status != 'new':
            raise UserError(_('This is no longer with the manager.'))
        report.write({'status': 'handled', 'note': _text(note, 300)})
        return report.gebeta_report()

    @http.route('/gebeta/branch/place', type='json', auth='user', methods=['POST'], csrf=False)
    def place(self, values):
        """A manager's own restaurant: where it is and how guests see it."""
        user, config = self._manager()
        config.gebeta_save_place({k: v for k, v in (values or {}).items() if k in ('area', 'cuisine', 'address', 'lat', 'lng', 'cover')})
        return config.gebeta_public()

    @http.route('/gebeta/branch/mine', type='json', auth='user', methods=['POST'], csrf=False)
    def mine(self):
        return _staff().gebeta_branch_id.sudo().gebeta_public()


class GebetaPublicMedia(http.Controller):
    def _picture(self, data):
        if not data:
            return request.not_found()
        raw = base64.b64decode(data)
        kind = 'image/png' if raw[:8] == b'\x89PNG\r\n\x1a\n' else 'image/webp' if raw[8:12] == b'WEBP' else 'image/jpeg'
        return request.make_response(raw, [('Content-Type', kind), ('Cache-Control', 'public, max-age=31536000, immutable'), ('X-Content-Type-Options', 'nosniff')])

    @http.route('/gebeta/branch/<string:key>/cover', type='http', auth='public', methods=['GET'])
    def cover(self, key, **_kw):
        branch = request.env['pos.config'].sudo().search([('gebeta_key', '=', key)], limit=1)
        return self._picture(branch.gebeta_cover if branch else None)

    @http.route('/gebeta/ad/<int:ad>/image', type='http', auth='public', methods=['GET'])
    def ad_image(self, ad, **_kw):
        found = request.env['gebeta.ad'].sudo().browse(ad)
        return self._picture(found.image if found.exists() else None)

    @http.route('/gebeta/ads', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def ads(self):
        return request.env['gebeta.ad'].gebeta_showing()


class GebetaPlatform(http.Controller):
    """The admin and moderator console."""

    @http.route('/gebeta/platform/login', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def login(self, staff_id='', password=''):
        login = (staff_id or '').strip().upper()
        if not login or not password:
            return None
        try:
            request.session.authenticate(request.db, {'login': login, 'password': password, 'type': 'password'})
        except AccessDenied:
            return None
        request.update_env(user=request.session.uid)
        user = request.env.user
        if not user.sudo().gebeta_platform_role():
            request.session.logout(keep_db=True)
            return None
        return user.sudo().gebeta_platform_profile()

    @http.route('/gebeta/platform/me', type='json', auth='user', methods=['POST'], csrf=False)
    def me(self):
        return _platform().sudo().gebeta_platform_profile()

    # --- What both may do ------------------------------------------------------------------------
    @http.route('/gebeta/platform/reports', type='json', auth='user', methods=['POST'], csrf=False)
    def reports(self):
        """Only what a manager or owner sent up: the rest stays inside the restaurant."""
        _platform()
        return [r.gebeta_report() for r in _reports().search([('status', 'in', ('forwarded', 'in_progress', 'resolved'))], limit=300)]

    @http.route('/gebeta/platform/reply', type='json', auth='user', methods=['POST'], csrf=False)
    def reply(self, id, reply='', status='in_progress'):
        user = _platform()
        report = _reports().browse(int(id))
        if not report.exists() or report.status not in ('forwarded', 'in_progress', 'resolved'):
            raise UserError(_('Unknown report.'))
        if status not in ('in_progress', 'resolved'):
            raise UserError(_('Check the status.'))
        vals = {'status': status}
        if _text(reply, 500):
            vals.update(reply=_text(reply, 500), replied_by=user.name, replied_by_id=user.id)
        report.write(vals)
        _log(user, f'report {status}', f'#{report.id}')
        return report.gebeta_report()

    @http.route('/gebeta/platform/restaurants', type='json', auth='user', methods=['POST'], csrf=False)
    def restaurants(self):
        _platform()
        return request.env['pos.config'].gebeta_platform_branches()

    def _branch(self, key):
        branch = request.env['pos.config'].sudo().search([('gebeta_key', '=', key)], limit=1)
        if not branch:
            raise UserError(_('Unknown restaurant.'))
        return branch

    @http.route('/gebeta/platform/listing', type='json', auth='user', methods=['POST'], csrf=False)
    def listing(self, key, listed):
        user = _platform()
        self._branch(key).gebeta_listed = bool(listed)
        _log(user, 'listing', f'{key}: {"shown" if listed else "hidden"}')
        return request.env['pos.config'].gebeta_platform_branches()

    # --- Admins only -----------------------------------------------------------------------------
    @http.route('/gebeta/platform/restaurant/add', type='json', auth='user', methods=['POST'], csrf=False)
    def add_restaurant(self, restaurant):
        user = _platform('admin')
        branch = request.env['pos.config'].gebeta_add_restaurant(restaurant or {})
        _log(user, 'restaurant added', branch.gebeta_key)
        return request.env['pos.config'].gebeta_platform_branches()

    @http.route('/gebeta/platform/restaurant/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_restaurant(self, key, values):
        user = _platform('admin')
        self._branch(key).gebeta_save_place(values or {})
        _log(user, 'restaurant changed', key)
        return request.env['pos.config'].gebeta_platform_branches()

    @http.route('/gebeta/platform/ads', type='json', auth='user', methods=['POST'], csrf=False)
    def ads(self):
        _platform('admin')
        return [a.gebeta_ad() for a in request.env['gebeta.ad'].sudo().search([])]

    @http.route('/gebeta/platform/ad/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save_ad(self, ad):
        user = _platform('admin')
        saved = request.env['gebeta.ad'].gebeta_save(ad or {})
        _log(user, 'advert saved', f'#{saved.id}')
        return self.ads()

    @http.route('/gebeta/platform/ad/delete', type='json', auth='user', methods=['POST'], csrf=False)
    def delete_ad(self, id):
        user = _platform('admin')
        request.env['gebeta.ad'].sudo().browse(int(id)).unlink()
        _log(user, 'advert deleted', f'#{id}')
        return self.ads()

    @http.route('/gebeta/platform/health', type='json', auth='user', methods=['POST'], csrf=False)
    def health(self):
        _platform('admin')
        return request.env['gebeta.health'].gebeta_report()

    def _team(self):
        groups = [request.env.ref('gebeta.group_moderator').id, request.env.ref('gebeta.group_platform_admin').id]
        people = request.env['res.users'].sudo().search([('groups_id', 'in', groups), ('gebeta_staff_id', '!=', False)], order='name')
        return [p.gebeta_platform_profile() for p in people]

    @http.route('/gebeta/platform/team', type='json', auth='user', methods=['POST'], csrf=False)
    def team(self):
        _platform('admin')
        return self._team()

    @http.route('/gebeta/platform/team/add', type='json', auth='user', methods=['POST'], csrf=False)
    def team_add(self, person):
        user = _platform('admin')
        role = (person or {}).get('role')
        if role not in ('admin', 'moderator'):
            raise UserError(_('Choose admin or moderator.'))
        group = 'gebeta.group_platform_admin' if role == 'admin' else 'gebeta.group_moderator'
        request.env['res.users'].gebeta_new_account(person.get('id'), person.get('name'), person.get('password'), [group])
        _log(user, 'team member added', person.get('id'))
        return self._team()

    @http.route('/gebeta/platform/team/remove', type='json', auth='user', methods=['POST'], csrf=False)
    def team_remove(self, id):
        user = _platform('admin')
        person = request.env['res.users'].sudo().search([('gebeta_staff_id', '=', id)], limit=1)
        if not person or not person.gebeta_platform_role():
            raise UserError(_('Unknown person.'))
        if person == user:
            raise UserError(_('You can’t remove yourself.'))
        person.active = False
        _log(user, 'team member removed', id)
        return self._team()
