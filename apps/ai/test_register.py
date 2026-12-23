"""Register of unscrupulous participants (РНУ) in rules, scores and readable documents."""
from django.test import TestCase
from django.utils import timezone

from apps.ingestion.models import IngestionRun, SourceObservation
from .grounding import selection_context
from .presentation import build_document, document_text
from .services import input_hash, prepare_analysis
from .tests import AnalysisFixtures
from .test_grounding import closed_plan
from apps.api.testing import sign_in


class RegisterAnalysisTests(AnalysisFixtures, TestCase):
    def register(self, company, *, listed=True, status='success', values=None):
        entries = [{'customer_name': 'Synthetic customer', 'customer_bin': '000000000009',
                    'decision_number': 'D-1', 'decision_date': '2026-01-10', 'included_at': '2026-01-15'}]
        values = values if values is not None else {
            'bin': company.bin, 'rnu_listed': listed, 'rnu_entry_count': len(entries) if listed else 0,
            'rnu_entries': entries if listed else []}
        return SourceObservation.objects.create(
            run=IngestionRun.objects.create(mode='enrich', status='succeeded'), source='goszakup_rnu',
            subject_key=f'company:{company.bin}', supplier=company, status=status,
            normalized_values=values if status == 'success' else {}, fingerprint=str(SourceObservation.objects.count()) * 64,
            observed_at=timezone.now(), source_url=f'https://old.goszakup.gov.kz/ru/registry/rnu?filter[biin]={company.bin}')

    def test_listed_company_adds_compliance_points_and_dated_wording(self):
        cluster, companies = self.group()
        self.register(companies[0])
        self.register(companies[1], listed=False)
        analysis, _ = prepare_analysis(cluster.pk)
        finding = next(item for item in analysis.findings if item['code'] == 'restricted_participant')
        self.assertEqual(finding['company_ids'], [companies[0].pk])
        self.assertEqual(finding['contribution'], 15)
        self.assertEqual(analysis.metrics['compliance_priority'], 15)
        self.assertEqual(analysis.metrics['review_priority'], 20)  # shared phone 5 + register 15
        self.assertEqual(analysis.metrics['register_listed_companies'], [companies[0].pk])
        self.assertEqual(analysis.metrics['register_not_listed'], 1)
        text = document_text(build_document(analysis))
        self.assertIn('Register of unscrupulous participants', text)
        self.assertIn('earliest inclusion 2026-01-15', text)
        self.assertIn('searched for 2 of 2 companies; 1 listed', text)
        self.assertIn('does not concern its owner', text)
        self.assertNotIn('restricted-participant checks are not included', text)
        # The model may only choose this finding's prepared sentences.
        plan = closed_plan([finding['id']])
        grounded = document_text(build_document(analysis, plan))
        self.assertIn('the public register of unscrupulous participants listed', grounded)
        self.assertEqual(selection_context(analysis, finding)['finding_id'], finding['id'])

    def test_missing_or_failed_search_is_not_a_clean_result(self):
        cluster, companies = self.group()
        self.register(companies[0], status='unavailable')
        analysis, _ = prepare_analysis(cluster.pk)
        self.assertFalse(any(item['code'] == 'restricted_participant' for item in analysis.findings))
        self.assertEqual(analysis.metrics['register_unknown'], 2)
        text = document_text(build_document(analysis))
        self.assertIn('searched for 0 of 2 companies', text)
        self.assertIn('an unsearched company is not confirmed absent', text)

    def test_malformed_saved_values_are_invalid_not_listed(self):
        cluster, companies = self.group()
        self.register(companies[0], values={'bin': companies[0].bin, 'rnu_listed': True, 'rnu_entries': []})
        analysis, _ = prepare_analysis(cluster.pk)
        statuses = {item['company_id']: item['status'] for item in analysis.inputs['restricted_checks']}
        self.assertEqual(statuses[companies[0].pk], 'invalid')
        self.assertEqual(analysis.metrics['review_priority'], 5)

    def test_repeated_identical_search_does_not_change_the_input_hash(self):
        cluster, companies = self.group()
        self.register(companies[0])
        first, _ = prepare_analysis(cluster.pk)
        self.register(companies[0])
        second, _ = prepare_analysis(cluster.pk)
        self.assertEqual(first.pk, second.pk)
        self.assertEqual(first.input_hash, input_hash(second.inputs))
        # A changed register result is new evidence.
        self.register(companies[0], listed=False)
        third, created = prepare_analysis(cluster.pk)
        self.assertTrue(created)
        self.assertEqual(third.metrics['register_not_listed'], 1)

    def test_company_api_reports_register_status_without_inferring_absence(self):
        from rest_framework.test import APIClient
        _, companies = self.group()
        client = APIClient()
        sign_in(client)
        url = f'/api/v1/companies/{companies[0].pk}/'
        self.assertEqual(client.get(url).json()['register_check']['status'], 'not_checked')
        self.register(companies[0], status='unavailable')
        self.assertEqual(client.get(url).json()['register_check']['status'], 'unavailable')
        self.register(companies[0])
        check = client.get(url).json()['register_check']
        self.assertEqual(check['status'], 'listed')
        self.assertEqual(check['entries'][0]['included_at'], '2026-01-15')
        self.assertEqual(check['source_url'], 'https://old.goszakup.gov.kz/ru/registry/rnu')
        self.assertNotIn('customer_bin', check['entries'][0])
