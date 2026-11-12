"""Menu and stock (stage 4).

* The menu lives on the server. Each dish is a POS product; its Gebeta details (both names,
  description, category, options, extras, recipe, illustration, photos) are in `gebeta_menu`.
  Photos uploaded by a manager are stored in Odoo and served by /gebeta/menu/photo/...; photos
  given as web addresses are kept as addresses.
* Each ingredient is a tracked Odoo product, counted in portions (Units), with the stock it has
  in the branch's warehouse, a "low" mark and a "full" mark. Managers adjust stock; kitchen
  staff report physical counts and shortages for a manager to review.
* Gebeta's recipes are richer than Odoo's kits: a guest can leave out optional ingredients, a combo's
  choice brings another dish's ingredients and extras bring their own. So the server works out each
  order's ingredients with the same rules as the app, checks there is enough, and moves them out of
  stock to a "Kitchen use" location when the order is sent. A rejected or cancelled order moves them
  back. A kitchen stock count is an Odoo inventory adjustment.
"""

import base64
import hashlib
import json
import re
from collections import Counter

from odoo import _, api, fields, models
from odoo.exceptions import UserError

KEY = re.compile(r'^[a-z0-9][a-z0-9-]{0,59}$')
DATA_URL = re.compile(r'^data:image/(png|jpe?g|webp);base64,(.+)$', re.S)
# The kinds of ingredient: the shelves staff check the stock by
KINDS = [('drinks', 'Drinks'), ('produce', 'Vegetables and fruit'), ('meat', 'Meat and fish'), ('dairy', 'Dairy and eggs'), ('other', 'Other')]


def needs_for(menu, plate):
    """Ingredients (portions) one portion of a plate uses. Same rules as the app's plateNeeds()."""
    item = menu.get(plate.get('itemId'))
    if not item:
        return []
    removed = set(plate.get('removed') or [])
    needs = [r['ing'] for r in item.get('recipe') or [] if not (r.get('optional') and r['ing'] in removed)]
    choices = (item.get('options') or {}).get('choices') or []
    choice = next((c for c in choices if c.get('id') == plate.get('optionId')), None)
    if choice and choice.get('dish') and menu.get(choice['dish']):
        needs += [r['ing'] for r in menu[choice['dish']].get('recipe') or [] if not r.get('optional')]
    # Each extra counts as many times as the guest took it (upgradeIds repeats it)
    extras = {u.get('id'): u for u in item.get('upgrades') or []}
    for up_id in plate.get('upgradeIds') or []:
        if extras.get(up_id, {}).get('ing'):
            needs.append(extras[up_id]['ing'])
    return needs


class ProductProduct(models.Model):
    _inherit = 'product.product'

    gebeta_branch_id = fields.Many2one('pos.config', 'Gebeta branch', index=True, copy=False, help='Each branch has its own menu and ingredients')
    gebeta_ingredient_key = fields.Char('Gebeta ingredient key', index=True, copy=False)
    gebeta_name_am = fields.Char('Name in Amharic')
    gebeta_low = fields.Float('Low at (portions)')
    gebeta_full = fields.Float('Full at (portions)')
    # Which shelf it sits on, so staff check the stock a kind at a time
    gebeta_kind = fields.Selection(KINDS, 'Kind of ingredient', default='other')

    gebeta_gallery_ids = fields.Many2many('ir.attachment', 'gebeta_product_gallery_rel', 'product_id', 'attachment_id', 'Dish gallery')

    # --- Menu --------------------------------------------------------------------------------
    @api.model
    def gebeta_menu_items(self, config):
        """The branch's whole menu in the app's shape (dishes the manager deleted are left out)."""
        dishes = self.sudo().search([('gebeta_branch_id', '=', config.id), ('gebeta_key', '!=', False)], order='id')
        return [p.gebeta_dish() for p in dishes]

    def gebeta_dish(self):
        self.ensure_one()
        data = dict(self.gebeta_menu or {})
        data['id'] = self.gebeta_key
        data.setdefault('recipe', [])
        base = f'/odoo/gebeta/menu/photo/{self.gebeta_branch_id.gebeta_key}/{self.gebeta_key}'
        if self.image_1920:
            data['photo'] = f'{base}?v={self._gebeta_version(self.image_1920)}'
        if self.gebeta_gallery_ids:
            data['gallery'] = [f'{base}/{n}?v={a.checksum[:8]}' for n, a in enumerate(self.gebeta_gallery_ids.sorted('id'))] + [g for g in data.get('gallery') or [] if not str(g).startswith('/odoo/')]
        return data

    @staticmethod
    def _gebeta_version(value):
        return hashlib.sha1(value if isinstance(value, bytes) else str(value).encode()).hexdigest()[:8]

    @api.model
    def gebeta_save_dish(self, item, config):
        """Creates or updates one of the branch's dishes from the manager's editor, with its photos."""
        key = str(item.get('id') or '')
        if not KEY.match(key):
            raise UserError(_('A dish needs a short id of letters, numbers and dashes.'))
        name = item.get('name') or {}
        if not (name.get('en') or '').strip():
            raise UserError(_('A dish needs a name.'))
        price = float(item.get('price') or 0)
        if price < 0:
            raise UserError(_('A price can’t be negative.'))
        known = set(self.sudo().search([('gebeta_branch_id', '=', config.id), ('gebeta_ingredient_key', '!=', False)]).mapped('gebeta_ingredient_key'))
        for r in item.get('recipe') or []:
            if r.get('ing') not in known:
                raise UserError(_('The recipe uses an ingredient that isn’t in stock control: %s', r.get('ing')))
        Product = self.sudo().with_context(active_test=False)
        product = Product.search([('gebeta_key', '=', key), ('gebeta_branch_id', '=', config.id)], limit=1)

        photo, gallery_data, gallery_urls = item.get('photo'), [], []
        for g in item.get('gallery') or []:
            (gallery_data if str(g).startswith('data:') else gallery_urls).append(g)
        details = {k: item.get(k) for k in ('name', 'desc', 'story', 'price', 'category', 'available', 'options', 'upgrades', 'recipe', 'art')}
        vals = {
            'name': name['en'].strip()[:120],
            'list_price': price,
            'available_in_pos': True,
            'sale_ok': True,
            'type': 'consu',
            'taxes_id': [(5, 0, 0)],
            'active': True,
        }
        if photo and DATA_URL.match(photo):
            vals['image_1920'] = DATA_URL.match(photo).group(2)
        elif photo is None or (photo and not str(photo).startswith('/odoo/')):
            vals['image_1920'] = False  # removed, or now a web address
            if photo:
                details['photo'] = photo
        elif product and product.gebeta_menu and product.gebeta_menu.get('photo') and not product.image_1920:
            details['photo'] = product.gebeta_menu['photo']
        # Gallery: keep stored photos that are still listed, add new uploads, keep web addresses
        kept = [a for n, a in enumerate(product.gebeta_gallery_ids.sorted('id')) if any(str(g).startswith(f'/odoo/gebeta/menu/photo/{config.gebeta_key}/{key}/{n}?') for g in gallery_urls)] if product else []
        gallery_urls = [g for g in gallery_urls if not str(g).startswith('/odoo/')]
        new = [self.env['ir.attachment'].sudo().create({'name': f'{key}-gallery', 'datas': DATA_URL.match(g).group(2), 'mimetype': 'image/jpeg'}) for g in gallery_data[:3] if DATA_URL.match(g)]
        details['gallery'] = gallery_urls
        vals['gebeta_menu'] = details
        if product:
            product.write(vals)
        else:
            product = Product.create({**vals, 'gebeta_key': key, 'gebeta_branch_id': config.id})
        product.gebeta_gallery_ids = [(6, 0, [a.id for a in kept] + [a.id for a in new])]
        return product.gebeta_dish()

    @api.model
    def gebeta_delete_dish(self, key, config):
        product = self.sudo().search([('gebeta_key', '=', key), ('gebeta_branch_id', '=', config.id)], limit=1)
        if not product:
            raise UserError(_('Unknown dish.'))
        product.active = False  # archived: past bills still point at it

    # --- Ingredients and stock -----------------------------------------------------------------
    @api.model
    def gebeta_ingredient_of(self, config, key):
        return self.sudo().search([('gebeta_ingredient_key', '=', key), ('gebeta_branch_id', '=', config.id)], limit=1)

    @api.model
    def gebeta_ingredient_list(self, config):
        products = self.sudo().search([('gebeta_branch_id', '=', config.id), ('gebeta_ingredient_key', '!=', False)], order='id')
        return [p.gebeta_ingredient() for p in products]

    def gebeta_ingredient(self):
        self.ensure_one()
        return {'id': self.gebeta_ingredient_key, 'name': {'en': self.name, 'am': self.gebeta_name_am or self.name}, 'low': self.gebeta_low, 'full': self.gebeta_full, 'kind': self.gebeta_kind or 'other'}

    @api.model
    def gebeta_stock_levels(self, config):
        """Portions on hand per ingredient in the branch's warehouse."""
        products = self.sudo().search([('gebeta_branch_id', '=', config.id), ('gebeta_ingredient_key', '!=', False)])
        warehouse = config.gebeta_warehouse()
        return {p.gebeta_ingredient_key: p.with_context(warehouse_id=warehouse.id).qty_available for p in products}

    @api.model
    def gebeta_save_ingredient(self, ing, config, start=None):
        key = str(ing.get('id') or '')
        if not KEY.match(key):
            raise UserError(_('An ingredient needs a short id of letters, numbers and dashes.'))
        name = ing.get('name') or {}
        if not (name.get('en') or '').strip():
            raise UserError(_('An ingredient needs a name.'))
        low, full = float(ing.get('low') or 0), float(ing.get('full') or 0)
        if low < 0 or full <= low:
            raise UserError(_('“Full at” must be more than “low at”.'))
        Product = self.sudo().with_context(active_test=False)
        product = Product.search([('gebeta_ingredient_key', '=', key), ('gebeta_branch_id', '=', config.id)], limit=1)
        kind = ing.get('kind') or 'other'
        if kind not in dict(KINDS):
            raise UserError(_('Unknown kind of ingredient.'))
        vals = {'name': name['en'].strip()[:80], 'gebeta_name_am': (name.get('am') or '').strip()[:80] or False, 'gebeta_low': low, 'gebeta_full': full, 'gebeta_kind': kind, 'active': True}
        if product:
            product.write(vals)
        else:
            product = Product.create({**vals, 'gebeta_ingredient_key': key, 'gebeta_branch_id': config.id, 'type': 'consu', 'is_storable': True, 'sale_ok': False, 'available_in_pos': False})
            if start:
                product.gebeta_count(float(start), config.gebeta_warehouse())
        return product.gebeta_ingredient()

    @api.model
    def gebeta_delete_ingredient(self, key, config):
        """An ingredient still in a recipe or an extra can't go; returns those dishes' names instead."""
        users = []
        for dish in self.gebeta_menu_items(config):
            used = any(r.get('ing') == key for r in dish.get('recipe') or []) or any(u.get('ing') == key for u in dish.get('upgrades') or [])
            if used:
                users.append(dish.get('name') or {'en': dish['id'], 'am': dish['id']})
        if users:
            return users
        self.gebeta_ingredient_of(config, key).write({'active': False})
        return []

    @api.model
    def gebeta_copy_menu(self, source, target):
        """Starts a new branch from another one's menu and ingredients (with no stock yet)."""
        for ing in self.gebeta_ingredient_list(source):
            self.gebeta_save_ingredient(ing, target)
        for dish in self.gebeta_menu_items(source):
            photo = dish.get('photo')
            self.gebeta_save_dish({**dish, 'photo': None if str(photo or '').startswith('/odoo/') else photo, 'gallery': [g for g in dish.get('gallery') or [] if not str(g).startswith('/odoo/')]}, target)

    def gebeta_count(self, qty, warehouse=None):
        """A stock count: the warehouse now holds `qty` portions (an Odoo inventory adjustment)."""
        self.ensure_one()
        if qty < 0:
            raise UserError(_('A count can’t be negative.'))
        location = (warehouse or self.env['stock.warehouse'].sudo().search([('company_id', '=', self.env.company.id)], limit=1)).lot_stock_id
        Quant = self.env['stock.quant'].sudo().with_context(inventory_mode=True)
        quants = Quant._gather(self, location, strict=True)
        if not quants:
            quants = Quant.create({'product_id': self.id, 'location_id': location.id, 'inventory_quantity': qty})
        else:
            # The counted amount goes on one record; any others at the same place are counted as empty
            quants[0].inventory_quantity = qty
            quants[1:].write({'inventory_quantity': 0})
        quants.action_apply_inventory()


class GebetaStockReport(models.Model):
    _name = 'gebeta.stock.report'
    _description = 'Kitchen stock report'
    _order = 'create_date desc, id desc'

    config_id = fields.Many2one('pos.config', required=True, index=True, ondelete='cascade')
    product_id = fields.Many2one('product.product', required=True, index=True, ondelete='restrict')
    kind = fields.Selection([('low', 'Low'), ('missing', 'Missing'), ('damaged', 'Damaged'), ('other', 'Other')], required=True)
    counted_qty = fields.Float('Counted quantity')
    note = fields.Char()
    state = fields.Selection([('open', 'Open'), ('resolved', 'Resolved')], default='open', required=True, index=True)
    reported_by = fields.Many2one('res.users', required=True, readonly=True)

    def gebeta_data(self):
        self.ensure_one()
        return {'id': self.id, 'ingredient': self.product_id.gebeta_ingredient_key, 'name': self.product_id.name,
                'kind': self.kind, 'counted': self.counted_qty, 'note': self.note or '', 'state': self.state,
                'reportedBy': self.reported_by.name, 'date': fields.Datetime.to_string(self.create_date)}


class PosConfig(models.Model):
    _inherit = 'pos.config'

    def gebeta_warehouse(self):
        self.ensure_one()
        return self.picking_type_id.warehouse_id or self.env['stock.warehouse'].sudo().search([('company_id', '=', self.company_id.id)], limit=1)

    def gebeta_kitchen_location(self):
        """Where cooked ingredients go: a 'Kitchen use' location, made once per company."""
        self.ensure_one()
        Location = self.env['stock.location'].sudo()
        loc = Location.search([('name', '=', 'Kitchen use'), ('usage', '=', 'inventory'), ('company_id', '=', self.company_id.id)], limit=1)
        if not loc:
            parent = self.env.ref('stock.stock_location_locations_virtual', raise_if_not_found=False)
            loc = Location.create({'name': 'Kitchen use', 'usage': 'inventory', 'company_id': self.company_id.id, 'location_id': parent.id if parent else False})
        return loc

    def gebeta_catalogue(self):
        """Everything a phone needs to show this branch's menu, and what the manager has set."""
        self.ensure_one()
        Product = self.env['product.product']
        data = {
            'menu': Product.gebeta_menu_items(self),
            'ingredients': Product.gebeta_ingredient_list(self),
            'stock': Product.gebeta_stock_levels(self),
            'settings': self.gebeta_get_settings(),
        }
        return {**data, 'stamp': fingerprint(data)}

    def gebeta_order_needs(self, lines):
        """Portions of each ingredient a set of order lines uses."""
        menu = {d['id']: d for d in self.env['product.product'].gebeta_menu_items(self)}
        total = Counter()
        for line in lines:
            for ing in needs_for(menu, line):
                total[ing] += int(line.get('qty') or 1)
        return dict(total)

    def gebeta_shortages(self, needs):
        stock = self.env['product.product'].gebeta_stock_levels(self)
        return [ing for ing, n in needs.items() if ing in stock and stock[ing] < n]

    def gebeta_move_stock(self, needs, reference, back=False):
        """Moves ingredients out to the kitchen (or `back` into stock). Returns the moves."""
        self.ensure_one()
        Product = self.env['product.product'].sudo()
        stock_loc, kitchen = self.gebeta_warehouse().lot_stock_id, self.gebeta_kitchen_location()
        moves = self.env['stock.move'].sudo()
        for ing, qty in needs.items():
            product = Product.gebeta_ingredient_of(self, ing)
            if not product or not qty:
                continue
            src, dst = (kitchen, stock_loc) if back else (stock_loc, kitchen)
            move = moves.create({
                'name': reference, 'origin': reference, 'product_id': product.id, 'product_uom': product.uom_id.id,
                'product_uom_qty': qty, 'location_id': src.id, 'location_dest_id': dst.id, 'company_id': self.company_id.id,
            })
            move._action_confirm()
            move.quantity = qty
            move.picked = True
            move._action_done()
            moves |= move
        return moves


class GebetaTicket(models.Model):
    _inherit = 'gebeta.ticket'

    used_stock = fields.Json('Ingredients taken from stock', help='Portions per ingredient, put back if the ticket is rejected or cancelled')
    rejected_stock = fields.Json('Ingredients before rejection', copy=False)

    def gebeta_return_stock(self):
        for t in self.filtered('used_stock'):
            t.config_id.gebeta_move_stock(t.used_stock, f'{t.name} returned', back=True)
            t.used_stock = False

    def gebeta_ticket(self, guest=False):
        data = super().gebeta_ticket(guest=guest)
        if self.used_stock:
            data['used'] = self.used_stock
        return data


def fingerprint(data):
    """So the app only downloads and redraws what really changed."""
    return hashlib.sha1(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def b64_image(product, index=None):
    if index is None:
        return base64.b64decode(product.image_1920) if product.image_1920 else None
    gallery = product.gebeta_gallery_ids.sorted('id')
    return base64.b64decode(gallery[index].datas) if 0 <= index < len(gallery) else None
