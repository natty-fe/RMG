"""End-to-end check of orders, kitchen tickets, bills and payments against a running Odoo.

    python odoo/tests/service_check.py            (Odoo on http://127.0.0.1:8069, demo branch)

Uses tables 5-8 of the demo branch and leaves them paid, cleared and clean again, so it can be
run repeatedly. Exits non-zero on any failure.
"""

import sys

from api_check_client import Client, check, failures, BRANCH, reset_stock, reset_tax

guest, waiter, kitchen, cashier, manager = Client(), Client(), Client(), Client(), Client()
waiter.login('W-4002')  # serves tables 5-8
other_waiter = Client()
other_waiter.login('W-4001')
kitchen.login('K-1001')
cashier.login('C-2001')
manager.login('M-3001')
reset_stock(manager)
reset_tax(manager)

doro = {'key': 'doro-wat||extra-injera', 'itemId': 'doro-wat', 'upgradeIds': ['extra-injera'], 'qty': 2, 'option': {'en': 'Extra injera', 'am': 'ተጨማሪ እንጀራ'}, 'unitPrice': 1}
tibs = {'key': 'special-tibs|hot', 'itemId': 'special-tibs', 'optionId': 'hot', 'qty': 1}


def bill_for(service, table):
    service = service.get('service', service)
    return next((b for b in service['bills'] if b['tableId'] == table and not b['closed']), None)


def ticket(service, name):
    service = service.get('service', service)
    return next((t for t in service['tickets'] if t['id'] == name), None)


def tidy(table):
    """Pays, clears and cleans a table so every run starts the same."""
    s = cashier.call('/gebeta/service')['service']
    for t in s['tickets']:
        if t['tableId'] == table and t['status'] in ('pending', 'accepted', 'preparing', 'ready'):
            if t['status'] == 'pending':
                kitchen.call('/gebeta/ticket/move', ticket=t['id'], status='rejected')
            else:
                for st in {'accepted': ['ready', 'completed'], 'preparing': ['ready', 'completed'], 'ready': ['completed']}[t['status']]:
                    (kitchen if st == 'ready' else waiter).call('/gebeta/ticket/move', ticket=t['id'], status=st)
    s = cashier.call('/gebeta/service')['service']
    b = bill_for(s, table)
    if b:
        for p in b['payments']:
            if p['status'] == 'initiated':
                cashier.call('/gebeta/payment/void', bill=b['id'], key=p['key'])
        due = round(sum(i['price'] for i in b['items']) * 100) - sum(p['amount'] for p in b['payments'] if p['status'] == 'confirmed')
        if due > 0:
            cashier.call('/gebeta/payment/add', bill=b['id'], payment={'key': f"{b['id']}:tidy:{due}", 'amount': due, 'method': 'cash'})
        cashier.call('/gebeta/table/clear', table=table)
    for r in cashier.call('/gebeta/service')['service']['requests']:
        if r['tableId'] == table and not r['done']:
            waiter.call('/gebeta/request/resolve', id=r['id'])
    floor = manager.call('/gebeta/floor')
    t = next(x for x in floor['tables'] if x['id'] == table)
    if t['service']:
        manager.call('/gebeta/floor/apply', changes={'tables': {'upsert': [{**t, 'service': None}]}})


for t in ('t5', 't6', 't7', 't8'):
    tidy(t)

# --- A guest orders from the QR code at table 5 ----------------------------------------------
r = guest.call('/gebeta/order/place', branch=BRANCH, type='dinein', table='t5', lines=[doro, tibs], customer={'name': 'Liya'})
check('guest places a table order', 'ticket' in r and r.get('token'), r)
first, token = r.get('ticket'), r.get('token')
b = bill_for(r['service'], 't5')
check('the server prices the order, not the browser', b and sorted(i['price'] for i in b['items']) == [480, 480, 520], b and b['items'])
check('each portion is its own bill line', b and len(b['items']) == 3)
check('the ticket waits for the kitchen', ticket(r['service'], first)['status'] == 'pending')
check('a guest only sees their own table', all(x['tableId'] == 't5' for x in r['service']['bills']))
check('an unavailable dish is refused', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'itemId': 'kitfo', 'qty': 1}]))
check('a choice not on the menu is refused', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'itemId': 'special-tibs', 'optionId': 'extra-hot', 'qty': 1}]))
check('an unknown dish is refused', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'itemId': 'free-lunch', 'qty': 1}]))
check('a silly quantity is refused', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'itemId': 'buna', 'qty': 0}]))
check('only dine-in and takeaway orders are taken', 'error' in guest.call('/gebeta/order/place', branch=BRANCH, type='courier', lines=[{'itemId': 'buna', 'qty': 1}]))

# --- Cancelling -----------------------------------------------------------------------------
check('cancelling needs the guest’s token', 'error' in guest.call('/gebeta/ticket/cancel', branch=BRANCH, ticket=first, token='guess'))
r = guest.call('/gebeta/order/place', branch=BRANCH, table='t5', lines=[{'itemId': 'buna', 'qty': 1}])
second, token2 = r['ticket'], r['token']
r = guest.call('/gebeta/ticket/cancel', branch=BRANCH, ticket=second, token=token2)
check('the guest cancels before the kitchen accepts', ticket(r, second)['status'] == 'cancelled' and len(bill_for(r, 't5')['items']) == 3, r)

# --- Kitchen ----------------------------------------------------------------------------------
check('a waiter can’t accept for the kitchen', 'error' in waiter.call('/gebeta/ticket/move', ticket=first, status='accepted'))
r = kitchen.call('/gebeta/ticket/move', ticket=first, status='accepted')
check('the kitchen accepts', ticket(r['service'], first)['status'] == 'accepted')
check('the guest can no longer cancel', 'error' in guest.call('/gebeta/ticket/cancel', branch=BRANCH, ticket=first, token=token))
check('a ticket can’t jump back', 'error' in kitchen.call('/gebeta/ticket/move', ticket=first, status='pending'))
kitchen.call('/gebeta/ticket/move', ticket=first, status='preparing')
r = kitchen.call('/gebeta/ticket/move', ticket=first, status='ready')
check('the kitchen marks it ready', ticket(r['service'], first)['status'] == 'ready')
r = waiter.call('/gebeta/ticket/move', ticket=first, status='completed')
check('the waiter serves it', ticket(r['service'], first)['status'] == 'completed')

# A waiter's order that the kitchen rejects leaves the bill
r = waiter.call('/gebeta/order/send', table='t5', lines=[{'key': 'shiro|', 'itemId': 'shiro', 'qty': 1}])
sent = r['ticket']
check('a waiter sends an order to the same bill', len(bill_for(r['service'], 't5')['items']) == 4)
r = kitchen.call('/gebeta/ticket/move', ticket=sent, status='rejected')
check('a rejected order leaves the bill', len(bill_for(r['service'], 't5')['items']) == 3 and ticket(r['service'], sent)['status'] == 'rejected')
check('the kitchen can’t send orders', 'error' in kitchen.call('/gebeta/order/send', table='t5', lines=[{'itemId': 'shiro', 'qty': 1}]))

# --- Calls and paying -------------------------------------------------------------------------
r = guest.call('/gebeta/guest/call', branch=BRANCH, table='t5')
check('the guest calls the waiter', any(q['kind'] == 'call' and not q['done'] for q in r['service']['requests']))
guest.call('/gebeta/guest/call', branch=BRANCH, table='t5')
check('calling twice makes one call', sum(1 for q in cashier.call('/gebeta/service')['service']['requests'] if q['tableId'] == 't5' and q['kind'] == 'call' and not q['done']) == 1)

bill = bill_for(cashier.call('/gebeta/service')['service'], 't5')['id']
r = guest.call('/gebeta/guest/pay', branch=BRANCH, table='t5', amount=50000)
b = bill_for(r, 't5')
check('a guest’s phone payment waits to be checked', b['payments'][-1]['status'] == 'initiated' and b['payments'][-1]['amount'] == 50000)
check('the kitchen can’t take payments', 'error' in kitchen.call('/gebeta/payment/add', bill=bill, payment={'key': 'k1', 'amount': 100, 'method': 'cash'}))
check('nobody can take more than is due', 'error' in cashier.call('/gebeta/payment/add', bill=bill, payment={'key': 'too-much', 'amount': 99999, 'method': 'cash'}))
check('the table can’t be cleared with a payment unchecked', 'error' in cashier.call('/gebeta/table/clear', table='t5'))
key = b['payments'][-1]['key']
r = cashier.call('/gebeta/payment/void', bill=bill, key=key)
check('a phone payment that never came is voided', bill_for(r['service'], 't5')['payments'][-1]['status'] == 'void')
r = cashier.call('/gebeta/payment/add', bill=bill, payment={'key': f'{bill}:p1:cash', 'payer': 'p1', 'amount': 98000, 'method': 'cash'})
r = cashier.call('/gebeta/payment/add', bill=bill, payment={'key': f'{bill}:p1:cash', 'payer': 'p1', 'amount': 98000, 'method': 'cash'})
b = bill_for(r['service'], 't5')
check('cash is confirmed, and a retry isn’t counted twice', [p['status'] for p in b['payments']].count('confirmed') == 1, b['payments'])
r = cashier.call('/gebeta/payment/add', bill=bill, payment={'key': f'{bill}:p2:digital', 'payer': 'p2', 'amount': 50000, 'method': 'digital'})
r = cashier.call('/gebeta/payment/confirm', bill=bill, key=f'{bill}:p2:digital')
b = bill_for(r['service'], 't5')
check('a confirmed digital payment settles the bill', sum(p['amount'] for p in b['payments'] if p['status'] == 'confirmed') == 148000)
check('settling answers the table’s calls', not any(q['tableId'] == 't5' and not q['done'] for q in r['service']['requests']))
r = cashier.call('/gebeta/table/clear', table='t5')
check('a paid table is cleared', bill_for(r['service'], 't5') is None)
t5 = next(t for t in manager.call('/gebeta/floor')['tables'] if t['id'] == 't5')
check('a cleared table waits to be cleaned', t5['service'] == 'cleaning')

# --- Moving, merging and splitting -----------------------------------------------------------
floor = manager.call('/gebeta/floor')
source_qr = next(t for t in floor['tables'] if t['id'] == 't6')
guest_visit = guest.call('/gebeta/table/join', branch=BRANCH, table='t6', secret=source_qr['secret'])
manager.call('/gebeta/floor/apply', changes={'assignments': {'t8': 'W-4001'}})
waiter.call('/gebeta/order/send', table='t6', lines=[{'key': 'buna|', 'itemId': 'buna', 'qty': 2}])
waiter.call('/gebeta/order/send', table='t7', lines=[{'key': 'macchiato|', 'itemId': 'macchiato', 'qty': 1}])
check('a busy table can’t be removed', len(manager.call('/gebeta/floor/apply', changes={'tables': {'remove': ['t6']}})['refused']) == 1)
check('guests can’t move to a busy table', 'error' in waiter.call('/gebeta/table/move', source='t6', target='t7'))
r = waiter.call('/gebeta/table/move', source='t6', target='t8')
s = r['service']
check('guests move to a free table with their bill', bill_for(s, 't8') and not bill_for(s, 't6') and len(bill_for(s, 't8')['items']) == 2)
floor = manager.call('/gebeta/floor')
check('the destination waiter keeps their table assignment', 't8' in floor['assignments'].get('W-4001', []))
check('the old table is free immediately', next(t for t in floor['tables'] if t['id'] == 't6')['service'] is None)
move_notice = next((request for request in s['requests'] if request['kind'] == 'move' and request['tableId'] == 't8' and request.get('sourceTableId') == 't6' and not request['done']), None)
other_service = other_waiter.call('/gebeta/service')['service']
check('the destination waiter receives a move notice', move_notice and any(r['id'] == move_notice['id'] for r in other_service['requests']), other_service.get('requests'))
poll = guest.call('/gebeta/poll', branch=BRANCH, table='t6', visit=guest_visit.get('visit'))
check('the guest phone learns the new table', poll.get('visit') == 'moved' and poll.get('movedTo') == 't8', poll)
rejoined = guest.call('/gebeta/table/join', branch=BRANCH, table='t8', visit=guest_visit.get('visit'))
check('the guest visit can rejoin without scanning the new QR', rejoined.get('visit') == guest_visit.get('visit'), rejoined)
if move_notice:
    other_waiter.call('/gebeta/request/resolve', id=move_notice['id'])
manager.call('/gebeta/floor/apply', changes={'assignments': {'t8': 'W-4002'}})
r = waiter.call('/gebeta/table/merge', source='t7', target='t8')
b = bill_for(r['service'], 't8')
check('merging makes one bill', b and len(b['items']) == 3 and not bill_for(r['service'], 't7') and b.get('merged', [{}])[0].get('fromId') == 't7', b)
r = waiter.call('/gebeta/table/split', target='t8', source='t7')
check('splitting gives each table its own dishes back', len(bill_for(r['service'], 't8')['items']) == 2 and len(bill_for(r['service'], 't7')['items']) == 1)

# --- Takeaway ---------------------------------------------------------------------------------
r = guest.call('/gebeta/order/place', branch=BRANCH, type='takeaway', lines=[{'itemId': 'pizza', 'optionId': 'large', 'qty': 1}], customer={'name': 'Abel', 'phone': '0911000000'})
check('a takeaway order gets its own bill', r.get('ticket') and ticket(r['service'], r['ticket'])['type'] == 'takeaway')
away = next(b for b in cashier.call('/gebeta/service')['service']['bills'] if b['tableId'] is None and not b['closed'] and b['items'] and b['items'][0]['id'].startswith(r['ticket']))
check('a large pizza is priced with its size', away['items'][0]['price'] == 830, away)
cashier.call('/gebeta/payment/add', bill=away['id'], payment={'key': f"{away['id']}:all", 'amount': 83000, 'method': 'cash'})
for st in ('accepted', 'ready'):
    kitchen.call('/gebeta/ticket/move', ticket=r['ticket'], status=st)
s = waiter.call('/gebeta/ticket/move', ticket=r['ticket'], status='completed')['service']
check('a paid takeaway closes once it is handed over', next(b for b in s['bills'] if b['id'] == away['id'])['closed'])

for t in ('t5', 't6', 't7', 't8'):
    tidy(t)
check('tables are tidy again', not any(bill_for(cashier.call('/gebeta/service')['service'], t) for t in ('t5', 't6', 't7', 't8')))

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
