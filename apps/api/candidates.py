"""Review candidates: shared contacts below the group rule, listed without priority."""
from django.db.models import Count, Prefetch, Q
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import IsAdminUser

from apps.companies.models import Supplier
from apps.graph.evidence_v5 import CANDIDATE_LIMITATION
from apps.graph.models import ReviewCandidate

from .common import ApiListView, ListQuerySerializer


class CandidateQuerySerializer(ListQuerySerializer):
    active = serializers.BooleanField(required=False, default=True,
        help_text='Inactive candidates no longer apply to the saved companies; they are kept for history.')
    contact_type = serializers.ChoiceField(choices=['address', 'phone', 'email'], required=False)
    company_id = serializers.IntegerField(min_value=1, required=False)
    ordering = serializers.ChoiceField(choices=['updated_at', '-updated_at', 'first_seen_at', '-first_seen_at',
                                               'company_count', '-company_count'], default='-company_count')


class CandidateCompanySerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = ['id', 'name', 'bin', 'region', 'city']
        read_only_fields = fields


class ReviewCandidateSerializer(serializers.ModelSerializer):
    companies = CandidateCompanySerializer(source='suppliers', many=True, read_only=True)
    company_count = serializers.SerializerMethodField()
    signal = serializers.SerializerMethodField(help_text='Always "weak": a candidate never forms a group.')
    limitation = serializers.SerializerMethodField()

    class Meta:
        model = ReviewCandidate
        fields = ['id', 'contact_type', 'value', 'signal', 'limitation', 'companies', 'company_count', 'is_active',
                  'algorithm_version', 'first_seen_at', 'updated_at']
        read_only_fields = fields

    def get_company_count(self, candidate) -> int:
        return len(candidate.member_ids)

    def get_signal(self, candidate) -> str:
        return 'weak'

    def get_limitation(self, candidate) -> str:
        return CANDIDATE_LIMITATION


class ReviewCandidateListView(ApiListView):
    # Candidates are shared phone numbers, emails and addresses: staff only.
    permission_classes = [IsAdminUser]
    query_serializer_class = CandidateQuerySerializer
    serializer_class = ReviewCandidateSerializer

    @extend_schema(summary='List review candidates (weak signals)', parameters=[CandidateQuerySerializer],
                   responses=ReviewCandidateSerializer(many=True), tags=['Groups'],
                   description='Shared contacts that do not meet the group rule (a verified shared person, or two '
                               'different contact types shared by one pair). They carry no review priority.')
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return ReviewCandidate.objects.none()
        query = self.query
        rows = ReviewCandidate.objects.filter(is_active=query['active']).prefetch_related(
            Prefetch('suppliers', queryset=Supplier.objects.order_by('name', 'pk')))
        if query.get('contact_type'):
            rows = rows.filter(contact_type=query['contact_type'])
        if query.get('company_id'):
            rows = rows.filter(suppliers=query['company_id'])
        if query.get('search'):
            term = query['search']
            rows = rows.filter(Q(value__icontains=term) | Q(suppliers__name__icontains=term)
                               | Q(suppliers__bin__icontains=term)).distinct()
        ordering = query.get('ordering', '-company_count')
        if ordering.lstrip('-') == 'company_count':
            rows = rows.annotate(company_count=Count('suppliers', distinct=True))
        return rows.order_by(ordering, 'pk')
