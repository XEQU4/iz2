from django.test import TestCase

from apps.companies.models import Supplier
from apps.ingestion.tests.helpers import verified_role
from apps.owners.models import Director
from .evidence import EvidenceIndex
from .evidence_v5 import ALGORITHM_VERSION, StrictEvidenceIndex
from .models import GraphSnapshot, ReviewCandidate, RiskCluster
from .services import load_graph_suppliers, rebuild_clusters
from apps.api.testing import sign_in


def company(number, *, address='', phone='', email='', supplier=True):
    return Supplier.objects.create(bin=f'{number:012}', name=f'Fixture {number}', address=address, phone=phone,
                                   email=email, is_supplier=supplier, is_customer=not supplier)


class StrictRuleTests(TestCase):
    def index(self):
        return StrictEvidenceIndex(load_graph_suppliers())

    def members(self, groups):
        return [sorted(s.pk for s in group) for group in groups]

    def test_one_shared_contact_is_a_candidate_not_a_group(self):
        a, b = company(1, address='Office'), company(2, address='Office')
        index = self.index()
        self.assertEqual(index.components(), [])
        candidates = index.candidates()
        self.assertEqual([(item['contact_type'], item['member_ids']) for item in candidates], [('address', [a.pk, b.pk])])
        # Version 4 grouped the same pair.
        self.assertEqual(self.members(EvidenceIndex(load_graph_suppliers()).components()), [[a.pk, b.pk]])

    def test_two_contact_types_or_a_verified_director_join_a_pair(self):
        a, b = company(1, address='Office', phone='1'), company(2, address='Office', phone='1')
        c, d = company(3), company(4)
        director = Director.objects.create(full_name='Fixture director')
        for item in (c, d):
            verified_role(item, director)
        index = self.index()
        self.assertEqual(self.members(index.components()), [[a.pk, b.pk], [c.pk, d.pk]])
        self.assertEqual(index.candidates(), [])

    def test_two_types_must_be_shared_by_the_same_pair(self):
        # A-B share an address, B-C a phone: no pair has two types.
        a, b, c = company(1, address='Office', phone='1'), company(2, address='Office', phone='2'), company(3, phone='2')
        index = self.index()
        self.assertEqual(index.components(), [])
        self.assertEqual(sorted(item['member_ids'] for item in index.candidates()), [[a.pk, b.pk], [b.pk, c.pk]])

    def test_membership_is_transitive_and_inside_contacts_are_not_candidates(self):
        a = company(1, address='Office', phone='1')
        b = company(2, address='Office', phone='1', email='x@example.test')
        c = company(3, email='x@example.test', address='Other', phone='9')
        d = company(4, address='Other', phone='9')
        index = self.index()
        self.assertEqual(self.members(index.components()), [[a.pk, b.pk], [c.pk, d.pk]])
        # The email reaches across the two groups, so it stays a review candidate.
        self.assertEqual([item['contact_type'] for item in index.candidates()], ['email'])

    def test_customers_are_not_grouped(self):
        company(1, address='Office', phone='1', supplier=False)
        company(2, address='Office', phone='1', supplier=False)
        index = self.index()
        self.assertEqual((index.components(), index.candidates()), ([], []))


class RebuildTests(TestCase):
    def test_rebuild_retires_weak_and_customer_groups_and_keeps_candidates(self):
        weak = [company(1, address='Office'), company(2, address='Office')]
        customers = [company(3, address='C', phone='3', supplier=False), company(4, address='C', phone='3', supplier=False)]
        legacy = []
        for members in (weak, customers):
            cluster = RiskCluster.objects.create(name='Version 4 group', ai_explanation='Preserved text')
            cluster.suppliers.set(members)
            legacy.append(cluster)
        summary = rebuild_clusters()
        self.assertEqual((summary['groups'], summary['candidates']), (0, 1))
        for cluster in legacy:
            cluster.refresh_from_db()
            self.assertFalse(cluster.is_active)
            self.assertEqual(cluster.ai_explanation, 'Preserved text')
            self.assertEqual(cluster.current_snapshot.state, 'retired')
            self.assertEqual(cluster.suppliers.count(), 2)
        candidate = ReviewCandidate.objects.get()
        self.assertEqual((candidate.contact_type, candidate.algorithm_version), ('address', ALGORITHM_VERSION))
        self.assertEqual(sorted(candidate.suppliers.values_list('pk', flat=True)), [s.pk for s in weak])
        # Repeating changes nothing; a resolved signal stays listed as inactive.
        before = GraphSnapshot.objects.count()
        self.assertEqual(rebuild_clusters()['candidates_created'], 0)
        self.assertEqual(GraphSnapshot.objects.count(), before)
        weak[1].address = 'Elsewhere'
        weak[1].save(update_fields=['address'])
        self.assertEqual(rebuild_clusters()['candidates_retired'], 1)
        self.assertFalse(ReviewCandidate.objects.get().is_active)


class CandidateApiTests(TestCase):

    def setUp(self):
        super().setUp()
        sign_in(self.client, staff=True)

    def test_candidates_are_listed_without_priority(self):
        a, b = company(1, address='Office'), company(2, address='Office')
        rebuild_clusters()
        data = self.client.get('/api/v1/review-candidates/').json()
        self.assertEqual(data['count'], 1)
        row = data['results'][0]
        self.assertEqual((row['contact_type'], row['signal'], row['company_count']), ('address', 'weak', 2))
        self.assertNotIn('review_priority', row)
        self.assertEqual(sorted(item['id'] for item in row['companies']), [a.pk, b.pk])
        self.assertEqual(self.client.get('/api/v1/review-candidates/', {'company_id': a.pk}).json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/review-candidates/', {'contact_type': 'phone'}).json()['count'], 0)
        self.assertEqual(self.client.get('/api/v1/review-candidates/', {'active': 'false'}).json()['count'], 0)
        self.assertEqual(self.client.get('/api/v1/review-candidates/', {'priority': '1'}).status_code, 400)
