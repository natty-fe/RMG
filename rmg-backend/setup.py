# One-time setup of the Gebeta database, run inside Odoo's shell. From this folder:
#
#   docker compose run --rm odoo -- -d gebeta -i base --without-demo=all --stop-after-init
#   docker compose run --rm -T -e ODOO_ADMIN_PASSWORD=... odoo odoo shell -d gebeta --no-http < setup.py
#
# In order:
# 1. The company becomes an Ethiopian restaurant (country Ethiopia, birr). This must happen before
#    Accounting is installed, so Odoo picks its Ethiopian chart of accounts with VAT rather than
#    the generic one. A Point of Sale needs the chart: it makes the cash and bank journals.
# 2. Gebeta's module is installed (it brings in Point of Sale, Restaurant and Accounting).
# 3. The demo branch (gebeta_demo) is installed only with GEBETA_DEMO=1: Habesha Kitchen · Bole, its
#    floor and demo staff who all share the password gebeta-demo. Never use it for a real restaurant.
import os

DEMO = os.environ.get('GEBETA_DEMO', '0') == '1'
Module = env['ir.module.module']  # noqa: F821 (env is provided by odoo shell)


def install(name):
    module = Module.search([('name', '=', name)])
    if module.state != 'installed':
        module.button_immediate_install()
        env.cr.commit()  # noqa: F821
    print('Installed', name)


company = env.ref('base.main_company')  # noqa: F821
if not company.country_id:
    env.ref('base.ETB').active = True  # noqa: F821
    company.write({
        'name': 'Habesha Kitchen',
        'country_id': env.ref('base.et').id,  # noqa: F821
        'currency_id': env.ref('base.ETB').id,  # noqa: F821
        'city': 'Addis Ababa',
    })
    env.cr.commit()  # noqa: F821

install('gebeta')
company = env['res.company'].browse(company.id)  # noqa: F821  (the registry was reloaded)
print('Chart of accounts:', company.chart_template, '| currency:', company.currency_id.name)
if company.chart_template != 'et':
    raise SystemExit('Expected the Ethiopian chart of accounts; stopping before the demo branch.')

if DEMO:
    install('gebeta_demo')

# A new database's administrator is admin/admin; replace it (keep the value from .env)
if os.environ.get('ODOO_ADMIN_PASSWORD'):
    env.ref('base.user_admin').password = os.environ['ODOO_ADMIN_PASSWORD']  # noqa: F821
    env.cr.commit()  # noqa: F821
    print('Administrator password set from ODOO_ADMIN_PASSWORD')
else:
    print('WARNING: the administrator is still admin/admin; set ODOO_ADMIN_PASSWORD and run again')

# The first admin of the customer pages. GEBETA_ADMIN_ID looks like P-0001.
if os.environ.get('GEBETA_ADMIN_ID') and os.environ.get('GEBETA_ADMIN_PASSWORD'):
    if not env['res.users'].search_count([('login', '=', os.environ['GEBETA_ADMIN_ID'])]):  # noqa: F821
        env['res.users'].gebeta_new_account(os.environ['GEBETA_ADMIN_ID'], os.environ.get('GEBETA_ADMIN_NAME', 'Admin'), os.environ['GEBETA_ADMIN_PASSWORD'], ['gebeta.group_platform_admin'])  # noqa: F821
        env.cr.commit()  # noqa: F821
        print('First Gebeta admin created')
