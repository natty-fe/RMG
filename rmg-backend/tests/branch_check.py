"""End-to-end check that two branches don't see each other's menu, stock or staff."""

import sys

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

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
