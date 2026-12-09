from datetime import date
from decimal import Decimal

from django.test import TestCase

from apps.companies.models import Supplier
from apps.graph.services import rebuild_clusters
from apps.ingestion.models import IngestionRun
from apps.ingestion.services import save_contract
from apps.ingestion.tests.helpers import verified_role
from apps.owners.models import Director, Directorship, PersonIdentity
from .testing import sign_in


class DirectorProfileTests(TestCase):
    def setUp(self):
        sign_in(self.client)
        self.first = Supplier.objects.create(bin='000000000201', name='Synthetic First', is_supplier=True)
        self.second = Supplier.objects.create(bin='000000000202', name='Synthetic Second', is_supplier=True)
        # A third supplier shares two contact types with the first: a medium link in a saved group.
        self.first.address, self.first.phone = 'Synthetic street 1', '+77000000001'
        self.first.save()
        self.neighbour = Supplier.objects.create(bin='000000000203', name='Synthetic Neighbour', is_supplier=True,
                                                 address='Synthetic street 1', phone='+77000000001')
        self.director = Director.objects.create(full_name='Synthetic Director')
        verified_role(self.first, self.director, start_date=date(2019, 5, 1))
        verified_role(self.second, self.director)
        self.person = PersonIdentity.objects.get(director=self.director)
        # The same name under another identity directs another company: never merged.
        namesake = Director.objects.create(full_name='Synthetic Director')
        self.other = Supplier.objects.create(bin='000000000204', name='Synthetic Other', is_supplier=True)
        verified_role(self.other, namesake)
        rebuild_clusters()
        self.run = IngestionRun.objects.create(mode='head')
        self.count = 0

    def contract(self, supplier, customer_bin, amount, number=None, signed=date(2026, 2, 1)):
        self.count += 1
        save_contract(self.run, {'contract_number': number or f'P-{self.count}/00', 'contract_gos_id': 500 + self.count,
                                 'supplier_bin': supplier.bin, 'customer_bin': customer_bin,
                                 'supplier_name': supplier.name, 'customer_name': 'Synthetic buyer',
                                 'amount': Decimal(amount), 'sign_date': signed, 'subject': 'Synthetic method'})

    def profile(self):
        response = self.client.get(f'/api/v1/people/{self.person.pk}/')
        self.assertEqual(response.status_code, 200, response.content.decode())
        return response.json()

    def test_companies_carry_source_role_dates_only(self):
        cards = {card['id']: card for card in self.profile()['companies']}
        self.assertEqual(set(cards), {self.first.pk, self.second.pk})
        self.assertEqual(cards[self.first.pk]['start_date'], '2019-05-01')
        self.assertIsNone(cards[self.second.pk]['start_date'])
        self.assertIsNone(cards[self.first.pk]['end_date'])
        role = Directorship.objects.get(supplier=self.second)
        role.is_current, role.end_date = False, date(2024, 1, 31)
        role.save()
        cards = {card['id']: card for card in self.profile()['companies']}
        self.assertEqual(cards[self.second.pk]['end_date'], '2024-01-31')

    def test_related_suppliers_come_from_saved_groups_with_their_evidence(self):
        data = self.profile()
        ids = [row['id'] for row in data['related_suppliers']]
        self.assertIn(self.neighbour.pk, ids)
        self.assertNotIn(self.other.pk, ids)
        neighbour = next(row for row in data['related_suppliers'] if row['id'] == self.neighbour.pk)
        self.assertEqual((neighbour['strength'], neighbour['signals'], neighbour['via_company_id']),
                         ('medium', ['address', 'phone'], self.first.pk))
        self.assertEqual(data['related_supplier_count'], len(data['related_suppliers']))
        self.assertNotIn(self.person.iin, str(data))

    def test_shared_customers_need_two_of_the_person_companies_and_count_families_once(self):
        shared, single = '000000000901', '000000000902'
        self.contract(self.first, shared, '100.00', 'S-1/00')
        self.contract(self.first, shared, '130.00', 'S-1/01', date(2026, 3, 1))
        self.contract(self.second, shared, '20.00')
        self.contract(self.first, single, '999.00')
        self.contract(self.other, shared, '5000.00')  # the namesake's company is not included
        data = self.profile()
        self.assertEqual(data['shared_customer_count'], 1)
        row = data['shared_customers'][0]
        self.assertEqual(row['bin'], shared)
        self.assertEqual((row['supplier_count'], row['contracts'], Decimal(row['amount'])), (2, 2, Decimal('150.00')))

    def test_a_single_company_has_no_shared_customers(self):
        Directorship.objects.filter(supplier=self.second).delete()
        self.contract(self.first, '000000000901', '10.00')
        data = self.profile()
        self.assertEqual((data['shared_customers'], data['shared_customer_count']), ([], 0))
