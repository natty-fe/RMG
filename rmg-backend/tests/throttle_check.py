"""End-to-end check of the rate limits. Run last: it uses up this address's limit for ten minutes.

Limits count in fixed windows, so it tries more than twice the limit: a window can end mid-check.
"""

import sys

from api_check_client import BRANCH, Client, check, failures

stranger = Client()
answers = [stranger.call('/gebeta/table/join', branch=BRANCH, table='t1', secret='guess') for _ in range(250)]
check('guessing QR secrets gets cut off', 'Too many tries' in answers[-1].get('message', ''), answers[-1])

print(f'\n{len(failures)} failed' if failures else '\nAll checks passed')
sys.exit(1 if failures else 0)
