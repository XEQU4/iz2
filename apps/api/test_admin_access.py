"""The admin exists only at its private path and only for ADMIN_ALLOWED_CIDRS; password rules everywhere."""
import importlib
import os
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from django.urls import clear_url_caches

import config.urls

PASSWORD = 'Synthetic-admin-4417'
PRIVATE = 'private-admin-path-test'


def reload_urls():
    clear_url_caches()
    importlib.reload(config.urls)


class AdminAddressTests(TestCase):
    """config.test_settings mounts the admin at /admin/ so these run against a real path."""

    def setUp(self):
        cache.clear()
        self.staff = get_user_model().objects.create_superuser('synthetic-ops', 'ops@example.invalid', PASSWORD)

    def test_loopback_reaches_the_admin_and_can_sign_in(self):
        for address in ('127.0.0.1', '::1'):
            with self.subTest(address=address):
                self.client.logout()
                page = self.client.get('/admin/login/', REMOTE_ADDR=address)
                self.assertEqual(page.status_code, 200)
                signed_in = self.client.post('/admin/login/?next=/admin/', {'username': 'synthetic-ops',
                    'password': PASSWORD, 'next': '/admin/'}, REMOTE_ADDR=address)
                self.assertEqual(signed_in.status_code, 302)
                self.assertEqual(self.client.get('/admin/', REMOTE_ADDR=address).status_code, 200)

    def test_other_addresses_get_404_for_every_admin_route(self):
        for address in ('10.2.64.92', '192.168.0.3', '203.0.113.9', 'fe80::1'):
            for path in ('/admin/', '/admin/login/', '/admin/auth/user/'):
                with self.subTest(address=address, path=path):
                    self.assertEqual(self.client.get(path, REMOTE_ADDR=address).status_code, 404)
            with self.subTest(address=address, method='POST'):
                response = self.client.post('/admin/login/', {'username': 'synthetic-ops', 'password': PASSWORD},
                                            REMOTE_ADDR=address)
                self.assertEqual(response.status_code, 404)
                self.assertNotIn('_auth_user_id', self.client.session)

    def test_a_signed_in_staff_session_from_another_address_still_gets_404(self):
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get('/admin/', REMOTE_ADDR='10.2.64.92').status_code, 404)

    @override_settings(AUTH_TRUSTED_PROXY_CIDRS=['172.30.254.2/32'], ADMIN_ALLOWED_CIDRS=['203.0.113.7/32'])
    def test_behind_the_proxy_only_the_forwarded_operator_address_counts(self):
        proxy = {'REMOTE_ADDR': '172.30.254.2'}
        self.assertEqual(self.client.get('/admin/login/', HTTP_X_IZ2_CLIENT_IP='203.0.113.7', **proxy).status_code, 200)
        self.assertEqual(self.client.get('/admin/login/', HTTP_X_IZ2_CLIENT_IP='203.0.113.8', **proxy).status_code, 404)
        # The proxy's own address is not an operator address.
        self.assertEqual(self.client.get('/admin/login/', **proxy).status_code, 404)
        # A direct client cannot claim the operator address with the proxy header.
        self.assertEqual(self.client.get('/admin/login/', HTTP_X_IZ2_CLIENT_IP='203.0.113.7',
                                         HTTP_X_FORWARDED_FOR='203.0.113.7',
                                         REMOTE_ADDR='198.51.100.4').status_code, 404)

    @override_settings(ADMIN_TUNNEL_ONLY=True, AUTH_TRUSTED_PROXY_CIDRS=['172.30.254.2/32'],
                       ADMIN_ALLOWED_CIDRS=['172.30.254.1/32'], SECURE_SSL_REDIRECT=True,
                       SECURE_PROXY_SSL_HEADER=('HTTP_X_FORWARDED_PROTO', 'https'),
                       SECURE_REDIRECT_EXEMPT=[r'^health/(live|ready)/$', r'^admin/'])
    def test_tunnel_only_admin_answers_the_gateway_peer_and_nothing_relayed(self):
        tunnel = {'REMOTE_ADDR': '172.30.254.1'}
        # Plain HTTP through the SSH tunnel: no HTTPS redirect, and the operator can sign in.
        self.assertEqual(self.client.get('/admin/login/', **tunnel).status_code, 200)
        signed_in = self.client.post('/admin/login/?next=/admin/', {'username': 'synthetic-ops',
            'password': PASSWORD, 'next': '/admin/'}, **tunnel)
        self.assertEqual(signed_in.status_code, 302)
        self.assertEqual(self.client.get('/admin/', **tunnel).status_code, 200)
        # Everything relayed by the proxy gets 404, even when it names the gateway address
        # (Docker's IPv6 relay can make a public client look like the gateway to Caddy).
        relayed = {'REMOTE_ADDR': '172.30.254.2', 'HTTP_X_FORWARDED_PROTO': 'https'}
        for named in ('172.30.254.1', '203.0.113.7', None):
            headers = {'HTTP_X_IZ2_CLIENT_IP': named} if named else {}
            with self.subTest(named=named):
                self.assertEqual(self.client.get('/admin/', **relayed, **headers).status_code, 404)
                self.assertEqual(self.client.get('/admin/login/', **relayed, **headers).status_code, 404)
        # Another direct peer, even a spoofing one, gets 404 as well.
        self.assertEqual(self.client.get('/admin/', REMOTE_ADDR='172.30.254.4',
                                         HTTP_X_IZ2_CLIENT_IP='172.30.254.1').status_code, 404)
        # Only the admin is exempt from the HTTPS redirect.
        self.assertEqual(self.client.get('/api/v1/session/', **tunnel).status_code, 301)

    @override_settings(DEBUG=True)
    def test_local_debug_mode_keeps_the_restriction(self):
        self.assertEqual(self.client.get('/admin/login/', REMOTE_ADDR='10.2.64.92').status_code, 404)


class PrivateAdminPathTests(TestCase):
    def tearDown(self):
        reload_urls()

    def test_private_path_replaces_admin_and_unset_path_means_no_admin(self):
        with override_settings(ADMIN_PATH=PRIVATE):
            reload_urls()
            self.assertEqual(self.client.get('/admin/login/', REMOTE_ADDR='127.0.0.1').status_code, 404)
            self.assertEqual(self.client.get(f'/{PRIVATE}/login/', REMOTE_ADDR='127.0.0.1').status_code, 200)
            self.assertEqual(self.client.get(f'/{PRIVATE}/login/', REMOTE_ADDR='10.2.64.92').status_code, 404)
        with override_settings(ADMIN_PATH=''):
            reload_urls()
            self.assertEqual(self.client.get('/admin/login/', REMOTE_ADDR='127.0.0.1').status_code, 404)


class PasswordValidatorCommandTests(TestCase):
    def test_noninteractive_createsuperuser_rejects_a_weak_password(self):
        with patch.dict(os.environ, {'DJANGO_SUPERUSER_PASSWORD': 'admin'}), self.assertRaises(CommandError):
            call_command('createsuperuser', '--noinput', '--username', 'admin', '--email', 'a@example.invalid',
                         stdout=StringIO(), stderr=StringIO())
        self.assertFalse(get_user_model().objects.filter(username='admin').exists())

    def test_noninteractive_createsuperuser_accepts_a_strong_password(self):
        with patch.dict(os.environ, {'DJANGO_SUPERUSER_PASSWORD': PASSWORD}):
            call_command('createsuperuser', '--noinput', '--username', 'synthetic-root', '--email',
                         'root@example.invalid', stdout=StringIO(), stderr=StringIO())
        self.assertTrue(get_user_model().objects.get(username='synthetic-root').check_password(PASSWORD))

    def test_interactive_bypass_is_refused_and_asks_again(self):
        passwords = iter(['admin', 'admin', PASSWORD, PASSWORD])
        prompts = []

        def fake_input(prompt=''):
            prompts.append(prompt)
            return 'y'  # tries to bypass; must not be honoured

        stderr = StringIO()
        with patch('getpass.getpass', side_effect=lambda *a, **k: next(passwords)), \
                patch('builtins.input', side_effect=fake_input), \
\
                patch('sys.stdin.isatty', return_value=True):
            call_command('createsuperuser', '--username', 'synthetic-root', '--email', 'root@example.invalid',
                         interactive=True, stdout=StringIO(), stderr=stderr)
        self.assertIn('cannot be bypassed', stderr.getvalue())
        self.assertTrue(get_user_model().objects.get(username='synthetic-root').check_password(PASSWORD))
        self.assertEqual(prompts, [])

    def test_validators_are_configured(self):
        from django.conf import settings
        names = {item['NAME'].rsplit('.', 1)[-1] for item in settings.AUTH_PASSWORD_VALIDATORS}
        self.assertEqual(names, {'UserAttributeSimilarityValidator', 'MinimumLengthValidator',
                                 'CommonPasswordValidator', 'NumericPasswordValidator'})
