import json
from pathlib import Path

DATA = Path(__file__).parent / 'data'


def load_menu(env):
    """Puts the demo ingredients (with starting stock) and menu on the server."""
    Product = env['product.product']
    warehouse = env.ref('gebeta_demo.branch_bole').gebeta_warehouse()
    for ing in json.loads((DATA / 'ingredients.json').read_text(encoding='utf-8')):
        Product.gebeta_save_ingredient(ing, start=ing.get('stock'), warehouse=warehouse)
    Product.gebeta_sync_menu(json.loads((DATA / 'menu.json').read_text(encoding='utf-8')))
