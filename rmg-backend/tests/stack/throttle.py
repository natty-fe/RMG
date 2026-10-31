# Run through `odoo shell`. The checks make hundreds of calls from one address, so the rate limits
# are off for them and back on for throttle_check.py. THROTTLE_OFF is set in the shell's environment.
import os

env['ir.config_parameter'].set_param('gebeta.throttle_off', os.environ.get('THROTTLE_OFF') or False)  # noqa: F821
env.cr.commit()  # noqa: F821
