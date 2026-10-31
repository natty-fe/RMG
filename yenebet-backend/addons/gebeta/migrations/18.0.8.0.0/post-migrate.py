"""Moves what lived inside JSON into real tables: lists, cook assignments and customers."""

from odoo import SUPERUSER_ID, api


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    for branch in env['pos.config'].search([('gebeta_key', '!=', False)]):
        saved = dict(branch.gebeta_settings or {})
        lists = {k: saved.pop(k) for k in ('categories', 'stations', 'providers') if k in saved}
        branch.gebeta_settings = saved
        branch.gebeta_ensure_lists()
        for key in ('categories', 'stations', 'providers'):
            if lists.get(key):
                branch._gebeta_store(key, lists[key])
        if branch.gebeta_stations:
            branch.gebeta_save_stations(branch.gebeta_stations)

    Customer = env['gebeta.customer']
    for ticket in env['gebeta.ticket'].search([('customer', '!=', False), ('customer_id', '=', False)]):
        details = ticket.customer if isinstance(ticket.customer, dict) else {}
        customer = Customer.gebeta_for(details.get('name'), details.get('phone'))
        if customer:
            ticket.customer_id = customer
