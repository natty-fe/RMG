"""End-to-end check of what a stranger can and can't do, and of the money fixes.

    python odoo/tests/guest_check.py [http://127.0.0.1:8169]
"""

import json
import sys
import threading
import urllib.request

from api_check_client import BASE, BRANCH, Client, boss, check, failures, new_ref, reset_stock, reset_tax

guest, stranger, friend, waiter, kitchen, cashier = Client(), Client(), Client(), Client(), Client(), Client()
waiter.login('W-4002')
kitchen.login('K-1001')
cashier.login('C-2001')
manager = boss()
reset_stock(manager)
reset_tax(manager)


def table(key):
    return next(t for t in manager.call('/gebeta/floor')['tables'] if t['id'] == key)


def bill_of(key):
    return next((b for b in cashier.call('/gebeta/service')['service']['bills'] if b['tableId'] == key and not b['closed']), None)


def due(b):
    return round(sum(i['price'] for i in b['items']) * 100)


def settle(key):
    """Serves whatever is in progress, pays and clears the table, so every step starts the same."""
    s = cashier.call('/gebeta/service')['service']
    for t in s['tickets']:
        if t['tableId'] == key and t['status'] in ('pending', 'accepted', 'preparing', 'ready'):
            for status in {'pending': ('accepted', 'ready'), 'accepted': ('ready',), 'preparing': ('ready',), 'ready': ()}[t['status']]:
                kitchen.call('/gebeta/ticket/move', ticket=t['id'], status=status)
            waiter.call('/gebeta/ticket/move', ticket=t['id'], status='completed')
    b = bill_of(key)
    if b:
        for p in b['payments']:
            if p['status'] == 'initiated':
                cashier.call('/gebeta/payment/void', bill=b['id'], key=p['key'])
        left = due(b) - sum(p['amount'] for p in b['payments'] if p['status'] == 'confirmed')
        if left > 0:
            cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': new_ref(), 'amount': left, 'method': 'cash'})
    cashier.call('/gebeta/table/clear', table=key)
    t = table(key)
    if t['service']:
        keep = {k: t.get(k) for k in ('id', 'name', 'area', 'seats', 'shape', 'x', 'y', 'w', 'h')}
        manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**keep, 'service': None}]}})


for key in ('t5', 't6', 't7'):
    settle(key)

buna = {'key': 'buna|', 'itemId': 'buna', 'qty': 1}

# --- Reading ---------------------------------------------------------------------------------
check('the public floor has no QR secrets', all('secret' not in t for t in stranger.call('/gebeta/floor', branch=BRANCH)['tables']))
check('a waiter gets the table code but not the QR secret', all('secret' not in t for t in waiter.call('/gebeta/floor')['tables']))

# --- Joining ---------------------------------------------------------------------------------
check('a guessed QR secret is refused', 'error' in stranger.call('/gebeta/table/join', branch=BRANCH, table='t5', secret='guess'))
check('ordering without joining is refused', 'error' in stranger.call('/gebeta/order/place', branch=BRANCH, table='t5', visit='', lines=[buna]))
check('ordering with a made-up visit is refused', 'error' in stranger.call('/gebeta/order/place', branch=BRANCH, table='t5', visit='nope', lines=[buna]))
secret = table('t5')['secret']
first = guest.call('/gebeta/table/join', branch=BRANCH, table='t5', secret=secret)
check('scanning a free table joins it at once', first.get('visit') and first.get('code'), first)
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=first['visit'], lines=[buna], customer={'name': 'Liya', 'phone': '0911111111'})
check('the guest orders', r.get('ticket'), r)
ticket, token = r['ticket'], r['token']
check('another phone needs the code once the table has ordered', friend.call('/gebeta/table/join', branch=BRANCH, table='t5', secret=secret).get('needCode') is True)
wrong = '0000' if first['code'] != '0000' else '1111'
check('a wrong code is refused', 'visit' not in friend.call('/gebeta/table/join', branch=BRANCH, table='t5', secret=secret, code=wrong))
joined = friend.call('/gebeta/table/join', branch=BRANCH, table='t5', secret=secret, code=first['code'])
check('the right code joins', joined.get('visit') == first['visit'], joined)

# --- Other people's data ------------------------------------------------------------------------
r = stranger.call('/gebeta/service', branch=BRANCH, table='t5')
check('a table’s bill needs its visit', 'error' in r, r)
r = stranger.call('/gebeta/service', branch=BRANCH, tickets=[ticket])
check('a bare ticket number shows nothing', not r.get('error') and not r['service']['tickets'], r)
r = stranger.call('/gebeta/service', branch=BRANCH, tickets=[{'id': ticket, 'token': 'guess'}])
check('a wrong token shows nothing', not r['service']['tickets'], r)
r = guest.call('/gebeta/service', branch=BRANCH, tickets=[{'id': ticket, 'token': token}])
check('the right token shows the order', len(r['service']['tickets']) == 1, r)
check('a guest never gets customer details', 'customer' not in r['service']['tickets'][0], r)
check('staff still get them', next(t for t in cashier.call('/gebeta/service')['service']['tickets'] if t['id'] == ticket).get('customer', {}).get('phone') == '0911111111')
r = stranger.call('/gebeta/poll', branch=BRANCH, table='t5', visit='nope', tickets=[ticket])
check('polling with a stale visit shows nothing private', r.get('visit') == 'ended' and 'service' not in r, r)

# --- After the guests leave ---------------------------------------------------------------------
settle('t5')
check('clearing the table ends the visit', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=first['visit'], lines=[buna]))
check('the old visit is dead for reading too', 'error' in guest.call('/gebeta/service', branch=BRANCH, table='t5', visit=first['visit']))

# --- Retries ------------------------------------------------------------------------------------
v = guest.visit('t5')
key = f'retry-{new_ref()}'
a = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=v, lines=[buna], key=key)
b = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=v, lines=[buna], key=key)
check('the same key twice is one order', a.get('ticket') and a['ticket'] == b.get('ticket'), (a, b))
check('a retry still gets the token', a.get('token') and a['token'] == b.get('token'))
check('and one portion on the bill', len(bill_of('t5')['items']) == 1)
kitchen.call('/gebeta/ticket/move', ticket=a['ticket'], status='accepted')
r = kitchen.call('/gebeta/ticket/move', ticket=a['ticket'], status='accepted')
check('a repeated kitchen tap is harmless', 'error' not in r, r)
settle('t5')

# --- Two at the same time -------------------------------------------------------------------------
settle('t6')
recipe = next(d for d in manager.call('/gebeta/menu')['menu'] if d['id'] == 'buna')['recipe']
ingredient = recipe[0]['ing']
manager.call('/gebeta/stock/set', ingredient=ingredient, qty=1)
vis = guest.visit('t6')
answers = []


def order(n):
    answers.append(Client().call('/gebeta/order/place', branch=BRANCH, table='t6', visit=vis, lines=[buna], key=f'race-{n}-{new_ref()}'))


threads = [threading.Thread(target=order, args=(n,)) for n in range(4)]
[t.start() for t in threads]
[t.join() for t in threads]
made = [a for a in answers if a.get('ticket') and not a.get('missing')]
check('the last portion can’t be sold twice', len(made) == 1, answers)
check('and they share one bill', len([b for b in cashier.call('/gebeta/service')['service']['bills'] if b['tableId'] == 't6' and not b['closed']]) == 1)
reset_stock(manager)
settle('t6')

# --- The silently lost payment --------------------------------------------------------------------
waiter.call('/gebeta/order/send', table='t7', lines=[buna])
b = bill_of('t7')
k = f"{b['id']}:1:{due(b)}:0"
cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': k, 'payer': '1', 'amount': due(b), 'method': 'digital'})
cashier.call('/gebeta/payment/void', bill=b['id'], key=k)
r = cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': k, 'payer': '1', 'amount': due(b), 'method': 'cash'})
check('re-using a cancelled payment’s key says so', 'error' in r, r)
r = cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': k + ':1', 'payer': '1', 'amount': due(b), 'method': 'cash'})
b2 = next(x for x in r['service']['bills'] if x['id'] == b['id'])
check('the app’s new key records the cash', [p['status'] for p in b2['payments']] == ['void', 'confirmed'], b2['payments'])
settle('t7')

# --- Transaction numbers ----------------------------------------------------------------------------
waiter.call('/gebeta/order/send', table='t7', lines=[buna])
b = bill_of('t7')
check('digital needs a transaction number', 'error' in cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': 'x1', 'amount': 100, 'method': 'digital', 'ref': '', 'provider': 'telebirr'}))
check('digital needs a provider', 'error' in cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': 'x2', 'amount': 100, 'method': 'digital', 'ref': 'ABC12345', 'provider': ''}))
ref = new_ref()
cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': 'x3', 'amount': 100, 'method': 'digital', 'ref': ref, 'provider': 'cbebirr'})
r = cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': 'x4', 'amount': 100, 'method': 'digital', 'ref': ref, 'provider': 'cbebirr'})
check('one transaction can’t pay twice', 'error' in r, r)
settle('t7')

# --- Settings reach the server ------------------------------------------------------------------
waiter.call('/gebeta/order/send', table='t7', lines=[buna])
check('only a manager saves settings', 'error' in waiter.call('/gebeta/settings/save', settings={'guestPay': False}))
manager.call('/gebeta/settings/save', settings={'guestPay': False, 'guestCall': False, 'cancelMinutes': 0, 'takeaway': False})
check('a phone reads the manager’s setting', stranger.call('/gebeta/menu', branch=BRANCH)['settings']['guestPay'] is False)
check('guest pay off is enforced', 'error' in guest.call('/gebeta/guest/pay', branch=BRANCH, table='t7', amount=100))
check('guest call off is enforced', 'error' in guest.call('/gebeta/guest/call', branch=BRANCH, table='t7'))
check('takeaway off is enforced', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, type='takeaway', lines=[buna], customer={'name': 'A', 'phone': '09'}))
manager.call('/gebeta/settings/save', settings={'cancelMinutes': 5, 'guestPay': True, 'guestCall': True, 'takeaway': True, 'open': False})
check('closed is enforced', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t7', lines=[buna]))
manager.call('/gebeta/settings/save', settings={'open': True})
check('takeaway needs a phone', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, type='takeaway', lines=[buna], customer={'name': 'A'}))
settle('t7')

# --- Discounts and comps ---------------------------------------------------------------------------
waiter.call('/gebeta/order/send', table='t7', lines=[{'key': 'shiro|', 'itemId': 'shiro', 'qty': 2}])
b = bill_of('t7')
full = due(b)
check('a waiter can’t discount', 'error' in waiter.call('/gebeta/bill/discount', bill=b['id'], kind='percent', value=10, reason='x'))
check('a discount needs a reason', 'error' in manager.call('/gebeta/bill/discount', bill=b['id'], kind='percent', value=10))
manager.call('/gebeta/bill/discount', bill=b['id'], kind='percent', value=10, reason='Regular guest')
check('10% comes off the bill', due(bill_of('t7')) == round(full * 0.9), (full, due(bill_of('t7'))))
item = next(i for i in bill_of('t7')['items'] if not i.get('fixed'))
check('a cashier can’t comp', 'error' in cashier.call('/gebeta/bill/comp', bill=b['id'], item=item['id'], reason='x'))
manager.call('/gebeta/bill/comp', bill=b['id'], item=item['id'], reason='Cold food')
check('a comped dish costs nothing and 10% applies to the rest', due(bill_of('t7')) == round(full / 2 * 0.9), bill_of('t7')['items'])
manager.call('/gebeta/bill/comp', bill=b['id'], item=item['id'], reason='Mistake', undo=True)
check('a comp can be undone', due(bill_of('t7')) == round(full * 0.9), bill_of('t7')['items'])
waiter.call('/gebeta/order/send', table='t6', lines=[buna])
r = waiter.call('/gebeta/table/merge', source='t6', target='t7')
check('a discounted bill isn’t merged with another', 'discount' in r.get('message', '') and bill_of('t6'), r.get('message'))
settle('t6')
cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': 'd1', 'amount': round(full * 0.9), 'method': 'cash'})
check('a discount can’t go below what was paid', 'error' in manager.call('/gebeta/bill/discount', bill=b['id'], kind='percent', value=50, reason='x'))
r = cashier.call('/gebeta/table/clear', table='t7')
check('a discounted bill closes', 'error' not in r, r)
rep = manager.call('/gebeta/report', days=1)
check('the report logs who gave what', any(c['kind'] == 'discount' for c in rep['corrections']), rep['corrections'][:3])

# --- Receipts ---------------------------------------------------------------------------------------
docs = manager.call('/gebeta/fiscal/list', limit=200)['documents']
check('receipts exist to check', docs)
numbers = sorted(int(d['number'].split('-')[-1]) for d in docs)
check('receipt numbers have no gaps', numbers == list(range(numbers[0], numbers[0] + len(numbers))), numbers[:20])
v = manager.call('/gebeta/fiscal/verify')
check('the signature chain is intact', v.get('ok'), v)

# --- PINs ---------------------------------------------------------------------------------------------
check('a weak PIN is refused', 'error' in waiter.call('/gebeta/pin/set', pin='1111'))
check('a short PIN is refused', 'error' in waiter.call('/gebeta/pin/set', pin='12'))
check('a staff member sets a PIN', waiter.call('/gebeta/pin/set', pin='7392') is True)
check('only a manager trusts a device', 'error' in waiter.call('/gebeta/device/trust', name='Tablet'))
device = manager.call('/gebeta/device/trust', name='Till tablet')['device']
tablet = Client()
check('a PIN alone is not enough', tablet.call('/gebeta/login/pin', staff_id='W-4002', pin='7392', device='guess') is None)
check('a wrong PIN is refused', tablet.call('/gebeta/login/pin', staff_id='W-4002', pin='0000', device=device) is None)
check('the device lists who can sign in', any(p['id'] == 'W-4002' for p in stranger.call('/gebeta/device/staff', device=device)))
check('a stranger’s device lists nobody', stranger.call('/gebeta/device/staff', device='guess') is None)
me = tablet.call('/gebeta/login/pin', staff_id='W-4002', pin='7392', device=device)
check('the right PIN on a trusted device signs in', me and me.get('staff_id') == 'W-4002', me)
check('and it is a real session', tablet.call('/gebeta/me').get('staff_id') == 'W-4002')
check('only a manager lists trusted devices', 'error' in waiter.call('/gebeta/devices'))
mine = [d for d in manager.call('/gebeta/devices')['devices'] if d['name'] == 'Till tablet']
check('a manager sees the branch’s trusted devices', mine and mine[0]['lastUsed'] and not mine[0]['expired'], mine)
check('only a manager takes the trust away', 'error' in waiter.call('/gebeta/device/revoke', id=mine[0]['id']))
r = manager.call('/gebeta/device/revoke', id=mine[0]['id'])
check('a revoked device leaves the list', not any(d['id'] == mine[0]['id'] for d in r['devices']), r)
check('and PINs stop working on it', Client().call('/gebeta/login/pin', staff_id='W-4002', pin='7392', device=device) is None)

# --- Oversized and malformed input ----------------------------------------------------------------
v = guest.visit('t5')
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=v, lines=[{**buna, 'key': f'buna|{n}'} for n in range(31)])
check('an order of more than 30 dishes is refused', 'at most 30' in r.get('message', ''), r)
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=v, lines=[{**buna, 'qty': 40}] * 3)
check('an order of more than 100 portions is refused', 'at most 100' in r.get('message', ''), r)
check('so is a staff order', 'at most 100' in waiter.call('/gebeta/order/send', table='t5', lines=[{**buna, 'qty': 40}] * 3).get('message', ''))
clean = lambda r: r.get('error') == 'odoo.exceptions.UserError'  # noqa: E731  (not a Python error from deep inside)
check('a poll with nonsense stamps gets a clean answer', clean(stranger.call('/gebeta/poll', branch=BRANCH, stamps=[1])) or 'floor' in stranger.call('/gebeta/poll', branch=BRANCH, stamps=[1]))
check('a list for a branch is a clean error', clean(stranger.call('/gebeta/menu', branch=['habesha-bole'])))
check('order lines that aren’t dishes are a clean error', clean(guest.call('/gebeta/order/place', branch=BRANCH, table='t5', visit=v, lines=['x'])))
check('a missing field is a clean error', clean(stranger.call('/gebeta/ticket/cancel', branch=BRANCH)))
raw = json.load(urllib.request.urlopen(urllib.request.Request(BASE + '/gebeta/menu', json.dumps({'jsonrpc': '2.0', 'method': 'call', 'params': {'branch': 'nope'}}).encode(), {'Content-Type': 'application/json'})))
check('errors carry no Python traceback', raw['error']['data'].get('debug') == '' and raw['error']['data'].get('message'), raw['error']['data'])
check('tickets of the wrong shape are a clean error', clean(stranger.call('/gebeta/service', branch=BRANCH, tickets={'a': 1})) or 'service' in stranger.call('/gebeta/service', branch=BRANCH, tickets={'a': 1}))

# --- The rest ---------------------------------------------------------------------------------------
p = stranger.call('/gebeta/poll', branch=BRANCH)
check('a poll answers with everything first', 'floor' in p and 'catalogue' in p and p['who'] == 'public')
q = stranger.call('/gebeta/poll', branch=BRANCH, stamps=p['stamps'])
check('then with nothing when nothing changed', 'floor' not in q and 'catalogue' not in q, list(q))
check('an expired staff session shows in the poll', Client().call('/gebeta/poll', branch=BRANCH)['who'] == 'public')

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
