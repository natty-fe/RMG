"""End-to-end check of taking an extra more than once (e.g. three extra eggs).

    python odoo/tests/extras_check.py            (Odoo on http://127.0.0.1:8069, demo branch)
"""

import sys

from api_check_client import BRANCH, Client, check, failures, reset_stock, reset_tax

guest, kitchen, manager = Client(), Client(), Client()
kitchen.login('K-1001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)

line = {'key': 'doro-wat|extra-egg|extra-egg|extra-egg', 'itemId': 'doro-wat', 'upgradeIds': ['extra-egg'] * 3, 'qty': 1, 'removed': ['egg']}
kitchen.call('/gebeta/stock/set', ingredient='egg', qty=10)
before = manager.call('/gebeta/menu')['stock']
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[line])
after = manager.call('/gebeta/menu')['stock']
bill = next(b for b in r['service']['bills'] if b['tableId'] == 't5' and not b['closed'])
mine = [i for i in bill['items'] if i['id'].startswith(r['ticket'])]
check('three extra eggs are priced three times (450 + 3 × 25)', [i['price'] for i in mine] == [525.0], mine)
check('and take three eggs from stock', before['egg'] - after['egg'] == 3, (before['egg'], after['egg']))
check('more than 10 of one extra is refused', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{**line, 'upgradeIds': ['extra-egg'] * 11}]))
kitchen.call('/gebeta/stock/set', ingredient='egg', qty=2)
r2 = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[line])
check('if only 2 eggs are left, 3 extra eggs are refused', r2.get('missing') == ['egg'], r2.get('missing'))
kitchen.call('/gebeta/ticket/move', ticket=r['ticket'], status='rejected')
reset_stock(manager)
t = next(x for x in manager.call('/gebeta/floor')['tables'] if x['id'] == 't5')
if t['service']:
    manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
