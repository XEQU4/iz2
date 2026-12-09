from datetime import date
from decimal import Decimal

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.ai.tests import AnalysisFixtures
from apps.contracts.models import Contract
from apps.graph.models import GraphSnapshot
from apps.ingestion.models import IngestionRun
from apps.ingestion.services import save_contract
from .contract_layer import contract_layer
from .testing import sign_in

CUSTOMER = '000000000777'


class ContractLayerTests(AnalysisFixtures, TestCase):
    def setUp(self):
        self.client = APIClient()
        self.cluster, self.companies = self.group()
        sign_in(self.client)
        self.run = IngestionRun.objects.create(mode='head')
        self.number = 0

    def contract(self, supplier, customer_bin, amount, number=None, signed=date(2026, 3, 1)):
        self.number += 1
        return save_contract(self.run, {
            'contract_number': number or f'L-{self.number}/00', 'contract_gos_id': 1000 + self.number,
            'supplier_bin': supplier.bin, 'customer_bin': customer_bin, 'supplier_name': supplier.name,
            'customer_name': 'Synthetic customer', 'amount': Decimal(amount), 'sign_date': signed,
            'subject': 'Synthetic method'})

    def test_layer_counts_each_contract_family_once_and_keeps_suppliers_apart(self):
        first, second = self.companies
        self.contract(first, CUSTOMER, '100.00', 'F-1/00')
        self.contract(first, CUSTOMER, '150.00', 'F-1/01', date(2026, 4, 1))  # amendment: full amount after it
        self.contract(first, CUSTOMER, '50.00')
        self.contract(second, CUSTOMER, '30.00')
        self.contract(first, second.bin, '10.00')  # a member company as the customer
        graph_before = GraphSnapshot.objects.get(pk=self.cluster.current_snapshot_id).payload
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(f'/api/v1/clusters/{self.cluster.uuid}/contracts/')
        self.assertEqual(response.status_code, 200, response.content.decode())
        self.assertFalse(any(item['sql'].lstrip().upper().startswith(('UPDATE ', 'INSERT ', 'DELETE '))
                             for item in queries))
        data = response.json()
        customer = Contract.objects.filter(customer__bin=CUSTOMER).first().customer
        links = {(row['source'], row['target']): row for row in data['links']}
        self.assertEqual(links[(f'company:{first.pk}', f'customer:{customer.pk}')]['contracts'], 2)
        self.assertEqual(Decimal(links[(f'company:{first.pk}', f'customer:{customer.pk}')]['amount']), Decimal('200.00'))
        self.assertEqual(Decimal(links[(f'company:{second.pk}', f'customer:{customer.pk}')]['amount']), Decimal('30.00'))
        # A member bought from another member: the link ends at its company node.
        self.assertIn((f'company:{first.pk}', f'company:{second.pk}'), links)
        self.assertEqual([row['id'] for row in data['customers']], [f'customer:{customer.pk}', f'company:{second.pk}'])
        self.assertTrue(data['customers'][1]['member'])
        self.assertEqual(data['totals']['contracts'], 4)
        self.assertEqual(Decimal(data['totals']['amount']), Decimal('240.00'))
        self.assertIn('not relationships between suppliers', data['limitation'])
        # The saved graph and its evidence strength do not change.
        graph = self.client.get(f'/api/v1/clusters/{self.cluster.uuid}/graph/').json()
        self.assertEqual(GraphSnapshot.objects.get(pk=self.cluster.current_snapshot_id).payload, graph_before)
        self.assertFalse(any(link['type'] == 'contract' for link in graph['graph']['links']))
        self.assertEqual(graph['evidence_strength']['level'], 'medium')
        self.assertEqual(graph['evidence_strength']['pairs'][0]['signals'], ['address', 'phone'])

    def test_largest_customers_are_kept_and_totals_cover_all(self):
        first = self.companies[0]
        for index in range(5):
            self.contract(first, f'00000000080{index}', f'{(index + 1) * 10}.00')
        layer = contract_layer(self.cluster.current_snapshot, limit=2)
        self.assertEqual([row['amount'] for row in layer['customers']], [Decimal('50.00'), Decimal('40.00')])
        self.assertEqual(len(layer['links']), 2)
        self.assertEqual((layer['totals']['customers'], layer['totals']['shown_customers']), (5, 2))
        self.assertEqual(layer['totals']['amount'], Decimal('150.00'))

    def test_group_without_contracts_and_without_a_graph(self):
        self.assertEqual(contract_layer(self.cluster.current_snapshot)['links'], [])
        self.assertEqual(contract_layer(None)['totals']['contracts'], 0)

    def test_directory_carries_the_group_strength(self):
        data = self.client.get('/api/v1/clusters/').json()
        row = next(item for item in data['results'] if item['uuid'] == str(self.cluster.uuid))
        self.assertEqual(row['directory']['strength'], {'level': 'medium',
                                                        'counts': {'strong': 0, 'medium': 1, 'weak': 0}})
