"""End-to-end check of opening the till and closing the day against a running Odoo.

    python odoo/tests/shift_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

Closes the branch's current shift (paying and clearing tables 5-6 first), checks the day's
summary and Odoo's accounting entry, then opens and closes a second shift with a cash float.
"""

import sys

from api_check_client import BRANCH, Client, check, failures, reset_stock, reset_tax

guest, waiter, cashier = Client(), Client(), Client()
waiter.login('W-4002')
cashier.login('C-2001')
_boss = Client()
_boss.login('M-3001')
reset_stock(_boss)
reset_tax(_boss)


def open_bill(table):
    s = cashier.call('/gebeta/service')['service']
    return next((b for b in s['bills'] if b['tableId'] == table and not b['closed']), None)


def pay_and_clear(table):
    b = open_bill(table)
    if not b:
        return
    for p in b['payments']:
        if p['status'] == 'initiated':
            cashier.call('/gebeta/payment/void', bill=b['id'], key=p['key'])
    due = round(b['tax']['total'] * 100) - sum(p['amount'] for p in b['payments'] if p['status'] == 'confirmed')
    if due > 0:
        cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': f"{b['id']}:shift:{due}", 'amount': due, 'method': 'cash'})
    cashier.call('/gebeta/table/clear', table=table)


check('a waiter can’t see the till', 'error' in waiter.call('/gebeta/shift'))

# Some business: one paid bill, one still open, one phone payment waiting
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'buna|', 'itemId': 'buna', 'qty': 2}])
pay_and_clear('t5')
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t6', lines=[{'key': 'shiro|', 'itemId': 'shiro', 'qty': 1}])
check('a second table orders', r.get('ticket'), {k: v for k, v in r.items() if k != 'service'})
guest.call('/gebeta/guest/pay', branch=BRANCH, table='t6', amount=10000)

shift = cashier.call('/gebeta/shift')['current']
check('the shift is open with today’s sales', shift and shift['state'] == 'open' and shift['bills'] >= 1 and shift['cashTaken'] >= 120, shift)
check('it lists the bill still open', open_bill('t6')['id'] in shift['openBills'], shift and shift['openBills'])
check('it counts the phone payment waiting', shift['waitingPayments'] >= 1)
r = cashier.call('/gebeta/shift/close', countedCash=shift['expectedCash'])
check('the day can’t close with a bill open', 'error' in r and open_bill('t6')['id'] in r.get('message', ''), r)

pay_and_clear('t6')
shift = cashier.call('/gebeta/shift')['current']
check('with everything settled nothing blocks closing', not shift['openBills'] and not shift['waitingPayments'], shift)
check('negative counted cash is refused', 'error' in cashier.call('/gebeta/shift/close', countedCash=-1))

counted = round(shift['expectedCash'] - 10, 2)  # ten birr short
r = cashier.call('/gebeta/shift/close', countedCash=counted)
closed = r.get('closed') or {}
check('the cashier closes the day', closed.get('state') == 'closed', r)
check('the counted cash and the difference are recorded', closed.get('countedCash') == counted and round(closed.get('difference') or 0, 2) == -10.0, closed)
check('Odoo posts the day to the accounts', bool(closed.get('accountingEntry')), closed)
check('the summary has sales and cash taken', closed.get('sales', 0) >= 380 and closed.get('cashTaken', 0) >= 380, closed)
check('closing again finds no open shift', 'error' in cashier.call('/gebeta/shift/close', countedCash=0))

s = cashier.call('/gebeta/shift')
check('the last closed shift is shown', s['current'] is None and s['last']['id'] == closed['id'], s)
check('it appears in the history', cashier.call('/gebeta/shift/history')['shifts'][0]['id'] == closed['id'])

# A new day: open with a 500 birr float, take a cash sale, close exactly
r = cashier.call('/gebeta/shift/open', openingCash=500)
check('the till opens with a float', r['current'] and r['current']['openingCash'] == 500.0, r)
check('it can’t be opened twice', 'error' in cashier.call('/gebeta/shift/open', openingCash=100))
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'macchiato|', 'itemId': 'macchiato', 'qty': 1}])
pay_and_clear('t5')
shift = cashier.call('/gebeta/shift')['current']
check('expected cash is the float plus cash taken', shift['expectedCash'] == 570.0, shift)
closed = cashier.call('/gebeta/shift/close', countedCash=570).get('closed') or {}
check('a drawer that matches closes with no difference', closed.get('state') == 'closed' and round(closed.get('difference') or 0, 2) == 0.0, closed)

# Orders after closing open a new shift by themselves
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'buna|', 'itemId': 'buna', 'qty': 1}])
check('the next order opens a new shift', (cashier.call('/gebeta/shift')['current'] or {}).get('state') == 'open')
pay_and_clear('t5')
manager = Client()
manager.login('M-3001')
for t in manager.call('/gebeta/floor')['tables']:
    if t['id'] in ('t5', 't6') and t['service']:
        manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
