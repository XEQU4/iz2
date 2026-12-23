from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.companies.models import Supplier
from apps.contracts.models import Contract
from apps.ingestion.background import CycleLease, collection_status, due_companies, read_state, registered_subject_type, run_background_cycle
from apps.ingestion.dto import ResultStatus, SourceResult
from apps.ingestion.errors import SourceError
from apps.ingestion.models import IngestionRun
from apps.ingestion.observations import record_observation
from apps.ingestion.parsers.contracts import ContractPage
from apps.ingestion.services import run_pipeline
from apps.ingestion.collection import eligible_kgd
from .helpers import FakeProviders, contract_record


class BackgroundProvider(FakeProviders):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.transport = SimpleNamespace(blocked_hosts=set(), max_requests=100, requests_made=0)


@override_settings(ENABLE_SCHEDULED_IMPORT=True, ENABLE_SCHEDULED_KGD=False, BACKGROUND_COMPANY_BATCH=1)
class BackgroundTests(TestCase):
    def setUp(self):
        self.first = Supplier.objects.create(bin='000000000001', name='First')
        self.second = Supplier.objects.create(bin='000000000002', name='Second')

    def observe(self, company, *, source='adata', status='success', hours=0, version='2.0', data=None, error=''):
        run = IngestionRun.objects.create(mode='enrich', status='succeeded')
        return record_observation(run, SourceResult(source, f'company:{company.bin}', ResultStatus(status),
            parser_version=version, observed_at=timezone.now() - timedelta(hours=hours), error_code=error,
            data=data or ({} if error else {'bin': company.bin, 'name': company.name})), company)

    @override_settings(ENABLE_SCHEDULED_IMPORT=False)
    def test_disabled_cycle_does_not_write_or_fetch(self):
        with self.assertNumQueries(0):
            self.assertEqual(run_background_cycle(), {'status': 'disabled'})

    def test_contract_only_does_not_walk_the_whole_company_catalogue(self):
        provider = BackgroundProvider(pages=[ContractPage(1, (contract_record(4),))])
        run = run_pipeline(mode='update', total=1, contracts_only=True, providers=provider)
        self.assertEqual(run.status, 'succeeded')
        self.assertEqual(Contract.objects.count(), 1)
        self.assertEqual(provider.company_calls, [])

    def test_broken_contract_source_does_not_prevent_adata_and_final_refresh(self):
        provider = BackgroundProvider(results={('adata', self.first.bin): {'name': 'Updated'}})
        provider.pages[1] = SourceError('source_http_502')
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={'changed': True}) as refresh:
            result = run_background_cycle(providers=provider)
        self.assertEqual(result['stages']['goszakup_contracts']['status'], 'partial')
        self.assertEqual(result['stages']['adata']['status'], 'completed')
        self.first.refresh_from_db()
        self.assertEqual(self.first.name, 'Updated')
        self.assertEqual(refresh.call_count, 1)
        # One call each for the supplier registry, Adata and the RNU register stage.
        self.assertEqual(sorted(source for source, _ in provider.company_calls),
                         ['adata', 'goszakup_rnu', 'goszakup_supplier'])
        self.assertTrue(read_state('latest')['finished_at'])

    def test_due_selection_skips_recent_failures_and_prioritizes_unattempted(self):
        self.observe(self.first, status='unavailable', hours=1)
        self.assertEqual(list(due_companies('adata', version='2.0', now=timezone.now(), limit=1)), [self.second])
        self.assertEqual(list(due_companies('goszakup_supplier', version='2.0', now=timezone.now(), limit=1)), [self.first])

    def test_older_failures_do_not_starve_unattempted_companies(self):
        self.observe(self.first, status='invalid', hours=10)
        self.assertEqual(list(due_companies('adata', version='2.0', now=timezone.now(), limit=2)), [self.second, self.first])

    @override_settings(BACKGROUND_RETRY_SECONDS=21600, BACKGROUND_REFRESH_DAYS=7)
    def test_ambiguous_registry_waits_for_refresh_not_failure_retry(self):
        source = 'goszakup_supplier'
        self.observe(self.first, source=source, status='invalid', hours=10, error='supplier_registry_ambiguous')
        self.observe(self.second, source=source, status='invalid', hours=10, error='supplier_card_identity_mismatch')
        # Ten hours later an ordinary invalid result is retried; the stable ambiguity is not.
        self.assertEqual(list(due_companies(source, version='2.0', now=timezone.now())), [self.second])
        # A new parser version or the refresh period makes it due again.
        self.assertEqual(list(due_companies(source, version='2.1', now=timezone.now())), [self.first, self.second])
        later = timezone.now() + timedelta(days=7)
        self.assertIn(self.first, list(due_companies(source, version='2.0', now=later)))
        # Before the ordinary retry delay neither result is due.
        self.observe(self.first, source=source, status='invalid', hours=1, error='supplier_registry_ambiguous')
        self.assertNotIn(self.first, list(due_companies(source, version='2.1', now=timezone.now())))

    def test_successful_parser_upgrade_is_due_without_bypassing_failure_backoff(self):
        self.observe(self.first, hours=1, version='2.3')
        self.observe(self.second, hours=1, version='2.3', status='unavailable')
        self.assertEqual(list(due_companies('adata', version='2.4', now=timezone.now())), [self.first])

    def test_wrong_subject_cannot_delay_profiles_or_satisfy_backlog(self):
        from apps.ingestion.collection import enrichment_backlog
        for source in ('adata', 'goszakup_supplier'):
            obs = self.observe(self.first, source=source)
            type(obs).objects.filter(pk=obs.pk).update(subject_key='contract:123')
        self.assertEqual(enrichment_backlog(), 2)
        self.assertIn(self.first, due_companies('adata', version='2.0', now=timezone.now()))

    def test_foreign_registration_facts_cannot_establish_subject_type(self):
        self.observe(self.first, source='kgd_taxpayer', data={'bin': self.second.bin, 'kgd_taxpayer_type': 'UL'})
        self.assertIsNone(registered_subject_type(self.first))

    def test_expired_results_keep_capacity_while_new_companies_arrive(self):
        self.observe(self.first, hours=200)
        Supplier.objects.create(bin='000000000003', name='Another new company')
        selected = list(due_companies('adata', version='2.0', now=timezone.now(), limit=2))
        self.assertIn(self.first, selected)
        self.assertIn(self.second, selected)

    def test_fresh_registration_does_not_hide_missing_debt_check(self):
        self.observe(self.first, source='kgd_taxpayer', version='3.3',
            data={'bin': self.first.bin, 'kgd_taxpayer_type': 'UL'})
        client = SimpleNamespace(account_tokens={self.first.bin: 'offline-token'}, _valid_token=bool)
        provider = SimpleNamespace(kgd_client=lambda: client)
        self.assertEqual(eligible_kgd(provider, 'kgd_taxpayer', timezone.now()), [])
        self.assertEqual(eligible_kgd(provider, 'kgd_tax_debt', timezone.now()), [(self.first, 'UL')])

    def test_debt_without_company_credential_and_ip_are_not_requested(self):
        self.observe(self.first, source='kgd_taxpayer', version='3.3',
            data={'bin': self.first.bin, 'kgd_taxpayer_type': 'UL'})
        self.observe(self.second, source='kgd_taxpayer', version='3.3',
            data={'bin': self.second.bin, 'kgd_taxpayer_type': 'IP'})
        client = SimpleNamespace(account_tokens={self.second.bin: 'offline-token'}, _valid_token=bool)
        self.assertEqual(eligible_kgd(SimpleNamespace(kgd_client=lambda: client), 'kgd_tax_debt', timezone.now()), [])

    @override_settings(BACKGROUND_ENRICHMENT_HIGH_WATER=10, BACKGROUND_CONTRACT_BATCH=25)
    def test_contract_slice_shrinks_with_the_backlog_and_stops_at_twice_the_mark(self):
        from apps.ingestion.collection import contract_slice_limit, draining
        self.assertEqual([contract_slice_limit(n, 25) for n in (0, 5, 6, 8, 9, 10, 19, 20, 500)],
                         [25, 25, 21, 13, 9, 5, 5, 0, 0])
        self.assertEqual(contract_slice_limit(12, 3), 3)
        self.assertEqual((draining(5), draining(6)), (False, True))

    @override_settings(BACKGROUND_ENRICHMENT_HIGH_WATER=10)
    def test_draining_cycle_admits_a_small_contract_slice_and_favours_new_profiles(self):
        for number in range(3, 15):
            Supplier.objects.create(bin=f'{number:012}', name='Waiting company')
        provider = BackgroundProvider()
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}),                 patch('apps.ingestion.collection.collect_contract_slice',
                      side_effect=lambda stream, provider, limit: IngestionRun.objects.create(
                          mode='update', status='succeeded')) as collect,                 patch('apps.ingestion.collection.due_companies', wraps=due_companies) as due:
            result = run_background_cycle(providers=provider)
        self.assertEqual(result['enrichment_backlog'], 14)
        limits = {call.args[0]: call.kwargs['limit'] for call in collect.call_args_list}
        self.assertEqual((limits['head'], limits['history']), (5, 5))
        self.assertEqual(result['stages']['goszakup_contracts']['limit'], 5)
        profile_calls = [call for call in due.call_args_list if call.args[0] == 'goszakup_supplier']
        self.assertEqual((profile_calls[0].kwargs['limit'], profile_calls[0].kwargs['refresh_share']), (2, 0.25))

    @override_settings(BACKGROUND_ENRICHMENT_HIGH_WATER=10)
    def test_discovery_waits_for_existing_profile_backlog(self):
        for number in range(3, 21):
            Supplier.objects.create(bin=f'{number:012}', name='Waiting company')
        provider = BackgroundProvider()
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}):
            result = run_background_cycle(providers=provider)
        self.assertEqual(result['stages']['goszakup_contracts']['status'], 'enrichment_backlog')
        self.assertEqual(result['stages']['contract_history']['status'], 'enrichment_backlog')
        self.assertEqual(provider.page_calls, [])
        self.assertTrue(provider.company_calls)

    def test_draining_share_reserves_a_quarter_for_refreshes(self):
        companies = [Supplier.objects.create(bin=f'{n:012}', name='Synthetic') for n in range(3, 11)]
        for company in companies[:4]:
            self.observe(company, hours=10, version='1.0')
        now = timezone.now()
        normal = list(due_companies('adata', version='2.0', now=now, limit=4))
        drain = list(due_companies('adata', version='2.0', now=now, limit=4, refresh_share=0.25))
        refreshed = set(companies[:4])
        self.assertEqual(sum(company in refreshed for company in normal), 2)
        self.assertEqual(sum(company in refreshed for company in drain), 1)

    def test_source_health_reports_shares_codes_and_warnings_per_window(self):
        from apps.ingestion.background import source_health
        companies = [Supplier.objects.create(bin=f'{n:012}', name='Synthetic') for n in range(3, 28)]
        for index, company in enumerate(companies):
            if index < 15:
                self.observe(company, source='goszakup_supplier', hours=2)
            else:
                self.observe(company, source='goszakup_supplier', status='invalid', hours=2,
                             error='supplier_card_identity_mismatch' if index < 23 else 'supplier_registry_ambiguous')
        self.observe(self.first, source='adata', status='unavailable', hours=2, error='source_request_failed')
        self.observe(self.second, source='adata', hours=100)
        # Our own budget cap sends no request: deferred, outside the shares.
        self.observe(companies[0], source='adata', status='unavailable', hours=3,
                     error='source_request_budget_exhausted')
        health = source_health()
        supplier = health['goszakup_supplier']['last_24h']
        self.assertEqual((supplier['observations'], supplier['success'], supplier['invalid']), (25, 15, 10))
        self.assertEqual((supplier['success_share'], supplier['invalid_share']), (0.6, 0.4))
        self.assertEqual(supplier['top_errors'][0], {'code': 'supplier_card_identity_mismatch', 'count': 8})
        self.assertEqual(supplier['warnings'], ['invalid_share_high'])
        # One unavailable result is below the minimum sample: reported, not flagged.
        adata = health['adata']
        self.assertEqual((adata['last_24h']['unavailable_share'], adata['last_24h']['warnings']), (1.0, []))
        self.assertEqual((adata['last_24h']['observations'], adata['last_24h']['deferred'],
                          adata['last_24h']['attempted'], adata['last_24h']['unavailable']), (2, 1, 1, 1))
        self.assertEqual(adata['last_7d']['observations'], 3)
        self.assertNotIn('Synthetic', str(health))
        self.assertIn('source_health', collection_status())

    def test_fresh_success_does_not_need_repeat_collection(self):
        self.observe(self.first)
        self.observe(self.second, hours=200)
        self.assertEqual(list(due_companies('adata', version='2.0', now=timezone.now(), limit=2)), [self.second])

    def test_cycle_deduplication_and_persisted_stage_due_times(self):
        lease = CycleLease.acquire()
        try:
            self.assertEqual(run_background_cycle(providers=BackgroundProvider()), {'status': 'busy'})
        finally:
            lease.release()
        provider = BackgroundProvider()
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}):
            run_background_cycle(providers=provider)
            provider.page_calls.clear()
            provider.company_calls.clear()
            second = run_background_cycle(providers=provider)
        self.assertEqual(provider.page_calls, [])
        self.assertEqual(provider.company_calls, [])
        self.assertEqual(second['stages']['adata']['status'], 'waiting')

    def test_closed_registry_circuit_still_allows_adata(self):
        provider = BackgroundProvider()
        provider.transport.blocked_hosts.add('old.goszakup.gov.kz')
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}):
            result = run_background_cycle(providers=provider)
        self.assertEqual(provider.page_calls, [])
        self.assertEqual(provider.company_calls, [('adata', self.first.bin)])
        self.assertEqual(result['stages']['goszakup_supplier']['status'], 'source_paused')

    def test_isolated_timeout_does_not_pause_the_whole_healthy_source_for_an_hour(self):
        provider = BackgroundProvider(results={('adata', self.first.bin): SourceResult('adata',
            f'company:{self.first.bin}', ResultStatus.UNAVAILABLE, error_code='source_request_failed')})
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}):
            run_background_cycle(providers=provider)
        state = read_state('adata')
        from datetime import datetime
        interval = datetime.fromisoformat(state['next_due']) - datetime.fromisoformat(state['finished_at'])
        self.assertLess(interval.total_seconds(), 300)
        self.assertEqual(state['status'], 'partial')

    def test_type_detection_never_uses_name_or_identifier_shape(self):
        self.first.name = 'IP Synthetic'
        self.first.save()
        self.assertIsNone(registered_subject_type(self.first))
        self.observe(self.first, source='goszakup_supplier', version='2.2',
                     data={'bin': self.first.bin, 'kopf': 'Индивидуальное (личное) предпринимательство'})
        self.assertEqual(registered_subject_type(self.first), 'IP')

    def test_unknown_registration_form_is_not_guessed(self):
        self.observe(self.first, source='goszakup_supplier', version='2.2',
                     data={'bin': self.first.bin, 'kopf': 'Unknown legal form'})
        self.assertIsNone(registered_subject_type(self.first))

    def test_status_retains_previous_source_outcome_and_does_not_collect(self):
        provider = BackgroundProvider()
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}):
            run_background_cycle(providers=provider)
            run_background_cycle(providers=provider)
        with patch('apps.ingestion.collection.run_pipeline', side_effect=AssertionError('unexpected collection')):
            state = collection_status()
        self.assertEqual(state['latest_cycle']['stages']['adata']['status'], 'waiting')
        self.assertEqual(state['sources']['adata']['status'], 'completed')
        self.assertEqual(state['totals']['companies'], 2)
