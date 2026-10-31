"""End-to-end check of the report chain and the admin and moderator console."""

import sys
import urllib.error
import urllib.request

from api_check_client import BASE, BRANCH, Client, check, failures

PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

guest, waiter, kitchen, cashier, manager, owner, admin, moderator = (Client() for _ in range(8))
waiter.login('W-4002'); kitchen.login('K-1001'); cashier.login('C-2001'); manager.login('M-3001'); owner.login('O-3000')


def platform(client, staff_id):
    return client.call('/gebeta/platform/login', staff_id=staff_id, password='gebeta-demo')


# --- Signing in -----------------------------------------------------------------------------------
check('an admin signs in', (platform(admin, 'P-0001') or {}).get('role') == 'admin')
check('a moderator signs in', (platform(moderator, 'P-0002') or {}).get('role') == 'moderator')
check('a manager can’t use the console sign-in', platform(Client(), 'M-3001') is None)
check('a wrong password is refused', Client().call('/gebeta/platform/login', staff_id='P-0001', password='nope') is None)
check('an admin isn’t restaurant staff', Client().login('P-0001') is None)
check('an owner is a manager too', {'manager', 'owner'} <= set(owner.call('/gebeta/me')['roles']))

# --- Who can reach whom -----------------------------------------------------------------------------
for name, client in (('a waiter', waiter), ('a cashier', cashier), ('a manager', manager), ('a stranger', guest)):
    check(f'{name} can’t open the console', 'error' in client.call('/gebeta/platform/reports'))
r = waiter.call('/gebeta/report/send', text='The card reader at the bar is broken')
check('a waiter’s report stops at the manager', r['status'] == 'new' and r['source'] == 'waiter', r)
first = r['id']
k = kitchen.call('/gebeta/report/send', text='The fryer is leaking')
check('so does the kitchen’s', k['status'] == 'new' and k['source'] == 'kitchen', k)
g = guest.call('/gebeta/report/guest', branch=BRANCH, text='Cold food', contact='0911')
check('a guest’s complaint is taken', g is True, g)
check('the console doesn’t see any of them yet', not any(x['id'] == first for x in admin.call('/gebeta/platform/reports')))
inbox = manager.call('/gebeta/report/inbox')
check('the manager sees staff reports and complaints', {'waiter', 'kitchen', 'guest'} <= {x['source'] for x in inbox}, inbox[:2])
check('a waiter can’t read the inbox', 'error' in waiter.call('/gebeta/report/inbox'))
check('a waiter can’t forward', 'error' in waiter.call('/gebeta/report/forward', id=first))
f = manager.call('/gebeta/report/forward', id=first, note='Please look')
check('the manager forwards it', f['status'] == 'forwarded' and f['forwardedBy'] == 'Hanna', f)
manager.call('/gebeta/report/handled', id=k['id'], note='Fixed it')
seen = admin.call('/gebeta/platform/reports')
check('now the console has it, with the note', any(x['id'] == first and x['note'] == 'Please look' for x in seen))
check('what the manager handled stays in the restaurant', not any(x['id'] == k['id'] for x in seen))
check('a moderator sees it too', any(x['id'] == first for x in moderator.call('/gebeta/platform/reports')))
d = owner.call('/gebeta/report/send', text='We need another branch')
check('an owner reaches the admins directly', d['status'] == 'forwarded' and d['source'] == 'owner', d)
d = manager.call('/gebeta/report/send', text='The menu page is slow')
check('so does a manager', d['status'] == 'forwarded' and d['source'] == 'manager', d)
r = moderator.call('/gebeta/platform/reply', id=first, reply='A technician is coming', status='resolved')
check('a moderator answers', r['status'] == 'resolved' and r['repliedBy'] == 'Samuel', r)
check('the manager sees the answer', next(x for x in manager.call('/gebeta/report/inbox') if x['id'] == first)['reply'] == 'A technician is coming')
check('a moderator can’t answer what wasn’t sent up', 'error' in moderator.call('/gebeta/platform/reply', id=k['id'], reply='x'))

# --- System things are the admin’s ------------------------------------------------------------------
h = admin.call('/gebeta/platform/health')
check('an admin sees server health', h.get('server', {}).get('odoo') and {c['id'] for c in h['checks']} >= {'database', 'disk', 'memory'}, h)
check('with real activity counts', h['activity']['restaurants'] >= 1, h.get('activity'))
for path, params in (('/gebeta/platform/health', {}), ('/gebeta/platform/team', {}), ('/gebeta/platform/ads', {}), ('/gebeta/platform/ad/save', {'ad': {'title': {'en': 'x'}}}), ('/gebeta/platform/restaurant/add', {'restaurant': {}})):
    check(f'a moderator can’t use {path}', 'error' in moderator.call(path, **params))

# --- Adverts --------------------------------------------------------------------------------------
ads = admin.call('/gebeta/platform/ad/save', ad={'title': {'en': 'Free coffee', 'am': 'ነጻ ቡና'}, 'body': {'en': 'Today only'}, 'link': f'/restaurants/{BRANCH}', 'image': f'data:image/png;base64,{PNG}'})
ad = next(a for a in ads if a['title']['en'] == 'Free coffee')
check('an admin adds an advert', ad['live'] and ad['image'], ad)
check('guests see it', any(a['id'] == ad['id'] for a in guest.call('/gebeta/ads')))
res = urllib.request.urlopen(BASE + ad['image'].removeprefix('/odoo'))
check('its picture is served', res.status == 200 and res.headers['Content-Type'] == 'image/png')
check('an unsafe link is refused', 'error' in admin.call('/gebeta/platform/ad/save', ad={'title': {'en': 'x'}, 'link': 'javascript:alert(1)'}))
check('a script as a picture is refused', 'error' in admin.call('/gebeta/platform/ad/save', ad={'title': {'en': 'x'}, 'image': 'data:image/svg+xml;base64,PHN2Zz4='}))
admin.call('/gebeta/platform/ad/save', ad={**ad, 'image': None, 'live': False})
check('switched off, guests don’t see it', not any(a['id'] == ad['id'] for a in guest.call('/gebeta/ads')))
admin.call('/gebeta/platform/ad/save', ad={**ad, 'image': None, 'stop': '2000-01-01'})
check('past its end date, guests don’t see it', not any(a['id'] == ad['id'] for a in guest.call('/gebeta/ads')))
admin.call('/gebeta/platform/ad/delete', id=ad['id'])
check('an admin deletes it', not any(a['id'] == ad['id'] for a in admin.call('/gebeta/platform/ads')))

# --- Restaurants ------------------------------------------------------------------------------------
key = f'cafe-{BASE[-4:]}'
new = {'name': 'Blue Nile Cafe', 'key': key, 'tables': 3, 'area': {'en': 'Bahir Dar'}, 'address': 'Lake road', 'lat': 11.5936, 'lng': 37.3908, 'ownerId': 'O-7001', 'ownerName': 'Tsion', 'ownerPassword': 'blue-nile-1'}
check('a short password is refused', 'error' in admin.call('/gebeta/platform/restaurant/add', restaurant={**new, 'ownerPassword': 'x'}))
check('nothing half-made was left', not any(b['id'] == key for b in admin.call('/gebeta/platform/restaurants')))
listed = admin.call('/gebeta/platform/restaurant/add', restaurant=new)
check('an admin adds a restaurant', any(b['id'] == key and b['lat'] == 11.5936 for b in listed), listed)
check('guests see it with its place', any(b['id'] == key and b['address'] == 'Lake road' for b in guest.call('/gebeta/branches')))
check('a repeat is refused', 'error' in admin.call('/gebeta/platform/restaurant/add', restaurant=new))
boss = Client()
check('its owner signs in', (boss.login('O-7001', 'blue-nile-1') or {}).get('branch') == key)
check('with their own tables', len(boss.call('/gebeta/floor')['tables']) == 3)
ing = boss.call('/gebeta/ingredient/save', ingredient={'id': 'beans', 'name': {'en': 'Beans'}, 'low': 1, 'full': 9}, start=5)
boss.call('/gebeta/menu/save', item={'id': 'coffee', 'name': {'en': 'Coffee', 'am': 'ቡና'}, 'price': 40, 'category': 'drinks', 'available': True, 'recipe': [{'ing': 'beans'}]})
sent = boss.call('/gebeta/order/send', table='t1', lines=[{'key': 'coffee|', 'itemId': 'coffee', 'qty': 1}])
check('it takes an order', sent.get('ticket'), {k: v for k, v in sent.items() if k != 'service'})
bill = sent['service']['bills'][0]
paid = boss.call('/gebeta/payment/add', bill=bill['id'], payment={'key': 'first', 'amount': 4000, 'method': 'cash'})
check('and a payment', 'error' not in paid, paid)
place = boss.call('/gebeta/branch/place', values={'address': 'New street', 'lat': 11.6, 'lng': 37.4, 'name': 'Sneaky rename'})
check('its manager moves the pin', place['address'] == 'New street' and place['lat'] == 11.6, place)
check('but can’t rename the listing', place['name']['en'] == 'Blue Nile Cafe', place)
check('a place off the map is refused', 'error' in boss.call('/gebeta/branch/place', values={'lat': 200, 'lng': 0}))
moderator.call('/gebeta/platform/listing', key=key, listed=False)
check('a moderator hides it', not any(b['id'] == key for b in guest.call('/gebeta/branches')))
check('its tables still work', 'error' not in boss.call('/gebeta/floor'))
moderator.call('/gebeta/platform/listing', key=key, listed=True)
check('and shows it again', any(b['id'] == key for b in guest.call('/gebeta/branches')))
check('a moderator can’t rename a restaurant', 'error' in moderator.call('/gebeta/platform/restaurant/save', key=key, values={'name': 'x'}))
check('an admin can', any(b['name']['en'] == 'Blue Nile' for b in admin.call('/gebeta/platform/restaurant/save', key=key, values={'name': 'Blue Nile'})))
check('the console can’t read a restaurant’s orders', 'error' in admin.call('/gebeta/shift') and 'error' in admin.call('/gebeta/purchasing'))

# --- The team ---------------------------------------------------------------------------------------
team = admin.call('/gebeta/platform/team/add', person={'id': 'P-0099', 'name': 'Mahi', 'role': 'moderator', 'password': 'moderate-99'})
check('an admin adds a moderator', any(p['id'] == 'P-0099' and p['role'] == 'moderator' for p in team))
fresh = Client()
check('who can sign in', (fresh.call('/gebeta/platform/login', staff_id='P-0099', password='moderate-99') or {}).get('role') == 'moderator')
admin.call('/gebeta/platform/team/remove', id='P-0099')
check('and be removed', Client().call('/gebeta/platform/login', staff_id='P-0099', password='moderate-99') is None)
check('an admin can’t remove themselves', 'error' in admin.call('/gebeta/platform/team/remove', id='P-0001'))

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
