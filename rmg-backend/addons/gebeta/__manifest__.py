{
    'name': 'Gebeta Restaurant',
    'summary': 'Backend for the Gebeta restaurant app: staff roles, floor plan and table service',
    'description': """
Adds what the Gebeta app needs on top of Odoo's Restaurant (POS) app:

* Staff roles (waiter, kitchen, cashier, manager) as security groups, and a staff ID to sign in with
* Table service status (available, cleaning, out of service), kept apart from order status
* Rectangular and booth table shapes, and the waiter serving each table
* Orders, kitchen tickets, bills and payments on Odoo's POS orders
* Optional tax (off until set up), service charge, and fiscal receipts ready for registration
* The menu with recipes and photos, and ingredient stock in Odoo Inventory
* Suppliers, purchase orders and recording goods that arrive (Odoo Purchase)
* Reports: sales, best sellers and food cost, payments, waiters, kitchen speed, corrections, shifts
* Per-visit table access, rate limits, trusted devices and staff PINs
* A small JSON API under /gebeta/... used by the Gebeta app
""",
    'version': '18.0.15.0.0',
    'category': 'Sales/Point of Sale',
    'license': 'LGPL-3',
    'depends': ['pos_restaurant', 'stock', 'purchase', 'mail'],
    'data': [
        'security/gebeta_security.xml',
        'security/ir.model.access.csv',
        'security/gebeta_rules.xml',
        'data/gebeta_sequences.xml',
        'data/gebeta_fiscal.xml',
    ],
    'installable': True,
    'application': False,
}
