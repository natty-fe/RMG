"""End-to-end check of the tables behind each role: customers, staff, lists and the audit log."""

import sys

from api_check_client import BRANCH, Client, boss, check, failures, new_ref

guest, kitchen, waiter, admin, owner = Client(), Client(), Client(), Client(), Client()
manager = boss()
kitchen.login('K-1001'); waiter.login('W-4002'); owner.login('O-3000')
admin.call('/gebeta/platform/login', staff_id='P-0001', password='gebeta-demo')
phone = '09' + new_ref()[-8:].encode().hex()[:8]
phone = ''.join(c for c in phone if c.isdigit()).ljust(10, '1')

# --- Customers --------------------------------------------------------------------------------------
r = guest.call('/gebeta/order/place', branch=BRANCH, type='takeaway', lines=[{'key': 'buna|', 'itemId': 'buna', 'qty': 1}], customer={'name': 'Abel', 'phone': phone})
check('a takeaway order goes through', r.get('ticket'), {k: v for k, v in r.items() if k != 'service'})
r2 = guest.call('/gebeta/order/place', branch=BRANCH, type='takeaway', lines=[{'key': 'buna|', 'itemId': 'buna', 'qty': 1}], customer={'name': 'Abel T', 'phone': f'{phone[:4]} {phone[4:]}'})
people = manager.call('/gebeta/customers')
mine = [c for c in people if c['phone'] == phone]
check('one customer however the number is written', len(mine) == 1, mine)
check('with both orders linked', mine and mine[0]['orders'] == 2, mine)
check('and the newest name', mine and mine[0]['name'] == 'Abel T', mine)
check('a waiter can’t list customers', 'error' in waiter.call('/gebeta/customers'))
check('nor can a stranger', 'error' in guest.call('/gebeta/customers'))
other = Client()
other.login('M-9001')
check('nor another branch’s manager', not any(c['phone'] == phone for c in other.call('/gebeta/customers')))
for t in (r, r2):
    kitchen.call('/gebeta/ticket/move', ticket=t['ticket'], status='rejected')

# --- Lists are rows ----------------------------------------------------------------------------------
cat = manager.call('/gebeta/menu')
cats = cat['settings']['categories']
check('categories come from the table', len(cats) >= 5 and all('drink' in c for c in cats), cats[:2])
check('a waiter can’t change them', 'error' in waiter.call('/gebeta/settings/save', settings={'categories': cats}))
new = [*cats, {'id': 'desserts', 'name': {'en': 'Desserts'}, 'drink': False}]
stations = cat['settings']['stations']
manager.call('/gebeta/settings/save', settings={'categories': new, 'stations': [{**s, 'categories': [*s['categories'], 'desserts'] if s['id'] == 'hot' else s['categories']} for s in stations]})
after = manager.call('/gebeta/menu')['settings']
check('a manager adds a category', any(c['id'] == 'desserts' and c['name']['am'] == 'Desserts' for c in after['categories']), after['categories'])
check('stations follow it', 'desserts' in next(s for s in after['stations'] if s['id'] == 'hot')['categories'])
manager.call('/gebeta/settings/save', settings={'providers': [{'id': 'telebirr', 'name': 'telebirr', 'account': '0911223344'}, *after['providers'][1:]]})
check('a payment account is saved for guests to see', guest.call('/gebeta/menu', branch=BRANCH)['settings']['providers'][0]['account'] == '0911223344')
check('an empty list is refused', 'error' in manager.call('/gebeta/settings/save', settings={'categories': []}))
check('a duplicate is refused', 'error' in manager.call('/gebeta/settings/save', settings={'categories': [cats[0], cats[0]]}))
manager.call('/gebeta/settings/save', settings={'categories': cats, 'stations': stations})
check('removing one takes it off its stations', 'desserts' not in next(s for s in manager.call('/gebeta/menu')['settings']['stations'] if s['id'] == 'hot')['categories'])
manager.call('/gebeta/stations/save', stations={'K-1001': ['hot'], 'K-1002': ['drinks']})
check('cooks are linked to stations', manager.call('/gebeta/floor')['stations'].get('K-1002') == ['drinks'], manager.call('/gebeta/floor')['stations'])

# --- Staff -----------------------------------------------------------------------------------------------
sid = f'W-{new_ref()[-5:].encode().hex()[:4].translate(str.maketrans("abcdef", "123456"))}'
team = manager.call('/gebeta/team/add', person={'id': sid, 'name': 'Bethel', 'roles': ['waiter'], 'phone': '0911', 'password': 'waiter-one'})
check('a manager adds a waiter', any(p['id'] == sid and p['roles'] == ['waiter'] for p in team), team if 'error' in team else '')
fresh = Client()
check('who can sign in', (fresh.login(sid, 'waiter-one') or {}).get('roles') == ['waiter'])
check('a waiter can’t add staff', 'error' in waiter.call('/gebeta/team/add', person={'id': 'W-8888', 'name': 'x', 'roles': ['waiter'], 'password': 'password1'}))
check('a manager can’t add a manager', 'error' in manager.call('/gebeta/team/add', person={'id': 'M-8888', 'name': 'x', 'roles': ['manager'], 'password': 'password1'}))
check('an owner can', 'error' not in owner.call('/gebeta/team/add', person={'id': f'M-{sid[2:]}', 'name': 'Second', 'roles': ['manager'], 'password': 'password1'}))
check('a manager can’t change another manager', 'error' in manager.call('/gebeta/team/update', id=f'M-{sid[2:]}', values={'name': 'x'}))
check('nor the owner', 'error' in manager.call('/gebeta/team/active', id='O-3000', active=False))
updated = manager.call('/gebeta/team/update', id=sid, values={'roles': ['cashier'], 'phone': '0922'})
check('a manager changes a role', any(p['id'] == sid and p['roles'] == ['cashier'] and p['phone'] == '0922' for p in updated))
manager.call('/gebeta/team/active', id=sid, active=False)
check('switched off, they can’t sign in', Client().login(sid, 'waiter-one') is None)
check('someone can’t switch themselves off', 'error' in manager.call('/gebeta/team/active', id='M-3001', active=False))
check('another branch’s staff are out of reach', 'error' in other.call('/gebeta/team/update', id='W-4002', values={'name': 'x'}))

# --- The audit log ---------------------------------------------------------------------------------------
admin.call('/gebeta/platform/listing', key=BRANCH, listed=False)
admin.call('/gebeta/platform/listing', key=BRANCH, listed=True)
log = admin.call('/gebeta/platform/audit')
check('admins’ actions are logged', any(a['action'] == 'listing' and a['who'] == 'Liya' and BRANCH in a['target'] for a in log), log[:2])
moderator = Client()
moderator.call('/gebeta/platform/login', staff_id='P-0002', password='gebeta-demo')
check('a moderator can’t read the log', 'error' in moderator.call('/gebeta/platform/audit'))

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
