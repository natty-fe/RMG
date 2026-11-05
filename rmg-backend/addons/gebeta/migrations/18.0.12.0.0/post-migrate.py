"""Trusted devices now expire when unused. Those trusted before this version count as used today."""


def migrate(cr, version):
    cr.execute('UPDATE gebeta_device SET last_used = now() at time zone %s WHERE last_used IS NULL', ['UTC'])
