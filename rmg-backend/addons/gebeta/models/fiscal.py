"""Tax and fiscal receipts (stage 3). Optional: off until a restaurant's tax rules are set up.

Tax rules differ by restaurant and country, so nothing here is switched on by default. A branch
that charges tax turns it on and sets its rate; the notes below describe Ethiopia, the first
country this was worked out for.

Ethiopia: VAT is 15% (VAT Proclamation No. 1341/2024; registration is required above ETB 2 million
taxable sales a year). Electronic Invoicing System Administration Directive No. 1142/2026 makes
invoicing "clearance" based: a receipt is only valid once the Ministry of Revenues' system has
registered it and returned a registration number (IRN for invoices, RRN for receipts) and a QR
code. Restaurants are among the sectors whose system must keep working offline; receipts made
offline must be registered within 72 hours of the connection coming back.

At the time of writing the Ministry has not published its API, data schema or rollout dates, and
systems need accreditation (including INSA security clearance) before they may connect. So:

* every bill carries correct VAT, worked out by Odoo's tax engine (prices may include VAT or not);
* when a bill closes, a numbered fiscal receipt is made with everything the Ministry asks for
  (seller TIN and address, buyer, lines with tax, totals, payment mode, the system's own counter);
* receipts wait in a queue until a "fiscal provider" registers them. Providers:
    - `none`: receipts are kept as provisional (not registered);
    - `simulator`: registers receipts with clearly marked TEST numbers, for training and testing;
    - `mor`: the Ministry connection, to be filled in once the official specification is out.
  A retry job sends anything still waiting, and flags receipts close to the 72-hour limit;
* a registered receipt is cancelled by a credit note that points at it (Directive arts. 25-28).
"""

import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
from datetime import timedelta

from odoo import _, api, fields, models
from odoo.exceptions import UserError

_logger = logging.getLogger(__name__)
NO_FISCAL_KEY = ('GEBETA_FISCAL_KEY IS NOT SET. Receipts are signed with a key stored in the database, so anyone who '
                 'can change the database can re-sign them. Set it before the first real receipt and never change it.')

OFFLINE_LIMIT = timedelta(hours=72)
CANCEL_REASONS = {
    'duplicate': 'Duplicate',
    'data_entry_error': 'Data entry error',
    'order_cancelled': 'Order cancelled',
    'calculation_error': 'Calculation error',
}


class PosConfig(models.Model):
    _inherit = 'pos.config'

    gebeta_vat_registered = fields.Boolean(
        'Charges tax', default=False,
        help='Off until the restaurant\'s tax rules are set up: bills then carry no tax',
    )
    gebeta_vat_registration_number = fields.Char('VAT registration number')
    gebeta_business_license_number = fields.Char('Business licence number')
    gebeta_tax_rate = fields.Float('Tax rate (%)', default=15.0)
    gebeta_prices_include_vat = fields.Boolean('Menu prices include tax', default=True)
    gebeta_service_charge = fields.Float('Service charge (%)', default=0.0, help='Added to every bill; VAT applies to it too')
    gebeta_fiscal_provider = fields.Selection(
        [('none', 'Not connected (provisional receipts)'), ('simulator', 'Test registration'), ('mor', 'Ministry of Revenues')],
        string='Receipt registration', default='none', required=True,
    )
    gebeta_mor_system_number = fields.Char('MoR system number', groups='base.group_system')
    gebeta_mor_client_id = fields.Char('MoR client ID', groups='base.group_system')
    gebeta_mor_client_secret = fields.Char('MoR client secret', groups='base.group_system')
    gebeta_mor_api_key = fields.Char('MoR API key', groups='base.group_system')
    gebeta_mor_url = fields.Char('MoR address', groups='base.group_system')

    # --- Taxes ---------------------------------------------------------------------------------
    def gebeta_vat_tax(self):
        """The tax to put on bill lines: none if the branch charges no tax, else its rate, included in
        or added to the price as the restaurant chooses. Taxes at other rates, and the 'included'
        variants, are copied once from the company's sales tax (so they post to the same accounts)."""
        self.ensure_one()
        if not self.gebeta_vat_registered or not self.gebeta_tax_rate:
            return self.env['account.tax']
        Tax = self.env['account.tax'].sudo()
        rate = self.gebeta_tax_rate
        sale = self.company_id.account_sale_tax_id or Tax.search([('type_tax_use', '=', 'sale'), ('amount_type', '=', 'percent'), ('company_id', '=', self.company_id.id)], limit=1)
        if not sale:
            raise UserError(_('No sales tax is set up for this company in Odoo.'))
        base = sale if sale.amount == rate else Tax.search([('type_tax_use', '=', 'sale'), ('amount', '=', rate), ('amount_type', '=', 'percent'), ('price_include', '=', False), ('company_id', '=', self.company_id.id)], limit=1)
        if not base:
            base = sale.copy({'name': f'{rate:g}%', 'amount': rate})
        if not self.gebeta_prices_include_vat:
            return base
        included = Tax.search([('gebeta_vat_included_of', '=', base.id)], limit=1)
        if not included:
            included = base.copy({'name': f'{base.name} (included)', 'price_include_override': 'tax_included', 'gebeta_vat_included_of': base.id})
        return included

    def gebeta_tax_settings(self):
        self.ensure_one()
        company = self.company_id
        return {
            'vatRegistered': self.gebeta_vat_registered,
            'pricesIncludeVat': self.gebeta_prices_include_vat,
            'serviceCharge': self.gebeta_service_charge,
            'vatRate': self.gebeta_tax_rate if self.gebeta_vat_registered else 0,
            'taxRate': self.gebeta_tax_rate,
            'provider': self.gebeta_fiscal_provider,
            'seller': {
                'name': company.name,
                'tin': company.vat or '',
                'vatRegistrationNumber': self.gebeta_vat_registration_number or '',
                'businessLicenseNumber': self.gebeta_business_license_number or '',
                'city': company.city or '',
                'region': company.state_id.name or '',
                'branch': self.name,
            },
        }


class AccountTax(models.Model):
    _inherit = 'account.tax'

    gebeta_vat_included_of = fields.Many2one('account.tax', 'Price-included copy of', index=True, copy=False)


class GebetaFiscalDocument(models.Model):
    """A fiscal receipt (or a credit note cancelling one), as the Ministry needs it."""

    _name = 'gebeta.fiscal.document'
    _description = 'Fiscal receipt'
    _order = 'id desc'

    name = fields.Char('Document number', required=True, index=True, copy=False)
    config_id = fields.Many2one('pos.config', 'Branch', required=True, index=True, ondelete='restrict')
    order_id = fields.Many2one('pos.order', 'Bill', index=True, ondelete='restrict')
    kind = fields.Selection([('receipt', 'Receipt'), ('credit_note', 'Credit note')], required=True, default='receipt')
    original_id = fields.Many2one('gebeta.fiscal.document', 'Cancels', index=True)
    counter = fields.Integer('System counter', required=True, help='Unbroken count of documents this system issued')
    issued_at = fields.Datetime(required=True, default=fields.Datetime.now)
    data = fields.Json('Receipt data', required=True)
    digest = fields.Char('Fingerprint', help='Signature of this document and the one before it, so a change to either is visible')
    prev_digest = fields.Char('Previous fingerprint', help='Empty for receipts made before signing began')
    signed = fields.Boolean(help='Off for receipts made before signing began')
    state = fields.Selection(
        [('local', 'Provisional (not registered)'), ('pending', 'Waiting to register'), ('registered', 'Registered'),
         ('test', 'Test registration'), ('failed', 'Registration failed'), ('cancelled', 'Cancelled')],
        required=True, default='pending', index=True,
    )
    irn = fields.Char('Registration number')
    qr = fields.Char('QR code content')
    attempts = fields.Integer()
    last_error = fields.Char()
    cancel_reason = fields.Selection(list(CANCEL_REASONS.items()))

    _sql_constraints = [('name_unique', 'unique(config_id, name)', 'This document number is already used.')]

    # --- Making documents ----------------------------------------------------------------------
    @api.model
    def gebeta_issue(self, order):
        """Makes the receipt for a closed bill (once) and tries to register it."""
        existing = self.sudo().search([('order_id', '=', order.id), ('kind', '=', 'receipt')], limit=1)
        if existing:
            return existing
        config = order.session_id.config_id
        doc = self.sudo().create(self._prepare(config, 'receipt', self._receipt_data(order, config), order=order))
        doc.gebeta_register()
        return doc

    def gebeta_cancel(self, reason):
        """Cancels a receipt with a credit note for the same amounts (Directive arts. 25-28)."""
        self.ensure_one()
        if self.kind != 'receipt' or self.state == 'cancelled':
            raise UserError(_('Only a receipt that is not already cancelled can be cancelled.'))
        if reason not in CANCEL_REASONS:
            raise UserError(_('Pick a reason for the cancellation.'))
        data = {**self.data, 'documentType': 'CREDIT_NOTE', 'reference': {'number': self.name, 'irn': self.irn}, 'reason': reason}
        note = self.sudo().create(self._prepare(self.config_id, 'credit_note', data, original=self))
        self.write({'state': 'cancelled', 'cancel_reason': reason})
        note.gebeta_register()
        return note

    def _prepare(self, config, kind, data, order=None, original=None):
        seq = self.env['ir.sequence'].sudo().next_by_code('gebeta.fiscal')
        counter = int(seq.split('-')[-1])
        data = {**data, 'documentNumber': seq, 'counter': counter}
        previous = self.sudo().search([('signed', '=', True)], order='counter desc', limit=1)
        prev_digest = previous.digest or ''
        provider = config.gebeta_fiscal_provider
        return {
            'name': seq, 'config_id': config.id, 'order_id': order.id if order else False, 'kind': kind,
            'original_id': original.id if original else False, 'counter': counter, 'data': data,
            'digest': self._gebeta_sign(data, prev_digest), 'prev_digest': prev_digest, 'signed': True,
            'state': 'local' if provider == 'none' else 'pending',
        }

    def _register_hook(self):
        super()._register_hook()
        if not os.environ.get('GEBETA_FISCAL_KEY'):
            _logger.warning(NO_FISCAL_KEY)

    @api.model
    def _gebeta_key(self):
        """The signing key. Set GEBETA_FISCAL_KEY on the server to keep it out of the database, so
        someone who can only change the database can't re-sign a receipt. Without it (tests and the
        demo) a key is made and kept in the database."""
        key = os.environ.get('GEBETA_FISCAL_KEY')
        if key:
            return key
        Param = self.env['ir.config_parameter'].sudo()
        key = Param.get_param('gebeta.fiscal_key')
        if not key:
            _logger.warning(NO_FISCAL_KEY + ' Signing receipts with a key made now and kept in the database.')
            key = secrets.token_hex(32)
            Param.set_param('gebeta.fiscal_key', key)
        return key

    @api.model
    def _gebeta_sign(self, data, prev_digest):
        payload = prev_digest + json.dumps(data, sort_keys=True, ensure_ascii=False)
        return hmac.new(self._gebeta_key().encode(), payload.encode(), hashlib.sha256).hexdigest()

    @api.model
    def gebeta_verify_chain(self):
        """Checks every signed document, in order: its own data, its link to the one before, and that
        no number is missing. Answers with the first problems found."""
        docs = self.sudo().search([], order='counter')
        problems, last, last_counter = [], '', None
        for doc in docs:
            if last_counter is not None and doc.counter != last_counter + 1:
                problems.append({'number': doc.name, 'problem': 'number_missing'})
            last_counter = doc.counter
            if not doc.signed:
                continue
            if doc.prev_digest != last:
                problems.append({'number': doc.name, 'problem': 'chain_broken'})
            elif doc.digest != self._gebeta_sign(doc.data, doc.prev_digest):
                problems.append({'number': doc.name, 'problem': 'changed'})
            last = doc.digest
        return {'checked': len(docs), 'ok': not problems, 'problems': problems[:20]}

    @api.model
    def _receipt_data(self, order, config):
        """Everything the Ministry asks for on a receipt, from the closed bill."""
        company = config.company_id
        lines = []
        for line in order.lines.sorted('id'):
            qty = line.qty or 1
            lines.append({
                'description': (line.gebeta_label or {}).get('en') or line.full_product_name,
                'descriptionAm': (line.gebeta_label or {}).get('am'),
                'quantity': qty,
                'unitPrice': round(line.price_subtotal / qty, 2),
                'preTaxValue': round(line.price_subtotal, 2),
                'taxRate': round(sum(line.tax_ids.mapped('amount')), 2),
                'taxAmount': round(line.price_subtotal_incl - line.price_subtotal, 2),
                'totalAmount': round(line.price_subtotal_incl, 2),
            })
        modes = sorted({p.method for p in order.gebeta_payment_ids if p.status == 'confirmed'})
        return {
            'documentType': 'TAX_INVOICE' if order.gebeta_invoice_buyer else 'RECEIPT',
            'transactionType': 'B2C',
            'date': fields.Datetime.now().strftime('%Y-%m-%dT%H:%M:%S'),
            'seller': {
                'tin': company.vat or '',
                'vatRegistrationNumber': config.gebeta_vat_registration_number or '',
                'businessLicenseNumber': config.gebeta_business_license_number or '',
                'name': company.name,
                'branch': config.name,
                'city': company.city or '',
                'region': company.state_id.name or '',
            },
            'buyer': order.gebeta_invoice_buyer or {'type': 'walk_in'},
            'bill': order.gebeta_ref,
            'items': lines,
            'totals': {
                'preTax': round(sum(l['preTaxValue'] for l in lines), 2),
                'tax': round(sum(l['taxAmount'] for l in lines), 2),
                'total': round(sum(l['totalAmount'] for l in lines), 2),
            },
            'paymentMode': '+'.join(m.upper() for m in modes) or 'CASH',
            'systemNumber': config.sudo().gebeta_mor_system_number or '',
        }

    # --- Registering -----------------------------------------------------------------------------
    def gebeta_register(self):
        """Sends documents to the provider. Failures stay in the queue for the retry job."""
        for doc in self.filtered(lambda d: d.state in ('pending', 'failed')):
            provider = doc.config_id.gebeta_fiscal_provider
            try:
                if provider == 'simulator':
                    irn = f"TEST-{doc.config_id.id}-{doc.counter:08d}-{secrets.token_hex(4).upper()}"
                    qr = 'TEST|' + base64.urlsafe_b64encode(json.dumps({'irn': irn, 'no': doc.name, 'total': doc.data['totals']['total'], 'date': doc.data['date'], 'tin': doc.data['seller']['tin']}).encode()).decode()
                    doc.write({'state': 'test', 'irn': irn, 'qr': qr, 'last_error': False, 'attempts': doc.attempts + 1})
                elif provider == 'mor':
                    raise UserError(_('The Ministry of Revenues connection is not available yet: the official API has not been published.'))
                else:
                    doc.state = 'local'
            except Exception as e:  # noqa: BLE001 — any failure keeps the document in the queue
                _logger.warning('Fiscal registration failed for %s: %s', doc.name, e)
                doc.write({'state': 'failed', 'last_error': str(e)[:250], 'attempts': doc.attempts + 1})

    @api.model
    def gebeta_retry_queue(self):
        """Scheduled job: registers everything still waiting."""
        self.sudo().search([('state', 'in', ('pending', 'failed'))], limit=500).gebeta_register()

    def gebeta_overdue(self):
        self.ensure_one()
        return self.state in ('pending', 'failed', 'local') and fields.Datetime.now() - self.issued_at > OFFLINE_LIMIT

    def gebeta_doc(self):
        self.ensure_one()
        return {
            'number': self.name,
            'kind': self.kind,
            'state': self.state,
            'irn': self.irn or None,
            'qr': self.qr or None,
            'issuedAt': int(self.issued_at.timestamp() * 1000),
            'data': self.data,
            'overdue': self.gebeta_overdue(),
            'error': self.last_error or None,
            'cancels': self.original_id.name or None,
            'cancelledBy': self.search([('original_id', '=', self.id)], limit=1).name or None,
        }
