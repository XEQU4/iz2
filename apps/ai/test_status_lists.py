"""KGD lists of unreliable taxpayers in rules, scores, readable documents and the company API."""
from django.test import TestCase
from django.utils import timezone

from apps.ingestion.models import IngestionRun, SourceObservation
from apps.ingestion.parsers.kgd_status import DOCUMENTATION_URL, KGD_STATUS_SOURCE
from .grounding import selection_context
from .presentation import build_document, document_text
from .services import input_hash, prepare_analysis
from .tests import AnalysisFixtures
from .test_grounding import closed_plan
from apps.api.testing import sign_in


def entry(category, report='2026-03-01', number='A-1', act='2026-02-20'):
    return {'category': category, 'report_date': report, 'act_number': number, 'act_date': act}


class StatusListAnalysisTests(AnalysisFixtures, TestCase):
    def status(self, company, *categories, status='success', values=None):
        entries = [entry(name) for name in categories]
        values = values if values is not None else {
            'bin': company.bin, 'kgd_status_listed': bool(entries), 'kgd_status_entries': entries}
        return SourceObservation.objects.create(
            run=IngestionRun.objects.create(mode='enrich', status='succeeded'), source=KGD_STATUS_SOURCE,
            subject_key=f'company:{company.bin}', supplier=company, status=status, parser_version='1.0',
            normalized_values=values if status == 'success' else {},
            fingerprint=f'{SourceObservation.objects.count():064}', observed_at=timezone.now(),
            source_url=DOCUMENTATION_URL)

    def finding(self, analysis):
        return next(item for item in analysis.findings if item['code'] == 'kgd_status_list')

    def test_false_enterprise_adds_compliance_points_and_dated_wording(self):
        cluster, companies = self.group()
        self.status(companies[0], 'false_enterprise', 'inactive')
        self.status(companies[1])
        analysis, _ = prepare_analysis(cluster.pk)
        finding = self.finding(analysis)
        self.assertEqual(finding['company_ids'], [companies[0].pk])
        self.assertEqual(finding['contribution'], 15)
        self.assertEqual(finding['dimension'], 'company_compliance')
        self.assertEqual(analysis.metrics['compliance_priority'], 15)
        self.assertEqual(analysis.metrics['review_priority'], 20)  # shared phone 5 + list 15
        self.assertEqual(analysis.metrics['kgd_status_listed_companies'], [companies[0].pk])
        self.assertEqual(analysis.metrics['kgd_status_not_listed'], 1)
        text = document_text(build_document(analysis))
        self.assertIn('KGD lists of unreliable taxpayers', text)
        self.assertIn('false enterprise, inactive taxpayer', text)
        self.assertIn('searched for 2 of 2 companies; 1 listed', text)
        self.assertIn('Verified court checks are not included', text)
        plan = closed_plan([finding['id']])
        grounded = document_text(build_document(analysis, plan))
        self.assertIn('KGD lists of unreliable taxpayers included', grounded)
        self.assertIn('not a person, and does not show collusion', grounded)
        self.assertEqual(selection_context(analysis, finding)['finding_id'], finding['id'])

    def test_inactive_taxpayer_earns_ten_points(self):
        cluster, companies = self.group()
        self.status(companies[0], 'inactive')
        analysis, _ = prepare_analysis(cluster.pk)
        self.assertEqual(self.finding(analysis)['contribution'], 10)
        self.assertEqual(analysis.metrics['review_priority'], 15)

    def test_bankruptcy_is_context_without_points(self):
        cluster, companies = self.group()
        self.status(companies[0], 'bankrupt')
        analysis, _ = prepare_analysis(cluster.pk)
        finding = self.finding(analysis)
        self.assertEqual(finding['contribution'], 0)
        self.assertIn('Bankruptcy is insolvency; it is context for the ability to perform, not misconduct.',
                      finding['limitations'])
        self.assertEqual(analysis.metrics['compliance_priority'], 0)

    def test_compliance_category_awards_only_the_strongest_finding(self):
        cluster, companies = self.group()
        self.status(companies[0], 'inactive')
        self.status(companies[1], 'registration_invalid')
        analysis, _ = prepare_analysis(cluster.pk)
        found = sorted((item['candidate_contribution'], item['contribution']) for item in analysis.findings
                       if item['code'] == 'kgd_status_list')
        self.assertEqual(found, [(10, 0), (15, 15)])
        self.assertEqual(analysis.metrics['compliance_priority'], 15)
        self.assertEqual(analysis.metrics['review_priority'], 20)

    def test_failed_or_malformed_search_is_not_a_clean_result(self):
        cluster, companies = self.group()
        self.status(companies[0], status='unavailable')
        self.status(companies[1], values={'bin': companies[1].bin, 'kgd_status_listed': True,
                                          'kgd_status_entries': []})
        analysis, _ = prepare_analysis(cluster.pk)
        self.assertFalse(any(item['code'] == 'kgd_status_list' for item in analysis.findings))
        self.assertEqual(analysis.metrics['kgd_status_unknown'], 2)
        statuses = {item['company_id']: item['status'] for item in analysis.inputs['kgd_status_checks']}
        self.assertEqual(statuses[companies[1].pk], 'invalid')
        text = document_text(build_document(analysis))
        self.assertIn('searched for 0 of 2 companies', text)
        self.assertIn('an unsearched company is not confirmed absent', text)

    def test_repeated_identical_search_keeps_the_analysis_version(self):
        cluster, companies = self.group()
        self.status(companies[0], 'inactive')
        first, _ = prepare_analysis(cluster.pk)
        self.status(companies[0], 'inactive')
        second, _ = prepare_analysis(cluster.pk)
        self.assertEqual(first.pk, second.pk)
        self.assertEqual(first.input_hash, input_hash(second.inputs))
        self.status(companies[0])
        third, created = prepare_analysis(cluster.pk)
        self.assertTrue(created)
        self.assertEqual(third.metrics['kgd_status_not_listed'], 1)

    def test_company_api_reports_list_status_without_inferring_absence(self):
        from rest_framework.test import APIClient
        _, companies = self.group()
        client = APIClient()
        sign_in(client)
        url = f'/api/v1/companies/{companies[0].pk}/'
        self.assertEqual(client.get(url).json()['status_list_check']['status'], 'not_checked')
        self.status(companies[0], status='unavailable')
        self.assertEqual(client.get(url).json()['status_list_check']['status'], 'unavailable')
        self.status(companies[0], 'false_enterprise')
        check = client.get(url).json()['status_list_check']
        self.assertEqual(check['status'], 'listed')
        self.assertEqual(check['entries'][0]['category'], 'false_enterprise')
        self.assertEqual(check['source_url'], DOCUMENTATION_URL)
