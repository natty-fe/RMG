"""The people who run the customer-facing side, above any one restaurant.

* **Moderators** look after the customer pages: they answer what managers send up and can hide or
  show a restaurant in the public directory.
* **Admins** do that too, and also add restaurants, run the adverts on the guest home page, manage
  the team and see the server's health.
* Neither can touch a restaurant's own work: orders, bills, stock and staff stay with its manager.

Reports travel one way. Waiters, kitchen staff, baristas, cashiers and guests tell their manager. The manager
deals with it or forwards it. Only managers and owners reach the admins and moderators.
"""

import os
import re
import shutil
import time

import psutil

from odoo import _, api, fields, models, release
from odoo.exceptions import UserError
from odoo.tools import config as odoo_config

from .kitchen_stock import DATA_URL
from .access import password_problem
from .service import ms

KEY = re.compile(r'^[a-z0-9][a-z0-9-]{1,39}$')
STAFF_ID = re.compile(r'^[A-Z]{1,3}-\d{3,6}$')
LINK = re.compile(r'^(/restaurants(/[\w-]+)?|https://[^\s"<>]+)$')
MAX_IMAGE = 3 * 1024 * 1024  # bytes of base64 text
OPEN_REPORT = ('forwarded', 'in_progress')
START = time.time()


def pair(value, limit=120):
    """A two-language label from the app, trimmed. Missing Amharic falls back to English."""
    if not isinstance(value, dict):
        return {'en': '', 'am': ''}
    en = str(value.get('en') or '').strip()[:limit]
    return {'en': en, 'am': str(value.get('am') or '').strip()[:limit] or en}


def image_of(data_url):
    match = DATA_URL.match(data_url or '')
    if not match or len(data_url) > MAX_IMAGE:
        raise UserError(_('Use a PNG, JPEG or WebP picture under 2 MB.'))
    return match.group(2)


class ResUsers(models.Model):
    _inherit = 'res.users'

    def gebeta_platform_role(self):
        self.ensure_one()
        if self.has_group('gebeta.group_platform_admin'):
            return 'admin'
        if self.has_group('gebeta.group_moderator'):
            return 'moderator'
        return None

    def gebeta_platform_profile(self):
        self.ensure_one()
        return {'id': self.gebeta_staff_id, 'name': self.name, 'role': self.gebeta_platform_role()}

    @api.model
    def gebeta_new_account(self, staff_id, name, password, groups, branch=None):
        staff_id = str(staff_id or '').strip().upper()
        name = str(name or '').strip()[:80]
        if not STAFF_ID.match(staff_id):
            raise UserError(_('A staff ID looks like P-1001.'))
        if not name:
            raise UserError(_('Give the person’s name.'))
        problem = password_problem(password, staff_id)
        if problem:
            raise UserError(problem)
        if self.sudo().with_context(active_test=False).search_count(['|', ('login', '=', staff_id), ('gebeta_staff_id', '=', staff_id)]):
            raise UserError(_('Another account already has this staff ID.'))
        return self.sudo().with_context(no_reset_password=True).create({
            'name': name, 'login': staff_id, 'gebeta_staff_id': staff_id, 'password': password,
            'gebeta_branch_id': branch.id if branch else False,
            'groups_id': [(6, 0, [self.env.ref('base.group_user').id, *[self.env.ref(g).id for g in groups]])],
        })


class PosConfig(models.Model):
    _inherit = 'pos.config'

    gebeta_listed = fields.Boolean('Listed for guests', default=True, help='Off hides it from the public directory. QR codes at its tables keep working.')
    gebeta_area = fields.Json('Area', copy=False)
    gebeta_cuisine = fields.Json('Cuisine', copy=False)
    gebeta_address = fields.Char('Address', copy=False)
    gebeta_lat = fields.Float('Latitude', digits=(9, 6), copy=False)
    gebeta_lng = fields.Float('Longitude', digits=(9, 6), copy=False)
    gebeta_cover = fields.Binary('Cover photo', attachment=True, copy=False)
    gebeta_cover_version = fields.Char(copy=False)

    def gebeta_public(self):
        self.ensure_one()
        return {
            **super().gebeta_public(),
            'area': self.gebeta_area or {'en': '', 'am': ''},
            'cuisine': self.gebeta_cuisine or {'en': '', 'am': ''},
            'address': self.gebeta_address or '',
            'lat': self.gebeta_lat or None,
            'lng': self.gebeta_lng or None,
            'cover': f'/odoo/gebeta/branch/{self.gebeta_key}/cover?v={self.gebeta_cover_version}' if self.gebeta_cover_version else None,
        }

    def gebeta_save_place(self, values):
        """Where a branch is and how it describes itself."""
        self.ensure_one()
        vals = {}
        if 'name' in values:
            name = str(values['name'] or '').strip()[:80]
            if not name:
                raise UserError(_('A restaurant needs a name.'))
            vals['name'] = name
        if 'nameAm' in values:
            vals['gebeta_name_am'] = str(values['nameAm'] or '').strip()[:80] or False
        if 'area' in values:
            vals['gebeta_area'] = pair(values['area'])
        if 'cuisine' in values:
            vals['gebeta_cuisine'] = pair(values['cuisine'])
        if 'address' in values:
            vals['gebeta_address'] = str(values['address'] or '').strip()[:200] or False
        if 'lat' in values or 'lng' in values:
            lat, lng = values.get('lat'), values.get('lng')
            if lat in (None, '') or lng in (None, ''):
                vals.update(gebeta_lat=0, gebeta_lng=0)
            else:
                lat, lng = float(lat), float(lng)
                if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                    raise UserError(_('That place isn’t on the map.'))
                vals.update(gebeta_lat=lat, gebeta_lng=lng)
        if values.get('cover'):
            vals.update(gebeta_cover=image_of(values['cover']), gebeta_cover_version=str(int(time.time())))
        if vals:
            self.write(vals)

    @api.model
    def gebeta_platform_branches(self):
        found = self.sudo().search([('gebeta_key', '!=', False), ('module_pos_restaurant', '=', True)], order='name')
        return [{**b.gebeta_public(), 'listed': b.gebeta_listed} for b in found]

    def gebeta_payment_setup(self, number):
        """A branch's own cash drawer and a shared bank account, so it can take money from day one."""
        self.ensure_one()
        Journal = self.env['account.journal'].sudo()
        Method = self.env['pos.payment.method'].sudo()
        company = self.company_id
        cash = Journal.create({'name': f'{self.name} cash', 'type': 'cash', 'code': f'C{number:03d}', 'company_id': company.id})
        bank = Method.search([('type', '=', 'bank'), ('company_id', '=', company.id)], limit=1)
        if not bank:
            journal = Journal.search([('type', '=', 'bank'), ('company_id', '=', company.id)], limit=1) or Journal.create({'name': 'Bank', 'type': 'bank', 'code': f'B{number:03d}', 'company_id': company.id})
            bank = Method.create({'name': 'Digital', 'journal_id': journal.id, 'company_id': company.id})
        self.payment_method_ids = [(6, 0, [Method.create({'name': 'Cash', 'journal_id': cash.id, 'company_id': company.id}).id, bank.id])]

    @api.model
    def gebeta_add_restaurant(self, data):
        """A new restaurant: its warehouse, branch, first floor and tables, and its owner's account."""
        Self = self.sudo()
        name = str(data.get('name') or '').strip()[:80]
        key = str(data.get('key') or '').strip().lower()
        if not name:
            raise UserError(_('A restaurant needs a name.'))
        if not KEY.match(key):
            raise UserError(_('The web address uses small letters, numbers and dashes.'))
        if Self.with_context(active_test=False).search_count([('gebeta_key', '=', key)]):
            raise UserError(_('Another restaurant already has this web address.'))
        tables = int(data.get('tables') or 0)
        if not 1 <= tables <= 200:
            raise UserError(_('A restaurant has between 1 and 200 tables.'))

        Warehouse = self.env['stock.warehouse'].sudo()
        number = Warehouse.with_context(active_test=False).search_count([]) + 1
        while Warehouse.with_context(active_test=False).search_count([('code', '=', f'G{number:03d}')]):
            number += 1
        warehouse = Warehouse.create({'name': name[:30], 'code': f'G{number:03d}'})
        branch = Self.create({'name': name, 'module_pos_restaurant': True, 'gebeta_key': key, 'picking_type_id': warehouse.pos_type_id.id})
        floor = self.env['restaurant.floor'].sudo().create({'name': 'Main hall', 'gebeta_key': 'hall', 'pos_config_ids': [(4, branch.id)]})
        for n in range(1, tables + 1):
            self.env['restaurant.table'].sudo().create({'gebeta_key': f't{n}', 'gebeta_name': str(n), 'table_number': n, 'seats': 4, 'floor_id': floor.id})
        branch.gebeta_save_place(data)
        branch.gebeta_payment_setup(number)
        branch.gebeta_ensure_lists()
        self.env['res.users'].gebeta_new_account(data.get('ownerId'), data.get('ownerName'), data.get('ownerPassword'), ['gebeta.group_owner'], branch)
        return branch


class GebetaReport(models.Model):
    """A problem somebody raised: a guest's complaint or a staff member's issue."""

    _name = 'gebeta.report'
    _description = 'Reported problem'
    _order = 'id desc'

    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='cascade')
    kind = fields.Selection([('issue', 'Issue'), ('complaint', 'Complaint')], required=True, default='issue')
    source = fields.Selection([(s, s.capitalize()) for s in ('guest', 'waiter', 'kitchen', 'barista', 'cashier', 'manager', 'owner')], required=True)
    author = fields.Char('From', help='The staff member, or how a guest said to reach them')
    service_mode = fields.Selection([('dinein', 'Dine-in'), ('takeaway', 'Takeaway')])
    table_name = fields.Char('Table')
    contact = fields.Char('Contact')
    text = fields.Char(required=True)
    status = fields.Selection(
        [('new', 'With the manager'), ('handled', 'Handled by the manager'), ('forwarded', 'Sent to the admins'), ('in_progress', 'Being looked at'), ('resolved', 'Resolved')],
        required=True, default='new', index=True,
    )
    note = fields.Char('Manager’s note')
    forwarded_by = fields.Char()
    forwarded_at = fields.Datetime()
    reply = fields.Char('Reply from the admins')
    replied_by = fields.Char()

    def gebeta_report(self):
        self.ensure_one()
        return {
            'id': self.id, 'kind': self.kind, 'source': self.source, 'author': self.author or '', 'table': self.table_name or None,
            'serviceMode': self.service_mode or None, 'account': bool(getattr(self, 'customer_account_id', False)),
            'contact': self.contact or '',
            'text': self.text, 'status': self.status, 'note': self.note or '', 'reply': self.reply or '', 'repliedBy': self.replied_by or '',
            'forwardedBy': self.forwarded_by or '', 'branch': self.config_id.name, 'branchId': self.config_id.gebeta_key,
            'at': ms(self.create_date), 'forwardedAt': ms(self.forwarded_at),
        }


class GebetaAd(models.Model):
    """An advert on the guest home page."""

    _name = 'gebeta.ad'
    _description = 'Guest page advert'
    _order = 'sequence, id desc'

    title = fields.Json(required=True)
    body = fields.Json()
    link = fields.Char(help='A restaurant page such as /restaurants/habesha-bole, or an https address')
    sequence = fields.Integer(default=10)
    live = fields.Boolean(default=True)
    start = fields.Date()
    stop = fields.Date()
    image = fields.Binary(attachment=True)
    image_version = fields.Char()

    def gebeta_ad(self):
        self.ensure_one()
        return {
            'id': self.id, 'title': self.title or {}, 'body': self.body or {}, 'link': self.link or '', 'live': self.live,
            'start': str(self.start) if self.start else None, 'stop': str(self.stop) if self.stop else None,
            'image': f'/odoo/gebeta/ad/{self.id}/image?v={self.image_version}' if self.image_version else None,
        }

    @api.model
    def gebeta_showing(self):
        today = fields.Date.context_today(self)
        ads = self.sudo().search([('live', '=', True), '|', ('start', '=', False), ('start', '<=', today), '|', ('stop', '=', False), ('stop', '>=', today)])
        return [a.gebeta_ad() for a in ads]

    @api.model
    def gebeta_save(self, data):
        title = pair(data.get('title'))
        if not title['en']:
            raise UserError(_('An advert needs a title.'))
        link = str(data.get('link') or '').strip()
        if link and not LINK.match(link):
            raise UserError(_('Link to a restaurant page or an https address.'))
        start, stop = data.get('start') or False, data.get('stop') or False
        if start and stop and start > stop:
            raise UserError(_('The advert ends before it starts.'))
        vals = {'title': title, 'body': pair(data.get('body'), 200), 'link': link or False, 'live': bool(data.get('live', True)), 'start': start, 'stop': stop}
        if str(data.get('image') or '').startswith('data:'):
            vals.update(image=image_of(data['image']), image_version=str(int(time.time())))
        ad = self.sudo().browse(int(data['id'])) if data.get('id') else None
        if ad and ad.exists():
            ad.write(vals)
            return ad
        return self.sudo().create(vals)


class GebetaHealth(models.AbstractModel):
    _name = 'gebeta.health'
    _description = 'Server health'

    @api.model
    def gebeta_report(self):
        """How the server is doing, and what needs someone's attention."""
        cr = self.env.cr
        cr.execute('SELECT pg_database_size(current_database()), (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database())')
        db_bytes, db_connections = cr.fetchone()
        disk = shutil.disk_usage(odoo_config['data_dir'] if os.path.isdir(odoo_config['data_dir']) else '/')
        disk_pct = round(disk.used / disk.total * 100)
        memory = psutil.virtual_memory()
        Doc = self.env['gebeta.fiscal.document'].sudo()
        waiting = Doc.search([('state', 'in', ('pending', 'failed'))])
        overdue = len(waiting.filtered(lambda d: d.gebeta_overdue()))
        Order = self.env['pos.order'].sudo()
        since = fields.Datetime.now().replace(hour=0, minute=0, second=0)

        def level(value, warn, bad):
            return 'bad' if value >= bad else 'warn' if value >= warn else 'ok'

        return {
            'at': int(time.time() * 1000),
            'checks': [
                {'id': 'database', 'status': 'ok', 'value': f'{db_connections}'},
                {'id': 'disk', 'status': level(disk_pct, 80, 92), 'value': f'{disk_pct}%'},
                {'id': 'memory', 'status': level(memory.percent, 85, 95), 'value': f'{round(memory.percent)}%'},
                {'id': 'receipts', 'status': 'bad' if overdue else 'warn' if waiting else 'ok', 'value': f'{len(waiting)}'},
            ],
            'server': {
                'odoo': release.version,
                'uptimeSeconds': int(time.time() - START),
                'load': round(os.getloadavg()[0], 2) if hasattr(os, 'getloadavg') else None,
                'cpus': psutil.cpu_count(),
                'workers': odoo_config['workers'],
                'databaseMb': round(db_bytes / 1024 / 1024),
                'diskFreeGb': round(disk.free / 1024 ** 3, 1),
                'memoryFreeGb': round(memory.available / 1024 ** 3, 1),
            },
            'activity': {
                'restaurants': self.env['pos.config'].sudo().search_count([('gebeta_key', '!=', False)]),
                'openBills': Order.search_count([('gebeta_ref', '!=', False), ('state', '=', 'draft')]),
                'ordersToday': self.env['gebeta.ticket'].sudo().search_count([('create_date', '>=', since)]),
                'paidToday': Order.search_count([('gebeta_ref', '!=', False), ('state', 'in', ('paid', 'done', 'invoiced')), ('date_order', '>=', since)]),
            },
        }
