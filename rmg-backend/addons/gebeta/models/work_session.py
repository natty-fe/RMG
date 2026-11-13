"""Staff work sessions, separate from the cashier's POS till session."""

from odoo import api, fields, models


class GebetaWorkSession(models.Model):
    _name = 'gebeta.work.session'
    _description = 'Staff work session'
    _order = 'started_at desc, id desc'

    staff_id = fields.Many2one('res.users', required=True, index=True, ondelete='cascade')
    config_id = fields.Many2one('pos.config', required=True, index=True, ondelete='cascade')
    role = fields.Selection([(x, x.title()) for x in ('waiter', 'kitchen', 'barista', 'cashier', 'manager')], required=True)
    started_at = fields.Datetime(required=True, default=fields.Datetime.now, index=True)
    ended_at = fields.Datetime(index=True)

    def init(self):
        self.env.cr.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS gebeta_work_session_one_active
            ON gebeta_work_session (staff_id, config_id) WHERE ended_at IS NULL
        """)

    def gebeta_row(self):
        self.ensure_one()
        as_ms = lambda value: int(value.timestamp() * 1000) if value else None
        return {'id': self.id, 'role': self.role, 'startedAt': as_ms(self.started_at), 'endedAt': as_ms(self.ended_at)}


class GebetaWorkEvent(models.Model):
    _name = 'gebeta.work.event'
    _description = 'Staff work activity'
    _order = 'happened_at desc, id desc'

    config_id = fields.Many2one('pos.config', required=True, index=True, ondelete='cascade')
    ticket_id = fields.Many2one('gebeta.ticket', index=True, ondelete='cascade')
    staff_id = fields.Many2one('res.users', index=True, ondelete='set null')
    work_session_id = fields.Many2one('gebeta.work.session', index=True, ondelete='set null')
    action = fields.Char(required=True, index=True)
    happened_at = fields.Datetime(required=True, default=fields.Datetime.now, index=True)
