"""Regressions for collection defects AUD-005 to AUD-008 found by the October audit."""
from datetime import timedelta
from unittest.mock import Mock, patch

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.companies.models import Supplier
from apps.contracts.models import Contract
from apps.owners.models import Directorship, PersonIdentity
from apps.ingestion.background import run_background_cycle
from apps.ingestion.collection import run_records
from apps.ingestion.crawl import collect_contract_slice
from apps.ingestion.dto import ResultStatus, SourceResult
from apps.ingestion.errors import SourceError
from apps.ingestion.leases import RunLease
from apps.ingestion.models import ContractRetry, IngestionIssue, IngestionLease, IngestionRun
from apps.ingestion.observations import apply_company_facts, record_observation
from apps.ingestion.parsers.contracts import ContractPage
from apps.ingestion.services import IngestionFailure, run_pipeline
from apps.ingestion.tests.helpers import FakeProviders, contract_record
from apps.ingestion.tests.test_background import BackgroundProvider


class ExpiredWorkerFenceTests(TestCase):
    def test_expired_worker_cannot_fail_a_replacement_resumed_run(self):
        """AUD-007: only the current lease holder may write the final run status."""
        provider = FakeProviders([ContractPage(1, (contract_record(1),))])
        original = provider.contract_page
        taken = {}

        def takeover(number):
            run = IngestionLease.objects.get(key=RunLease.KEY).run
            IngestionLease.objects.filter(key=RunLease.KEY).update(expires_at=timezone.now() - timedelta(seconds=1))
            replacement = RunLease.acquire()
            IngestionRun.objects.filter(pk=run.pk).update(status='running', error_code='', finished_at=None)
            replacement.attach(run)
            taken.update(lease=replacement, run=run)
            return original(number)

        provider.contract_page = takeover
        try:
            with self.assertRaises(IngestionFailure) as failed:
                run_pipeline(mode='initial', total=1, contracts_only=True, providers=provider)
            self.assertEqual(failed.exception.code, 'ingestion_lease_lost')
            taken['run'].refresh_from_db()
            taken['lease'].heartbeat()  # the replacement still owns the lease
            self.assertEqual(taken['run'].status, 'running')
            self.assertEqual(taken['run'].error_code, '')
            self.assertEqual(Contract.objects.count(), 0)
        finally:
            if taken.get('lease'):
                taken['lease'].release()

    def test_owner_still_records_its_own_failure(self):
        provider = FakeProviders([ContractPage(1, (contract_record(1),))])
        provider.contract_page = Mock(side_effect=SourceError('source_timeout'))
        with self.assertRaises(IngestionFailure) as failed:
            run_pipeline(mode='initial', total=1, contracts_only=True, providers=provider)
        run = IngestionRun.objects.get(uuid=failed.exception.run_id)
        self.assertIn(run.status, ('failed', 'partial'))
        self.assertEqual(run.error_code, 'source_timeout')


class ManualRejectedRowRepairTests(TestCase):
    def test_rejected_manual_row_is_queued_and_repaired(self):
        """AUD-005: a party failure in manual import must stay reachable by repair."""
        provider = FakeProviders([ContractPage(1, (contract_record(1), contract_record(2)))])
        provider.complete_contract = Mock(side_effect=[contract_record(1),
                                                       SourceError('contract_party_identifier_missing')])
        with self.assertRaises(IngestionFailure) as first:
            run_pipeline(mode='initial', total=2, contracts_only=True, providers=provider)
        self.assertEqual(first.exception.code, 'contract_parties_incomplete')
        self.assertEqual(Contract.objects.count(), 1)
        retry = ContractRetry.objects.get()
        self.assertIsNone(retry.resolved_at)
        self.assertEqual(retry.error_code, 'contract_party_identifier_missing')

        ContractRetry.objects.update(next_attempt_at=timezone.now() - timedelta(seconds=1))
        provider.complete_contract = Mock(side_effect=lambda row: row)
        repair = collect_contract_slice('repair', provider, limit=3)
        self.assertEqual(repair.counters['checked'], 1)
        self.assertEqual(repair.counters['saved'], 1)
        self.assertEqual(Contract.objects.count(), 2)
        self.assertIsNotNone(ContractRetry.objects.get().resolved_at)
        self.assertFalse(IngestionIssue.objects.filter(resolved=False, subject_key__startswith='contract:').exists())

        # The original manual run can now finish instead of staying blocked.
        provider.page_calls.clear()
        resumed = run_pipeline(resume=first.exception.run_id, providers=provider)
        self.assertEqual(resumed.status, 'succeeded')
        self.assertEqual(Contract.objects.count(), 2)


class StageRecordCounterTests(TestCase):
    @override_settings(ENABLE_SCHEDULED_IMPORT=True, ENABLE_SCHEDULED_KGD=False, BACKGROUND_COMPANY_BATCH=1,
                       AI_AUTOMATIC_EXPLANATIONS=False)
    def test_enrichment_stage_reports_checked_companies(self):
        """AUD-008: stage summaries read the counter each run mode writes."""
        company = Supplier.objects.create(bin='000000000001', name='Synthetic company')
        provider = BackgroundProvider(results={('adata', company.bin): {'name': 'Synthetic refreshed company'}})
        with patch('apps.ingestion.collection.refresh_graph_analysis', return_value={}), \
                patch('apps.ai.automation.schedule_explanations', return_value={'status': 'disabled'}):
            result = run_background_cycle(providers=provider)
        stage = result['stages']['adata']
        self.assertEqual(stage['status'], 'completed')
        self.assertEqual(stage['records'], 1)

    def test_run_records_uses_mode_specific_keys(self):
        cases = [('enrich', {'companies_checked': 3}, 3), ('kgd', {'kgd_company_attempts': 2}, 2),
                 ('head', {'checked': 5}, 5), ('repair', {}, 0)]
        for mode, counters, expected in cases:
            with self.subTest(mode=mode):
                self.assertEqual(run_records(IngestionRun(mode=mode, counters=counters)), expected)


class VerifiedNameCorrectionTests(TestCase):
    def setUp(self):
        self.company = Supplier.objects.create(bin='000000000001', name='Synthetic company')
        self.run = IngestionRun.objects.create(mode='enrich')
        self.base = timezone.now() - timedelta(days=5)

    def observe(self, name, days, iin='000000000010'):
        record_observation(self.run, SourceResult(
            'goszakup_supplier', 'company:' + self.company.bin, ResultStatus.SUCCESS,
            data={'bin': self.company.bin, 'director_name': name, 'director_iin': iin,
                  'director_iin_verified': True},
            parser_version='2.4', observed_at=self.base + timedelta(days=days)), self.company)
        apply_company_facts(self.company)

    def test_newer_verified_name_relabels_person_and_role(self):
        """AUD-006: same verified identifier, corrected name, one person."""
        self.observe('Synthetic former name', 0)
        self.observe('Synthetic corrected name', 1)
        person = PersonIdentity.objects.get()
        role = Directorship.objects.get(is_current=True)
        self.assertEqual(person.full_name, 'Synthetic corrected name')
        self.assertEqual(role.director.full_name, 'Synthetic corrected name')
        self.assertEqual(role.person_identity_id, person.pk)

    def test_unverified_namesakes_are_never_merged_or_renamed(self):
        self.observe('Synthetic person', 0, iin='000000000010')
        self.observe('Synthetic person', 1, iin='000000000011')
        self.assertEqual(PersonIdentity.objects.filter(is_verified=True).count(), 2)
        self.assertEqual(set(PersonIdentity.objects.values_list('full_name', flat=True)), {'Synthetic person'})

    def test_replayed_older_name_does_not_revert_correction(self):
        self.observe('Synthetic former name', 0)
        self.observe('Synthetic corrected name', 2)
        self.observe('Synthetic stale replay', 1)
        self.assertEqual(PersonIdentity.objects.get().full_name, 'Synthetic corrected name')
