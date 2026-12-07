"""Registration answers identically whatever exists; the email says what happened."""
import re

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from .registration import PENDING_GROUP, REGISTER_MESSAGE

PASSWORD = 'Synthetic-pass-8231'


class RegistrationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.User = get_user_model()
        self.existing = self.User.objects.create_user('existing', 'taken@example.invalid', PASSWORD)

    def client_with_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        token = client.get('/api/v1/session/').json()['csrf_token']
        client.credentials(HTTP_X_CSRFTOKEN=token)
        return client

    def register(self, username, email, client=None):
        client = client or self.client_with_csrf()
        return client.post('/api/v1/session/register/', {'username': username, 'email': email,
            'password': PASSWORD, 'password_confirm': PASSWORD}, format='json')

    def link(self, message):
        match = re.search(r'/app/confirm\?uid=([^&\s]+)&token=(\S+)', message.body)
        return {'uid': match.group(1), 'token': match.group(2)}

    def test_taken_and_free_addresses_get_the_same_answer(self):
        taken = self.register('newcomer1', 'TAKEN@example.invalid')
        free = self.register('newcomer2', 'free@example.invalid')
        self.assertEqual((taken.status_code, free.status_code), (202, 202))
        self.assertEqual(taken.json(), free.json())
        self.assertEqual(taken.json(), {'detail': REGISTER_MESSAGE})
        self.assertFalse(self.User.objects.filter(username='newcomer1').exists())
        self.assertEqual([message.to for message in mail.outbox], [['taken@example.invalid'], ['free@example.invalid']])
        self.assertIn('tried to create a new IZ2 account', mail.outbox[0].body)
        self.assertIn('/app/confirm?uid=', mail.outbox[1].body)

    def test_taken_username_gets_the_same_answer_and_a_note_by_mail(self):
        response = self.register('EXISTING', 'other@example.invalid')
        self.assertEqual(response.json(), {'detail': REGISTER_MESSAGE})
        self.assertEqual(self.User.objects.filter(email='other@example.invalid').count(), 0)
        self.assertIn('username you chose is already taken', mail.outbox[0].body)

    def test_new_account_waits_for_confirmation_then_signs_in(self):
        self.register('newcomer', 'new@example.invalid')
        user = self.User.objects.get(username='newcomer')
        self.assertFalse(user.is_active)
        self.assertTrue(user.groups.filter(name=PENDING_GROUP).exists())
        # Before confirmation sign-in fails with the same message as a wrong password.
        client = self.client_with_csrf()
        pending = client.post('/api/v1/session/login/', {'username': 'newcomer', 'password': PASSWORD}, format='json')
        wrong = self.client_with_csrf().post('/api/v1/session/login/', {'username': 'existing', 'password': 'nope-nope-1'},
                                             format='json')
        self.assertEqual((pending.status_code, pending.json()), (wrong.status_code, wrong.json()))
        link = self.link(mail.outbox[0])
        confirmed = self.client_with_csrf().post('/api/v1/session/confirm/', link, format='json')
        self.assertEqual(confirmed.status_code, 200, confirmed.content)
        self.assertEqual(confirmed.json()['user']['username'], 'newcomer')
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertFalse(user.groups.filter(name=PENDING_GROUP).exists())
        again = self.client_with_csrf().post('/api/v1/session/confirm/', link, format='json')
        self.assertEqual(again.json()['error']['code'], 'confirmation_invalid')

    def test_pending_address_gets_the_link_again(self):
        self.register('newcomer', 'new@example.invalid')
        response = self.register('someone-else', 'new@example.invalid')
        self.assertEqual(response.json(), {'detail': REGISTER_MESSAGE})
        self.assertEqual(len(mail.outbox), 2)
        self.assertIn('/app/confirm?uid=', mail.outbox[1].body)
        self.assertFalse(self.User.objects.filter(username='someone-else').exists())

    def test_a_link_never_reactivates_a_disabled_account(self):
        self.register('newcomer', 'new@example.invalid')
        link = self.link(mail.outbox[0])
        user = self.User.objects.get(username='newcomer')
        user.groups.clear()  # an administrator disabled it: no longer pending
        response = self.client_with_csrf().post('/api/v1/session/confirm/', link, format='json')
        self.assertEqual(response.status_code, 400)
        user.refresh_from_db()
        self.assertFalse(user.is_active)

    def test_forged_link_is_one_generic_error(self):
        for body in ({'uid': 'MQ', 'token': 'forged-token'}, {'uid': '!!', 'token': 'x'}):
            with self.subTest(body=body):
                response = self.client_with_csrf().post('/api/v1/session/confirm/', body, format='json')
                self.assertEqual((response.status_code, response.json()['error']['code']), (400, 'confirmation_invalid'))

    def test_registration_attempts_are_limited(self):
        client = self.client_with_csrf()
        codes = [self.register(f'person{index}', f'p{index}@example.invalid', client).status_code for index in range(6)]
        self.assertEqual(codes, [202] * 5 + [429])

    def test_failed_sign_ins_are_limited_and_logged_without_the_name(self):
        client = self.client_with_csrf()
        with self.assertLogs('iz2.security', level='WARNING') as logs:
            codes = [client.post('/api/v1/session/login/', {'username': 'existing', 'password': 'wrong-pass-1'},
                                 format='json').status_code for _ in range(6)]
        self.assertEqual(codes, [403] * 5 + [429])
        self.assertTrue(all('existing' not in line and 'wrong-pass' not in line for line in logs.output))
        self.assertIn('login_failed', logs.output[0])
