from odoo import fields, models


class PosSession(models.Model):
    _inherit = 'pos.session'

    gebeta_difference_reason = fields.Text(
        string='Cashier cash difference explanation',
        copy=False,
        readonly=True,
    )
    gebeta_closed_by_id = fields.Many2one(
        'res.users',
        string='Cashier who closed the shift',
        copy=False,
        readonly=True,
    )
