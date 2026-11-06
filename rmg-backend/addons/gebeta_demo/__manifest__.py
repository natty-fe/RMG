{
    'name': 'Gebeta Restaurant: demo branch',
    'summary': 'Habesha Kitchen · Bole with its floor, tables and demo staff (password: gebeta-demo)',
    'version': '18.0.1.1.0',
    'category': 'Sales/Point of Sale',
    'license': 'LGPL-3',
    'depends': ['gebeta'],
    # Needs a chart of accounts first (rmg-backend/setup.py loads Ethiopia's).
    # Loaded as normal data so it also installs on databases without Odoo's demo data.
    # Never install this on a live restaurant: everyone shares one known password.
    'data': [
        'data/branch.xml',
        'data/staff.xml',
    ],
    'post_init_hook': 'load_menu',
    'installable': True,
}
