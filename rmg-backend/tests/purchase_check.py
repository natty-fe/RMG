"""End-to-end check of suppliers, purchase orders and recording goods that arrive, against a running Odoo.

    python odoo/tests/purchase_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

Adds a test supplier (archived again at the end) and puts the demo stock back afterwards.
"""

import sys
import time

from api_check_client import Client, check, failures, reset_stock, reset_tax

waiter, kitchen, manager = Client(), Client(), Client()
waiter.login('W-4002')
kitchen.login('K-1001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)

check('a waiter can’t see purchasing', 'error' in waiter.call('/gebeta/purchasing'))
check('the kitchen can', 'purchasing' in kitchen.call('/gebeta/purchasing'))

name = f'Test supplier {int(time.time())}'
check('a supplier’s TIN must be 10 digits', 'error' in manager.call('/gebeta/supplier/save', supplier={'name': name, 'tin': '12'}))
check('the kitchen can’t add suppliers', 'error' in kitchen.call('/gebeta/supplier/save', supplier={'name': name}))
r = manager.call('/gebeta/supplier/save', supplier={'name': name, 'phone': '0911223344', 'tin': '0099887766', 'note': 'Order on Mondays'})
sup = next(s for s in r['purchasing']['suppliers'] if s['name'] == name)
check('a manager adds a supplier', sup['phone'] == '0911223344' and sup['note'] == 'Order on Mondays', sup)

r = manager.call('/gebeta/ingredient/supply', ingredient='egg', supplier=sup['id'], cost=8)
egg = next(i for i in manager.call('/gebeta/menu')['ingredients'] if i['id'] == 'egg')
check('eggs come from that supplier at 8 birr', egg.get('supplier') == sup['id'] and egg.get('cost') == 8, egg)

manager.call('/gebeta/stock/set', ingredient='egg', qty=2)
p = manager.call('/gebeta/purchasing')['purchasing']
group = next((g for g in p['suggestions'] if g['supplier'] == sup['id']), None)
line = next((l for l in (group or {}).get('lines', []) if l['ingredient'] == 'egg'), None)
check('low eggs are suggested, enough to fill up, at the supplier’s price', line and line['qty'] == egg['full'] - 2 and line['price'] == 8, line)

check('the kitchen can’t order', 'error' in kitchen.call('/gebeta/purchase/create', supplier=sup['id'], lines=[line]))
check('an order needs a quantity', 'error' in manager.call('/gebeta/purchase/create', supplier=sup['id'], lines=[{**line, 'qty': 0}]))
r = manager.call('/gebeta/purchase/create', supplier=sup['id'], lines=[line])
po = r['order']
order = next(o for o in r['purchasing']['orders'] if o['id'] == po)
check('a manager drafts an order from the suggestion', order['state'] == 'draft' and order['total'] == line['qty'] * 8, order)
check('eggs on order aren’t suggested again', not any(l['ingredient'] == 'egg' for g in r['purchasing']['suggestions'] for l in g['lines']))
check('a draft can’t be received', 'error' in manager.call('/gebeta/purchase/receive', id=po, lines=[{'ingredient': 'egg', 'qty': 1}]))
r = manager.call('/gebeta/purchase/confirm', id=po)
check('the manager confirms it', next(o for o in r['purchasing']['orders'] if o['id'] == po)['state'] == 'ordered')

check('the kitchen can’t record goods arriving', 'error' in kitchen.call('/gebeta/purchase/receive', id=po, lines=[{'ingredient': 'egg', 'qty': 10}]))
r = manager.call('/gebeta/purchase/receive', id=po, lines=[{'ingredient': 'egg', 'qty': 10}])
order = next(o for o in r['purchasing']['orders'] if o['id'] == po)
check('the kitchen records part of the goods arriving', r['stock']['egg'] == 12 and order['state'] == 'partial' and order['expecting'], (r['stock']['egg'], order['state']))
check('recording goods needs something in it', 'error' in manager.call('/gebeta/purchase/receive', id=po, lines=[{'ingredient': 'egg', 'qty': 0}]))
check('a part-received order can’t be cancelled', 'error' in manager.call('/gebeta/purchase/cancel', id=po))
check('a supplier with open orders can’t be archived', 'error' in manager.call('/gebeta/supplier/archive', id=sup['id']))
r = manager.call('/gebeta/purchase/receive', id=po, lines=[{'ingredient': 'egg', 'qty': 2}], final=True)
order = next(o for o in r['purchasing']['orders'] if o['id'] == po)
check('the rest isn’t coming: the order is closed', r['stock']['egg'] == 14 and not order['expecting'] and order['lines'][0]['received'] == 12, order)

r = manager.call('/gebeta/purchase/create', supplier=sup['id'], lines=[{'ingredient': 'egg', 'qty': 5, 'price': 8}], confirm=True)
po2 = r['order']
check('an order can be confirmed straight away', next(o for o in r['purchasing']['orders'] if o['id'] == po2)['state'] == 'ordered')
r = manager.call('/gebeta/purchase/cancel', id=po2)
check('an order nothing arrived for can be cancelled', next(o for o in r['purchasing']['orders'] if o['id'] == po2)['state'] == 'cancelled')

manager.call('/gebeta/ingredient/supply', ingredient='egg', supplier=None)
r = manager.call('/gebeta/supplier/archive', id=sup['id'])
check('the supplier is archived', not any(s['id'] == sup['id'] for s in r['purchasing']['suppliers']), r.get('message'))
reset_stock(manager)

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
