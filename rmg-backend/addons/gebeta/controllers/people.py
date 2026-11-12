"""A manager's staff and customers, and the admins' audit log.

Managers add and change waiters, kitchen staff, baristas and cashiers at their own branch. Only an owner adds or
changes another manager, and nobody here can touch an owner: an admin set that account up.
"""

from odoo import _, http
from odoo.exceptions import AccessError, UserError
from odoo.http import request

from .main import staff_branch
from .platform import _platform
from ..models.access import password_problem

ROLE_GROUPS = {'waiter': 'gebeta.group_waiter', 'kitchen': 'gebeta.group_kitchen', 'barista': 'gebeta.group_barista', 'cashier': 'gebeta.group_cashier', 'manager': 'gebeta.group_manager'}


class GebetaPeople(http.Controller):
    def _branch(self):
        return staff_branch({'manager'})

    def _people(self, config):
        found = request.env['res.users'].sudo().with_context(active_test=False).search([('gebeta_branch_id', '=', config.id), ('gebeta_staff_id', '!=', False)], order='name')
        return [p.gebeta_person() for p in found]

    def _groups(self, user, roles):
        roles = [r for r in (roles or []) if r in ROLE_GROUPS]
        if not roles:
            raise UserError(_('Choose a role.'))
        if 'manager' in roles and 'owner' not in user.gebeta_roles():
            raise AccessError(_('Only the owner can add a manager.'))
        return [ROLE_GROUPS[r] for r in roles]

    def _person(self, user, config, staff_id):
        person = request.env['res.users'].sudo().with_context(active_test=False).search([('gebeta_staff_id', '=', staff_id), ('gebeta_branch_id', '=', config.id)], limit=1)
        if not person:
            raise UserError(_('Unknown staff member.'))
        roles = person.gebeta_roles()
        if 'owner' in roles or ('manager' in roles and 'owner' not in user.gebeta_roles()):
            raise AccessError(_('Only the owner can change a manager.'))
        return person

    @http.route('/gebeta/team/list', type='json', auth='user', methods=['POST'], csrf=False)
    def team(self):
        user, config = self._branch()
        return self._people(config)

    @http.route('/gebeta/team/add', type='json', auth='user', methods=['POST'], csrf=False)
    def add(self, person):
        user, config = self._branch()
        person = person or {}
        created = request.env['res.users'].gebeta_new_account(person.get('id'), person.get('name'), person.get('password'), self._groups(user, person.get('roles')), config)
        created.gebeta_phone = str(person.get('phone') or '').strip()[:30] or False
        return self._people(config)

    @http.route('/gebeta/team/update', type='json', auth='user', methods=['POST'], csrf=False)
    def update(self, id, values):
        user, config = self._branch()
        person = self._person(user, config, id)
        vals = {}
        if str(values.get('name') or '').strip():
            vals['name'] = str(values['name']).strip()[:80]
        if 'phone' in values:
            vals['gebeta_phone'] = str(values['phone'] or '').strip()[:30] or False
        if values.get('password') and person.sudo().gebeta_platform_role():
            raise AccessError(_('This login also works on the platform team. Ask an admin to change its password.'))
        if values.get('roles'):
            base = request.env.ref('base.group_user').id
            vals['groups_id'] = [(6, 0, [base, *[request.env.ref(g).id for g in self._groups(user, values['roles'])]])]
        if values.get('password'):
            problem = password_problem(values['password'], person.gebeta_staff_id)
            if problem:
                raise UserError(problem)
            vals['password'] = values['password']
        person.write(vals)
        return self._people(config)

    @http.route('/gebeta/team/active', type='json', auth='user', methods=['POST'], csrf=False)
    def active(self, id, active):
        """Switching someone off signs them out for good; their past work stays."""
        user, config = self._branch()
        person = self._person(user, config, id)
        if person == user:
            raise UserError(_('You can’t switch off your own account.'))
        person.active = bool(active)
        return self._people(config)

    @http.route('/gebeta/customers', type='json', auth='user', methods=['POST'], csrf=False)
    def customers(self, limit=100):
        """People who ordered from this branch. A manager never sees another branch's customers."""
        user, config = self._branch()
        found = request.env['gebeta.customer'].sudo().search([('ticket_ids.config_id', '=', config.id)], limit=min(int(limit or 100), 500))
        return [c.gebeta_customer(config) for c in found]

    @http.route('/gebeta/platform/audit', type='json', auth='user', methods=['POST'], csrf=False)
    def audit(self, limit=100):
        _platform('admin')
        return [a.gebeta_row() for a in request.env['gebeta.audit'].sudo().search([], limit=min(int(limit or 100), 500))]
