"""KGD lists of unreliable taxpayers: parsing, transport, provenance and scheduling."""
import json
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import Mock

from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from apps.companies.models import Supplier
from apps.ingestion.background import due_companies
from apps.ingestion.collection import run_cycle
from apps.ingestion.dto import ResultStatus, SourceResult
from apps.ingestion.errors import SourceError
from apps.ingestion.models import IngestionRun, SourceObservation
from apps.ingestion.observations import normalize_company_result, record_observation
from apps.ingestion.parsers.kgd_status import (DOCUMENTATION_URL, KGD_STATUS_SOURCE, SEARCH_URL, KgdStatusParser,
                                               parse_search)
from apps.ingestion.providers import SourceProviders
from apps.ingestion.transport import HttpTransport
from .helpers import FakeProviders

BIN = '000000000001'
TOKEN = 'synthetic-portal-token-0001'


def record(*items, iin=BIN):
    return {'iin': iin, 'rnn': '', 'name': 'Synthetic company', 'directorFullName': 'Synthetic director',
            'directorIin': '000000000009', 'taxpayerDataList': list(items)}


def item(category, report='2026-03-01', number='', act=None, debt=None):
    value = {'unreliableTaxpayerDataCategory': category, 'taxOrgCode': '0000', 'dataReportDate': report,
             'actNumber': number, 'actCreateDate': act}
    if debt is not None:
        value['totalDebt'] = debt
    return value


class KgdStatusParseTests(SimpleTestCase):
    def test_empty_answer_is_confirmed_absence(self):
        self.assertEqual(parse_search([], BIN), [])
        self.assertEqual(parse_search([record()], BIN), [])

    def test_listed_categories_are_kept_without_names_or_debt_amounts(self):
        payload = [record(item('BANKRUPT_LIST', '2026-05-01T10:00:00'),
                          item('PSEUDO_ENTERPRISE_LIST', '01.02.2026', 'A-7', '2026-01-20'),
                          item('TAX_ARREARS_150_TAX_OVERDUE_LIST', debt='1000.00'),
                          item('ABSENT_ADDRESS_AGENT_DATA_LIST'),
                          item('PSEUDO_ENTERPRISE_LIST', '01.02.2026', 'A-7', '2026-01-20'))]
        entries = parse_search(payload, BIN)
        self.assertEqual(entries, [
            {'category': 'false_enterprise', 'report_date': '2026-02-01', 'act_number': 'A-7',
             'act_date': '2026-01-20'},
            {'category': 'bankrupt', 'report_date': '2026-05-01', 'act_number': '', 'act_date': None}])
        self.assertNotIn('Synthetic', json.dumps(entries))

    def test_only_overdue_lists_are_not_a_status_listing(self):
        self.assertEqual(parse_search([record(item('TAX_ARREARS_150_TAX_OVERDUE_LIST', debt='5.00'))], BIN), [])

    def test_another_taxpayer_or_broken_shape_is_a_failure_not_absence(self):
        cases = ((None, 'kgd_status_structure_invalid'), ({}, 'kgd_status_structure_invalid'),
                 ([record()] * 6, 'kgd_status_structure_invalid'), (['x'], 'kgd_status_structure_invalid'),
                 ([{'iin': BIN, 'taxpayerDataList': 'x'}], 'kgd_status_structure_invalid'),
                 ([record(iin='000000000002')], 'kgd_status_identity_mismatch'),
                 ([record('x')], 'kgd_status_structure_invalid'),
                 ([record(*[item('INACTIVE_LIST')] * 101)], 'kgd_status_too_large'),
                 ([record(item('INACTIVE_LIST', 'yesterday'))], 'kgd_status_date_invalid'),
                 ([record(item('INACTIVE_LIST', number=['A']))], 'kgd_status_field_invalid'))
        for payload, code in cases:
            with self.subTest(code=code, payload=str(payload)[:40]), self.assertRaisesMessage(SourceError, code):
                parse_search(payload, BIN)


class KgdStatusParserTests(SimpleTestCase):
    def test_disabled_or_missing_token_is_not_checked_without_a_request(self):
        transport = Mock()
        for parser, code in ((KgdStatusParser(transport, enabled=False, portal_token=TOKEN), 'kgd_checks_disabled'),
                             (KgdStatusParser(transport, enabled=True, portal_token=''), 'kgd_portal_token_missing'),
                             (KgdStatusParser(transport, enabled=True, portal_token='bad token value!'),
                              'kgd_portal_token_missing')):
            result = parser.fetch(BIN)
            with self.subTest(code=code):
                self.assertEqual((result.status, result.error_code), (ResultStatus.NOT_CHECKED, code))
                self.assertEqual(result.data, {})
        transport.post_json.assert_not_called()

    def test_search_posts_exact_identifier_with_portal_token(self):
        transport = Mock()
        transport.post_json.return_value = [record(item('INACTIVE_LIST'))]
        result = KgdStatusParser(transport, enabled=True, portal_token=TOKEN).fetch(BIN)
        transport.post_json.assert_called_once_with(SEARCH_URL, {'taxPayerCode': BIN, 'language': 'rus'},
                                                    headers={'X-Portal-Token': TOKEN})
        self.assertEqual(result.status, ResultStatus.SUCCESS)
        self.assertEqual(result.source_url, DOCUMENTATION_URL)
        self.assertEqual(result.data, {'bin': BIN, 'kgd_status_listed': True, 'kgd_status_entries': [
            {'category': 'inactive', 'report_date': '2026-03-01', 'act_number': '', 'act_date': None}]})
        self.assertNotIn(TOKEN, json.dumps(result.raw))

    def test_source_and_shape_failures_keep_their_status(self):
        transport = Mock()
        transport.post_json.side_effect = SourceError('source_http_503')
        parser = KgdStatusParser(transport, enabled=True, portal_token=TOKEN)
        self.assertEqual(parser.fetch(BIN).status, ResultStatus.UNAVAILABLE)
        transport.post_json.side_effect = None
        transport.post_json.return_value = [record(iin='000000000002')]
        result = parser.fetch(BIN)
        self.assertEqual((result.status, result.error_code), (ResultStatus.INVALID, 'kgd_status_identity_mismatch'))


def response(status=200, text='[]', content_type='application/json'):
    return SimpleNamespace(status_code=status, text=text, headers={'Content-Type': content_type})


class PostJsonTransportTests(SimpleTestCase):
    def transport(self, responses):
        self.session = Mock()
        self.session.post.side_effect = responses
        return HttpTransport(session=self.session, clock=lambda: 0.0, sleeper=lambda seconds: None, min_interval=0)

    def test_post_body_is_json_and_never_cached(self):
        client = self.transport([response(), response()])
        headers = {'X-Portal-Token': TOKEN}
        self.assertEqual(client.post_json(SEARCH_URL, {'taxPayerCode': BIN}, headers=headers), [])
        self.assertEqual(client.post_json(SEARCH_URL, {'taxPayerCode': BIN}, headers=headers), [])
        self.assertEqual(self.session.post.call_count, 2)
        self.session.get.assert_not_called()
        call = self.session.post.call_args
        self.assertEqual(json.loads(call.kwargs['data'].decode('utf-8')), {'taxPayerCode': BIN})
        self.assertEqual(call.kwargs['headers']['Content-Type'], 'application/json')
        self.assertEqual(call.kwargs['headers']['X-Portal-Token'], TOKEN)
        self.assertFalse(call.kwargs['allow_redirects'])

    def test_token_host_body_size_and_content_type_are_checked(self):
        client = self.transport([response(text='<html>maintenance</html>', content_type='text/html')])
        with self.assertRaisesMessage(SourceError, 'source_url_not_allowed'):
            client.post_json('https://old.goszakup.gov.kz/search', {}, headers={'X-Portal-Token': TOKEN})
        with self.assertRaisesMessage(SourceError, 'source_request_too_large'):
            client.post_json(SEARCH_URL, {'taxPayerCode': 'x' * 5000})
        self.assertEqual(self.session.post.call_count, 0)
        with self.assertRaisesMessage(SourceError, 'source_json_content_type_invalid'):
            client.post_json(SEARCH_URL, {'taxPayerCode': BIN}, headers={'X-Portal-Token': TOKEN})


class KgdStatusObservationTests(TestCase):
    def test_result_is_saved_with_list_fields_and_documentation_url(self):
        company = Supplier.objects.create(bin=BIN, name='Synthetic company')
        providers = SourceProviders(transport=Mock())
        providers.kgd_status = KgdStatusParser(providers.transport, enabled=True, portal_token=TOKEN)
        providers.transport.post_json.return_value = [record(item('PSEUDO_ENTERPRISE_LIST'))]
        result = normalize_company_result(providers.company(KGD_STATUS_SOURCE, BIN), company)
        observation = record_observation(IngestionRun.objects.create(mode='enrich'), result, company)
        self.assertEqual(set(observation.normalized_values), {'bin', 'kgd_status_listed', 'kgd_status_entries'})
        self.assertEqual(observation.source_url, DOCUMENTATION_URL)
        self.assertEqual(observation.parser_version, KgdStatusParser.VERSION)

    @override_settings(ENABLE_KGD_CHECKS=False)
    def test_provider_without_checks_is_not_checked(self):
        result = SourceProviders(transport=Mock()).company(KGD_STATUS_SOURCE, BIN)
        self.assertEqual((result.status, result.error_code), (ResultStatus.NOT_CHECKED, 'kgd_checks_disabled'))


class StatusProvider(FakeProviders):
    COMPANY_SOURCES = (KGD_STATUS_SOURCE,)
    kgd_ready = False

    def __init__(self, *, ready, **kwargs):
        super().__init__(**kwargs)
        self.transport = SimpleNamespace(blocked_hosts=set(), max_requests=100, requests_made=0)
        self.kgd_status = SimpleNamespace(ready=ready, VERSION=KgdStatusParser.VERSION)

    def company(self, source, bin_value):
        if source != KGD_STATUS_SOURCE:
            return super().company(source, bin_value)
        self.company_calls.append((source, bin_value))
        self.transport.requests_made += 1
        return SourceResult(source, f'company:{bin_value}', ResultStatus.SUCCESS, source_url=DOCUMENTATION_URL,
                            parser_version=KgdStatusParser.VERSION,
                            data={'bin': bin_value, 'kgd_status_listed': False, 'kgd_status_entries': []})


@override_settings(ENABLE_SCHEDULED_IMPORT=True, ENABLE_SCHEDULED_KGD=True, ENABLE_KGD_CHECKS=True,
                   BACKGROUND_COMPANY_BATCH=2)
class KgdStatusStageTests(TestCase):
    def setUp(self):
        self.company = Supplier.objects.create(bin=BIN, name='Synthetic company')

    def stage(self, summary):
        return summary['stages'][KGD_STATUS_SOURCE]

    def test_stage_without_a_portal_token_is_disabled_and_sends_nothing(self):
        provider = StatusProvider(ready=False)
        summary = run_cycle(providers=provider)
        self.assertEqual(self.stage(summary), {'status': 'disabled'})
        self.assertNotIn(KGD_STATUS_SOURCE, [source for source, _ in provider.company_calls])

    @override_settings(ENABLE_SCHEDULED_KGD=False)
    def test_scheduled_kgd_switch_also_disables_the_list_stage(self):
        self.assertEqual(self.stage(run_cycle(providers=StatusProvider(ready=True))), {'status': 'disabled'})

    def test_fresh_success_under_the_list_parser_version_is_not_requested_again(self):
        provider = StatusProvider(ready=True)
        summary = run_cycle(providers=provider)
        self.assertEqual(self.stage(summary)['status'], 'completed')
        self.assertEqual(provider.company_calls.count((KGD_STATUS_SOURCE, BIN)), 1)
        observation = SourceObservation.objects.get(source=KGD_STATUS_SOURCE)
        self.assertEqual(observation.parser_version, KgdStatusParser.VERSION)
        # The list service version, not the HTML provider version, decides freshness.
        now = timezone.now()
        self.assertEqual(list(due_companies(KGD_STATUS_SOURCE, version=KgdStatusParser.VERSION, now=now)), [])
        self.assertEqual(SourceProviders.version_of(KGD_STATUS_SOURCE), KgdStatusParser.VERSION)
        self.assertEqual(SourceProviders.version_of('adata'), SourceProviders.VERSION)
        later = now + timedelta(days=60)
        self.assertEqual(list(due_companies(KGD_STATUS_SOURCE, version=KgdStatusParser.VERSION, now=later)),
                         [self.company])

    @override_settings(BACKGROUND_COMPANY_BATCH=20, BACKGROUND_ENRICHMENT_HIGH_WATER=10)
    def test_list_stage_spends_less_while_the_profile_backlog_drains(self):
        for index in range(2, 16):
            Supplier.objects.create(bin=f'{index:012}', name='Synthetic company')
        provider = StatusProvider(ready=True)
        summary = run_cycle(providers=provider)
        self.assertGreater(summary['enrichment_backlog'], 5)
        calls = [call for call in provider.company_calls if call[0] == KGD_STATUS_SOURCE]
        self.assertEqual(len(calls), 10)
        self.assertEqual(self.stage(summary)['status'], 'completed')
