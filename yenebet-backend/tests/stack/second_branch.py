# Run through `odoo shell`: a second branch, for branch_check.py
main = env.ref('gebeta_demo.branch_bole')  # noqa: F821
warehouse = env['stock.warehouse'].create({'name': 'Second', 'code': 'SEC2'})  # noqa: F821
branch = env['pos.config'].create({  # noqa: F821
    'name': 'Second branch', 'module_pos_restaurant': True, 'gebeta_key': 'second',
    'picking_type_id': warehouse.pos_type_id.id,
})
floor = env['restaurant.floor'].create({'name': 'Hall', 'gebeta_key': 'hall', 'pos_config_ids': [(4, branch.id)]})  # noqa: F821
env['restaurant.table'].create({'gebeta_key': 't1', 'gebeta_name': '1', 'table_number': 1, 'seats': 2, 'floor_id': floor.id})  # noqa: F821
env['product.product'].gebeta_copy_menu(main, branch)  # noqa: F821
env['res.users'].create({  # noqa: F821
    'name': 'Second manager', 'login': 'M-9001', 'gebeta_staff_id': 'M-9001', 'gebeta_branch_id': branch.id,
    'password': 'gebeta-demo', 'groups_id': [(6, 0, [env.ref('gebeta.group_manager').id, env.ref('base.group_user').id])],  # noqa: F821
})
env.cr.commit()  # noqa: F821
print('second branch ready')
