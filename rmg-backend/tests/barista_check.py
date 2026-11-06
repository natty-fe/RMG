"""End-to-end check of the barista: signs in, works the order queue and reports to the manager.

    python rmg-backend/tests/barista_check.py            (Odoo on http://127.0.0.1:8069, demo branch)
"""

import sys

from api_check_client import BRANCH, Client, check, failures, reset_stock

guest, barista, waiter, manager = Client(), Client(), Client(), Client()
me = barista.login('B-5001')
waiter.login('W-4002')
manager.login('M-3001')
reset_stock(manager)


def ticket(service, name):
    return next((t for t in service['tickets'] if t['id'] == name), None)


check('the barista signs in as a barista', me and me['roles'] == ['barista'], me)

r = guest.call('/gebeta/order/place', branch=BRANCH, table='t6', lines=[{'itemId': 'buna', 'qty': 1}])
order = r['ticket']
r = barista.call('/gebeta/ticket/move', ticket=order, status='accepted')
check('the barista accepts a drinks order', ticket(r['service'], order)['status'] == 'accepted', r)
r = barista.call('/gebeta/ticket/move', ticket=order, status='preparing')
r = barista.call('/gebeta/ticket/move', ticket=order, status='ready')
check('and marks it ready', ticket(r['service'], order)['status'] == 'ready', r)
check('but can’t cancel an order', 'error' in barista.call('/gebeta/ticket/move', ticket=order, status='cancelled'))
waiter.call('/gebeta/ticket/move', ticket=order, status='completed')

check('the barista can see stock and purchasing', 'error' not in (barista.call('/gebeta/purchasing') or {}))
check('the barista can report a problem to the manager', 'error' not in (barista.call('/gebeta/report/send', text='The milk frother is broken') or {}))

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
