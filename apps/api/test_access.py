"""Who may read what: every API endpoint, anonymous vs signed-in vs staff, and contact privacy.

ACCESS lists every named route of apps.api.urls with its audience; a new route
fails test_every_route_is_classified until it is added here. Phone numbers and
emails are planted in companies that form a group and a review candidate, then
looked for in every response an anonymous or ordinary user can get.
"""
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import get_resolver
from rest_framework.test import APIClient

from apps.ai.services import prepare_analysis
from apps.companies.models import Supplier
from apps.graph.models import GraphSnapshot, RiskCluster
from apps.graph.services import rebuild_clusters
from apps.ingestion.tests.helpers import verified_role
from apps.owners.models import Director, PersonIdentity

PHONE = '+7 701 555 19 37'
PHONE_DIGITS = '77015551937'
EMAIL = 'private.owner@leak-check.invalid'
LONE_EMAIL = 'lonely.contact@leak-check.invalid'

PUBLIC, SIGNED_IN, STAFF = 'public', 'signed-in', 'staff'
# Route name -> audience. POST-only routes are exercised by their own tests.
ACCESS = {
    'session': PUBLIC, 'session-login': PUBLIC, 'session-register': PUBLIC, 'session-confirm': PUBLIC, 'session-confirm-resend': PUBLIC,
    'session-password-reset': PUBLIC, 'session-password-reset-confirm': PUBLIC, 'account-email-confirm': SIGNED_IN,
    'session-logout': SIGNED_IN, 'schema': SIGNED_IN, 'docs': SIGNED_IN,
    'overview': SIGNED_IN, 'overview-contract-months': SIGNED_IN,
    'account-profile': SIGNED_IN, 'account-password': SIGNED_IN, 'account-sessions': SIGNED_IN,
    'account-sessions-revoke-others': SIGNED_IN, 'account-views': SIGNED_IN,
    'company-list': SIGNED_IN, 'company-detail': SIGNED_IN, 'company-contacts': STAFF,
    'person-list': SIGNED_IN, 'person-detail': SIGNED_IN,
    'contract-list': SIGNED_IN, 'contract-detail': SIGNED_IN,
    'directorship-list': SIGNED_IN, 'ownership-list': SIGNED_IN,
    'cluster-list': SIGNED_IN, 'review-candidate-list': STAFF, 'cluster-detail': SIGNED_IN,
    'snapshot-list': SIGNED_IN, 'snapshot-detail': SIGNED_IN, 'snapshot-evidence-list': SIGNED_IN,
    'snapshot-evidence-detail': SIGNED_IN, 'cluster-graph': SIGNED_IN, 'cluster-contract-layer': SIGNED_IN, 'cluster-analysis': SIGNED_IN,
    'analysis-list': SIGNED_IN, 'analysis-detail': SIGNED_IN, 'explanation-list': SIGNED_IN,
    'explanation-detail': SIGNED_IN, 'cluster-view': SIGNED_IN,
    'cluster-recalculate': STAFF, 'cluster-explanation-start': STAFF, 'graph-job-detail': STAFF,
    'analysis-job-detail': STAFF, 'ingestion-run-list': STAFF, 'ingestion-run-detail': STAFF,
    'explanation-experimental-estimate': STAFF,
}
POST_ONLY = {'session-login', 'session-register', 'session-confirm', 'session-confirm-resend', 'session-logout', 'session-password-reset',
             'session-password-reset-confirm', 'account-email-confirm',
             'account-sessions-revoke-others', 'cluster-recalculate', 'cluster-explanation-start',
             'account-password'}
ZERO_UUID = '00000000-0000-0000-0000-000000000000'


def api_routes():
    resolver = get_resolver().url_patterns
    api = next(item for item in resolver if getattr(item, 'app_name', None) == 'api')
    return {pattern.name: str(pattern.pattern) for pattern in api.url_patterns if pattern.name}


class AccessFixture:
    @classmethod
    def setUpTestData(cls):
        companies = [Supplier.objects.create(bin=f'{990000000000 + index}', name=f'Synthetic access {index}',
                                             address='Synthetic Access Street, 1', phone=PHONE, email=EMAIL)
                     for index in range(2)]
        loners = [Supplier.objects.create(bin=f'{990000000010 + index}', name=f'Synthetic loner {index}',
                                          address=f'Synthetic Loner Street, {index}', email=LONE_EMAIL)
                  for index in range(2)]
        director = Director.objects.create(full_name='Synthetic Access Director')
        verified_role(companies[0], director)
        rebuild_clusters()
        cls.cluster = RiskCluster.objects.get(is_active=True, suppliers=companies[0])
        cls.analysis, _ = prepare_analysis(cls.cluster.pk)
        cls.companies, cls.loners = companies, loners
        cls.person = PersonIdentity.objects.get()
        User = get_user_model()
        cls.user = User.objects.create_user('access-user', 'user@example.invalid', 'Synthetic-pass-123')
        cls.staff = User.objects.create_user('access-staff', 'staff@example.invalid', 'Synthetic-pass-123',
                                             is_staff=True)

    def setUp(self):
        cache.clear()

    def url(self, name):
        snapshot = GraphSnapshot.objects.get(pk=self.cluster.current_snapshot_id)
        evidence = APIClient()
        evidence.force_authenticate(self.user)
        identifier = None
        if name == 'snapshot-evidence-detail':
            items = evidence.get(f'/api/v1/snapshots/{snapshot.pk}/evidence/').json()['results']
            identifier = items[0]['id']
        explanation = self.analysis.explanations.order_by('pk').first() if hasattr(self.analysis, 'explanations') else None
        values = {
            'pk': {'company-detail': self.companies[0].pk, 'company-contacts': self.companies[0].pk,
                   'person-detail': self.person.pk,
                   'contract-detail': 0, 'snapshot-detail': snapshot.pk, 'snapshot-evidence-list': snapshot.pk,
                   'snapshot-evidence-detail': snapshot.pk,
                   'explanation-detail': explanation.pk if explanation else 0,
                   'explanation-experimental-estimate': explanation.pk if explanation else 0}.get(name, 0),
            'uuid': ZERO_UUID if name.endswith('job-detail') or name == 'ingestion-run-detail' else str(self.cluster.uuid),
            'version': self.analysis.version, 'identifier': identifier or 'none',
        }
        path = api_routes()[name]
        for key, value in values.items():
            for converter in ('int', 'uuid', 'str'):
                path = path.replace(f'<{converter}:{key}>', str(value))
        return '/api/v1/' + path


class EndpointAccessTests(AccessFixture, TestCase):
    def test_every_route_is_classified(self):
        self.assertEqual(set(api_routes()), set(ACCESS))

    def get(self, name, user=None):
        client = APIClient()
        if user is not None:
            client.force_login(user)
        return client.get(self.url(name))

    def test_anonymous_requests_to_data_are_refused(self):
        for name, audience in ACCESS.items():
            if audience == PUBLIC or name in POST_ONLY:
                continue
            with self.subTest(name=name):
                response = self.get(name)
                if name in ('schema', 'docs'):
                    # Server pages: a guest is sent to sign in and brought back.
                    self.assertEqual(response.status_code, 302)
                    self.assertEqual(response['Location'], '/app/login?next=' + self.url(name))
                    continue
                self.assertIn(response.status_code, (401, 403), response.content[:200])

    def test_signed_in_user_reads_data_but_not_staff_routes(self):
        for name, audience in ACCESS.items():
            if name in POST_ONLY or audience == PUBLIC:
                continue
            with self.subTest(name=name):
                response = self.get(name, self.user)
                if audience == STAFF:
                    self.assertEqual(response.status_code, 403, response.content[:200])
                elif name not in ('contract-detail', 'explanation-detail'):
                    # Those two have no saved record in this fixture: 404 is the right answer.
                    self.assertEqual(response.status_code, 200, (name, response.content[:300]))

    def test_staff_reads_review_candidates_and_contacts(self):
        self.assertEqual(self.get('review-candidate-list', self.staff).status_code, 200)
        contacts = self.get('company-contacts', self.staff)
        self.assertEqual(contacts.status_code, 200)
        self.assertEqual((contacts.json()['phone'], contacts.json()['email']), (PHONE, EMAIL))

    def test_contact_access_is_logged(self):
        with self.assertLogs('iz2.security', level='INFO') as logs:
            self.get('company-contacts', self.staff)
        self.assertIn(f'company={self.companies[0].pk}', logs.output[0])
        self.assertIn(f'user={self.staff.pk}', logs.output[0])

    def test_public_routes_answer_anonymous_requests(self):
        for name in ('session',):
            with self.subTest(name=name):
                self.assertEqual(self.get(name).status_code, 200)


class ContactPrivacyTests(AccessFixture, TestCase):
    """No phone number or email of a company reaches anyone but staff, in any response."""

    def assertNoContacts(self, body, where):
        flat = body.replace(' ', '').replace('-', '')
        for value in (PHONE, EMAIL, LONE_EMAIL):
            self.assertNotIn(value, body, where)
        self.assertNotIn(PHONE_DIGITS, flat, where)

    def test_no_route_gives_contacts_to_anonymous_or_ordinary_users(self):
        for user in (None, self.user):
            for name, audience in ACCESS.items():
                if name in POST_ONLY:
                    continue
                client = APIClient()
                if user is not None:
                    client.force_login(user)
                response = client.get(self.url(name))
                with self.subTest(user=getattr(user, 'username', 'anonymous'), name=name):
                    self.assertNoContacts(response.content.decode(), name)

    def test_list_filters_and_searches_do_not_expose_contacts(self):
        client = APIClient()
        client.force_login(self.user)
        for path in ('companies/?search=leak-check', 'companies/?page_size=100', 'clusters/?search=701',
                     f'companies/{self.loners[0].pk}/', f'clusters/{self.cluster.uuid}/graph/?version=1'):
            with self.subTest(path=path):
                self.assertNoContacts(client.get('/api/v1/' + path).content.decode(), path)

    def test_company_detail_has_no_contact_fields(self):
        client = APIClient()
        client.force_login(self.user)
        data = client.get(f'/api/v1/companies/{self.companies[0].pk}/').json()
        self.assertNotIn('phone', data)
        self.assertNotIn('email', data)
        self.assertNotIn('phone', {item['field'] for item in data['field_evidence']})

    def test_staff_graph_keeps_contact_values(self):
        client = APIClient()
        client.force_login(self.staff)
        body = client.get(f'/api/v1/clusters/{self.cluster.uuid}/graph/').content.decode()
        self.assertIn(EMAIL, body)


LOW_RATES = {**settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'],
             'api_data': '5/min', 'api_search': '2/min', 'api_anon': '3/min'}


@override_settings(REST_FRAMEWORK={**settings.REST_FRAMEWORK, 'DEFAULT_THROTTLE_RATES': LOW_RATES})
class DataThrottleTests(AccessFixture, TestCase):
    def test_signed_in_reads_are_limited_per_account(self):
        client = APIClient()
        client.force_login(self.user)
        codes = [client.get('/api/v1/companies/').status_code for _ in range(6)]
        self.assertEqual(codes, [200] * 5 + [429])

    def test_search_has_a_smaller_quota(self):
        client = APIClient()
        client.force_login(self.user)
        codes = [client.get('/api/v1/companies/?search=Synthetic').status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])

    def test_anonymous_public_calls_are_limited_per_address(self):
        client = APIClient()
        codes = [client.get('/api/v1/session/').status_code for _ in range(4)]
        self.assertEqual(codes, [200] * 3 + [429])
