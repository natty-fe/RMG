"""End-to-end check of fixing payment mistakes against a running Odoo.

    python odoo/tests/mistake_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

* a payment confirmed by mistake is reversed (by whoever took it, soon after; or by a manager),
  never deleted, and the bill is owed again;
* a guest who tapped "I've paid" by mistake takes it back before the staff check it;
* a phone payment marked "didn't arrive" by mistake is restored.
Uses tables 5 and 6 and leaves them paid, cleared and clean.
"""

import sys

from api_check_client import BRANCH, Client, check, failures, reset_stock, reset_tax

guest, waiter, cashier, manager = Client(), Client(), Client(), Client()
waiter.login('W-4002')
cashier.login('C-2001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)


def bill(table):
    s = cashier.call('/gebeta/service')['service']
    return next((b for b in s['bills'] if b['tableId'] == table and not b['closed']), None)


def pay(table, payer, method='cash', who=cashier):
    b = bill(table)
    due = round(b['tax']['total'] * 100) - sum(p['amount'] for p in b['payments'] if p['status'] in ('confirmed', 'initiated'))
    key = f"{b['id']}:{payer}:{len(b['payments'])}"
    who.call('/gebeta/payment/add', bill=b['id'], payment={'key': key, 'payer': payer, 'amount': due, 'method': method})
    return b['id'], key


def status(table, key):
    return next(p['status'] for p in bill(table)['payments'] if p['key'] == key)


def tidy(table):
    b = bill(table)
    if b:
        for p in b['payments']:
            if p['status'] == 'initiated':
                cashier.call('/gebeta/payment/void', bill=b['id'], key=p['key'])
        pay(table, 'tidy')
        cashier.call('/gebeta/table/clear', table=table)
    t = next(x for x in manager.call('/gebeta/floor')['tables'] if x['id'] == table)
    if t['service']:
        manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})


for t in ('t5', 't6'):
    tidy(t)
cash_before = (cashier.call('/gebeta/shift')['current'] or {}).get('cashTaken', 0)

# --- A cash payment recorded by mistake --------------------------------------------------------
guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'key': 'buna|', 'itemId': 'buna', 'qty': 2}])
b5, key = pay('t5', 'p1')
check('the cashier records 120 birr cash', status('t5', key) == 'confirmed')
check('someone else can’t undo it', 'error' in waiter.call('/gebeta/payment/reverse', bill=b5, key=key, reason='wrong'))
check('undoing needs a reason', 'error' in cashier.call('/gebeta/payment/reverse', bill=b5, key=key, reason=''))
r = cashier.call('/gebeta/payment/reverse', bill=b5, key=key, reason='Customer had not paid yet')
p = next(x for x in bill('t5')['payments'] if x['key'] == key)
check('the cashier undoes their own payment', p['status'] == 'reversed' and p.get('reason') == 'Customer had not paid yet', p)
check('the bill is owed again', sum(x['amount'] for x in bill('t5')['payments'] if x['status'] == 'confirmed') == 0)
cash_now = (cashier.call('/gebeta/shift')['current'] or {}).get('cashTaken', 0)
check('Odoo’s cash for the day is back where it was', round(cash_now - cash_before, 2) == 0, (cash_before, cash_now))
check('it can’t be undone twice', 'error' in cashier.call('/gebeta/payment/reverse', bill=b5, key=key, reason='again'))

_, key2 = pay('t5', 'p2', who=waiter)
check('a manager can undo anyone’s payment', 'service' in manager.call('/gebeta/payment/reverse', bill=b5, key=key2, reason='Wrong table') and status('t5', key2) == 'reversed')

_, key3 = pay('t5', 'p3')
cashier.call('/gebeta/table/clear', table='t5')
check('a closed bill’s payment can’t be undone (refund instead)', 'error' in manager.call('/gebeta/payment/reverse', bill=b5, key=key3, reason='late'))

# --- A guest taps "I've paid" by mistake -------------------------------------------------------
guest.call('/gebeta/order/place', branch=BRANCH, table='t6', lines=[{'key': 'macchiato|', 'itemId': 'macchiato', 'qty': 1}])
r = guest.call('/gebeta/guest/pay', branch=BRANCH, table='t6', amount=7000)
ref = r.get('ref')
check('the guest gets a reference for their payment notice', bool(ref), r)
check('a wrong reference is refused', 'error' in guest.call('/gebeta/guest/pay/cancel', branch=BRANCH, table='t6', ref='TX-NOPE'))
r = guest.call('/gebeta/guest/pay/cancel', branch=BRANCH, table='t6', ref=ref)
paid = [x for x in r['service']['bills'][0]['payments'] if x['ref'] == ref]
check('the guest takes it back', paid and paid[0]['status'] == 'void', paid)
check('the waiter’s "paid by phone" notice goes too', not any(q['kind'] == 'paid' and not q['done'] for q in r['service']['requests']))

r = guest.call('/gebeta/guest/pay', branch=BRANCH, table='t6', amount=7000)
b6 = bill('t6')['id']
key6 = next(x['key'] for x in bill('t6')['payments'] if x['ref'] == r['ref'])
cashier.call('/gebeta/payment/confirm', bill=b6, key=key6)
check('once confirmed, the guest can’t take it back', 'error' in guest.call('/gebeta/guest/pay/cancel', branch=BRANCH, table='t6', ref=r['ref']))
cashier.call('/gebeta/payment/reverse', bill=b6, key=key6, reason='Money never arrived')
check('the cashier who confirmed it can undo it', status('t6', key6) == 'reversed')

# --- "Didn't arrive" tapped by mistake ---------------------------------------------------------
r = guest.call('/gebeta/guest/pay', branch=BRANCH, table='t6', amount=7000)
key7 = next(x['key'] for x in bill('t6')['payments'] if x['ref'] == r['ref'])
cashier.call('/gebeta/payment/void', bill=b6, key=key7)
r = cashier.call('/gebeta/payment/unvoid', bill=b6, key=key7)
check('a payment voided by mistake is restored', status('t6', key7) == 'initiated')
cashier.call('/gebeta/payment/void', bill=b6, key=key7)
pay('t6', 'cash')
check('it can’t come back once the bill is paid another way', 'error' in cashier.call('/gebeta/payment/unvoid', bill=b6, key=key7))

for t in ('t5', 't6'):
    tidy(t)

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
