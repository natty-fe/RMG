"""End-to-end check of the manager's reports against a running Odoo.

    python odoo/tests/report_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

Makes one known sale and checks every figure moves by exactly that much.
"""

import sys

from api_check_client import BRANCH, Client, check, failures, reset_stock, reset_tax

guest, waiter, kitchen, cashier, manager = Client(), Client(), Client(), Client(), Client()
waiter.login('W-4002')
kitchen.login('K-1001')
cashier.login('C-2001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)

check('only managers see reports', 'error' in waiter.call('/gebeta/report', days=1) and 'error' in cashier.call('/gebeta/report', days=1))
# Shiro's recipe costed: every ingredient gets a price, so its food cost is complete
shiro = next(d for d in manager.call('/gebeta/menu')['menu'] if d['id'] == 'shiro')
sup = manager.call('/gebeta/supplier/save', supplier={'name': 'Report test supplier'})['purchasing']['suppliers']
sid = next(s['id'] for s in sup if s['name'] == 'Report test supplier')
for r in shiro['recipe']:
    manager.call('/gebeta/ingredient/supply', ingredient=r['ing'], supplier=sid, cost=10)

before = manager.call('/gebeta/report', days=1)
b_best = {b['id']: b for b in before['best']}
b_waiter = {w['id']: w for w in before['waiters']}

r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'shiro|', 'itemId': 'shiro', 'qty': 2}])
ticket = r['ticket']
for st in ('accepted', 'ready'):
    kitchen.call('/gebeta/ticket/move', ticket=ticket, status=st)
waiter.call('/gebeta/ticket/move', ticket=ticket, status='completed')
bill = next(b for b in cashier.call('/gebeta/service')['service']['bills'] if b['tableId'] == 't5' and not b['closed'])
due = round(bill['tax']['total'] * 100)
cashier.call('/gebeta/payment/add', bill=bill['id'], payment={'key': f"{bill['id']}:all", 'amount': due, 'method': 'cash'})
cashier.call('/gebeta/table/clear', table='t5')

after = manager.call('/gebeta/report', days=1)
k0, k1 = before['kpis'], after['kpis']
check('one more bill paid', k1['bills'] == k0['bills'] + 1, (k0['bills'], k1['bills']))
check('sales grow by exactly the bill (2 × 260)', round(k1['sales'] - k0['sales'], 2) == 520.0, round(k1['sales'] - k0['sales'], 2))
check('cash taken grows by the same', round(after['methods']['cash'] - before['methods']['cash'], 2) == 520.0)
check('today’s hours add up to the sales', round(sum(s['sales'] for s in after['series']), 2) == k1['sales'])
a_best = {b['id']: b for b in after['best']}
sh = a_best.get('shiro')
check('Shiro’s sold count goes up by 2', sh and sh['qty'] == b_best.get('shiro', {}).get('qty', 0) + 2, sh)
cost_per = 10 * len(shiro['recipe'])
check('its food cost comes from the recipe and supplier prices', sh and sh['costComplete'] and round(sh['foodCost'] - b_best.get('shiro', {}).get('foodCost', 0), 2) == 2 * cost_per, sh)
w = {x['id']: x for x in after['waiters']}.get('W-4002')
check('the table’s waiter gets the bill', w and w['bills'] == b_waiter.get('W-4002', {}).get('bills', 0) + 1, w)
check('the kitchen time is measured', after['kitchen']['timed'] == before['kitchen']['timed'] + 1 and after['kitchen']['avgReadyMinutes'] is not None)
check('the period covers 7 and 30 days too', len(manager.call('/gebeta/report', days=7)['series']) == 7 and len(manager.call('/gebeta/report', days=30)['series']) == 30)

# Tidy up: the table clean, the test prices off, the supplier archived
t = next(x for x in manager.call('/gebeta/floor')['tables'] if x['id'] == 't5')
if t['service']:
    manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})
for r in shiro['recipe']:
    manager.call('/gebeta/ingredient/supply', ingredient=r['ing'], supplier=None)
manager.call('/gebeta/supplier/archive', id=sid)
reset_stock(manager)

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
