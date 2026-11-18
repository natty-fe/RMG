import re

from odoo import _, api, fields, models
from odoo.exceptions import ValidationError

TABLE_NAME = re.compile(r'^[A-Za-z0-9_-]{1,6}$')


class RestaurantFloor(models.Model):
    """A Gebeta floor area (Main hall, Terrace, ...) is a restaurant floor."""

    _inherit = 'restaurant.floor'

    gebeta_key = fields.Char('Gebeta area key', index=True, copy=False, help='The id the Gebeta app uses, e.g. hall')
    gebeta_custom = fields.Boolean(
        'Named by the manager',
        help='Off for the built-in areas, whose names the app translates itself',
    )
    gebeta_name_am = fields.Char('Name in Amharic')

    def gebeta_area(self):
        self.ensure_one()
        return {
            'id': self.gebeta_key,
            'name': {'en': self.name, 'am': self.gebeta_name_am or self.name} if self.gebeta_custom else None,
        }


class RestaurantTable(models.Model):
    """Adds what Gebeta needs to Odoo's restaurant table.

    Odoo's own table number is a whole number, so Gebeta keeps the table's name (which may be
    "A1") in `gebeta_name` and fills `table_number` when the name is a plain number.
    `gebeta_status` is the table's own state, kept apart from any order at it.
    """

    _inherit = 'restaurant.table'

    gebeta_key = fields.Char('Gebeta table key', index=True, copy=False, help='The id the Gebeta app uses, e.g. t4')
    gebeta_name = fields.Char('Table name', help='As printed on the QR card, e.g. 4 or A1')
    shape = fields.Selection(
        selection_add=[('long', 'Rectangular'), ('booth', 'Booth')],
        ondelete={'long': 'set default', 'booth': 'set default'},
    )
    gebeta_status = fields.Selection(
        [('available', 'Available'), ('cleaning', 'Cleaning'), ('out', 'Out of service')],
        string='Service status', default='available', required=True, index=True,
    )
    gebeta_waiter_id = fields.Many2one('res.users', 'Waiter', index=True)
    gebeta_placed = fields.Boolean(
        'Placed on the floor plan',
        help='Off until a manager places the table; the app then lays it out by itself',
    )

    @api.constrains('gebeta_name')
    def _check_gebeta_name(self):
        for table in self:
            if table.gebeta_name and not TABLE_NAME.match(table.gebeta_name):
                raise ValidationError(_('A table name is up to 6 letters, numbers, - or _.'))

    @api.constrains('gebeta_key', 'floor_id')
    def _check_unique_in_branch(self):
        """Table keys and names are unique within a branch (all floors of the same POS)."""
        for table in self.filtered('floor_id'):
            branch_floors = table.floor_id.pos_config_ids.mapped('floor_ids')
            others = self.search([('id', '!=', table.id), ('floor_id', 'in', branch_floors.ids)])
            if table.gebeta_key and table.gebeta_key in others.mapped('gebeta_key'):
                raise ValidationError(_('Another table in this branch already uses this key.'))
            if table.gebeta_name and table.gebeta_name.lower() in [n.lower() for n in others.mapped('gebeta_name') if n]:
                raise ValidationError(_('Another table in this branch already has this name.'))

    @api.model
    def gebeta_number(self, name):
        return int(name) if name and name.isdigit() else 0

    def gebeta_table(self):
        self.ensure_one()
        return {
            'id': self.gebeta_key,
            'name': self.gebeta_name or str(self.table_number),
            'area': self.floor_id.gebeta_key,
            'seats': self.seats,
            'shape': self.shape,
            'x': round(self.position_h) if self.gebeta_placed else None,
            'y': round(self.position_v) if self.gebeta_placed else None,
            'w': round(self.width) if self.gebeta_placed else None,
            'h': round(self.height) if self.gebeta_placed else None,
            'service': None if self.gebeta_status == 'available' else self.gebeta_status,
            # A confirmed guest QR join is a seated party, even before their first order.
            # Staff floor views receive this with the normal floor poll; closing the visit
            # after payment or clearing the table makes it false again.
            'occupied': bool((self.gebeta_visit and self.gebeta_visit_state == 'active') or self.env['gebeta.party'].sudo().search_count([('table_id', '=', self.id), ('state', '=', 'active')])),
            'closing': self.gebeta_visit_state == 'closing' and bool(self.gebeta_freed_at),
            'shared': bool(self.gebeta_shared),
        }
