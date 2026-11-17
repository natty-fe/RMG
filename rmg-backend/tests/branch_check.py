"""End-to-end check that two branches don't see or change each other's menu, stock, staff, suppliers,
purchase orders, tickets, reports, receipts or table secrets."""

import sys
import time

from api_check_client import Client, check, failures

one, two, guest = Client(), Client(), Client()
one.login('M-3001')
two.login('M-9001')

cat = two.call('/gebeta/menu')
check('a new branch starts from a copy of the menu', len(cat['menu']) > 5, len(cat['menu']))
check('with no stock of its own', not any(cat['stock'].values()), cat['stock'])
dish = next(d for d in cat['menu'] if d['id'] == 'buna')
two.call('/gebeta/menu/save', item={**dish, 'price': 999})
check('a price change stays in its branch', next(d for d in one.call('/gebeta/menu')['menu'] if d['id'] == 'buna')['price'] != 999)
check('and takes effect there', next(d for d in guest.call('/gebeta/menu', branch='second')['menu'] if d['id'] == 'buna')['price'] == 999)
ingredient = dish['recipe'][0]['ing']
two.call('/gebeta/stock/set', ingredient=ingredient, qty=7)
check('stock is per branch', two.call('/gebeta/menu')['stock'][ingredient] == 7 and one.call('/gebeta/menu')['stock'][ingredient] != 7)
two.call('/gebeta/menu/delete', id='shiro')
check('a deleted dish goes from that branch only', any(d['id'] == 'shiro' for d in one.call('/gebeta/menu')['menu']) and not any(d['id'] == 'shiro' for d in two.call('/gebeta/menu')['menu']))
two.call('/gebeta/settings/save', settings={'guestPay': False})
check('settings are per branch', one.call('/gebeta/menu')['settings']['guestPay'] is True)
check('a manager only sees their own staff', all(p['id'] != 'W-4001' for p in two.call('/gebeta/floor')['staff']))
check('the directory lists both', {b['id'] for b in guest.call('/gebeta/branches')} >= {'habesha-bole', 'second'})

# Another branch's records, asked for by hand, as if the app had been bypassed
name = f'Branch one supplier {int(time.time())}'
sup = next(s for s in one.call('/gebeta/supplier/save', supplier={'name': name, 'phone': '0911000000'})['purchasing']['suppliers'] if s['name'] == name)
check('a supplier stays in its branch', not any(s['id'] == sup['id'] for s in two.call('/gebeta/purchasing')['purchasing']['suppliers']))
check('another branch can’t change it', 'error' in two.call('/gebeta/supplier/save', supplier={'id': sup['id'], 'name': 'Taken'}))
check('or archive it', 'error' in two.call('/gebeta/supplier/archive', id=sup['id']))
check('or buy from it', 'error' in two.call('/gebeta/purchase/create', supplier=sup['id'], lines=[{'ingredient': ingredient, 'qty': 1, 'price': 1}]))
check('or set it on an ingredient', 'error' in two.call('/gebeta/ingredient/supply', ingredient=ingredient, supplier=sup['id'], cost=1))
po = one.call('/gebeta/purchase/create', supplier=sup['id'], lines=[{'ingredient': ingredient, 'qty': 1, 'price': 1}], confirm=True)['order']
check('purchase orders stay in their branch', not any(o['id'] == po for o in two.call('/gebeta/purchasing')['purchasing']['orders']))
check('another branch can’t receive one', 'error' in two.call('/gebeta/purchase/receive', id=po, lines=[{'ingredient': ingredient, 'qty': 1}]))
check('or cancel it', 'error' in two.call('/gebeta/purchase/cancel', id=po))
one.call('/gebeta/purchase/cancel', id=po)
one.call('/gebeta/supplier/archive', id=sup['id'])
check('another branch can’t change its staff', 'error' in two.call('/gebeta/team/update', id='W-4001', values={'name': 'Taken'}))
check('or switch them off', 'error' in two.call('/gebeta/team/active', id='W-4001', active=False))
check('its team list is its own', all(p['id'] != 'W-4001' for p in two.call('/gebeta/team/list')))
asked = two.call('/gebeta/floor', branch='habesha-bole')
check('naming another branch shows only its public floor: no QR secrets, visit codes or staff', asked['staff'] is None and not any('secret' in t or 'code' in t for t in asked['tables']))
text = f'Branch check {int(time.time())}: the soup was cold'
guest.call('/gebeta/report/guest', branch='habesha-bole', text=text)
report = next(r for r in one.call('/gebeta/report/inbox') if r['text'] == text)
check('a guest’s report stays in its branch', report['id'] not in {r['id'] for r in two.call('/gebeta/report/inbox')})
check('another branch can’t mark it handled', 'error' in two.call('/gebeta/report/handled', id=report['id']))
check('its own branch can', 'error' not in (one.call('/gebeta/report/handled', id=report['id']) or {}))
check('another branch’s receipts aren’t listed', all(d not in two.call('/gebeta/fiscal/list')['documents'] for d in one.call('/gebeta/fiscal/list')['documents']))

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
