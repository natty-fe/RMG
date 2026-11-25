import re

from odoo import _, fields, models
from odoo.exceptions import UserError

# What a manager decides for a branch. Every device reads these from the server.
SETTINGS = {
    'cash': True,  # accept cash
    'digital': True,  # accept digital payments
    'guestPay': True,  # guests may say they paid from their phone
    'guestCall': True,  # guests may call their waiter
    'cancelMinutes': 5,  # guests may cancel within this many minutes, until the kitchen accepts
    'siteUrl': '',  # public address printed in table QR codes
    'open': True,  # taking orders from guests right now
    'takeaway': True,  # guests may order takeaway
    'lateMinutes': 10,  # a ticket turns red after this long
    'undoMinutes': 10,  # how long the person who took a payment may undo it themselves
    'maxWaiting': 8,  # guest orders a table may have waiting for the kitchen
    'maxQty': 50,  # of one dish on one order
    'categories': [
        {'id': 'mains', 'name': {'en': 'Mains', 'am': 'ዋና ምግቦች'}, 'drink': False},
        {'id': 'fasting', 'name': {'en': 'Fasting', 'am': 'የጾም'}, 'drink': False},
        {'id': 'combos', 'name': {'en': 'Combos', 'am': 'ጥምር'}, 'drink': False},
        {'id': 'international', 'name': {'en': 'International', 'am': 'ዓለም አቀፍ'}, 'drink': False},
        {'id': 'drinks', 'name': {'en': 'Drinks', 'am': 'መጠጦች'}, 'drink': True},
    ],
    'stations': [
        {'id': 'hot', 'name': {'en': 'Hot kitchen', 'am': 'ትኩስ ወጥ ቤት'}, 'categories': ['mains', 'combos', 'international']},
        {'id': 'fasting', 'name': {'en': 'Fasting dishes', 'am': 'የጾም ምግቦች'}, 'categories': ['fasting']},
        {'id': 'drinks', 'name': {'en': 'Coffee & drinks', 'am': 'ቡና እና መጠጦች'}, 'categories': ['drinks']},
    ],
    'providers': [
        {'id': 'telebirr', 'name': 'telebirr', 'account': '', 'accountHolder': '', 'paymentInstruction': ''},
        {'id': 'cbebirr', 'name': 'CBE Birr', 'account': '', 'accountHolder': '', 'paymentInstruction': ''},
        {'id': 'cbe', 'name': 'CBE Bank', 'account': '', 'accountHolder': '', 'paymentInstruction': ''},
        {'id': 'bank', 'name': 'Bank transfer', 'account': '', 'accountHolder': '', 'paymentInstruction': ''},
    ],
}
LIMITS = {'cancelMinutes': (0, 60), 'lateMinutes': (1, 240), 'undoMinutes': (0, 120), 'maxWaiting': (1, 50), 'maxQty': (1, 500)}
ID = re.compile(r'^[a-z0-9][a-z0-9-]{0,39}$')


class PosConfig(models.Model):
    """A Gebeta branch is one restaurant Point of Sale."""

    _inherit = 'pos.config'

    gebeta_key = fields.Char(
        'Gebeta branch key', index=True, copy=False,
        help='The id the Gebeta app uses for this branch',
    )
    gebeta_settings = fields.Json('Gebeta settings', copy=False)
    gebeta_stations = fields.Json('Kitchen stations', copy=False, help='Staff ID -> the kinds of work they cover')
    gebeta_name_am = fields.Char('Name in Amharic', copy=False)
    gebeta_lock = fields.Integer('Order lock', copy=False, help='Bumped by each order, so two can’t overlap')

    _sql_constraints = [
        ('gebeta_key_unique', 'unique(gebeta_key)', 'Another branch already uses this Gebeta key.'),
    ]

    def gebeta_get_settings(self):
        self.ensure_one()
        settings = {**SETTINGS, **(self.gebeta_settings or {})}
        # Existing branches keep their configured providers. Add the CBE Bank option so
        # they can opt into receipt checks without changing the meaning of CBE Birr.
        providers = list(settings.get('providers') or [])
        if not any(str(row.get('id', '')).lower() == 'cbe' for row in providers if isinstance(row, dict)):
            providers.append({'id': 'cbe', 'name': 'CBE Bank', 'account': '', 'accountHolder': '', 'paymentInstruction': ''})
        settings['providers'] = providers
        return settings

    def gebeta_save_settings(self, values):
        """Keeps only known settings, each of the right kind."""
        self.ensure_one()
        current = self.gebeta_get_settings()
        for key, value in (values or {}).items():
            if key not in SETTINGS:
                continue
            if isinstance(SETTINGS[key], bool):
                current[key] = bool(value)
            elif key in LIMITS:
                low, high = LIMITS[key]
                current[key] = max(low, min(high, int(value or 0)))
            elif key in ('categories', 'stations', 'providers'):
                current[key] = self._gebeta_list(key, value)
            else:
                url = str(value or '').strip()[:200]
                if url and not url.startswith(('https://', 'http://')):
                    raise UserError(_('The public address starts with https://'))
                current[key] = url
        self.gebeta_settings = current
        return current

    @staticmethod
    def _gebeta_list(key, value):
        """A list the manager edits: each entry needs an id and a name."""
        if not isinstance(value, list) or not value or len(value) > 50:
            raise UserError(_('Keep at least one in the list.'))
        rows, seen = [], set()
        for row in value:
            row = row if isinstance(row, dict) else {}
            rid = str(row.get('id') or '')
            if not ID.match(rid) or rid in seen:
                raise UserError(_('Each entry needs its own short id.'))
            seen.add(rid)
            if key == 'providers':
                name = str(row.get('name') or '').strip()[:40]
                if not name:
                    raise UserError(_('Each entry needs a name.'))
                rows.append({'id': rid, 'name': name, 'account': str(row.get('account') or '').strip()[:60], 'accountHolder': str(row.get('accountHolder') or '').strip()[:80], 'paymentInstruction': str(row.get('paymentInstruction') or '').strip()[:300]})
                continue
            names = row.get('name') if isinstance(row.get('name'), dict) else {}
            en = str(names.get('en') or '').strip()[:40]
            if not en:
                raise UserError(_('Each entry needs a name.'))
            entry = {'id': rid, 'name': {'en': en, 'am': str(names.get('am') or '').strip()[:40] or en}}
            if key == 'categories':
                entry['drink'] = bool(row.get('drink'))
            else:
                entry['categories'] = [str(c)[:40] for c in row.get('categories') or []][:50]
            rows.append(entry)
        return rows

    def gebeta_save_stations(self, stations):
        self.ensure_one()
        if not isinstance(stations, dict):
            raise UserError(_('The kitchen stations could not be read.'))
        self.gebeta_stations = {str(k)[:20]: [str(s)[:40] for s in v][:20] for k, v in stations.items() if isinstance(v, list)}
        return self.gebeta_stations

    def gebeta_lock_branch(self):
        """Makes orders and payments on one branch happen one at a time. Two at once would each see
        the same stock and the same bill; the second now fails and Odoo runs the request again."""
        self.ensure_one()
        self.env.cr.execute('UPDATE pos_config SET gebeta_lock = COALESCE(gebeta_lock, 0) + 1 WHERE id = %s', [self.id])

    def gebeta_public(self):
        """What the public directory shows about a branch."""
        self.ensure_one()
        settings = self.gebeta_get_settings()
        return {
            'id': self.gebeta_key,
            'name': {'en': self.name, 'am': self.gebeta_name_am or self.name},
            'open': settings['open'],
            'takeaway': settings['takeaway'],
        }
