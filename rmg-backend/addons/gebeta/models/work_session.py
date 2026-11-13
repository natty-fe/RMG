"""Staff work sessions, separate from the cashier's POS till session."""

from odoo import api, fields, models, _
from odoo.exceptions import ValidationError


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


class GebetaStaffSchedule(models.Model):
    _name = 'gebeta.staff.schedule'
    _description = 'Planned staff shift'
    _order = 'starts_at, id'

    staff_id = fields.Many2one('res.users', required=True, index=True, ondelete='cascade')
    replaces_staff_id = fields.Many2one('res.users', index=True, ondelete='set null')
    config_id = fields.Many2one('pos.config', required=True, index=True, ondelete='cascade')
    role = fields.Selection([(x, x.title()) for x in ('waiter', 'kitchen', 'barista', 'cashier')], required=True, index=True)
    starts_at = fields.Datetime(required=True, index=True)
    ends_at = fields.Datetime(required=True, index=True)
    state = fields.Selection([('scheduled', 'Scheduled'), ('cancelled', 'Cancelled'), ('completed', 'Completed')], required=True, default='scheduled', index=True)
    created_by = fields.Many2one('res.users', required=True, ondelete='restrict')

    @api.constrains('staff_id', 'config_id', 'starts_at', 'ends_at', 'state')
    def _check_overlap(self):
        for shift in self.filtered(lambda item: item.state == 'scheduled'):
            if not shift.ends_at or shift.ends_at <= shift.starts_at:
                raise ValidationError(_('A shift end must be after its start.'))
            conflict = self.search_count([
                ('id', '!=', shift.id), ('staff_id', '=', shift.staff_id.id),
                ('config_id', '=', shift.config_id.id), ('state', '=', 'scheduled'),
                ('starts_at', '<', shift.ends_at), ('ends_at', '>', shift.starts_at),
            ])
            if conflict:
                raise ValidationError(_('This staff member already has a scheduled shift during that time.'))


class GebetaWorkHandoff(models.Model):
    _name = 'gebeta.work.handoff'
    _description = 'Staff work handoff'
    _order = 'create_date desc, id desc'

    config_id = fields.Many2one('pos.config', required=True, index=True, ondelete='cascade')
    from_staff_id = fields.Many2one('res.users', required=True, index=True, ondelete='cascade')
    to_staff_id = fields.Many2one('res.users', required=True, index=True, ondelete='cascade')
    role = fields.Selection([(x, x.title()) for x in ('waiter', 'kitchen', 'barista')], required=True)
    table_ids = fields.Many2many('restaurant.table', 'gebeta_handoff_table_rel', 'handoff_id', 'table_id')
    ticket_ids = fields.Many2many('gebeta.ticket', 'gebeta_handoff_ticket_rel', 'handoff_id', 'ticket_id')
    state = fields.Selection([('pending', 'Pending'), ('accepted', 'Accepted'), ('declined', 'Declined'), ('manager_assigned', 'Manager assigned')], required=True, default='pending', index=True)
    manager_id = fields.Many2one('res.users', ondelete='set null')
    resolved_at = fields.Datetime(index=True)
