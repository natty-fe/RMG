"""End-to-end check of VAT, the service charge and fiscal receipts against a running Odoo.

    python odoo/tests/fiscal_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

Changes the branch's tax settings while it runs and puts them back at the end.
"""

import sys

from api_check_client import BRANCH, Client, check, failures, reset_stock, reset_tax

guest, waiter, cashier, manager = Client(), Client(), Client(), Client()
waiter.login('W-4002')
cashier.login('C-2001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)
original = manager.call('/gebeta/tax')


def settings(**changes):
    current = manager.call('/gebeta/tax')
    return manager.call('/gebeta/tax/save', settings={**current, **changes, 'seller': {**current['seller'], **changes.get('seller', {})}})


def order_and_close(table, lines):
    """A guest orders, the cashier takes cash for the whole bill and clears the table."""
    r = guest.call('/gebeta/order/place', branch=BRANCH, table=table, lines=lines)
    s = cashier.call('/gebeta/service')['service']
    bill = next(b for b in s['bills'] if b['tableId'] == table and not b['closed'])
    due = round(bill['tax']['total'] * 100)
    cashier.call('/gebeta/payment/add', bill=bill['id'], payment={'key': f"{bill['id']}:all", 'amount': due, 'method': 'cash'})
    s = cashier.call('/gebeta/table/clear', table=table)['service']
    closed = next(b for b in s['bills'] if b['id'] == bill['id'])
    t = next(x for x in manager.call('/gebeta/floor')['tables'] if x['id'] == table)
    manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})
    return bill, closed, r


doro = [{'key': 'doro-wat|', 'itemId': 'doro-wat', 'qty': 1}]
buna = [{'key': 'buna|', 'itemId': 'buna', 'qty': 1}]

# --- Settings --------------------------------------------------------------------------------
check('tax is off until a restaurant sets it up', original.get('vatRegistered') is False and original.get('vatRate') == 0, original)
check('a waiter can’t change them', 'error' in waiter.call('/gebeta/tax/save', settings=original))
check('a TIN must be 10 digits', 'error' in manager.call('/gebeta/tax/save', settings={**original, 'seller': {'tin': '123'}}))
check('the Ministry connection isn’t offered until it exists', 'error' in manager.call('/gebeta/tax/save', settings={**original, 'provider': 'mor', 'seller': {'tin': '0012345678'}}))
check('registering receipts needs a TIN', 'error' in manager.call('/gebeta/tax/save', settings={**original, 'provider': 'simulator', 'seller': {'tin': ''}}))
check('a tax rate must be sensible', 'error' in manager.call('/gebeta/tax/save', settings={**original, 'vatRegistered': True, 'taxRate': 90}))
s = settings(vatRegistered=True, taxRate=15, pricesIncludeVat=True, provider='simulator', serviceCharge=10, seller={'tin': '0012345678'})
check('a manager saves TIN, service charge and test registration', s['provider'] == 'simulator' and s['serviceCharge'] == 10 and s['seller']['tin'] == '0012345678', s)

# --- VAT included in menu prices, with a 10% service charge ------------------------------------
bill, closed, placed = order_and_close('t5', doro)
tax = bill['tax']
check('VAT is inside the menu price', tax['net'] == 391.3 and abs(tax['vat'] - (58.7 + 5.87)) < 0.011, tax)
check('the service charge is 10% of the food before VAT, with VAT on top', tax['service'] == 39.13 and tax['total'] == 495.0, tax)
check('the bill shows the service charge as a line', any(i['id'] == 'service-charge' and i['price'] == 45.0 for i in bill['items']), bill['items'])
check('guests see VAT on their bill', placed['service']['tax']['vatRate'] == 15 and placed['service']['bills'][0]['tax']['total'] == 495.0)
rc = closed.get('receipt') or {}
check('closing the bill issues a fiscal receipt', rc.get('kind') == 'receipt' and rc.get('number', '').startswith('FS-'), rc)
check('test registration gives a TEST number and QR', rc.get('state') == 'test' and rc.get('irn', '').startswith('TEST-') and rc.get('qr', '').startswith('TEST|'), rc)
d = rc.get('data') or {}
check('the receipt has the seller’s TIN and branch', d.get('seller', {}).get('tin') == '0012345678' and 'Bole' in d.get('seller', {}).get('branch', ''), d.get('seller'))
check('the receipt lists each line with its VAT', len(d.get('items', [])) == 2 and all({'preTaxValue', 'taxAmount', 'totalAmount', 'taxRate'} <= set(i) for i in d['items']), d.get('items'))
check('the receipt totals match the bill', d.get('totals', {}).get('total') == 495.0 and d.get('paymentMode') == 'CASH', d.get('totals'))

# --- Cancelling a receipt -----------------------------------------------------------------------
check('a cashier can’t cancel a receipt', 'error' in cashier.call('/gebeta/fiscal/cancel', number=rc['number'], reason='order_cancelled'))
check('a cancellation needs a reason', 'error' in manager.call('/gebeta/fiscal/cancel', number=rc['number'], reason='because'))
r = manager.call('/gebeta/fiscal/cancel', number=rc['number'], reason='order_cancelled')
note = r.get('creditNote') or {}
check('a manager cancels it with a credit note', r.get('cancelled', {}).get('state') == 'cancelled' and note.get('kind') == 'credit_note' and note.get('cancels') == rc['number'], r)
check('the credit note carries the same amounts', note.get('data', {}).get('totals') == d.get('totals') and note.get('data', {}).get('reference', {}).get('irn') == rc['irn'])
check('a receipt can’t be cancelled twice', 'error' in manager.call('/gebeta/fiscal/cancel', number=rc['number'], reason='duplicate'))

# --- VAT added on top of menu prices -----------------------------------------------------------
settings(pricesIncludeVat=False, serviceCharge=0)
bill, closed, _ = order_and_close('t6', buna)
check('with VAT on top, a 60 birr coffee costs 69', bill['tax'] == {'net': 60.0, 'service': 0.0, 'vat': 9.0, 'total': 69.0}, bill['tax'])

# --- Below the VAT threshold --------------------------------------------------------------------
settings(vatRegistered=False, provider='none')
bill, closed, _ = order_and_close('t7', buna)
check('a restaurant not registered for VAT charges none', bill['tax']['vat'] == 0 and bill['tax']['total'] == 60.0, bill['tax'])
check('without registration the receipt is provisional', closed.get('receipt', {}).get('state') == 'local', closed.get('receipt'))

# --- The queue ------------------------------------------------------------------------------------
q = cashier.call('/gebeta/fiscal/list')
check('cashiers see the receipt queue', q.get('counts', {}).get('test', 0) >= 1 and q['counts'].get('cancelled', 0) >= 1 and q['counts'].get('local', 0) >= 1, q.get('counts'))
check('documents are numbered without gaps', len({x['number'] for x in q['documents']}) == len(q['documents']))
check('a waiter can’t see the queue', 'error' in waiter.call('/gebeta/fiscal/list'))

# Put the branch's settings back
manager.call('/gebeta/tax/save', settings=original)
check('settings restored', manager.call('/gebeta/tax') == original)

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
