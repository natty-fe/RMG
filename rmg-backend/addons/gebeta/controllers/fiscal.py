"""Tax settings and fiscal receipts (stage 3).

* Any staff member may read the branch's tax settings (the app shows VAT on bills with them).
* Only a manager changes them: TIN, VAT registration, whether menu prices include VAT, the
  service charge and how receipts are registered.
* Cashiers and managers see the receipt queue and send waiting receipts again; only a manager
  cancels a receipt, which makes a credit note.
"""

import re

from odoo import _, http
from odoo.exceptions import UserError
from odoo.http import request

from ..models.fiscal import CANCEL_REASONS
from .main import staff_branch

TIN = re.compile(r'^\d{10}$')  # Ethiopian taxpayer identification numbers have 10 digits


class GebetaFiscal(http.Controller):
    def _branch(self, roles=None):
        return staff_branch(roles)

    @http.route('/gebeta/tax', type='json', auth='user', methods=['POST'], csrf=False)
    def tax(self):
        user, config = self._branch()
        return config.gebeta_tax_settings()

    @http.route('/gebeta/tax/save', type='json', auth='user', methods=['POST'], csrf=False)
    def save(self, settings):
        user, config = self._branch({'manager'})
        seller = settings.get('seller') or {}
        tin = str(seller.get('tin') or '').strip()
        vat_registration = str(seller.get('vatRegistrationNumber') or '').strip()[:80]
        business_license = str(seller.get('businessLicenseNumber') or '').strip()[:80]
        if tin and not TIN.match(tin):
            raise UserError(_('A TIN is 10 digits.'))
        rate = float(settings.get('taxRate') or 0)
        if not 0 <= rate <= 50:
            raise UserError(_('A tax rate is between 0 and 50%.'))
        charge = float(settings.get('serviceCharge') or 0)
        if not 0 <= charge <= 25:
            raise UserError(_('A service charge is between 0 and 25%.'))
        provider = settings.get('provider') or 'none'
        if provider not in ('none', 'simulator', 'mor'):
            raise UserError(_('Unknown way of registering receipts.'))
        if provider == 'mor':
            raise UserError(_('The Ministry of Revenues connection is not available yet: the official API has not been published.'))
        if provider != 'none' and not tin:  # any registration of receipts needs the seller's TIN
            raise UserError(_('Enter the restaurant’s TIN before registering receipts.'))
        config.write({
            'gebeta_vat_registered': bool(settings.get('vatRegistered', False)),
            'gebeta_tax_rate': rate or config.gebeta_tax_rate,
            'gebeta_prices_include_vat': bool(settings.get('pricesIncludeVat', True)),
            'gebeta_service_charge': charge,
            'gebeta_fiscal_provider': provider,
            'gebeta_vat_registration_number': vat_registration or False,
            'gebeta_business_license_number': business_license or False,
        })
        company = config.company_id.sudo()
        company.write({
            'vat': tin or False,
            **({'name': seller['name'].strip()[:80]} if (seller.get('name') or '').strip() else {}),
            **({'city': seller['city'].strip()[:60]} if (seller.get('city') or '').strip() else {}),
        })
        # Open bills pick up a new service charge straight away; VAT changes apply to new dishes
        request.env['pos.order'].sudo().search([('session_id.config_id', '=', config.id), ('state', '=', 'draft'), ('gebeta_ref', '!=', False)]).gebeta_refresh_totals()
        return config.gebeta_tax_settings()

    @http.route('/gebeta/fiscal/list', type='json', auth='user', methods=['POST'], csrf=False)
    def list(self, limit=50):
        user, config = self._branch({'cashier', 'manager'})
        Doc = request.env['gebeta.fiscal.document'].sudo()
        docs = Doc.search([('config_id', '=', config.id)], limit=min(int(limit or 50), 200))
        waiting = Doc.search([('config_id', '=', config.id), ('state', 'in', ('pending', 'failed', 'local'))])
        return {
            'documents': [d.gebeta_doc() for d in docs],
            'counts': {state: Doc.search_count([('config_id', '=', config.id), ('state', '=', state)]) for state in ('local', 'pending', 'failed', 'registered', 'test', 'cancelled')},
            'overdue': sum(1 for d in waiting if d.gebeta_overdue()),
            'provider': config.gebeta_fiscal_provider,
        }

    @http.route('/gebeta/fiscal/retry', type='json', auth='user', methods=['POST'], csrf=False)
    def retry(self):
        user, config = self._branch({'cashier', 'manager'})
        request.env['gebeta.fiscal.document'].sudo().search([('config_id', '=', config.id), ('state', 'in', ('pending', 'failed'))]).gebeta_register()
        return self.list()

    @http.route('/gebeta/fiscal/verify', type='json', auth='user', methods=['POST'], csrf=False)
    def verify(self):
        """Checks that no receipt has been changed or removed."""
        self._branch({'manager'})
        return request.env['gebeta.fiscal.document'].gebeta_verify_chain()

    @http.route('/gebeta/fiscal/cancel', type='json', auth='user', methods=['POST'], csrf=False)
    def cancel(self, number, reason):
        user, config = self._branch({'manager'})
        if reason not in CANCEL_REASONS:
            raise UserError(_('Pick a reason for the cancellation.'))
        doc = request.env['gebeta.fiscal.document'].sudo().search([('config_id', '=', config.id), ('name', '=', number)], limit=1)
        if not doc:
            raise UserError(_('Unknown receipt.'))
        note = doc.gebeta_cancel(reason)
        return {'cancelled': doc.gebeta_doc(), 'creditNote': note.gebeta_doc()}
