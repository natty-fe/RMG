"""Gives every supplier a branch, so one branch's manager no longer sees another's suppliers.

A supplier belongs to the branch whose purchase orders or ingredients use it. One used by several
branches stays with the first and each other branch gets its own copy, which that branch's
ingredients now point at. Past purchase orders are left as they were.
"""

import logging

from odoo import SUPERUSER_ID, api

_logger = logging.getLogger(__name__)


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    branches = env['pos.config'].search([('gebeta_key', '!=', False), ('module_pos_restaurant', '=', True)], order='id')
    Info = env['product.supplierinfo']
    for partner in env['res.partner'].with_context(active_test=False).search([('supplier_rank', '>', 0), ('gebeta_branch_id', '=', False)]):
        infos = Info.search([('partner_id', '=', partner.id), ('product_id.gebeta_branch_id', '!=', False)])
        used = env['purchase.order'].search([('partner_id', '=', partner.id), ('gebeta_config_id', '!=', False)]).mapped('gebeta_config_id') | infos.mapped('product_id.gebeta_branch_id')
        used = used.sorted('id')
        if not used:
            if len(branches) == 1:
                partner.gebeta_branch_id = branches
            else:
                _logger.warning('Supplier %s (id %s) is used by no branch and was left without one.', partner.name, partner.id)
            continue
        partner.gebeta_branch_id = used[0]
        for branch in used[1:]:
            copy = partner.copy({'gebeta_branch_id': branch.id, 'supplier_rank': partner.supplier_rank})
            infos.filtered(lambda i: i.product_id.gebeta_branch_id == branch).write({'partner_id': copy.id})
