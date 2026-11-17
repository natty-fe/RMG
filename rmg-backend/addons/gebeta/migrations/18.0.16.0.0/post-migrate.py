"""Keep the party code used by phones joining an active table visit."""


def migrate(cr, version):
    cr.execute("ALTER TABLE restaurant_table ADD COLUMN IF NOT EXISTS gebeta_visit_code varchar")
    cr.execute("UPDATE restaurant_table SET gebeta_visit_code = lpad(floor(random() * 10000)::int::text, 4, '0') WHERE gebeta_visit AND gebeta_visit_code IS NULL")
