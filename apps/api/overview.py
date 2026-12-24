"""Aggregate saved workspace facts; never starts collection or analysis."""
from datetime import date
from decimal import Decimal
from django.db.models import Count, Max, Min, Sum
from django.db.models.functions import TruncMonth
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from apps.companies.models import Supplier
from apps.contracts.models import Contract
from apps.ingestion.models import SourceObservation, CompanyKgdState
from apps.owners.models import PersonIdentity
from apps.graph.models import RiskCluster, GraphSnapshot
from .common import ApiView, EmptyQuerySerializer
from .catalogue import company_profile_scope, person_role_scope

class OverviewSerializer(serializers.Serializer):
    company_count = serializers.IntegerField(help_text='All saved company records, including pending profiles.')
    checked_company_count = serializers.IntegerField(help_text='Source-checked profiles shown by the default Companies directory.')
    supplier_count = serializers.IntegerField()
    customer_count = serializers.IntegerField()
    contract_count = serializers.IntegerField()
    people_count = serializers.IntegerField(help_text='All saved identity records, including unverified and historical records; not a unique person count.')
    current_verified_people_count = serializers.IntegerField(help_text='Verified saved identities with an observed current role, as shown by the default People directory.')
    verified_people_count = serializers.IntegerField()
    active_group_count = serializers.IntegerField()
    snapshot_count = serializers.IntegerField()
    total_contract_amount = serializers.DecimalField(max_digits=40, decimal_places=2, coerce_to_string=True)
    contract_date_from = serializers.DateField(allow_null=True)
    contract_date_to = serializers.DateField(allow_null=True)
    latest_saved_observation_at = serializers.DateTimeField(allow_null=True)
    legacy_observation_count = serializers.IntegerField()
    nonlegacy_success_count = serializers.IntegerField()
    companies_with_kgd_records = serializers.IntegerField()

class OverviewView(ApiView):
    """Workspace totals (counts, sums, dates) for signed-in accounts."""
    query_serializer_class = EmptyQuerySerializer
    @extend_schema(summary='Read workspace totals', responses=OverviewSerializer)
    def get(self, request):
        contracts = Contract.objects.current().aggregate(amount=Sum('amount'), first=Min('contract_date'), last=Max('contract_date'))
        observations = SourceObservation.objects
        values = {
            'company_count':Supplier.objects.count(),
            'checked_company_count':company_profile_scope(Supplier.objects.all()).count(),
            'supplier_count':Supplier.objects.filter(is_supplier=True).count(),
            'customer_count':Supplier.objects.filter(is_customer=True).count(),
            'contract_count':Contract.objects.current().count(),
            'people_count':PersonIdentity.objects.count(),
            'current_verified_people_count':person_role_scope(PersonIdentity.objects.filter(is_verified=True)).count(),
            'verified_people_count':PersonIdentity.objects.filter(is_verified=True).exclude(iin='').count(),
            'active_group_count':RiskCluster.objects.filter(is_active=True).count(),
            'snapshot_count':GraphSnapshot.objects.count(),
            'total_contract_amount':contracts['amount'] if contracts['amount'] is not None else Decimal('0.00'),
            'contract_date_from':contracts['first'], 'contract_date_to':contracts['last'],
            'latest_saved_observation_at':observations.aggregate(value=Max('observed_at'))['value'],
            'legacy_observation_count':observations.filter(source='legacy').count(),
            'nonlegacy_success_count':observations.filter(status='success').exclude(source='legacy').count(),
            'companies_with_kgd_records':CompanyKgdState.objects.filter(source__in=['kgd_taxpayer','kgd_tax_debt']).values('supplier_id').distinct().count(),
        }
        return Response(OverviewSerializer(values).data)


class ContractMonthSerializer(serializers.Serializer):
    month = serializers.DateField(help_text='First day of the month.')
    count = serializers.IntegerField(help_text='Contracts dated in the month; amendments do not count again.')
    amount = serializers.DecimalField(max_digits=40, decimal_places=2, coerce_to_string=True)

class ContractMonthsSerializer(serializers.Serializer):
    results = ContractMonthSerializer(many=True)

class ContractMonthsView(ApiView):
    """Saved contracts by month: the twelve months ending with the latest contract date."""
    query_serializer_class = EmptyQuerySerializer
    MONTHS = 12

    @extend_schema(summary='Read saved contracts by month', responses=ContractMonthsSerializer)
    def get(self, request):
        contracts = Contract.objects.current()
        last = contracts.aggregate(last=Max('contract_date'))['last']
        if last is None:
            return Response({'results': []})
        end = last.year * 12 + last.month - 1
        months = [date(index // 12, index % 12 + 1, 1) for index in range(end - self.MONTHS + 1, end + 1)]
        rows = (contracts.filter(contract_date__gte=months[0]).annotate(month=TruncMonth('contract_date'))
                .order_by().values('month').annotate(count=Count('pk'), amount=Sum('amount')))
        saved = {row['month']: row for row in rows}
        # A month without saved contracts is shown as zero, not skipped.
        values = [saved.get(month, {'month': month, 'count': 0, 'amount': Decimal('0.00')}) for month in months]
        return Response(ContractMonthsSerializer({'results': values}).data)
