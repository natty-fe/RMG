"""End-to-end check of the Gebeta API against a running Odoo with the demo branch.

    python odoo/tests/api_check.py            (Odoo on http://127.0.0.1:8069)

Restores the demo floor as it found it, so it can be run again. Exits non-zero on any failure.
"""

import sys

from api_check_client import Client, check, failures, table

# --- Guests ------------------------------------------------------------------------------
guest = Client()
f = guest.call('/gebeta/floor', branch='habesha-bole')
check('guest reads the floor', len(f.get('tables', [])) == 8 and len(f.get('areas', [])) == 2, f)
check('guest sees no waiter assignments', f.get('assignments') == {} and f.get('staff') is None, f.get('assignments'))
check('built-in areas have no name (app translates)', all(a['name'] is None for a in f['areas']), f['areas'])
check('unknown branch is refused', 'error' in guest.call('/gebeta/floor', branch='nope'))
check('guest cannot change the floor', 'SessionExpired' in guest.call('/gebeta/floor/apply', changes={}).get('error', ''))
check('guest has no profile', 'SessionExpired' in guest.call('/gebeta/me').get('error', ''))

# --- Sign-in -----------------------------------------------------------------------------
check('wrong password is refused', Client().login('W-4001', 'wrong') is None)
check('unknown staff ID is refused', Client().login('X-9999') is None)
check('empty password is refused', Client().login('W-4001', '') is None)
check('Odoo admin who is not Gebeta staff is refused', Client().login('admin', 'admin') is None)

waiter = Client()
p = waiter.login('w-4001')  # staff IDs are case-insensitive
check('waiter signs in', p and p['roles'] == ['waiter'] and p['branch'] == 'habesha-bole' and p['name'] == 'Dawit', p)
check('waiter profile via /me', waiter.call('/gebeta/me').get('staff_id') == 'W-4001')
wf = waiter.call('/gebeta/floor')
check('staff get assignments and the staff list', wf['assignments'].get('W-4001') == ['t1', 't2', 't3', 't4'] and len(wf['staff']) == 6, wf['assignments'])

manager = Client()
check('manager signs in', (manager.login('M-3001') or {}).get('roles') == ['manager'])

# --- What a waiter may and may not do ----------------------------------------------------
t2 = table(wf, 't2')
r = waiter.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t2, 'service': 'cleaning'}]}})
check('waiter marks a table for cleaning', table(r['floor'], 't2')['service'] == 'cleaning' and not r['refused'], r.get('refused'))
r = waiter.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t2, 'service': None}]}})
check('waiter marks it clean again', table(r['floor'], 't2')['service'] is None and not r['refused'], r.get('refused'))

for label, change in [
    ('move a table', {'tables': {'upsert': [{**t2, 'x': 300, 'y': 300, 'w': 120, 'h': 120}]}}),
    ('take a table out of service', {'tables': {'upsert': [{**t2, 'service': 'out'}]}}),
    ('add a table', {'tables': {'upsert': [{'id': 'tz9', 'name': 'Z9', 'area': 'hall', 'seats': 2, 'shape': 'round'}]}}),
    ('remove a table', {'tables': {'remove': ['t2']}}),
    ('reassign a table', {'assignments': {'t2': 'W-4002'}}),
    ('add an area', {'areas': {'upsert': [{'id': 'roof', 'name': {'en': 'Roof', 'am': 'ጣሪያ'}}]}}),
]:
    r = waiter.call('/gebeta/floor/apply', changes=change)
    check(f'waiter cannot {label}', len(r['refused']) == 1 and r['floor'] == waiter.call('/gebeta/floor') and table(r['floor'], 't2') == t2, r.get('refused'))

# --- What a manager may do ---------------------------------------------------------------
r = manager.call('/gebeta/floor/apply', changes={
    'areas': {'upsert': [{'id': 'roof', 'name': {'en': 'Roof', 'am': 'ጣሪያ'}}]},
    'tables': {'upsert': [
        {'id': 'tz9', 'name': 'Z9', 'area': 'roof', 'seats': 6, 'shape': 'booth', 'x': 100, 'y': 120, 'w': 220, 'h': 100, 'service': None},
        {**t2, 'x': 400, 'y': 200, 'w': 130, 'h': 130},
    ]},
    'assignments': {'tz9': 'W-4002'},
})
z9 = table(r['floor'], 'tz9')
check('manager adds an area and a booth table in it', not r['refused'] and z9 and z9['area'] == 'roof' and z9['shape'] == 'booth' and z9['name'] == 'Z9', r.get('refused'))
check('the new area keeps both names', next(a for a in r['floor']['areas'] if a['id'] == 'roof')['name'] == {'en': 'Roof', 'am': 'ጣሪያ'})
check('manager places a table', (table(r['floor'], 't2')['x'], table(r['floor'], 't2')['w']) == (400, 130))
check('manager assigns a waiter', 'tz9' in r['floor']['assignments'].get('W-4002', []))
check('other devices see the change', table(waiter.call('/gebeta/floor'), 'tz9') is not None and waiter.call('/gebeta/floor')['stamp'] == r['floor']['stamp'])

r = manager.call('/gebeta/floor/apply', changes={'assignments': {'tz9': 'K-1001'}})
check('only waiters can be assigned to tables', len(r['refused']) == 1)
r = manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t2, 'id': 'tdup', 'name': '2'}]}})
check('duplicate table names are refused', len(r['refused']) == 1 and table(r['floor'], 'tdup') is None, r.get('refused'))
r = manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t2, 'id': 'tbad', 'name': 'bad name!'}]}})
check('invalid table names are refused', len(r['refused']) == 1, r.get('refused'))
r = manager.call('/gebeta/floor/apply', changes={'areas': {'remove': ['roof']}})
check('an area with tables cannot be removed', len(r['refused']) == 1)

# Put the demo floor back as it was
r = manager.call('/gebeta/floor/apply', changes={'tables': {'remove': ['tz9'], 'upsert': [t2]}, 'areas': {'remove': ['roof']}})
check('manager removes the table and the empty area again', not r['refused'] and table(r['floor'], 'tz9') is None and len(r['floor']['areas']) == 2, r.get('refused'))
check('demo floor restored', r['floor']['stamp'] == wf['stamp'])

# --- Signing out -------------------------------------------------------------------------
waiter.call('/gebeta/logout')
check('after sign-out the session is gone', 'SessionExpired' in waiter.call('/gebeta/me').get('error', ''))

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
