from odoo import api, fields, models

# Gebeta role name -> security group (see security/gebeta_security.xml)
ROLE_GROUPS = {
    'waiter': 'gebeta.group_waiter',
    'kitchen': 'gebeta.group_kitchen',
    'barista': 'gebeta.group_barista',
    'cashier': 'gebeta.group_cashier',
    'manager': 'gebeta.group_manager',
    'owner': 'gebeta.group_owner',
}


class ResUsers(models.Model):
    """Staff sign in to Gebeta with their staff ID (the user's login) and password."""

    _inherit = 'res.users'

    gebeta_staff_id = fields.Char('Staff ID', index=True, copy=False, help='e.g. W-4001; also used as the login')
    gebeta_branch_id = fields.Many2one('pos.config', 'Gebeta branch', domain=[('module_pos_restaurant', '=', True)])
    gebeta_photo = fields.Binary('Guest profile photo', attachment=True, copy=False)

    _sql_constraints = [
        ('gebeta_staff_id_unique', 'unique(gebeta_staff_id)', 'Another user already has this staff ID.'),
    ]

    def gebeta_roles(self):
        self.ensure_one()
        return [role for role, group in ROLE_GROUPS.items() if self.has_group(group)]

    def gebeta_profile(self):
        """What the app keeps about the signed-in person."""
        self.ensure_one()
        branch = self.gebeta_branch_id
        return {
            'staff_id': self.gebeta_staff_id,
            'name': self.name,
            'roles': self.gebeta_roles(),
            'branch': branch.gebeta_key,
            'branch_name': branch.name,
            'photo': self.gebeta_public_profile()['photo'],
        }

    def gebeta_public_profile(self):
        """The limited waiter profile shown to a guest seated at an assigned table."""
        self.ensure_one()
        photo = self.gebeta_photo
        if photo and not photo.startswith('data:'):
            photo = f'data:image/webp;base64,{photo}'
        return {'id': self.gebeta_staff_id, 'name': self.name, 'roles': ['waiter'], 'photo': photo or None}

    @api.model
    def gebeta_directory(self, branch):
        """The branch's active staff, for names on the floor and the waiter list."""
        people = self.sudo().search([('gebeta_branch_id', '=', branch.id), ('gebeta_staff_id', '!=', False), ('active', '=', True)])
        return [{'id': u.gebeta_staff_id, 'name': u.name, 'roles': u.gebeta_roles()} for u in people]
