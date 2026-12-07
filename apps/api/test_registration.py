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

from .registration import REGISTRATION_CONFLICT, RESET_MESSAGE, UNCONFIRMED_GROUP, ResetTokens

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

    def test_mail_follows_the_interface_language(self):
        self.register('russian', 'ru@example.invalid', language='ru')
        self.assertEqual(mail.outbox[0].subject, 'Подтвердите почту в IZ2')
        client = self.client_with_csrf(HTTP_ACCEPT_LANGUAGE='ru-RU,ru;q=0.9')
        self.register('browser-ru', 'browser@example.invalid', client)
        self.assertIn('Здравствуйте', mail.outbox[1].body)
        self.register('english', 'en@example.invalid')
        self.assertEqual(mail.outbox[2].subject, 'Confirm your IZ2 email')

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
        again = self.client_with_csrf().post('/api/v1/session/confirm/', confirm, format='json')
        self.assertEqual((again.status_code, again.json()['error']['code']), (400, 'confirmation_invalid'))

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
        codes = []
        for index in range(6):
            codes.append(self.register(f'person{index}', f'p{index}@example.invalid',
                                       self.client_with_csrf()).status_code)
        self.assertEqual(codes, [201] * 5 + [429])

    def test_failed_sign_ins_are_limited_and_logged_without_the_name(self):
        client = self.client_with_csrf()
        with self.assertLogs('iz2.security', level='WARNING') as logs:
            codes = [client.post('/api/v1/session/login/', {'username': 'existing', 'password': 'wrong-pass-1'},
                                 format='json').status_code for _ in range(6)]
        self.assertEqual(codes, [403] * 5 + [429])
        self.assertTrue(all('existing' not in line and 'wrong-pass' not in line for line in logs.output))
        self.assertIn('login_failed', logs.output[0])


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
