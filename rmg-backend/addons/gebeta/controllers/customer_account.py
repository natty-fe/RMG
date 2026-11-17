"""Customer registration, verified sign-in, profile and account-owned order history."""

import hashlib
import hmac
import json
import os
import secrets
import time
from urllib.error import URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from odoo import _, fields, http
from odoo.exceptions import AccessError, UserError
from odoo.http import request

from ..models.customer_account import token_hash
from ..models.access import client_ip
from .main import public_input
from .service import _hit


def _customer_google_redirect(result, back=''):
    params = {'google': result}
    if back:
        params['back'] = back
    return request.redirect(f"/account?{urlencode(params)}")


def _account(token):
    if not token:
        raise AccessError(_('Sign in to view your profile.'))
    session = request.env['gebeta.customer.session'].sudo().search([
        ('token_hash', '=', token_hash(token)), ('revoked', '=', False), ('expires_at', '>', fields.Datetime.now()),
    ], limit=1)
    if not session:
        raise AccessError(_('Your customer session has expired. Please sign in again.'))
    return session.account_id.sudo(), session


class GebetaCustomerAccountController(http.Controller):
    @http.route('/gebeta/customer/google/start', type='http', auth='public', methods=['GET'], csrf=False)
    def google_start(self, **_kwargs):
        client_id = os.environ.get('GEBETA_GOOGLE_CLIENT_ID', '').strip()
        redirect_uri = os.environ.get('GEBETA_GOOGLE_REDIRECT_URI', '').strip()
        back = str(_kwargs.get('back') or '')
        parsed_back = urlsplit(back)
        if parsed_back.scheme or parsed_back.netloc or not parsed_back.path.startswith('/order/') or back.startswith('//'):
            back = ''
        request.session['gebeta_google_back'] = back
        if not client_id or not os.environ.get('GEBETA_GOOGLE_CLIENT_SECRET', '').strip() or not redirect_uri:
            return _customer_google_redirect('unconfigured', back)
        _hit(f'customer-google-start:{client_ip()}', 12, 600)
        state = secrets.token_urlsafe(32)
        request.session['gebeta_google_state'] = state
        query = urlencode({
            'client_id': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': 'openid email profile',
            'state': state,
            'prompt': 'select_account',
        })
        return request.redirect(f'https://accounts.google.com/o/oauth2/v2/auth?{query}')

    @http.route('/gebeta/customer/google/callback', type='http', auth='public', methods=['GET'], csrf=False)
    def google_callback(self, **_kwargs):
        query = request.httprequest.args
        expected = request.session.pop('gebeta_google_state', '')
        back = request.session.pop('gebeta_google_back', '')
        supplied = query.get('state', '')
        if query.get('error') == 'access_denied':
            return _customer_google_redirect('cancelled', back)
        if not expected or not supplied or not hmac.compare_digest(str(expected), str(supplied)):
            return _customer_google_redirect('failed', back)
        code = query.get('code', '')
        client_id = os.environ.get('GEBETA_GOOGLE_CLIENT_ID', '').strip()
        client_secret = os.environ.get('GEBETA_GOOGLE_CLIENT_SECRET', '').strip()
        redirect_uri = os.environ.get('GEBETA_GOOGLE_REDIRECT_URI', '').strip()
        if not code or not client_id or not client_secret or not redirect_uri:
            return _customer_google_redirect('failed', back)
        _hit(f'customer-google-callback:{client_ip()}', 12, 600)
        try:
            body = urlencode({
                'code': code,
                'client_id': client_id,
                'client_secret': client_secret,
                'redirect_uri': redirect_uri,
                'grant_type': 'authorization_code',
            }).encode()
            token_request = Request('https://oauth2.googleapis.com/token', data=body, headers={'Content-Type': 'application/x-www-form-urlencoded'})
            with urlopen(token_request, timeout=10) as response:
                token_data = json.loads(response.read())
            access_token = token_data.get('access_token')
            if not access_token:
                return _customer_google_redirect('failed', back)
            user_request = Request('https://openidconnect.googleapis.com/v1/userinfo', headers={'Authorization': f'Bearer {access_token}'})
            with urlopen(user_request, timeout=10) as response:
                identity = json.loads(response.read())
            verified = identity.get('email_verified') is True or str(identity.get('email_verified', '')).lower() == 'true'
            if not verified or not identity.get('sub') or not identity.get('email'):
                return _customer_google_redirect('failed', back)
            login = request.env['gebeta.customer.account'].gebeta_google_account(
                identity['sub'], identity['email'], identity.get('name', ''),
            )
            request.session['gebeta_google_pending'] = {
                'token': login['token'],
                'profile': login['profile'],
                'expires': int(time.time()) + 120,
            }
            return _customer_google_redirect('success', back)
        except (URLError, TimeoutError, ValueError, KeyError, TypeError):
            return _customer_google_redirect('failed', back)

    @http.route('/gebeta/customer/google/finish', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def google_finish(self):
        pending = request.session.pop('gebeta_google_pending', None)
        if not pending or pending.get('expires', 0) < int(time.time()):
            raise AccessError(_('Google sign-in expired. Please try again.'))
        return {'token': pending['token'], 'profile': pending['profile']}

    @http.route('/gebeta/customer/register', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def register(self, name='', email='', phone='', password=''):
        ip = client_ip()
        _hit(f'customer-register:{ip}', 5, 3600)
        request.env['gebeta.customer.account'].gebeta_issue_email_code(email, name, phone, password)
        return {'sent': True}

    @http.route('/gebeta/customer/verify-email', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def verify_email(self, email='', code='', password=''):
        _hit(f'customer-verify:{client_ip()}', 10, 600)
        request.env['gebeta.customer.account'].gebeta_verify_email(email, code, password)
        return True

    @http.route('/gebeta/customer/login', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def login(self, email='', password=''):
        _hit(f'customer-login:{client_ip()}', 10, 600)
        return request.env['gebeta.customer.account'].gebeta_email_login(email, password)

    @http.route('/gebeta/customer/telegram', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def telegram(self, identity=None):
        identity = identity or {}
        bot_token = os.environ.get('GEBETA_TELEGRAM_BOT_TOKEN', '')
        if not bot_token or not identity.get('hash'):
            raise UserError(_('Telegram sign-in is not configured yet.'))
        supplied = str(identity.pop('hash'))
        fields_to_check = {str(k): str(v) for k, v in identity.items()}
        try:
            auth_date = int(fields_to_check.get('auth_date', '0'))
        except ValueError:
            auth_date = 0
        if auth_date < int(time.time()) - 86400 or auth_date > int(time.time()) + 60:
            raise AccessError(_('Telegram sign-in expired. Please try again.'))
        check = '\n'.join(f'{key}={fields_to_check[key]}' for key in sorted(fields_to_check))
        secret = hashlib.sha256(bot_token.encode()).digest()
        expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, supplied):
            raise AccessError(_('Telegram sign-in could not be verified.'))
        _hit(f'customer-telegram:{client_ip()}', 10, 600)
        return request.env['gebeta.customer.account'].gebeta_telegram_account(fields_to_check)

    @http.route('/gebeta/customer/me', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def me(self, token=''):
        account, _session = _account(token)
        return account.gebeta_profile()

    @http.route('/gebeta/customer/profile/save', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def save_profile(self, token='', name='', phone=''):
        account, _session = _account(token)
        name = str(name or '').strip()[:80]
        phone = request.env['gebeta.customer'].gebeta_clean(phone)
        if not name or (phone and len(phone) < 7):
            raise UserError(_('Enter a name and a valid phone number.'))
        account.write({'name': name, 'phone': phone or False})
        return account.gebeta_profile()

    @http.route('/gebeta/customer/photo/save', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def save_photo(self, token='', photo=None):
        account, _session = _account(token)
        return account.gebeta_save_photo(photo)

    @http.route('/gebeta/customer/orders', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def orders(self, token=''):
        account, _session = _account(token)
        tickets = request.env['gebeta.ticket'].sudo().search([('account_id', '=', account.id)], order='id desc', limit=50)
        return [ticket.gebeta_ticket(guest=True) for ticket in tickets]

    @http.route('/gebeta/customer/logout', type='json', auth='public', methods=['POST'], csrf=False)
    @public_input
    def logout(self, token=''):
        _account(token)
        request.env['gebeta.customer.session'].sudo().search([('token_hash', '=', token_hash(token))]).write({'revoked': True})
        return True
