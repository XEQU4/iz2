"""Registration signs in at once; email confirmation and password reset go through mailed links."""
import re
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .registration import (REGISTRATION_CONFLICT, RESEND_MESSAGE, RESET_MESSAGE, UNCONFIRMED_GROUP,
                           ConfirmationTokens, ResetTokens)

PASSWORD = 'Synthetic-pass-8231'
NEW_PASSWORD = 'Another-synthetic-9174'


def link(message, path):
    match = re.search(rf'/app/{path}\?uid=([^&\s]+)&token=([^\s"<]+)', message.body)
    return {'uid': match.group(1), 'token': match.group(2)}


class AccountMailTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.User = get_user_model()
        self.existing = self.User.objects.create_user('existing', 'taken@example.invalid', PASSWORD)

    def client_with_csrf(self, **headers):
        client = APIClient(enforce_csrf_checks=True, **headers)
        token = client.get('/api/v1/session/').json()['csrf_token']
        client.credentials(HTTP_X_CSRFTOKEN=token)
        return client

    def refresh_csrf(self, client):
        client.credentials(HTTP_X_CSRFTOKEN=client.get('/api/v1/session/').json()['csrf_token'])

    def register(self, username, email, client=None, **extra):
        client = client or self.client_with_csrf()
        return client.post('/api/v1/session/register/', {'username': username, 'email': email,
            'password': PASSWORD, **extra}, format='json')


class RegistrationTests(AccountMailTestCase):
    def test_registration_signs_in_and_mails_a_confirmation_link(self):
        client = self.client_with_csrf()
        response = self.register('newcomer', 'New@Example.invalid', client)
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()['user']['username'], 'newcomer')
        self.assertFalse(response.json()['user']['email_confirmed'])
        user = self.User.objects.get(username='newcomer')
        self.assertTrue(user.is_active)
        self.assertEqual(user.email, 'new@example.invalid')
        # The unconfirmed account already reads data.
        self.assertEqual(client.get('/api/v1/companies/').status_code, 200)
        self.assertEqual(client.get('/api/v1/account/profile/').json()['email_confirmed'], False)
        message = mail.outbox[0]
        self.assertEqual(message.to, ['new@example.invalid'])
        self.assertIn('/app/confirm?uid=', message.body)
        html = message.alternatives[0][0]
        self.assertIn('/app/confirm?uid=', html)
        self.assertEqual(message.alternatives[0][1], 'text/html')

    def test_password_confirmation_field_is_not_accepted(self):
        response = self.register('newcomer', 'new@example.invalid', password_confirm=PASSWORD)
        self.assertEqual(response.status_code, 400)

    def test_mail_follows_the_chosen_interface_language(self):
        self.register('russian', 'ru@example.invalid', language='ru')
        self.assertEqual(mail.outbox[0].subject, 'Подтвердите почту в IZ2')
        self.assertNotIn('Hello', mail.outbox[0].body)
        self.register('english', 'en@example.invalid', language='en')
        self.assertEqual(mail.outbox[1].subject, 'Confirm your IZ2 email')
        self.assertNotIn('Здравствуйте', mail.outbox[1].body)

    def test_kazakh_interface_gets_kazakh_mail_only(self):
        self.register('kazakh', 'kk@example.invalid', language='kk')
        message = mail.outbox[0]
        self.assertEqual(message.subject, 'IZ2 поштаңызды растаңыз')
        self.assertIn('Сәлеметсіз бе, kazakh!', message.body)
        self.assertIn('Поштаны растау', message.alternatives[0][0])
        self.assertNotIn('Hello', message.body)
        self.assertNotIn('Здравствуйте', message.body)
        # A taken address is told in the chosen language too, still without an account.
        self.register('other', 'taken@example.invalid', language='kk')
        self.assertEqual(mail.outbox[1].to, ['taken@example.invalid'])
        self.assertEqual(mail.outbox[1].subject, 'Біреу сіздің поштаңызбен тіркелуге әрекет жасады')

    def test_an_unknown_language_is_refused(self):
        response = self.register('newcomer', 'new@example.invalid', language='de')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(mail.outbox, [])

    def test_without_a_chosen_language_the_mail_is_in_english_and_russian(self):
        # The browser's preference is not a choice: both languages, one message.
        client = self.client_with_csrf(HTTP_ACCEPT_LANGUAGE='ru-RU,ru;q=0.9')
        self.register('newcomer', 'new@example.invalid', client)
        message = mail.outbox[0]
        self.assertEqual(message.subject, 'Confirm your IZ2 email / Подтвердите почту в IZ2')
        self.assertLess(message.body.index('Hello newcomer'), message.body.index('Здравствуйте, newcomer'))
        html = message.alternatives[0][0]
        self.assertIn('Confirm email', html)
        self.assertIn('Подтвердить почту', html)
        self.assertEqual(html.count('href="http://testserver/app/confirm?uid='), 2)

    def test_the_button_is_a_light_blue_with_dark_text(self):
        self.register('newcomer', 'new@example.invalid', language='en')
        html = mail.outbox[0].alternatives[0][0]
        self.assertIn('bgcolor="#8aabd6"', html)
        self.assertIn('color:#0b0d10', html)
        self.assertNotIn('background:#101113', html)

    @override_settings(SITE_URL='https://iz2.example', ALLOWED_HOSTS=['testserver', '192.168.0.3'])
    def test_links_start_with_site_url_whatever_host_was_used(self):
        client = self.client_with_csrf(HTTP_HOST='192.168.0.3:8000')
        self.register('newcomer', 'new@example.invalid', client)
        self.assertIn('https://iz2.example/app/confirm?uid=', mail.outbox[0].body)
        self.assertNotIn('192.168.0.3', mail.outbox[0].body)
        self.request_reset_from('new@example.invalid', HTTP_HOST='192.168.0.3:8000')
        self.assertIn('https://iz2.example/app/reset-password?uid=', mail.outbox[1].body)

    def request_reset_from(self, email, **headers):
        return self.client_with_csrf(**headers).post('/api/v1/session/password-reset/', {'email': email},
                                                     format='json')

    def test_taken_username_and_taken_email_get_one_combined_answer(self):
        by_email = self.register('newcomer1', 'TAKEN@example.invalid')
        by_name = self.register('EXISTING', 'free@example.invalid')
        self.assertEqual((by_email.status_code, by_name.status_code), (400, 400))
        self.assertEqual(by_email.json(), by_name.json())
        self.assertEqual(by_email.json()['error']['message'], REGISTRATION_CONFLICT)
        self.assertEqual(self.User.objects.count(), 1)
        # Only the owner of the taken address hears about it.
        self.assertEqual([message.to for message in mail.outbox], [['taken@example.invalid']])
        self.assertIn('No account was created', mail.outbox[0].body)

    def test_confirmation_link_works_once_and_needs_no_sign_in(self):
        self.register('newcomer', 'new@example.invalid')
        confirm = link(mail.outbox[0], 'confirm')
        response = self.client_with_csrf().post('/api/v1/session/confirm/', confirm, format='json')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['user']['role'], 'anonymous')
        user = self.User.objects.get(username='newcomer')
        self.assertFalse(user.groups.filter(name=UNCONFIRMED_GROUP).exists())
        # The same genuine link again: the address is already confirmed.
        again = self.client_with_csrf().post('/api/v1/session/confirm/', confirm, format='json')
        self.assertEqual((again.status_code, again.json()['error']['code']), (409, 'already_confirmed'))
        self.assertTrue(self.User.objects.get(username='newcomer').is_active)

    def test_expired_genuine_link_says_so_and_a_new_one_can_be_sent_without_sign_in(self):
        self.register('newcomer', 'new@example.invalid')
        confirm = link(mail.outbox[0], 'confirm')
        later = ConfirmationTokens._now(ConfirmationTokens()) + timedelta(days=4)
        with patch.object(ConfirmationTokens, '_now', return_value=later):
            response = self.client_with_csrf().post('/api/v1/session/confirm/', confirm, format='json')
            self.assertEqual((response.status_code, response.json()['error']['code']), (400, 'confirmation_expired'))
            resend = self.client_with_csrf().post('/api/v1/session/confirm/resend/', confirm, format='json')
        self.assertEqual((resend.status_code, resend.json()['detail']), (202, RESEND_MESSAGE))
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(mail.outbox[1].to, ['new@example.invalid'])
        fresh = self.client_with_csrf().post('/api/v1/session/confirm/', link(mail.outbox[1], 'confirm'), format='json')
        self.assertEqual(fresh.status_code, 200, fresh.content)

    def test_resend_from_a_link_answers_alike_and_sends_only_for_a_genuine_unconfirmed_link(self):
        self.register('newcomer', 'new@example.invalid')
        genuine = link(mail.outbox[0], 'confirm')
        forged = {'uid': genuine['uid'], 'token': genuine['token'][:-2] + 'aa'}
        for body in (forged, {'uid': 'MQ', 'token': 'x-y'}, {'uid': '!!', 'token': 'x'}):
            with self.subTest(body=body):
                response = self.client_with_csrf().post('/api/v1/session/confirm/resend/', body, format='json')
                self.assertEqual((response.status_code, response.json()['detail']), (202, RESEND_MESSAGE))
        self.assertEqual(len(mail.outbox), 1)
        # Once confirmed, the old link sends nothing more.
        self.client_with_csrf().post('/api/v1/session/confirm/', genuine, format='json')
        # (Another address: three resend requests an hour per address were used above.)
        response = self.client_with_csrf(REMOTE_ADDR='198.51.100.7').post(
            '/api/v1/session/confirm/resend/', genuine, format='json')
        self.assertEqual(response.status_code, 202)
        self.assertEqual(len(mail.outbox), 1)

    def test_a_forged_token_for_a_real_account_learns_nothing(self):
        self.register('newcomer', 'new@example.invalid')
        genuine = link(mail.outbox[0], 'confirm')
        self.client_with_csrf().post('/api/v1/session/confirm/', genuine, format='json')
        forged = {'uid': genuine['uid'], 'token': genuine['token'][:-2] + 'aa'}
        response = self.client_with_csrf().post('/api/v1/session/confirm/', forged, format='json')
        self.assertEqual((response.status_code, response.json()['error']['code']), (400, 'confirmation_invalid'))

    def test_forged_confirmation_link_is_one_generic_error(self):
        for body in ({'uid': 'MQ', 'token': 'forged-token'}, {'uid': '!!', 'token': 'x'}):
            with self.subTest(body=body):
                response = self.client_with_csrf().post('/api/v1/session/confirm/', body, format='json')
                self.assertEqual((response.status_code, response.json()['error']['code']), (400, 'confirmation_invalid'))

    def test_signed_in_account_can_ask_for_the_link_again(self):
        client = self.client_with_csrf()
        self.register('newcomer', 'new@example.invalid', client)
        self.refresh_csrf(client)
        response = client.post('/api/v1/account/email/confirm/', {}, format='json')
        self.assertEqual(response.status_code, 202)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(link(mail.outbox[1], 'confirm')['uid'], link(mail.outbox[0], 'confirm')['uid'])

    def test_registration_attempts_are_limited(self):
        # Refused attempts count too: five an hour per address, whatever they ask for.
        codes = []
        for index in range(6):
            codes.append(self.register(f'person{index}', 'taken@example.invalid',
                                       self.client_with_csrf()).status_code)
        self.assertEqual(codes, [400] * 5 + [429])

    def test_failed_sign_ins_are_limited_and_logged_without_the_name(self):
        client = self.client_with_csrf()
        with self.assertLogs('iz2.security', level='WARNING') as logs:
            codes = [client.post('/api/v1/session/login/', {'username': 'existing', 'password': 'wrong-pass-1'},
                                 format='json').status_code for _ in range(6)]
        self.assertEqual(codes, [403] * 5 + [429])
        self.assertTrue(all('existing' not in line and 'wrong-pass' not in line for line in logs.output))
        self.assertIn('login_failed', logs.output[0])


class RegistrationLimitTests(AccountMailTestCase):
    """Accounts created per address and per network are capped; a script cannot register in bulk."""

    def register_from(self, address, number):
        client = self.client_with_csrf(REMOTE_ADDR=address)
        return self.register(f'bulk{number}', f'bulk{number}@example.invalid', client)

    def test_one_address_creates_two_accounts_a_day(self):
        self.assertEqual(self.register_from('203.0.113.5', 1).status_code, 201)
        self.assertEqual(self.register_from('203.0.113.5', 2).status_code, 201)
        refused = self.register_from('203.0.113.5', 3)
        self.assertEqual(refused.status_code, 429, refused.content)
        self.assertEqual(refused.json()['error']['code'], 'throttled')
        self.assertTrue(int(refused['Retry-After']) > 0)
        self.assertFalse(self.User.objects.filter(username='bulk3').exists())
        # Another network is not affected.
        self.assertEqual(self.register_from('198.51.100.7', 4).status_code, 201)

    def test_a_reached_limit_answers_alike_for_free_and_taken_names(self):
        for number in (1, 2):
            self.register_from('203.0.113.5', number)
        free = self.register_from('203.0.113.5', 3)
        taken = self.register(self.existing.username, self.existing.email,
                              self.client_with_csrf(REMOTE_ADDR='203.0.113.5'))
        self.assertEqual((free.status_code, taken.status_code), (429, 429))
        self.assertEqual(free.json()['error']['code'], taken.json()['error']['code'])
        self.assertEqual(len([m for m in mail.outbox if 'taken@' in m.to[0]]), 0)

    def test_refused_attempts_do_not_use_the_account_quota(self):
        client = self.client_with_csrf(REMOTE_ADDR='203.0.113.5')
        self.assertEqual(self.register(self.existing.username, 'other@example.invalid', client).status_code, 400)
        self.assertEqual(self.register_from('203.0.113.5', 1).status_code, 201)
        self.assertEqual(self.register_from('203.0.113.5', 2).status_code, 201)

    def test_rotating_addresses_within_one_network_hits_the_network_limit(self):
        created = [self.register_from(f'203.0.113.{10 + number}', number).status_code for number in range(10)]
        self.assertEqual(created, [201] * 10)
        self.assertEqual(self.register_from('203.0.113.99', 10).status_code, 429)
        # IPv6 counts the /64 as one network.
        for number in range(10):
            self.register_from(f'2001:db8:1:2::{number + 1:x}', 20 + number)
        self.assertEqual(self.register_from('2001:db8:1:2:ffff::1', 30).status_code, 429)
        self.assertEqual(self.register_from('2001:db8:1:3::1', 31).status_code, 201)
        self.assertEqual(self.User.objects.filter(username__startswith='bulk').count(), 21)


class RegistrationClientAddressTests(AccountMailTestCase):
    """Which address the account cap counts: the peer, or the client a trusted proxy names."""

    def register_via(self, number, peer, **headers):
        client = self.client_with_csrf(REMOTE_ADDR=peer, **headers)
        return self.register(f'client{number}', f'client{number}@example.invalid', client).status_code

    @override_settings(AUTH_TRUSTED_PROXY_CIDRS=[])
    def test_local_mode_ignores_forged_forwarding_headers(self):
        codes = [self.register_via(number, '192.168.0.7', HTTP_X_FORWARDED_FOR=f'203.0.{number}.1',
                                   HTTP_X_REAL_IP=f'198.51.{number}.1', HTTP_X_IZ2_CLIENT_IP=f'192.0.{number}.1')
                 for number in range(3)]
        self.assertEqual(codes, [201, 201, 429])

    @override_settings(AUTH_TRUSTED_PROXY_CIDRS=['172.30.254.2/32'])
    def test_behind_the_proxy_each_client_has_its_own_cap(self):
        # Every request reaches Django from Caddy's one address; the header names the client.
        codes = [self.register_via(number, '172.30.254.2', HTTP_X_IZ2_CLIENT_IP=f'203.0.{number}.1')
                 for number in range(6)]
        self.assertEqual(codes, [201] * 6)
        self.assertEqual(self.register_via(6, '172.30.254.2', HTTP_X_IZ2_CLIENT_IP='203.0.0.1'), 201)
        self.assertEqual(self.register_via(7, '172.30.254.2', HTTP_X_IZ2_CLIENT_IP='203.0.0.1'), 429)
        # A forged header from a peer that is not the proxy still counts that peer.
        self.assertEqual(self.register_via(8, '198.51.100.7', HTTP_X_IZ2_CLIENT_IP='203.0.9.1'), 201)
        self.assertEqual(self.register_via(9, '198.51.100.7', HTTP_X_IZ2_CLIENT_IP='203.0.10.1'), 201)
        self.assertEqual(self.register_via(10, '198.51.100.7', HTTP_X_IZ2_CLIENT_IP='203.0.11.1'), 429)


class PasswordResetTests(AccountMailTestCase):
    def request_reset(self, email, client=None):
        client = client or self.client_with_csrf()
        return client.post('/api/v1/session/password-reset/', {'email': email}, format='json')

    def test_known_and_unknown_addresses_get_the_same_answer(self):
        known = self.request_reset('TAKEN@example.invalid')
        unknown = self.request_reset('nobody@example.invalid')
        self.assertEqual((known.status_code, unknown.status_code), (202, 202))
        self.assertEqual(known.json(), unknown.json())
        self.assertEqual(known.json(), {'detail': RESET_MESSAGE})
        self.assertEqual([message.to for message in mail.outbox], [['taken@example.invalid']])

    def test_reset_mail_follows_the_chosen_language(self):
        client = self.client_with_csrf()
        client.post('/api/v1/session/password-reset/', {'email': 'taken@example.invalid', 'language': 'kk'},
                    format='json')
        message = mail.outbox[0]
        self.assertEqual(message.subject, 'IZ2 құпиясөзін қалпына келтіру')
        self.assertIn('Жаңа құпиясөз орнату', message.alternatives[0][0])
        self.assertIn('/app/reset-password?uid=', message.body)
        self.assertNotIn('Hello', message.body)

    def test_disabled_account_gets_no_link(self):
        self.existing.is_active = False
        self.existing.save()
        self.request_reset('taken@example.invalid')
        self.assertEqual(mail.outbox, [])

    def test_link_sets_a_new_password_once_and_ends_other_sessions(self):
        other = APIClient()
        other.force_login(self.existing)
        self.request_reset('taken@example.invalid')
        body = {**link(mail.outbox[0], 'reset-password'), 'password': NEW_PASSWORD}
        response = self.client_with_csrf().post('/api/v1/session/password-reset/confirm/', body, format='json')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['user']['username'], 'existing')
        self.existing.refresh_from_db()
        self.assertTrue(self.existing.check_password(NEW_PASSWORD))
        self.assertEqual(other.get('/api/v1/companies/').status_code, 403)
        again = self.client_with_csrf().post('/api/v1/session/password-reset/confirm/',
                                             {**body, 'password': 'Third-synthetic-5520'}, format='json')
        self.assertEqual((again.status_code, again.json()['error']['code']), (400, 'reset_link_invalid'))

    def test_link_expires_after_an_hour(self):
        self.request_reset('taken@example.invalid')
        body = {**link(mail.outbox[0], 'reset-password'), 'password': NEW_PASSWORD}
        later = ResetTokens._now(ResetTokens()) + timedelta(hours=1, minutes=1)
        with patch.object(ResetTokens, '_now', return_value=later):
            response = self.client_with_csrf().post('/api/v1/session/password-reset/confirm/', body, format='json')
        self.assertEqual(response.json()['error']['code'], 'reset_link_invalid')

    def test_weak_new_password_is_refused_and_keeps_the_link(self):
        self.request_reset('taken@example.invalid')
        body = {**link(mail.outbox[0], 'reset-password'), 'password': 'password'}
        response = self.client_with_csrf().post('/api/v1/session/password-reset/confirm/', body, format='json')
        self.assertEqual(response.status_code, 400)
        self.existing.refresh_from_db()
        self.assertTrue(self.existing.check_password(PASSWORD))

    def test_reset_requests_are_limited(self):
        client = self.client_with_csrf()
        codes = [self.request_reset(f'p{index}@example.invalid', client).status_code for index in range(6)]
        self.assertEqual(codes, [202] * 5 + [429])


@override_settings(EMAIL_BACKEND='django.core.mail.backends.filebased.EmailBackend', EMAIL_SMTP_CONFIGURED=False)
class MissingMailSettingsTests(AccountMailTestCase):
    def test_registration_still_works_and_the_log_says_why_nothing_was_sent(self):
        with self.settings(EMAIL_FILE_PATH=self.mail_dir()), self.assertLogs('iz2.mail', level='WARNING') as logs:
            response = self.register('newcomer', 'new@example.invalid')
        self.assertEqual(response.status_code, 201)
        self.assertIn('email_not_configured', logs.output[0])
        self.assertNotIn('new@example.invalid', ''.join(logs.output))

    def test_a_failing_mail_server_does_not_break_registration(self):
        with self.settings(EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend', EMAIL_SMTP_CONFIGURED=True,
                           EMAIL_HOST='127.0.0.1', EMAIL_PORT=9, EMAIL_TIMEOUT=1), \
                self.assertLogs('iz2.mail', level='ERROR') as logs:
            response = self.register('newcomer', 'new@example.invalid')
        self.assertEqual(response.status_code, 201)
        self.assertIn('email_send_failed', logs.output[0])

    def mail_dir(self):
        import shutil
        import tempfile
        path = tempfile.mkdtemp(prefix='iz2-mail-test-')
        self.addCleanup(shutil.rmtree, path, ignore_errors=True)
        return path

    def test_check_warns_when_smtp_is_missing(self):
        from .checks import email_checks
        self.assertEqual([message.id for message in email_checks(None)], ['iz2.W003'])
        with self.settings(EMAIL_SMTP_CONFIGURED=True):
            self.assertEqual(email_checks(None), [])
