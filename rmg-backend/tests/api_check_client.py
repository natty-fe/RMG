"""Small JSON-RPC client shared by the API checks."""

import http.cookiejar
import itertools
import json
import secrets
import sys
import urllib.request

# A failure's detail can hold any character; a Windows console's code page mustn't crash the check
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, 'reconfigure'):
        stream.reconfigure(encoding='utf-8', errors='replace')

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8069'
failures = []
BRANCH = 'habesha-bole'
# Guest actions need the table's current visit, so the checks join the table first
AT_TABLE = {'/gebeta/order/place', '/gebeta/guest/pay', '/gebeta/guest/pay/cancel', '/gebeta/guest/call'}
_refs = itertools.count(1)
_boss = None


def new_ref():
    """A transaction number nobody has used yet."""
    return f'TX{secrets.token_hex(3).upper()}{next(_refs)}'


def boss():
    global _boss
    if _boss is None:
        _boss = Client()
        _boss.login('M-3001')
    return _boss


class Client:
    def __init__(self):
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def visit(self, table):
        """Scans the table's QR code as a guest's phone does, giving the table's code if asked."""
        for _ in range(2):  # the first scan of a busy table opens its visit and asks for the code
            t = next(x for x in boss().call('/gebeta/floor')['tables'] if x['id'] == table)
            r = self.call('/gebeta/table/join', branch=BRANCH, table=table, secret=t['secret'], code=t.get('code'))
            if r.get('visit'):
                return r['visit']
        return None

    def call(self, path, **params):
        if path in AT_TABLE and params.get('table') and 'visit' not in params:
            params['visit'] = self.visit(params['table'])
        if path == '/gebeta/guest/pay' and 'ref' not in params:
            params.update(ref=new_ref(), provider='telebirr')
        if path == '/gebeta/payment/add' and params.get('payment', {}).get('method') == 'digital' and 'ref' not in params['payment']:
            params['payment'] = {**params['payment'], 'ref': new_ref(), 'provider': 'telebirr'}
        body = json.dumps({'jsonrpc': '2.0', 'method': 'call', 'params': params}).encode()
        req = urllib.request.Request(BASE + path, body, {'Content-Type': 'application/json'})
        answer = json.load(self.opener.open(req))
        if 'error' in answer:
            data = answer['error'].get('data', {})
            return {'error': data.get('name', ''), 'message': data.get('message', '')}
        return answer.get('result')  # Odoo leaves 'result' out when it is None

    def login(self, staff_id, password='gebeta-demo'):
        return self.call('/gebeta/login', staff_id=staff_id, password=password)


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail and not ok else ''))
    if not ok:
        failures.append(name)


def table(floor, key):
    return next((t for t in floor['tables'] if t['id'] == key), None)




def reset_stock(manager):
    """Puts every ingredient back to the demo branch's starting stock, so each check starts the same
    (orders now take real ingredients out of stock)."""
    import json
    from pathlib import Path
    data = Path(__file__).resolve().parent.parent / 'addons' / 'gebeta_demo' / 'data' / 'ingredients.json'
    want = {i['id']: i['stock'] for i in json.loads(data.read_text(encoding='utf-8'))}
    have = manager.call('/gebeta/menu')['stock']
    for ing, qty in want.items():
        if have.get(ing) != qty:
            manager.call('/gebeta/stock/set', ingredient=ing, qty=qty)


def reset_tax(manager):
    """Tax off, no service charge, receipts not registered: how a new branch starts."""
    cur = manager.call('/gebeta/tax')
    manager.call('/gebeta/tax/save', settings={**cur, 'vatRegistered': False, 'serviceCharge': 0, 'provider': 'none', 'seller': {**cur['seller'], 'tin': ''}})
