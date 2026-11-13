"""Reports (stage 5): the manager's figures, worked out from what is really in Odoo.

Everything is for one branch and a period (today, or the last 7 or 30 days, in the restaurant's
time zone). Sales count bills that were paid and closed in the period.

Food cost is an estimate: each dish's recipe (with its optional ingredients) priced at each
ingredient supplier's price per portion. Ingredients without a price count as zero, so the cost
shows as incomplete for those dishes.
"""

from collections import defaultdict
from datetime import datetime, time, timedelta

import pytz

from odoo import api, fields, models

LIVE = ('pending', 'accepted', 'preparing', 'ready')


class PosOrder(models.Model):
    _inherit = 'pos.order'

    gebeta_waiter_id = fields.Many2one('res.users', 'Waiter', index=True, help='The waiter serving the table when the bill was opened')


class GebetaTicket(models.Model):
    _inherit = 'gebeta.ticket'

    accepted_at = fields.Datetime()
    ready_at = fields.Datetime()
    completed_at = fields.Datetime()

    @api.model_create_multi
    def create(self, vals_list):
        tickets = super().create(vals_list)
        actor = self.env.user if not self.env.user._is_public() and self.env.user.gebeta_staff_id else False
        for ticket in tickets:
            request_user = ticket.taken_by or actor
            if request_user:
                active = self.env['gebeta.work.session'].sudo().search([('staff_id', '=', request_user.id), ('config_id', '=', ticket.config_id.id), ('ended_at', '=', False)], limit=1)
                self.env['gebeta.work.event'].sudo().create({
                    'config_id': ticket.config_id.id, 'ticket_id': ticket.id,
                    'staff_id': request_user.id, 'work_session_id': active.id if active else False,
                    'action': 'order_received',
                })
        return tickets

    def write(self, vals):
        # When each step happened, for the kitchen-speed figures
        stamp = {'accepted': 'accepted_at', 'ready': 'ready_at', 'completed': 'completed_at'}.get(vals.get('status'))
        if stamp and stamp not in vals:
            vals = {**vals, stamp: fields.Datetime.now()}
        result = super().write(vals)
        if 'status' in vals:
            actor = self.env.user if not self.env.user._is_public() and self.env.user.gebeta_staff_id else False
            for ticket in self:
                if actor:
                    active = self.env['gebeta.work.session'].sudo().search([('staff_id', '=', actor.id), ('config_id', '=', ticket.config_id.id), ('ended_at', '=', False)], limit=1)
                    self.env['gebeta.work.event'].sudo().create({
                        'config_id': ticket.config_id.id, 'ticket_id': ticket.id, 'staff_id': actor.id,
                        'work_session_id': active.id if active else False,
                        'action': f'ticket_{vals["status"]}',
                    })
        return result


class PosConfig(models.Model):
    _inherit = 'pos.config'

    def _gebeta_tz(self):
        return pytz.timezone(self.env.user.tz or self.company_id.partner_id.tz or 'Africa/Addis_Ababa')

    def gebeta_report(self, days=1):
        """Figures for today (1), yesterday (0), or the selected trailing day count."""
        self.ensure_one()
        requested_days = int(days if days is not None else 1)
        yesterday = requested_days == 0
        days = 1 if yesterday else max(1, min(requested_days, 92))
        tz = self._gebeta_tz()
        today = datetime.now(tz).date()
        period_start = today - timedelta(days=1 if yesterday else days - 1)
        start_local = tz.localize(datetime.combine(period_start, time.min))
        end_local = tz.localize(datetime.combine(today, time.min)) if yesterday else None
        start = start_local.astimezone(pytz.utc).replace(tzinfo=None)
        end = end_local.astimezone(pytz.utc).replace(tzinfo=None) if end_local else None
        local = lambda dt: pytz.utc.localize(dt).astimezone(tz)  # noqa: E731

        Order = self.env['pos.order'].sudo()
        paid_domain = [('config_id', '=', self.id), ('gebeta_ref', '!=', False), ('state', 'in', ('paid', 'done', 'invoiced')), ('date_order', '>=', start)]
        if end:
            paid_domain.append(('date_order', '<', end))
        paid = Order.search(paid_domain)
        open_now = Order.search_count([('config_id', '=', self.id), ('gebeta_ref', '!=', False), ('state', '=', 'draft'), ('lines', '!=', False)])
        sales = sum(paid.mapped('amount_total'))

        # Sales over time: by hour for today, by day otherwise
        buckets = defaultdict(lambda: {'sales': 0.0, 'bills': 0})
        for o in paid:
            when = local(o.date_order)
            key = when.strftime('%H') if days == 1 else when.date().isoformat()
            buckets[key]['sales'] += o.amount_total
            buckets[key]['bills'] += 1
        if days == 1:
            series = [{'key': f'{h:02d}', 'label': f'{h:02d}:00', **buckets[f'{h:02d}']} for h in range(24)]
        else:
            series = [{'key': (d := (today - timedelta(days=days - 1 - n)).isoformat()), 'label': d, **buckets[d]} for n in range(days)]

        # Best sellers, with an estimated food cost per portion from the recipe
        Product = self.env['product.product'].sudo()
        cost_of = {p.gebeta_ingredient_key: (p.seller_ids[:1].price if p.seller_ids else None) for p in Product.search([('gebeta_branch_id', '=', self.id), ('gebeta_ingredient_key', '!=', False)])}
        sold = defaultdict(lambda: {'qty': 0.0, 'revenue': 0.0})
        for line in paid.mapped('lines'):
            key = line.product_id.gebeta_key
            if key and key not in ('service-charge', 'discount'):
                sold[key]['qty'] += line.qty
                sold[key]['revenue'] += line.price_subtotal_incl
        dishes = {p.gebeta_key: p for p in Product.with_context(active_test=False).search([('gebeta_branch_id', '=', self.id), ('gebeta_key', 'in', list(sold))])}
        ordered = sorted(((key, values) for key, values in sold.items() if values['qty'] > 0), key=lambda item: (item[1]['qty'], item[0]))

        def ordered_item(item):
            key, values = item
            product = dishes.get(key)
            return {
                'id': key,
                'name': (product.gebeta_menu or {}).get('name') if product else {'en': key, 'am': key},
                'qty': values['qty'],
            }

        best = []
        for key, s in sorted(sold.items(), key=lambda kv: -kv[1]['revenue'])[:10]:
            product = dishes.get(key)
            recipe = (product.gebeta_menu or {}).get('recipe') or [] if product else []
            costs = [cost_of.get(r['ing']) for r in recipe]
            unit_cost = sum(c or 0 for c in costs)
            best.append({
                'id': key,
                'name': (product.gebeta_menu or {}).get('name') if product else {'en': key, 'am': key},
                'qty': s['qty'],
                'revenue': round(s['revenue'], 2),
                'foodCost': round(unit_cost * s['qty'], 2),
                'costComplete': bool(costs) and all(c is not None for c in costs),
            })

        # How guests paid (confirmed payments on the period's paid bills)
        Payment = self.env['gebeta.payment'].sudo()
        confirmed = Payment.search([('order_id', 'in', paid.ids), ('status', '=', 'confirmed')])
        methods = {m: round(sum(confirmed.filtered(lambda p: p.method == m).mapped('amount')) / 100, 2) for m in ('cash', 'digital')}

        # Waiters
        per_waiter = defaultdict(lambda: {'bills': 0, 'sales': 0.0})
        for o in paid.filtered('gebeta_waiter_id'):
            w = per_waiter[o.gebeta_waiter_id.gebeta_staff_id or str(o.gebeta_waiter_id.id)]
            w['bills'] += 1
            w['sales'] += o.amount_total
        names = {u.gebeta_staff_id: u.name for u in paid.mapped('gebeta_waiter_id')}
        waiters = sorted(({'id': k, 'name': names.get(k, k), 'bills': v['bills'], 'sales': round(v['sales'], 2)} for k, v in per_waiter.items()), key=lambda w: -w['sales'])

        # Kitchen: minutes from the order to ready, and orders that never made it
        Ticket = self.env['gebeta.ticket'].sudo()
        ticket_domain = [('config_id', '=', self.id), ('create_date', '>=', start)]
        if end:
            ticket_domain.append(('create_date', '<', end))
        tickets = Ticket.search(ticket_domain)
        timed = tickets.filtered(lambda x: x.ready_at)
        minutes = [(x.ready_at - x.create_date).total_seconds() / 60 for x in timed]
        kitchen = {
            'tickets': len(tickets),
            'timed': len(timed),
            'avgReadyMinutes': round(sum(minutes) / len(minutes), 1) if minutes else None,
            'slowest': round(max(minutes), 1) if minutes else None,
            'rejected': len(tickets.filtered(lambda x: x.status == 'rejected')),
            'cancelled': len(tickets.filtered(lambda x: x.status == 'cancelled')),
        }

        # Corrections: payments undone (with why) and receipts cancelled
        reversed_domain = [('order_id.config_id', '=', self.id), ('status', '=', 'reversed'), ('reversed_at', '>=', start)]
        notes_domain = [('config_id', '=', self.id), ('kind', '=', 'credit_note'), ('issued_at', '>=', start)]
        given_domain = [('config_id', '=', self.id), ('create_date', '>=', start)]
        session_domain = [('config_id', '=', self.id), ('state', '=', 'closed'), ('stop_at', '>=', start)]
        if end:
            reversed_domain.append(('reversed_at', '<', end))
            notes_domain.append(('issued_at', '<', end))
            given_domain.append(('create_date', '<', end))
            session_domain.append(('stop_at', '<', end))
        reversed_ = Payment.search(reversed_domain, order='reversed_at desc', limit=20)
        corrections = [{
            'kind': 'reversed', 'bill': p.order_id.gebeta_ref, 'amount': p.amount / 100, 'reason': p.reason or '',
            'by': p.reversed_by.name or '', 'at': int(p.reversed_at.timestamp() * 1000),
        } for p in reversed_]
        notes = self.env['gebeta.fiscal.document'].sudo().search(notes_domain, limit=20)
        corrections += [{
            'kind': 'credit_note', 'bill': n.data.get('bill'), 'amount': n.data.get('totals', {}).get('total', 0), 'reason': n.original_id.cancel_reason or '',
            'by': n.create_uid.name or '', 'at': int(n.issued_at.timestamp() * 1000),
        } for n in notes]
        given = self.env['gebeta.adjustment'].sudo().search(given_domain, limit=20)
        corrections += [{
            'kind': a.kind, 'bill': a.order_id.gebeta_ref, 'amount': a.amount, 'reason': a.reason,
            'by': a.create_uid.name or '', 'at': int(a.create_date.timestamp() * 1000),
        } for a in given]
        corrections.sort(key=lambda c: -c['at'])

        # Shifts closed in the period
        sessions = self.env['pos.session'].sudo().search(session_domain, order='stop_at desc', limit=31)
        shifts = [{
            'id': s.name, 'closedAt': int(s.stop_at.timestamp() * 1000), 'by': s.user_id.name,
            'expected': round(s.cash_register_balance_end, 2), 'counted': round(s.cash_register_balance_end_real, 2), 'difference': round(s.cash_register_difference, 2),
        } for s in sessions]

        # Stock that is low now (what's on order counts)
        purchasing = self.gebeta_purchasing()
        low = [l for g in purchasing['suggestions'] for l in g['lines']]

        branches = self.search([('gebeta_key', '!=', False)])

        def branch_sales(branch):
            domain = [('config_id', '=', branch.id), ('gebeta_ref', '!=', False), ('state', 'in', ('paid', 'done', 'invoiced')), ('date_order', '>=', start)]
            if end:
                domain.append(('date_order', '<', end))
            return round(sum(Order.search(domain).mapped('amount_total')), 2)

        return {
            'days': days,
            'from': start_local.date().isoformat(),
            'kpis': {
                'sales': round(sales, 2),
                'bills': len(paid),
                'average': round(sales / len(paid), 2) if paid else 0,
                'tax': round(sum(paid.mapped('amount_tax')), 2),
                'open': open_now,
                'rejected': kitchen['rejected'] + kitchen['cancelled'],
            },
            'series': series,
            'best': best,
            'mostOrdered': ordered_item(ordered[-1]) if ordered else None,
            'leastOrdered': ordered_item(ordered[0]) if ordered else None,
            'methods': methods,
            'waiters': waiters,
            'kitchen': kitchen,
            'corrections': corrections[:20],
            'shifts': shifts,
            'low': low,
            'branches': [{
                'id': b.gebeta_key, 'name': b.name,
                'sales': branch_sales(b),
            } for b in branches] if len(branches) > 1 else [],
        }
