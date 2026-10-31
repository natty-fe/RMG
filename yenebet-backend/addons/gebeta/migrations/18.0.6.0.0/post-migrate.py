"""Moves an existing database to per-branch menus, table secrets and gap-free receipt numbers."""

import secrets

from odoo import SUPERUSER_ID, api


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})

    # Dishes and ingredients belonged to everyone; they now belong to the first branch
    first = env['pos.config'].search([('gebeta_key', '!=', False)], order='id', limit=1)
    if first:
        env['product.product'].with_context(active_test=False).search([
            ('gebeta_branch_id', '=', False), '|', ('gebeta_ingredient_key', '!=', False),
            ('gebeta_key', 'not in', (False, 'service-charge', 'discount')),
        ]).write({'gebeta_branch_id': first.id})

    # Tables get their QR secret, so printed QR codes must be printed again after this upgrade
    for table in env['restaurant.table'].with_context(active_test=False).search([('gebeta_secret', '=', False)]):
        table.gebeta_secret = secrets.token_urlsafe(16)

    # noupdate records aren't touched by the module's data files, so switch the numbering here.
    # The next number is carried over: a plain switch would start again from 1.
    sequence = env['ir.sequence'].search([('code', '=', 'gebeta.fiscal')], limit=1)
    if sequence and sequence.implementation != 'no_gap':
        sequence.write({'number_next': sequence.number_next_actual, 'implementation': 'no_gap'})
