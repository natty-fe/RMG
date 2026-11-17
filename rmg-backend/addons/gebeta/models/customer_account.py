"""Customer accounts and revocable browser sessions."""

import hashlib
import base64
import re
import secrets
from datetime import timedelta

from odoo import _, api, fields, models
from odoo.exceptions import UserError

EMAIL = re.compile(r'^[^@\r\n\s]+@[^@\r\n\s]+\.[^@\r\n\s]+$')


def clean_email(value):
    email = str(value or '').strip().lower()
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise UserError(_('Enter a valid email address.'))
    return email


def token_hash(value):
    return hashlib.sha256(str(value or '').encode()).hexdigest()


class GebetaCustomerAccount(models.Model):
    _name = 'gebeta.customer.account'
    _description = 'Gebeta customer account'
    _order = 'id desc'

    name = fields.Char(required=True)
    email = fields.Char(index=True)
    email_verified = fields.Boolean(default=False)
    email_code_hash = fields.Char(copy=False)
    email_code_expires = fields.Datetime(copy=False)
    password_hash = fields.Char(copy=False)
    telegram_user_id = fields.Char(index=True, copy=False)
    telegram_username = fields.Char(copy=False)
    google_sub = fields.Char(index=True, copy=False)
    phone = fields.Char()
    photo = fields.Text(copy=False)
    session_ids = fields.One2many('gebeta.customer.session', 'account_id')
    ticket_ids = fields.One2many('gebeta.ticket', 'account_id', string='Orders')

    _sql_constraints = [
        ('email_unique', 'unique(email)', 'An account already uses this email.'),
        ('telegram_user_unique', 'unique(telegram_user_id)', 'This Telegram account is already registered.'),
        ('google_sub_unique', 'unique(google_sub)', 'This Google account is already registered.'),
    ]

    @api.model
    def gebeta_issue_email_code(self, email, name, phone, password):
        email = clean_email(email)
        if len(str(password or '')) < 6:
            raise UserError(_('Use a password with at least 6 characters.'))
        if not str(name or '').strip():
            raise UserError(_('Enter your name.'))
        account = self.sudo().search([('email', '=', email)], limit=1)
        if account and (account.email_verified or account.google_sub or account.telegram_user_id):
            # Avoid disclosing whether the address has an account; a signed-in account is never overwritten
            return True
        context = self.env['res.users']._crypt_context()
        values = {
            'name': str(name).strip()[:80], 'email': email,
            'phone': self.env['gebeta.customer'].gebeta_clean(phone) or False,
            'password_hash': context.hash(str(password)), 'email_verified': False,
        }
        if account:
            account.write(values)
        else:
            account = self.sudo().create(values)
        code = f'{secrets.randbelow(1000000):06d}'
        account.write({
            'email_code_hash': self.env['res.users']._crypt_context().hash(code),
            'email_code_expires': fields.Datetime.now() + timedelta(minutes=10),
        })
        intro = _('Your RMG verification code is:')
        expiry = _('It expires in 10 minutes.')
        mail = self.env['mail.mail'].sudo().create({
            # Defense in depth at the mail boundary in case a future caller skips validation.
            'email_to': re.sub(r'[\r\n]', '', email),
            'subject': _('Your RMG verification code'),
            'body_html': f'<p>{intro}</p><p style="font-size:24px;font-weight:bold">{code}</p><p>{expiry}</p>',
            'auto_delete': True,
        })
        mail.send()
        return True

    def gebeta_verify_email(self, email, code, password=None):
        email = clean_email(email)
        account = self.sudo().search([('email', '=', email)], limit=1)
        if not account or account.email_verified or not account.email_code_expires or account.email_code_expires < fields.Datetime.now():
            raise UserError(_('That verification code is invalid or expired.'))
        if not account.email_code_hash or not self.env['res.users']._crypt_context().verify(str(code or ''), account.email_code_hash):
            raise UserError(_('That verification code is invalid or expired.'))
        # The code proves the address; the password proves this is who registered it last, so someone
        # who registered the same address after its owner can't have the owner confirm their password.
        context = self.env['res.users']._crypt_context()
        if account.password_hash and not context.verify(str(password or ''), account.password_hash):
            raise UserError(_('That verification code is invalid or expired.'))
        account.write({'email_verified': True, 'email_code_hash': False, 'email_code_expires': False})
        return True

    def gebeta_email_login(self, email, password):
        email = clean_email(email)
        account = self.sudo().search([('email', '=', email), ('email_verified', '=', True)], limit=1)
        valid = bool(account and account.password_hash and self.env['res.users']._crypt_context().verify(str(password or ''), account.password_hash))
        if not valid:
            raise UserError(_('Email or password is incorrect.'))
        return account.gebeta_new_session()

    def gebeta_telegram_account(self, identity):
        telegram_id = str(identity.get('id') or '')[:40]
        if not telegram_id.isdigit():
            raise UserError(_('Telegram sign-in could not be verified.'))
        account = self.sudo().search([('telegram_user_id', '=', telegram_id)], limit=1)
        if not account:
            label = ' '.join(str(identity.get(k) or '').strip() for k in ('first_name', 'last_name')).strip()[:80]
            account = self.sudo().create({'name': label or 'Telegram user', 'telegram_user_id': telegram_id, 'telegram_username': str(identity.get('username') or '')[:80]})
        elif identity.get('username'):
            account.telegram_username = str(identity['username'])[:80]
        return account.gebeta_new_session()

    @api.model
    def gebeta_google_account(self, subject, email, name):
        subject = str(subject or '')[:255]
        email = clean_email(email)
        name = str(name or '').strip()[:80]
        if not subject or '@' not in email:
            raise UserError(_('Google sign-in could not be verified.'))
        account = self.sudo().search([('google_sub', '=', subject)], limit=1)
        if not account:
            # Google only reaches this method after its user-info endpoint confirms the email.
            # Link the account with that email; otherwise create a passwordless Google account.
            account = self.sudo().search([('email', '=', email)], limit=1)
            if account and not account.email_verified:
                # Anyone can register an address they don't own and pick its password. Google has
                # now proved who owns it, so that password, name, phone, any pending code and sessions go.
                account.write({'password_hash': False, 'email_code_hash': False, 'email_code_expires': False,
                               'name': name or email.split('@', 1)[0], 'phone': False})
                account.session_ids.write({'revoked': True})
            if account:
                account.write({'google_sub': subject, 'email_verified': True})
                if not account.name and name:
                    account.name = name
            else:
                account = self.sudo().create({
                    'name': name or email.split('@', 1)[0],
                    'email': email,
                    'email_verified': True,
                    'google_sub': subject,
                })
        return account.gebeta_new_session()

    def gebeta_new_session(self):
        self.ensure_one()
        token = secrets.token_urlsafe(32)
        self.env['gebeta.customer.session'].sudo().create({
            'account_id': self.id, 'token_hash': token_hash(token),
            'expires_at': fields.Datetime.now() + timedelta(days=30),
        })
        return {'token': token, 'profile': self.gebeta_profile()}

    def gebeta_profile(self):
        self.ensure_one()
        return {'id': self.id, 'name': self.name, 'email': self.email or '', 'emailVerified': self.email_verified,
                'phone': self.phone or '', 'telegramUsername': self.telegram_username or '',
                'photo': self.photo or None}

    def gebeta_save_photo(self, photo):
        self.ensure_one()
        encoded = None
        if photo is not None:
            match = re.fullmatch(r'data:image/webp;base64,([A-Za-z0-9+/=]+)', str(photo))
            if not match or len(photo) > 220000:
                raise UserError(_('Profile photos must be small WebP images.'))
            try:
                raw = base64.b64decode(match.group(1), validate=True)
            except (ValueError, TypeError):
                raise UserError(_('Choose a valid profile photo.')) from None
            if len(raw) > 160000 or not raw.startswith(b'RIFF') or raw[8:12] != b'WEBP':
                raise UserError(_('Choose a valid profile photo.'))
            encoded = match.group(1)
        self.write({'photo': f'data:image/webp;base64,{encoded}' if encoded else False})
        return self.gebeta_profile()


class GebetaCustomerSession(models.Model):
    _name = 'gebeta.customer.session'
    _description = 'Gebeta customer session'
    _order = 'id desc'

    account_id = fields.Many2one('gebeta.customer.account', required=True, index=True, ondelete='cascade')
    token_hash = fields.Char(required=True, index=True, copy=False)
    expires_at = fields.Datetime(required=True, index=True)
    revoked = fields.Boolean(default=False, index=True)

    _sql_constraints = [('token_hash_unique', 'unique(token_hash)', 'This customer session already exists.')]

    @api.model
    def gebeta_account_for_token(self, token):
        session = self.sudo().search([
            ('token_hash', '=', token_hash(token)), ('revoked', '=', False), ('expires_at', '>', fields.Datetime.now()),
        ], limit=1)
        return session.account_id if session else self.env['gebeta.customer.account']
