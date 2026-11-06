"""End-to-end check of the menu and ingredient stock against a running Odoo.

    python odoo/tests/stock_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

Changes some stock counts, a test dish and a test ingredient, and puts them all back at the end.
"""

import base64
import sys
import urllib.request

from api_check_client import BASE, BRANCH, Client, check, failures, reset_stock, reset_tax

guest, waiter, kitchen, cashier, manager = Client(), Client(), Client(), Client(), Client()
waiter.login('W-4002')
kitchen.login('K-1001')
cashier.login('C-2001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)

cat = guest.call('/gebeta/menu', branch=BRANCH)
start = dict(cat['stock'])
check('guests read the menu, ingredients and stock', len(cat['menu']) >= 16 and len(cat['ingredients']) >= 40 and cat['stock'].get('injera', 0) > 0, {k: len(v) for k, v in cat.items() if k != 'stamp'})
doro = next(d for d in cat['menu'] if d['id'] == 'doro-wat')
check('a dish carries its recipe and photo', any(r['ing'] == 'chicken' for r in doro['recipe']) and doro.get('photo'), doro.get('recipe'))


def stock():
    return manager.call('/gebeta/menu')['stock']


def used(before, after, ing):
    return round(before.get(ing, 0) - after.get(ing, 0), 3)


# --- Counting stock ---------------------------------------------------------------------------
check('a waiter can’t count stock', 'error' in waiter.call('/gebeta/stock/set', ingredient='chicken', qty=1))
check('the kitchen can’t change stock either, only report a count', 'error' in kitchen.call('/gebeta/stock/set', ingredient='chicken', qty=1))
report = kitchen.call('/gebeta/stock/report', ingredient='chicken', kind='low', counted=1, note='Last one')
check('the kitchen reports a count for the manager', report.get('ingredient') == 'chicken' and report.get('state') == 'open', report)
check('the manager sees the report', any(x['id'] == report.get('id') for x in manager.call('/gebeta/stock/reports')['reports']))
manager.call('/gebeta/stock/report/resolve', report=report['id'])
check('a count can’t be negative', 'error' in manager.call('/gebeta/stock/set', ingredient='chicken', qty=-1))
r = manager.call('/gebeta/stock/set', ingredient='chicken', qty=1)
check('the manager counts chicken: 1 portion left', r.get('stock', {}).get('chicken') == 1, r)

# --- Ordering takes ingredients out --------------------------------------------------------------
plate = {'key': 'doro-wat|', 'itemId': 'doro-wat', 'qty': 2}
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[plate])
check('two Doro Wat need two chickens: refused, saying what ran out', r.get('missing') == ['chicken'] and 'ticket' not in r, {k: v for k, v in r.items() if k != 'service'})
before = stock()
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{**plate, 'qty': 1}])
first = r.get('ticket')
after = stock()
check('one Doro Wat is accepted', bool(first), r)
check('it takes a chicken, berbere and injera out of stock', used(before, after, 'chicken') == 1 and used(before, after, 'berbere') == 1 and used(before, after, 'injera') == 1, {i: used(before, after, i) for i in ('chicken', 'berbere', 'injera')})
check('now chicken is sold out', after['chicken'] == 0)
r = kitchen.call('/gebeta/ticket/move', ticket=first, status='rejected')
check('a rejected order puts its ingredients back', stock()['chicken'] == 1 and stock()['berbere'] == before['berbere'])

before = stock()
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{**plate, 'qty': 1, 'removed': ['egg']}])
after = stock()
check('an optional ingredient the guest left out isn’t used', used(before, after, 'egg') == 0 and used(before, after, 'chicken') == 1, used(before, after, 'egg'))

manager.call('/gebeta/stock/set', ingredient='chicken', qty=start['chicken'])
before = stock()
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'combo|doro', 'itemId': 'lunch-combo', 'optionId': 'doro', 'qty': 1}])
after = stock()
check('a combo’s Doro Wat choice uses the Doro Wat’s ingredients', used(before, after, 'chicken') == 1, {i: used(before, after, i) for i in ('chicken', 'injera')})
before = stock()
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'shiro||extra', 'itemId': 'beyaynetu', 'upgradeIds': ['extra-injera'], 'qty': 1}])
after = stock()
check('an extra uses its own ingredient', used(before, after, 'injera') >= 2, used(before, after, 'injera'))

# --- Dishes and photos --------------------------------------------------------------------------
png = base64.b64encode(bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                                     '1f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')).decode()
dish = {'id': 'test-dish', 'category': 'mains', 'name': {'en': 'Test dish', 'am': 'ሙከራ'}, 'price': 99, 'available': True,
        'recipe': [{'ing': 'injera'}], 'photo': f'data:image/png;base64,{png}', 'gallery': []}
check('a waiter can’t change the menu', 'error' in waiter.call('/gebeta/menu/save', item=dish))
check('a recipe must use known ingredients', 'error' in manager.call('/gebeta/menu/save', item={**dish, 'recipe': [{'ing': 'unicorn'}]}))
r = manager.call('/gebeta/menu/save', item=dish)
saved = next((d for d in r['menu'] if d['id'] == 'test-dish'), {})
check('a manager adds a dish with an uploaded photo', saved.get('price') == 99 and str(saved.get('photo', '')).startswith(f'/odoo/gebeta/menu/photo/{BRANCH}/test-dish'), saved.get('photo'))
url = BASE + saved['photo'].removeprefix('/odoo')
res = urllib.request.urlopen(url)
check('the photo is served to anyone', res.status == 200 and res.headers['Content-Type'] == 'image/png')
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'test-dish|', 'itemId': 'test-dish', 'qty': 1}])
check('the new dish can be ordered at its price', bool(r.get('ticket')) and any(i['price'] == 99 for b in r['service']['bills'] for i in b['items']))
manager.call('/gebeta/menu/save', item={**saved, 'price': 120})
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'test-dish|2', 'itemId': 'test-dish', 'qty': 1}])
check('a price change applies to new orders', any(i['price'] == 120 for b in r['service']['bills'] for i in b['items']))
r = manager.call('/gebeta/menu/delete', id='test-dish')
check('a manager deletes it', not any(d['id'] == 'test-dish' for d in r['menu']))
check('a deleted dish can’t be ordered', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'itemId': 'test-dish', 'qty': 1}]))

# --- Ingredients -------------------------------------------------------------------------------------
r = manager.call('/gebeta/ingredient/save', ingredient={'id': 'test-salt', 'name': {'en': 'Test salt', 'am': 'ጨው'}, 'low': 2, 'full': 10}, start=5)
check('a manager adds an ingredient with its starting stock', r['stock'].get('test-salt') == 5 and any(i['id'] == 'test-salt' for i in r['ingredients']))
check('“full” must be above “low”', 'error' in manager.call('/gebeta/ingredient/save', ingredient={'id': 'test-salt', 'name': {'en': 'x'}, 'low': 5, 'full': 5}))
check('a new ingredient without a kind sits with the others', next(i for i in r['ingredients'] if i['id'] == 'test-salt')['kind'] == 'other')
r = manager.call('/gebeta/ingredient/save', ingredient={'id': 'test-salt', 'name': {'en': 'Test salt'}, 'low': 2, 'full': 10, 'kind': 'dairy'})
check('a manager sets its kind', r.get('kind') == 'dairy' or next((i for i in r.get('ingredients', []) if i['id'] == 'test-salt'), {}).get('kind') == 'dairy', r)
check('an unknown kind is refused', 'error' in manager.call('/gebeta/ingredient/save', ingredient={'id': 'test-salt', 'name': {'en': 'x'}, 'low': 2, 'full': 10, 'kind': 'gold'}))
check('the demo coffee is on the drinks shelf', next(i for i in manager.call('/gebeta/menu')['ingredients'] if i['id'] == 'coffee')['kind'] == 'drinks')
r = manager.call('/gebeta/ingredient/delete', id='injera')
check('an ingredient still in recipes can’t be deleted', len(r.get('usedBy') or []) > 0 and any(i['id'] == 'injera' for i in r['ingredients']))
r = manager.call('/gebeta/ingredient/delete', id='test-salt')
check('an unused one can', not r.get('usedBy') and not any(i['id'] == 'test-salt' for i in r['ingredients']))

# --- Put everything back ---------------------------------------------------------------------------
s = cashier.call('/gebeta/service')['service']
pending = [t for t in s['tickets'] if t['tableId'] == 't5' and t['status'] == 'pending']
held = sum(t.get('used', {}).get('chicken', 0) for t in pending)
chicken_before = stock()['chicken']
for t in pending:
    kitchen.call('/gebeta/ticket/move', ticket=t['id'], status='rejected')
b = next((x for x in cashier.call('/gebeta/service')['service']['bills'] if x['tableId'] == 't5' and not x['closed']), None)
if b and b['items']:
    due = round(b['tax']['total'] * 100) - sum(p['amount'] for p in b['payments'] if p['status'] == 'confirmed')
    cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': f"{b['id']}:stock", 'amount': due, 'method': 'cash'})
    cashier.call('/gebeta/table/clear', table='t5')
check('rejecting the rest put back exactly what they held', held >= 1 and stock()['chicken'] == chicken_before + held, (chicken_before, held, stock()['chicken']))
for ing, qty in start.items():
    if stock().get(ing) != qty:
        manager.call('/gebeta/stock/set', ingredient=ing, qty=qty)
check('stock is back as it was', stock() == start)
t = next(x for x in manager.call('/gebeta/floor')['tables'] if x['id'] == 't5')
if t['service']:
    manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
