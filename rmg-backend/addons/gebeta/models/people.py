"""The tables that tie each role to its work. docs/DATABASE.md has the whole picture.

* Customers are people, not just a name on a ticket: one record per phone number, linked to their
  orders and complaints. Customer sign-in lives in a separate account model, so phone-based
  walk-in records are never treated as authenticated accounts.
* Menu categories, kitchen stations (with the cooks on each) and payment services are rows per
  branch, so they can be joined and reported on.
* Every change an admin or moderator makes is recorded in the audit log.
"""

import copy
import re

from odoo import _, api, fields, models
from odoo.exceptions import UserError

from .pos_config import SETTINGS
from .service import ms

PHONE = re.compile(r'\D')
LISTS = ('categories', 'stations', 'providers')


class GebetaCustomer(models.Model):
    """Someone who ordered. Known by phone number, across every restaurant."""

    _name = 'gebeta.customer'
    _description = 'Customer'
    _order = 'id desc'

    name = fields.Char()
    phone = fields.Char(required=True, index=True, help='Digits only, so the same number always matches')
    ticket_ids = fields.One2many('gebeta.ticket', 'customer_id', 'Orders')
    report_ids = fields.One2many('gebeta.report', 'customer_id', 'Complaints')

    _sql_constraints = [('phone_unique', 'unique(phone)', 'Another customer already has this phone number.')]

    @api.model
    def gebeta_clean(self, phone):
        return PHONE.sub('', str(phone or ''))[:20]

    @api.model
    def gebeta_for(self, name, phone):
        """The customer with this number, made the first time it is seen."""
        digits = self.gebeta_clean(phone)
        if len(digits) < 7:
            return self.browse()
        customer = self.sudo().search([('phone', '=', digits)], limit=1)
        if not customer:
            return self.sudo().create({'phone': digits, 'name': name or False})
        if name and name != customer.name:
            customer.name = name
        return customer

    def gebeta_customer(self, config):
        self.ensure_one()
        tickets = self.ticket_ids.filtered(lambda t: t.config_id == config)
        return {
            'id': self.id, 'name': self.name or '', 'phone': self.phone,
            'orders': len(tickets), 'lastOrder': ms(max(tickets.mapped('create_date'), default=None)),
        }


class GebetaCategory(models.Model):
    _name = 'gebeta.category'
    _description = 'Menu category'
    _order = 'sequence, id'

    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    key = fields.Char(required=True)
    name = fields.Json(required=True)
    drink = fields.Boolean()
    sequence = fields.Integer(default=10)

    _sql_constraints = [('key_unique', 'unique(config_id, key)', 'This branch already has this category.')]

    def gebeta_row(self):
        self.ensure_one()
        return {'id': self.key, 'name': self.name, 'drink': self.drink}


class GebetaStation(models.Model):
    """A kind of kitchen work, the categories it prepares and the cooks who cover it."""

    _name = 'gebeta.station'
    _description = 'Kitchen station'
    _order = 'sequence, id'

    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    key = fields.Char(required=True)
    name = fields.Json(required=True)
    sequence = fields.Integer(default=10)
    category_ids = fields.Many2many('gebeta.category', 'gebeta_station_category_rel', 'station_id', 'category_id', 'Categories')
    member_ids = fields.Many2many('res.users', 'gebeta_station_member_rel', 'station_id', 'user_id', 'Cooks')

    _sql_constraints = [('key_unique', 'unique(config_id, key)', 'This branch already has this station.')]

    def gebeta_row(self):
        self.ensure_one()
        return {'id': self.key, 'name': self.name, 'categories': self.category_ids.mapped('key')}


class GebetaProvider(models.Model):
    """A way guests can pay digitally, and the account that receives it."""

    _name = 'gebeta.payment.provider'
    _description = 'Payment service'
    _order = 'sequence, id'

    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    key = fields.Char(required=True)
    name = fields.Char(required=True)
    account = fields.Char()
    account_holder = fields.Char()
    payment_instruction = fields.Char()
    sequence = fields.Integer(default=10)

    _sql_constraints = [('key_unique', 'unique(config_id, key)', 'This branch already has this service.')]

    def gebeta_row(self):
        self.ensure_one()
        return {'id': self.key, 'name': self.name, 'account': self.account or '', 'accountHolder': self.account_holder or '', 'paymentInstruction': self.payment_instruction or ''}


class GebetaAudit(models.Model):
    """What an admin or moderator changed. Written once, never edited."""

    _name = 'gebeta.audit'
    _description = 'Admin action'
    _order = 'id desc'

    user_id = fields.Many2one('res.users', 'Who', required=True, index=True, ondelete='restrict')
    role = fields.Char(required=True)
    action = fields.Char(required=True, index=True)
    target = fields.Char()

    @api.model
    def gebeta_log(self, user, action, target=None):
        self.sudo().create({'user_id': user.id, 'role': user.sudo().gebeta_platform_role(), 'action': action, 'target': str(target or '')[:120]})

    def gebeta_row(self):
        self.ensure_one()
        return {'id': self.id, 'who': self.user_id.name, 'role': self.role, 'action': self.action, 'target': self.target or '', 'at': ms(self.create_date)}


class ResUsers(models.Model):
    _inherit = 'res.users'

    gebeta_phone = fields.Char('Staff phone')
    gebeta_station_ids = fields.Many2many('gebeta.station', 'gebeta_station_member_rel', 'user_id', 'station_id', 'Kitchen stations')

    def gebeta_person(self):
        """A staff member as their manager sees them."""
        self.ensure_one()
        return {'id': self.gebeta_staff_id, 'name': self.name, 'roles': self.gebeta_roles(), 'phone': self.gebeta_phone or '', 'active': self.active}


class GebetaTicket(models.Model):
    _inherit = 'gebeta.ticket'

    customer_id = fields.Many2one('gebeta.customer', 'Customer', index=True, ondelete='set null')
    account_id = fields.Many2one('gebeta.customer.account', 'Customer account', index=True, ondelete='set null')
    taken_by = fields.Many2one('res.users', 'Sent by waiter', index=True, ondelete='set null')
    accepted_by = fields.Many2one('res.users', 'Accepted by cook', index=True, ondelete='set null')


class GebetaReport(models.Model):
    _inherit = 'gebeta.report'

    customer_id = fields.Many2one('gebeta.customer', 'Customer', index=True, ondelete='set null')
    customer_account_id = fields.Many2one('gebeta.customer.account', 'Customer account', index=True, ondelete='set null')
    author_id = fields.Many2one('res.users', 'Raised by', index=True, ondelete='set null')
    forwarded_by_id = fields.Many2one('res.users', 'Forwarded by', index=True, ondelete='set null')
    replied_by_id = fields.Many2one('res.users', 'Answered by', index=True, ondelete='set null')


class PosConfig(models.Model):
    _inherit = 'pos.config'

    gebeta_category_ids = fields.One2many('gebeta.category', 'config_id', 'Menu categories')
    gebeta_station_ids = fields.One2many('gebeta.station', 'config_id', 'Kitchen stations')
    gebeta_provider_ids = fields.One2many('gebeta.payment.provider', 'config_id', 'Payment services')

    def _gebeta_rows(self, key):
        return {'categories': self.gebeta_category_ids, 'stations': self.gebeta_station_ids, 'providers': self.gebeta_provider_ids}[key]

    def gebeta_get_settings(self):
        data = super().gebeta_get_settings()
        for key in LISTS:
            rows = self._gebeta_rows(key)
            # Reading must not write, so a branch that hasn't saved yet shows the starting set
            data[key] = [r.gebeta_row() for r in rows] if rows else copy.deepcopy(SETTINGS[key])
        return data

    def gebeta_ensure_lists(self):
        self.ensure_one()
        for key in ('categories', 'stations', 'providers'):
            if not self._gebeta_rows(key):
                self._gebeta_store(key, copy.deepcopy(SETTINGS[key]))

    def _gebeta_store(self, key, rows):
        Model = self.env[{'categories': 'gebeta.category', 'stations': 'gebeta.station', 'providers': 'gebeta.payment.provider'}[key]].sudo()
        existing = {r.key: r for r in self._gebeta_rows(key)}
        kept = Model
        for sequence, row in enumerate(rows, 1):
            vals = {'name': row['name'], 'sequence': sequence}
            if key == 'categories':
                vals['drink'] = bool(row.get('drink'))
            elif key == 'providers':
                vals['account'] = row.get('account') or False
                vals['account_holder'] = row.get('accountHolder') or False
                vals['payment_instruction'] = row.get('paymentInstruction') or False
            else:
                vals['category_ids'] = [(6, 0, self.gebeta_category_ids.filtered(lambda c: c.key in row.get('categories', [])).ids)]
            record = existing.get(row['id'])
            if record:
                record.write(vals)
            else:
                record = Model.create({**vals, 'config_id': self.id, 'key': row['id']})
            kept |= record
        (self._gebeta_rows(key) - kept).unlink()
        self.invalidate_recordset()

    def gebeta_save_settings(self, values):
        self.ensure_one()
        self.gebeta_ensure_lists()
        values = values or {}
        for key in LISTS:  # categories first: stations point at them
            if key in values:
                self._gebeta_store(key, self._gebeta_list(key, values[key]))
        return super().gebeta_save_settings({k: v for k, v in values.items() if k not in LISTS})

    def gebeta_station_map(self):
        """Staff ID -> the stations they cover."""
        self.ensure_one()
        result = {}
        for station in self.gebeta_station_ids:
            for user in station.member_ids.filtered('gebeta_staff_id'):
                result.setdefault(user.gebeta_staff_id, []).append(station.key)
        return result

    def gebeta_save_stations(self, stations):
        self.ensure_one()
        if not isinstance(stations, dict):
            raise UserError(_('The kitchen stations could not be read.'))
        self.gebeta_ensure_lists()
        people = self.env['res.users'].sudo().search([('gebeta_branch_id', '=', self.id), ('gebeta_staff_id', 'in', list(stations))])
        for station in self.gebeta_station_ids:
            station.member_ids = people.filtered(lambda u: station.key in (stations.get(u.gebeta_staff_id) or []))
        return self.gebeta_station_map()
