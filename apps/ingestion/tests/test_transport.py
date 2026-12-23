from types import SimpleNamespace
from unittest.mock import Mock
from django.test import SimpleTestCase
from apps.ingestion.errors import SourceError
from apps.ingestion.transport import HttpTransport


def response(status=200, text='<html>company</html>', headers=None):
    return SimpleNamespace(status_code=status, text=text, headers=headers or {})


class TransportTests(SimpleTestCase):
    def transport(self, responses, **options):
        self.time, self.delays = 0.0, []
        def sleep(seconds):
            self.delays.append(seconds)
            self.time += seconds
        self.session = Mock()
        self.session.get.side_effect = responses
        return HttpTransport(session=self.session, clock=lambda: self.time, sleeper=sleep, **options)

    def test_shared_host_pacing_and_success_cache_avoid_duplicate_requests(self):
        client = self.transport([response(), response()], min_interval=1.5, cache_ttl=10)
        url = 'https://goszakup.gov.kz/card/1'
        first = client.get(url)
        self.assertIs(client.get(url), first)
        client.get('https://goszakup.gov.kz/card/2')
        self.assertEqual(self.session.get.call_count, 2)
        self.assertEqual(self.delays, [1.5])

    def test_retry_after_is_bounded_and_failed_responses_not_cached(self):
        client = self.transport([response(503, headers={'Retry-After': '999999'}), response(), response()], retries=1, cache_ttl=0)
        client.get('https://goszakup.gov.kz/card/1')
        client.get('https://goszakup.gov.kz/card/1')
        self.assertEqual(self.session.get.call_count, 3)
        self.assertIn(60, self.delays)

    def test_failure_codes_exclude_raw_response_and_credentials(self):
        from curl_cffi.requests import RequestsError
        client = self.transport([RequestsError('private-token-marker')] * 3, min_interval=0)
        with self.assertRaisesMessage(SourceError, 'source_request_failed') as error:
            client.get('https://pk.adata.kz/company/000000000001')
        self.assertNotIn('private-token-marker', str(error.exception))
        self.assertEqual(self.session.get.call_count, 3)

    def test_eof_404_and_challenge_are_distinct(self):
        client = self.transport([response(404), response(404, 'g-recaptcha')], retries=0)
        self.assertEqual(client.get('https://pk.adata.kz/company/1', allow_not_found=True).status_code, 404)
        with self.assertRaises(SourceError):
            client.get('https://pk.adata.kz/company/2', allow_not_found=True)

    def test_unknown_hosts_redirects_credentials_and_non_https_are_rejected(self):
        client = self.transport([response(302)])
        for url in ('http://goszakup.gov.kz/', 'https://unknown.invalid/',
                    'https://token@goszakup.gov.kz/', 'https://goszakup.gov.kz:8443/'):
            with self.subTest(url=url), self.assertRaises(SourceError):
                client.get(url)
        self.assertEqual(self.session.get.call_count, 0)
        with self.assertRaises(SourceError):
            client.get('https://goszakup.gov.kz/')
        self.assertFalse(self.session.get.call_args.kwargs['allow_redirects'])

    def test_response_size_and_cache_capacity_are_bounded(self):
        client = self.transport([response(text='x' * (4 * 1024 * 1024 + 1))], retries=0)
        with self.assertRaisesMessage(SourceError, 'source_response_too_large'):
            client.get('https://goszakup.gov.kz/')
        client = self.transport([response()] * 40, min_interval=0)
        for index in range(40):
            client.get(f'https://goszakup.gov.kz/{index}')
        self.assertEqual(len(client._cache), 32)
        client.close()
        self.assertEqual(len(client._cache), 0)
        self.session.close.assert_called_once()

    def test_heartbeat_before_each_retry_prevents_stale_worker_write(self):
        heartbeat = Mock()
        client = self.transport([response(503), response()], heartbeat=heartbeat)
        client.get('https://goszakup.gov.kz/')
        self.assertEqual(heartbeat.call_count, 2)

    def test_official_legacy_registry_host_is_allowed_without_following_redirects(self):
        client = self.transport([response(), response(301, headers={'Location': 'https://untrusted.invalid/'})], retries=0)
        client.get('https://old.goszakup.gov.kz/ru/registry/supplierreg')
        self.assertFalse(self.session.get.call_args.kwargs['allow_redirects'])
        with self.assertRaisesMessage(SourceError, 'source_http_301'):
            client.get('https://old.goszakup.gov.kz/ru/registry/contract')
        self.assertEqual(self.session.get.call_count, 2)

    def test_goszakup_host_move_is_followed_once_on_the_same_path_and_query(self):
        url = 'https://goszakup.gov.kz/ru/registry/supplierreg?filter[name]=000000000001'
        client = self.transport([
            response(301, headers={'Location': 'https://old.goszakup.gov.kz/ru/registry/supplierreg'}),
            response()], retries=0, min_interval=0)
        self.assertEqual(client.get(url).status_code, 200)
        # The Location query is not trusted: the original search is repeated on the other host.
        self.assertEqual(self.session.get.call_args.args[0],
                         'https://old.goszakup.gov.kz/ru/registry/supplierreg?filter[name]=000000000001')
        self.assertFalse(self.session.get.call_args.kwargs['allow_redirects'])

    def test_other_redirects_and_repeated_moves_stay_failures(self):
        page = 'https://old.goszakup.gov.kz/ru/registry/show_supplier/7'
        for location in ('https://goszakup.gov.kz/ru/login', 'https://pk.adata.kz/ru/registry/show_supplier/7',
                         'http://goszakup.gov.kz/ru/registry/show_supplier/7',
                         'https://goszakup.gov.kz:8443/ru/registry/show_supplier/7', ''):
            client = self.transport([response(302, headers={'Location': location})], retries=0, min_interval=0)
            with self.subTest(location=location), self.assertRaisesMessage(SourceError, 'source_http_302'):
                client.get(page)
            self.assertEqual(self.session.get.call_count, 1)
        back = {'Location': page}
        client = self.transport([
            response(302, headers={'Location': 'https://goszakup.gov.kz/ru/registry/show_supplier/7'}),
            response(302, headers=back)], retries=0, min_interval=0)
        with self.assertRaisesMessage(SourceError, 'source_http_302'):
            client.get(page)
        self.assertEqual(self.session.get.call_count, 2)

    def test_authenticated_requests_never_follow_host_moves(self):
        client = self.transport([response(302, headers={
            'Location': 'https://old.goszakup.gov.kz/ru/registry/supplierreg'})], retries=0, min_interval=0)
        # A bearer token is bound to the OWS host and never reaches the HTML registry.
        with self.assertRaisesMessage(SourceError, 'source_url_not_allowed'):
            client.get('https://goszakup.gov.kz/ru/registry/supplierreg', headers={'Authorization': 'Bearer x'})
        self.assertEqual(self.session.get.call_count, 0)
        with self.assertRaisesMessage(SourceError, 'source_http_302'):
            client.get('https://ows.goszakup.gov.kz/v3/rnu/000000000001', headers={'Authorization': 'Bearer x'})
        self.assertEqual(self.session.get.call_count, 1)

    def test_legacy_registry_does_not_receive_kgd_credentials(self):
        client = self.transport([])
        with self.assertRaisesMessage(SourceError, 'source_url_not_allowed'):
            client.get('https://old.goszakup.gov.kz/', headers={'X-Portal-Token': 'synthetic-token'})
        for host in ('old.goszakup.gov.kz.untrusted.invalid', 'untrusted-old.goszakup.gov.kz'):
            with self.assertRaisesMessage(SourceError, 'source_url_not_allowed'):
                client.get('https://' + host + '/')
        self.assertEqual(self.session.get.call_count, 0)
