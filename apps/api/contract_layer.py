"""Supplier-to-customer contract layer for a saved group graph.

A separate, read-only layer: it lists the customers that bought from the group's
member companies and, per supplier-customer pair, the number of contracts and
their total. It is never part of the saved graph, its groups or its evidence
strength: a shared customer is ordinary procurement, not a link between
suppliers. Each contract family is counted once, by its current version
(`Contract.objects.current()`), so amendments are not added twice.

The figures are the contracts saved now; they are not frozen with the graph
version.
"""
from decimal import Decimal

from django.db.models import Count, Sum
from rest_framework import serializers
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema

from apps.companies.models import Supplier
from apps.contracts.models import Contract
from .common import ApiView
from .saved import VersionQuerySerializer, cluster_for, selected_graph

CUSTOMER_LIMIT = 40
LIMITATION = ('A shared customer is ordinary procurement. Contract links are not relationships between '
              'suppliers and do not form groups.')


def contract_layer(snapshot, limit=CUSTOMER_LIMIT):
    members = sorted(set(snapshot.member_ids)) if snapshot else []
    rows = list(Contract.objects.current().filter(supplier_id__in=members).exclude(customer=None)
                .values('supplier_id', 'customer_id')
                .annotate(contracts=Count('pk'), amount=Sum('amount'))
                .order_by('supplier_id', 'customer_id'))
    by_customer = {}
    for row in rows:
        total = by_customer.setdefault(row['customer_id'], [Decimal('0'), 0])
        total[0] += row['amount'] or Decimal('0')
        total[1] += row['contracts']
    ranked = sorted(by_customer, key=lambda pk: (-by_customer[pk][0], -by_customer[pk][1], pk))
    shown = set(ranked[:limit])
    member_set = set(members)
    names = {company.pk: company for company in Supplier.objects.filter(pk__in=shown).only('pk', 'name', 'bin')}

    def node_id(pk):
        return f'company:{pk}' if pk in member_set else f'customer:{pk}'

    customers = [{'id': node_id(pk), 'customer_id': pk, 'name': names[pk].name, 'bin': names[pk].bin,
                  'member': pk in member_set, 'contracts': by_customer[pk][1], 'amount': by_customer[pk][0]}
                 for pk in ranked[:limit] if pk in names]
    links = [{'id': f"contract:{row['supplier_id']}:{row['customer_id']}", 'source': f"company:{row['supplier_id']}",
              'target': node_id(row['customer_id']), 'supplier_id': row['supplier_id'],
              'customer_id': row['customer_id'], 'contracts': row['contracts'], 'amount': row['amount'] or Decimal('0')}
             for row in rows if row['customer_id'] in shown and row['supplier_id'] != row['customer_id']]
    return {'customers': customers, 'links': links,
            'totals': {'customers': len(by_customer), 'shown_customers': len(customers),
                       'contracts': sum(row['contracts'] for row in rows),
                       'amount': sum((row['amount'] or Decimal('0') for row in rows), Decimal('0'))},
            'limitation': LIMITATION}


class LayerCustomerSerializer(serializers.Serializer):
    id = serializers.CharField(help_text='Graph node: company:<id> for a member company, else customer:<id>.')
    customer_id = serializers.IntegerField()
    name = serializers.CharField()
    bin = serializers.CharField(allow_blank=True)
    member = serializers.BooleanField(help_text='The customer is itself a company of this group.')
    contracts = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=22, decimal_places=2)


class LayerLinkSerializer(serializers.Serializer):
    id = serializers.CharField()
    source = serializers.CharField()
    target = serializers.CharField()
    supplier_id = serializers.IntegerField()
    customer_id = serializers.IntegerField()
    contracts = serializers.IntegerField(help_text='Contracts, each family counted once by its current version.')
    amount = serializers.DecimalField(max_digits=22, decimal_places=2)


class LayerTotalsSerializer(serializers.Serializer):
    customers = serializers.IntegerField()
    shown_customers = serializers.IntegerField()
    contracts = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=22, decimal_places=2)


class ContractLayerSerializer(serializers.Serializer):
    cluster = serializers.UUIDField()
    version = serializers.IntegerField(allow_null=True)
    customers = LayerCustomerSerializer(many=True, help_text=f'Largest customers by amount, at most {CUSTOMER_LIMIT}.')
    links = LayerLinkSerializer(many=True)
    totals = LayerTotalsSerializer()
    limitation = serializers.CharField()


class ContractLayerView(ApiView):
    query_serializer_class = VersionQuerySerializer

    @extend_schema(summary='Read the supplier-customer contract layer of a group',
                   description='Contracts saved now between the companies of the selected graph version and '
                               'their customers. Not part of the saved graph or its groups.',
                   parameters=[VersionQuerySerializer], responses=ContractLayerSerializer)
    def get(self, request, uuid):
        cluster = cluster_for(uuid)
        graph = selected_graph(cluster, self.query)
        return Response(ContractLayerSerializer({'cluster': cluster.uuid, 'version': graph.version if graph else None,
                                                 **contract_layer(graph)}).data)
