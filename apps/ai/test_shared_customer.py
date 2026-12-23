"""Common procurement customers: context only, scoped to the companies that share them."""
from django.test import TestCase
from django.utils import timezone

from apps.contracts.models import Contract
from .grounding import selection_context
from .presentation import build_document, document_text, grounded_wording
from .services import prepare_analysis
from .test_grounding import closed_plan
from .tests import AnalysisFixtures


class SharedCustomerTests(AnalysisFixtures, TestCase):
    def contract(self, company, number, customer):
        return Contract.objects.create(supplier=company, contract_number=number, title='Synthetic contract',
                                       amount='1000.00', contract_date=timezone.localdate(), customer_bin=customer)

    def test_common_customer_is_a_zero_point_finding_for_the_sharing_companies_only(self):
        cluster, companies = self.group(3)
        self.contract(companies[0], 'c-1', '000000000091')
        self.contract(companies[1], 'c-2', '000000000091')
        self.contract(companies[2], 'c-3', '000000000092')
        analysis, _ = prepare_analysis(cluster.pk)
        finding = next(item for item in analysis.findings if item['code'] == 'shared_customer')
        self.assertEqual(finding['company_ids'], sorted([companies[0].pk, companies[1].pk]))
        self.assertEqual(finding['contribution'], 0)
        self.assertEqual(len(finding['evidence']), 2)
        self.assertEqual(analysis.metrics['shared_customer_count'], 1)
        self.assertEqual(analysis.metrics['review_priority'], 5)  # the shared contacts only
        text = document_text(build_document(analysis))
        self.assertIn('Common procurement customer: 2 companies hold saved contracts with the same customer '
                      '(1 common customer)', text)
        self.assertIn('ordinary in public procurement', text)
        # The model can only choose prepared sentences; they keep the qualifier.
        ordered = [item['id'] for item in sorted(
            (item for item in analysis.findings if item['code'] != 'company_check_unknown'),
            key=lambda item: (-item['contribution'], item['id']))]
        plan = closed_plan(ordered)
        for key in ('paragraphs', 'checks'):
            plan['narrative'][key] = [{'finding_id': ordered[0], 'variant': 0},
                                      {'finding_id': finding['id'], 'variant': 0}]
        grounded = document_text(build_document(analysis, plan))
        self.assertIn('supplying a common customer', grounded)
        self.assertIn('does not show that the companies competed or coordinated', grounded)
        self.assertEqual(selection_context(analysis, finding)['finding_id'], finding['id'])

    def test_no_finding_without_a_customer_shared_by_two_companies(self):
        cluster, companies = self.group()
        self.contract(companies[0], 'c-1', '000000000091')
        self.contract(companies[0], 'c-2', '000000000091')
        self.contract(companies[1], 'c-3', '')
        analysis, _ = prepare_analysis(cluster.pk)
        self.assertFalse(any(item['code'] == 'shared_customer' for item in analysis.findings))

    def test_scope_that_does_not_match_saved_contracts_is_rejected(self):
        cluster, companies = self.group(3)
        self.contract(companies[0], 'c-1', '000000000091')
        self.contract(companies[1], 'c-2', '000000000091')
        analysis, _ = prepare_analysis(cluster.pk)
        finding = dict(next(item for item in analysis.findings if item['code'] == 'shared_customer'))
        finding['company_ids'] = sorted(company.pk for company in companies)
        with self.assertRaisesMessage(ValueError, 'grounding_contract_scope_invalid'):
            grounded_wording(analysis, finding)
