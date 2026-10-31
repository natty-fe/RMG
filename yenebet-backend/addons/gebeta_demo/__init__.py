import json
from pathlib import Path

DATA = Path(__file__).parent / 'data'


def load_menu(env):
    """Puts the demo ingredients (with starting stock) and menu on the server."""
    Product = env['product.product']
    branch = env.ref('gebeta_demo.branch_bole')
    branch.gebeta_save_place({
        'area': {'en': 'Bole, Addis Ababa', 'am': 'ቦሌ፣ አዲስ አበባ'}, 'cuisine': {'en': 'Ethiopian · Traditional', 'am': 'ኢትዮጵያዊ · ባህላዊ'},
        'address': 'Bole Road, Addis Ababa', 'lat': 8.9953, 'lng': 38.7892,
    })
    for ing in json.loads((DATA / 'ingredients.json').read_text(encoding='utf-8')):
        Product.gebeta_save_ingredient(ing, branch, start=ing.get('stock'))
    for dish in json.loads((DATA / 'menu.json').read_text(encoding='utf-8')):
        Product.gebeta_save_dish(dish, branch)
