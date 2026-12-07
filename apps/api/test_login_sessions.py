from django.conf import settings
"""Sign-in with a username or email, and the account's session list, on isolated databases."""
from unittest.mock import patch

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.hashers import make_password
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.test import Client, SimpleTestCase, TestCase
from rest_framework.test import APIClient

from .backends import find_login_user
from .sessions import device_label

PASSWORD = 'NovelSaffron!94Kelp'
CHROME_WINDOWS = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
                  'Chrome/131.0.0.0 Safari/537.36')
SAFARI_IPHONE = ('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 '
                 '(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')


LOGIN_LIMIT = int(settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES']['api_login'].split('/')[0])

class LoginIdentifierTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user('reader-fixture', email='reader@example.test',
                                                        password=PASSWORD)
        get_user_model().objects.create_user('other-fixture', email='other@example.test', password=PASSWORD)

    def setUp(self):
        cache.clear()
        self.client = APIClient(enforce_csrf_checks=True)
        self.token = self.client.get('/api/v1/session/').json()['csrf_token']

    def login(self, username, password=PASSWORD, address='198.51.100.7'):
        return self.client.post('/api/v1/session/login/', {'username': username, 'password': password},
                                format='json', HTTP_X_CSRFTOKEN=self.token, REMOTE_ADDR=address)

    def test_signs_in_with_username(self):
        response = self.login('reader-fixture')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['user']['id'], self.user.pk)

    def test_signs_in_with_email_in_any_letter_case(self):
        for typed in ['reader@example.test', 'READER@Example.Test', '  Reader@EXAMPLE.test  ']:
            with self.subTest(typed=typed):
                cache.clear()
                client = APIClient(enforce_csrf_checks=True)
                token = client.get('/api/v1/session/').json()['csrf_token']
                response = client.post('/api/v1/session/login/', {'username': typed, 'password': PASSWORD},
                                       format='json', HTTP_X_CSRFTOKEN=token)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()['user']['username'], 'reader-fixture')

    def test_wrong_password_and_unknown_account_get_the_same_answer(self):
        answers = [self.login('reader-fixture', 'Wrong!55Password'),
                   self.login('READER@example.test', 'Wrong!55Password'),
                   self.login('nobody@example.test'),
                   self.login('nobody-fixture')]
        self.assertEqual({response.status_code for response in answers}, {403})
        bodies = {repr(response.json()) for response in answers}
        self.assertEqual(len(bodies), 1)
        self.assertEqual(answers[0].json()['error']['code'], 'invalid_credentials')
        self.assertEqual(answers[0].json()['error']['message'], 'Invalid username, email or password.')
        self.assertNotIn('reader', answers[0].content.decode().lower())

    def test_unknown_account_still_runs_the_password_hasher(self):
        # Equal work for both failures: the response time does not reveal whether an account exists.
        with patch('django.contrib.auth.base_user.make_password', wraps=make_password) as hasher:
            self.assertEqual(self.login('nobody@example.test').status_code, 403)
        self.assertEqual(hasher.call_count, 1)
        with patch('django.contrib.auth.base_user.check_password', wraps=lambda *a, **k: False) as checker:
            self.assertEqual(self.login('reader@example.test', 'Wrong!55Password').status_code, 403)
        self.assertEqual(checker.call_count, 1)

    def test_login_still_requires_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.get('/api/v1/session/')
        response = client.post('/api/v1/session/login/', {'username': 'reader@example.test', 'password': PASSWORD},
                               format='json')
        self.assertEqual(response.status_code, 403)
        self.assertNotIn('_auth_user_id', client.session)

    def test_username_and_email_share_one_attempt_quota(self):
        # Rotating addresses and switching between the username and email does not add attempts.
        for attempt in range(LOGIN_LIMIT):
            typed = 'reader-fixture' if attempt % 2 else 'Reader@Example.test'
            response = self.login(typed, 'Wrong!55Password', address=f'198.51.100.{attempt + 1}')
            self.assertEqual(response.status_code, 403)
        blocked = self.login('READER@example.test', address='203.0.113.50')
        self.assertEqual(blocked.status_code, 429)
        self.assertIn('Retry-After', blocked)
        self.assertNotIn('_auth_user_id', self.client.session)

    def test_unknown_identifiers_are_throttled_like_real_ones(self):
        for attempt in range(LOGIN_LIMIT):
            self.assertEqual(self.login('nobody@example.test', address=f'198.51.100.{attempt + 1}').status_code, 403)
        self.assertEqual(self.login('NOBODY@example.test', address='203.0.113.50').status_code, 429)

    def test_registration_normalises_email_and_rejects_case_duplicates_and_at_signs(self):
        def register(**changes):
            data = {'username': 'new-reader', 'email': 'New.Reader@Example.TEST', 'password': PASSWORD,
                    'password_confirm': PASSWORD, **changes}
            client = APIClient(enforce_csrf_checks=True)
            token = client.get('/api/v1/session/').json()['csrf_token']
            return client.post('/api/v1/session/register/', data, format='json', HTTP_X_CSRFTOKEN=token)
        duplicate = register(email='READER@example.TEST')
        self.assertEqual(duplicate.status_code, 202)  # same answer as a free address
        self.assertFalse(get_user_model().objects.filter(username='new-reader').exists())
        at_sign = register(username='new@reader')
        self.assertEqual(at_sign.status_code, 400)
        self.assertIn('username', at_sign.json()['error']['details'])
        cache.clear()
        self.assertEqual(register().status_code, 202)
        user = get_user_model().objects.get(username='new-reader')
        self.assertEqual(user.email, 'new.reader@example.test')
        user.is_active = True  # as after the emailed confirmation
        user.save(update_fields=['is_active'])
        cache.clear()
        self.assertEqual(self.login('NEW.READER@example.test').status_code, 200)

    def test_database_rejects_emails_that_differ_only_in_case(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            get_user_model().objects.create_user('copy-fixture', email='Reader@Example.Test')

    def test_lookup_matches_one_account_or_none(self):
        self.assertEqual(find_login_user('reader-fixture'), self.user)
        self.assertEqual(find_login_user(' READER@EXAMPLE.TEST '), self.user)
        self.assertIsNone(find_login_user('Reader-Fixture@'))
        self.assertIsNone(find_login_user(''))
        self.assertIsNone(find_login_user(None))
        self.assertIsNone(find_login_user(['reader-fixture']))
        # Defence in depth: if two rows ever shared an email, neither would be chosen.
        with patch('django.db.models.query.QuerySet.first', return_value=None), \
             patch('apps.api.backends.list', create=True, return_value=[self.user, self.user]):
            self.assertIsNone(find_login_user('reader@example.test'))


class AdminLoginIdentifierTests(TestCase):
    """The admin accepts only a username: email sign-in exists for the API alone."""

    @classmethod
    def setUpTestData(cls):
        cls.staff = get_user_model().objects.create_user('staff-fixture', email='staff@example.test',
                                                         password=PASSWORD, is_staff=True)

    def setUp(self):
        cache.clear()

    def admin_login(self, username):
        client = Client()
        response = client.post('/admin/login/?next=/admin/', {'username': username, 'password': PASSWORD})
        return client, response

    def test_admin_rejects_email_in_any_case(self):
        for typed in ['staff@example.test', 'STAFF@Example.Test']:
            with self.subTest(typed=typed):
                client, response = self.admin_login(typed)
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.context['form'].errors)
                self.assertNotIn('_auth_user_id', client.session)

    def test_admin_accepts_the_username(self):
        client, response = self.admin_login('staff-fixture')
        self.assertEqual(response.status_code, 302)
        self.assertEqual(client.session['_auth_user_id'], str(self.staff.pk))

    def test_backend_matches_email_only_when_the_caller_opts_in(self):
        self.assertIsNone(authenticate(username='staff@example.test', password=PASSWORD))
        self.assertIsNone(authenticate(username='staff@example.test', password=PASSWORD, allow_email='yes'))
        self.assertEqual(authenticate(username='staff@example.test', password=PASSWORD, allow_email=True), self.staff)
        self.assertEqual(authenticate(username='staff-fixture', password=PASSWORD), self.staff)
        self.assertIsNone(find_login_user('staff@example.test', allow_email=False))

    def test_api_still_signs_staff_in_by_email(self):
        client = APIClient(enforce_csrf_checks=True)
        token = client.get('/api/v1/session/').json()['csrf_token']
        response = client.post('/api/v1/session/login/', {'username': 'Staff@Example.test', 'password': PASSWORD},
                               format='json', HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['user']['role'], 'staff')


class AccountSessionsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user('reader-fixture', email='reader@example.test',
                                                        password=PASSWORD)
        cls.other = get_user_model().objects.create_user('other-fixture', email='other@example.test',
                                                         password=PASSWORD)

    def setUp(self):
        cache.clear()

    def signed_in(self, username='reader-fixture', agent=CHROME_WINDOWS):
        client = APIClient(enforce_csrf_checks=True, HTTP_USER_AGENT=agent)
        token = client.get('/api/v1/session/').json()['csrf_token']
        response = client.post('/api/v1/session/login/', {'username': username, 'password': PASSWORD},
                               format='json', HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        return client, response.json()['csrf_token']

    def test_lists_own_sessions_current_first_without_keys(self):
        phone, _ = self.signed_in(agent=SAFARI_IPHONE)
        desktop, _ = self.signed_in()
        self.signed_in('other-fixture')
        response = desktop.get('/api/v1/account/sessions/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'no-store')
        items = response.json()
        self.assertEqual([item['device'] for item in items], ['Chrome on Windows', 'Safari on iOS'])
        self.assertEqual([item['current'] for item in items], [True, False])
        self.assertTrue(all(item['signed_in_at'] and item['last_active_at'] for item in items))
        text = response.content.decode()
        for key in Session.objects.values_list('session_key', flat=True):
            self.assertNotIn(key, text)
        self.assertEqual(phone.get('/api/v1/account/sessions/').json()[0]['device'], 'Safari on iOS')

    def test_sessions_need_sign_in(self):
        client = APIClient(enforce_csrf_checks=True)
        self.assertEqual(client.get('/api/v1/account/sessions/').status_code, 403)
        token = client.get('/api/v1/session/').json()['csrf_token']
        self.assertEqual(client.post('/api/v1/account/sessions/revoke-others/', format='json',
                                     HTTP_X_CSRFTOKEN=token).status_code, 403)

    def test_revoke_others_keeps_this_session_and_other_accounts(self):
        phone, _ = self.signed_in(agent=SAFARI_IPHONE)
        desktop, token = self.signed_in()
        other, _ = self.signed_in('other-fixture')
        self.assertEqual(desktop.post('/api/v1/account/sessions/revoke-others/', format='json').status_code, 403)
        response = desktop.post('/api/v1/account/sessions/revoke-others/', format='json', HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'revoked': 1})
        self.assertEqual(phone.get('/api/v1/session/').json()['user']['role'], 'anonymous')
        self.assertEqual(desktop.get('/api/v1/session/').json()['user']['username'], 'reader-fixture')
        self.assertEqual(other.get('/api/v1/session/').json()['user']['username'], 'other-fixture')
        self.assertEqual(len(desktop.get('/api/v1/account/sessions/').json()), 1)

    def test_sessions_ended_by_a_password_change_are_not_listed(self):
        self.signed_in(agent=SAFARI_IPHONE)
        desktop, token = self.signed_in()
        response = desktop.post('/api/v1/account/password/', {'current_password': PASSWORD,
            'new_password': 'Tangerine!63Harbour', 'new_password_confirm': 'Tangerine!63Harbour'},
            format='json', HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        items = desktop.get('/api/v1/account/sessions/').json()
        self.assertEqual([item['current'] for item in items], [True])


class DeviceLabelTests(SimpleTestCase):
    def test_coarse_labels(self):
        self.assertEqual(device_label(CHROME_WINDOWS), 'Chrome on Windows')
        self.assertEqual(device_label(SAFARI_IPHONE), 'Safari on iOS')
        self.assertEqual(device_label('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'),
                         'Firefox on Linux')
        self.assertEqual(device_label(CHROME_WINDOWS + ' Edg/131.0'), 'Edge on Windows')
        self.assertEqual(device_label(''), 'Unknown device')
        self.assertEqual(device_label(None), 'Unknown device')
