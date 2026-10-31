from odoo import fields, models


class PosConfig(models.Model):
    """A Gebeta branch is one restaurant Point of Sale."""

    _inherit = 'pos.config'

    gebeta_key = fields.Char(
        'Gebeta branch key', index=True, copy=False,
        help='The id the Gebeta app uses for this branch, e.g. habesha-bole',
    )

    _sql_constraints = [
        ('gebeta_key_unique', 'unique(gebeta_key)', 'Another branch already uses this Gebeta key.'),
    ]
