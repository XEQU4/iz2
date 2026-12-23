"""Bounded read projections of saved companies, identities, roles and contracts."""

from datetime import timedelta
import logging
from django.conf import settings
from decimal import Decimal
from django.db.models import Count, F, DecimalField, IntegerField, OuterRef, Prefetch, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field, extend_schema_view
from rest_framework import serializers
from rest_framework.permissions import IsAdminUser

from apps.companies.models import Supplier
from apps.contracts.models import Contract, ContractItem
from apps.graph.evidence import confirmed_owner
from apps.ingestion.models import CompanyKgdState, SourceObservation, SelectedFact, IdentityCandidate
from apps.ingestion.parsers.kgd import DEBT_SOURCE, KgdParser, TAXPAYER_SOURCE, validate_facts
from apps.ingestion.placeholders import real_date
from apps.owners.models import Directorship, Ownership, PersonIdentity
from apps.owners.querysets import is_confirmed_role

from .common import ApiDetailView, ApiListView, EmptyQuerySerializer, ListQuerySerializer, safe_source_url
from .catalogue import company_profile_scope, person_role_scope
from .person_profile import related_suppliers, shared_customers
from .role_window import merge_windows, role_window


class CompanyQuerySerializer(ListQuerySerializer):
    profile_status = serializers.ChoiceField(choices=['checked', 'pending'], required=False,
        help_text='Checked means the displayed company name/BIN has accepted registry or Adata profile evidence; not complete checks.')
    bin = serializers.RegexField(r'\A[0-9]{12}\Z', required=False, trim_whitespace=False)
    is_supplier = serializers.BooleanField(required=False)
    is_customer = serializers.BooleanField(required=False)
    ordering = serializers.ChoiceField(choices=['name', '-name', 'bin', '-bin', 'id', '-id',
                                               'contract_total', '-contract_total'], default='name',
        help_text='contract_total orders by the saved total of contracts where the company is the supplier.')


class PersonQuerySerializer(ListQuerySerializer):
    is_verified = serializers.BooleanField(required=False)
    has_current_role = serializers.BooleanField(required=False, help_text='Has a role marked current in saved observations; not a confirmed legal period.')
    ordering = serializers.ChoiceField(choices=['full_name', '-full_name', 'id', '-id'], default='full_name')


class ContractQuerySerializer(ListQuerySerializer):
    supplier_id = serializers.IntegerField(min_value=1, required=False)
    customer_id = serializers.IntegerField(min_value=1, required=False)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    winner = serializers.BooleanField(required=False)
    versions = serializers.ChoiceField(choices=['family', 'all'], default='family',
        help_text='family lists each contract once (its main contract with the amended total); all lists every saved registry record.')
    ordering = serializers.ChoiceField(choices=['contract_date', '-contract_date', 'amount', '-amount',
                                               'contract_number', '-contract_number', 'id', '-id'], default='-contract_date',
        help_text='amount orders by the family total in family mode.')

    def validate(self, values):
        if values.get('date_from') and values.get('date_to') and values['date_from'] > values['date_to']:
            raise serializers.ValidationError({'date_to': 'Must be on or after date_from.'})
        return values


class RoleQuerySerializer(ListQuerySerializer):
    company_id = serializers.IntegerField(min_value=1, required=False)
    person_id = serializers.IntegerField(min_value=1, required=False)
    is_current = serializers.BooleanField(required=False, help_text='Observed current flag; legal dates are reported separately.')
    ordering = serializers.ChoiceField(choices=['id', '-id', 'start_date', '-start_date'], default='id')


class CompanySerializer(serializers.ModelSerializer):
    legacy_risk_score = serializers.IntegerField(source='risk_score', read_only=True)
    legacy_score_interpretation = serializers.SerializerMethodField()

    class Meta:
        model = Supplier
        fields = ['id', 'bin', 'name', 'is_supplier', 'is_customer', 'region', 'city',
                  'legacy_risk_score', 'legacy_score_interpretation']
        read_only_fields = fields

    @extend_schema_field(serializers.CharField())
    def get_legacy_score_interpretation(self, company):
        return 'uncalibrated_legacy_index'


class CompanyContractSummarySerializer(serializers.Serializer):
    supplier_count = serializers.IntegerField()
    supplier_total = serializers.DecimalField(max_digits=24, decimal_places=2, coerce_to_string=True)
    customer_count = serializers.IntegerField()


class CompanyDirectorySerializer(CompanySerializer):
    """List row with read-only summaries computed from saved records; nothing is refreshed."""
    contracts = serializers.SerializerMethodField()
    related_group_count = serializers.SerializerMethodField()
    findings = serializers.SerializerMethodField()

    class Meta(CompanySerializer.Meta):
        fields = CompanySerializer.Meta.fields + ['contracts', 'related_group_count', 'findings']
        read_only_fields = fields

    @extend_schema_field(CompanyContractSummarySerializer)
    def get_contracts(self, company):
        return CompanyContractSummarySerializer({
            'supplier_count': company._api_supplier_count, 'supplier_total': company._api_supplier_total,
            'customer_count': company._api_customer_count}).data

    @extend_schema_field(serializers.IntegerField(
        help_text='Active saved groups whose current graph contains this company.'))
    def get_related_group_count(self, company):
        return self.context.get('row_facts', {}).get(company.pk, {}).get('groups', 0)

    @extend_schema_field(serializers.ListField(child=serializers.ChoiceField(
        choices=['register', 'kgd_list', 'tax_arrears']),
        help_text='Only positive saved findings: a register or KGD list entry, or arrears above zero in the last '
                  'usable debt check. Missing, failed or unchecked searches never appear here.'))
    def get_findings(self, company):
        return self.context.get('row_facts', {}).get(company.pk, {}).get('findings', [])


def person_group_counts(people):
    """Active groups per person on this page, by the rule of ``clusters/?person_id``.

    A group counts when its saved snapshot links a member company to the verified
    person node through a director or owner edge that carries evidence. One read
    of the active snapshots; GET only.
    """
    from apps.graph.models import RiskCluster
    wanted = {f'person:{person.pk}': person.pk for person in people}
    counts = {}
    if not wanted:
        return counts
    snapshots = RiskCluster.objects.filter(is_active=True, current_snapshot__isnull=False).values_list(
        'current_snapshot__payload', 'current_snapshot__member_ids')
    for payload, members in snapshots:
        payload = payload or {}
        member_text = {str(value) for value in members or ()}
        nodes = {str(node.get('id')): node for node in payload.get('nodes') or () if isinstance(node, dict)}
        found = set()
        for link in payload.get('links') or ():
            if not isinstance(link, dict) or link.get('type') not in ('director', 'owner')                     or not link.get('evidence') or str(link.get('target')) not in wanted:
                continue
            source = nodes.get(str(link.get('source')))
            target = nodes.get(str(link.get('target')))
            if source and target and source.get('kind') == 'company' and target.get('kind') == 'person'                     and target.get('identity_verified') is True                     and str(source.get('company_id')) in member_text                     and str(link.get('company_id')) == str(source.get('company_id')):
                found.add(wanted[str(link.get('target'))])
        for pk in found:
            counts[pk] = counts.get(pk, 0) + 1
    return counts


def company_row_facts(companies):
    """Batch the page's group counts and positive findings (GET only, saved data only)."""
    from apps.ai.services import _status_entries, restricted_checks
    from apps.ingestion.parsers.kgd_status import KGD_STATUS_SOURCE
    from apps.graph.models import RiskCluster
    if not companies:
        return {}
    nodes = {company.pk: {'bin': company.bin} for company in companies}
    ids = list(nodes)
    listed = {
        'register': {fact['company_id'] for fact in restricted_checks(ids, nodes) if fact['status'] == 'listed'},
        'kgd_list': {fact['company_id'] for fact in restricted_checks(ids, nodes, KGD_STATUS_SOURCE, _status_entries)
                     if fact['status'] == 'listed'},
    }
    states = CompanyKgdState.objects.filter(supplier_id__in=ids).select_related(
        'latest_observation', 'last_successful_observation')
    by_company = {}
    for state in states:
        by_company.setdefault(state.supplier_id, []).append(state)
    # One read of the active groups' saved member lists, filtered to this page.
    groups = {}
    member_lists = RiskCluster.objects.filter(is_active=True, current_snapshot__isnull=False).values_list(
        'current_snapshot__member_ids', flat=True)
    for members in member_lists:
        saved = {int(value) for value in members or () if str(value).isdigit()}
        for pk in saved & set(ids):
            groups[pk] = groups.get(pk, 0) + 1
    facts = {}
    for company in companies:
        company._api_kgd_states = by_company.get(company.pk, [])
        findings = [name for name in ('register', 'kgd_list') if company.pk in listed[name]]
        for summary in saved_kgd_summaries(company):
            result = summary['last_successful']
            if summary['source'] == DEBT_SOURCE and summary['status'] == 'success' and result \
                    and not result['stale'] and Decimal(str(result.get('total_arrears') or 0)) > 0:
                findings.append('tax_arrears')
        facts[company.pk] = {'findings': findings,
                             'groups': groups.get(company.pk, 0)}
    return facts


class KgdSavedResultSerializer(serializers.Serializer):
    observation_id = serializers.IntegerField()
    observed_at = serializers.DateTimeField()
    parser_version = serializers.CharField()
    stale = serializers.BooleanField()
    taxpayer_type = serializers.CharField(required=False)
    taxpayer_name = serializers.CharField(required=False)
    registration_begin = serializers.DateField(allow_null=True, required=False)
    registration_end = serializers.DateField(allow_null=True, required=False)
    total_arrears = serializers.DecimalField(max_digits=30, decimal_places=2, coerce_to_string=True, required=False)
    tax_arrears = serializers.DecimalField(max_digits=30, decimal_places=2, coerce_to_string=True, required=False)
    pension_arrears = serializers.DecimalField(max_digits=30, decimal_places=2, coerce_to_string=True, required=False)
    social_arrears = serializers.DecimalField(max_digits=30, decimal_places=2, coerce_to_string=True, required=False)
    health_insurance_arrears = serializers.DecimalField(max_digits=30, decimal_places=2, coerce_to_string=True, required=False)
    reporting_dates = serializers.ListField(child=serializers.DateField(), required=False)


class KgdSummarySerializer(serializers.Serializer):
    source = serializers.ChoiceField(choices=[TAXPAYER_SOURCE, DEBT_SOURCE])
    status = serializers.ChoiceField(choices=['success', 'not_found', 'unavailable', 'invalid', 'not_checked'])
    latest_observation_id = serializers.IntegerField(allow_null=True)
    latest_observed_at = serializers.DateTimeField(allow_null=True)
    source_url = serializers.URLField()
    last_successful = KgdSavedResultSerializer(allow_null=True)


def saved_kgd_summaries(company):
    """A failed attempt never becomes zero debt or overwrites a dated success."""
    rows = {row.source: row for row in company._api_kgd_states}
    cutoff = timezone.now() - timedelta(days=settings.KGD_RESULT_MAX_AGE_DAYS)
    today = timezone.localdate()
    summaries = []
    for source in (TAXPAYER_SOURCE, DEBT_SOURCE):
        row = rows.get(source)
        latest = row.latest_observation if row else None
        successful = row.last_successful_observation if row else None
        latest_valid = bool(latest and latest.source == source and latest.supplier_id == company.pk
                            and latest.subject_key == f'company:{company.bin}')
        status = latest.status if latest_valid else ('invalid' if latest else 'not_checked')
        if status not in {'success', 'not_found', 'unavailable', 'invalid', 'not_checked'}:
            status = 'invalid'
        result = None
        if successful and successful.status == 'success' and successful.source == source and (
                successful.supplier_id == company.pk and successful.subject_key == f'company:{company.bin}'):
            try:
                facts = validate_facts(source, successful.normalized_values, company.bin)
                if source == DEBT_SOURCE and any(day > today for day in facts['kgd_reporting_dates']):
                    raise ValueError('future_reporting_date')
            except (ValueError, TypeError, KeyError, AttributeError):
                if successful.pk == (latest.pk if latest else None):
                    status = 'invalid'
            else:
                stale = status != 'success' or successful.observed_at < cutoff
                result = {'observation_id': successful.pk, 'observed_at': successful.observed_at,
                          'parser_version': successful.parser_version, 'stale': stale}
                if source == TAXPAYER_SOURCE:
                    result.update(taxpayer_type=facts['kgd_taxpayer_type'], taxpayer_name=facts['kgd_taxpayer_name'],
                                  registration_begin=facts['kgd_registration_begin'], registration_end=facts['kgd_registration_end'])
                else:
                    dates = facts['kgd_reporting_dates']
                    result.update({name: facts['kgd_' + name] for name in (
                        'total_arrears', 'tax_arrears', 'pension_arrears', 'social_arrears', 'health_insurance_arrears')})
                    result.update(reporting_dates=dates, stale=stale or not dates or
                        (today - min(dates)).days > settings.KGD_RESULT_MAX_AGE_DAYS)
        if status == 'success' and (result is None or not latest or result['observation_id'] != latest.pk):
            # A success status without its identity-validated facts is not a usable success.
            status = 'invalid'
        if source == DEBT_SOURCE and status == 'not_found':
            status = 'invalid'
        if result and status != 'success':
            result['stale'] = True
        summaries.append({'source': source, 'status': status,
                          'latest_observation_id': latest.pk if latest_valid else None,
                          'latest_observed_at': latest.observed_at if latest_valid else None,
                          'source_url': KgdParser.SOURCE_URLS[source], 'last_successful': result})
    return summaries


class RegisterEntrySerializer(serializers.Serializer):
    customer_name = serializers.CharField(allow_blank=True)
    decision_number = serializers.CharField(allow_blank=True)
    decision_date = serializers.DateField(allow_null=True)
    included_at = serializers.DateField(allow_null=True)


class RegisterCheckSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=['listed', 'not_listed', 'not_checked', 'unavailable', 'invalid'],
        help_text='not_listed requires a successful register search; failures and missing searches stay unknown.')
    checked_on = serializers.DateField(allow_null=True, help_text='Date of the saved search behind this result.')
    latest_attempt_status = serializers.CharField()
    entries = RegisterEntrySerializer(many=True)
    source_url = serializers.URLField()


REGISTER_URL = 'https://old.goszakup.gov.kz/ru/registry/rnu'


def saved_register_check(company):
    """The register of unscrupulous participants (РНУ) as saved; never inferred from absence."""
    from apps.ai.services import restricted_checks
    fact = restricted_checks([company.pk], {company.pk: {'bin': company.bin}})[0]
    return {'status': fact['status'], 'checked_on': fact.get('checked_on'),
            'latest_attempt_status': fact['latest_status'], 'entries': fact.get('entries', []),
            'source_url': REGISTER_URL}


class StatusListEntrySerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=['false_enterprise', 'registration_invalid', 'reregistration_invalid',
                                                'inactive', 'bankrupt'])
    report_date = serializers.DateField(allow_null=True)
    act_number = serializers.CharField(allow_blank=True)
    act_date = serializers.DateField(allow_null=True)


class StatusListCheckSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=['listed', 'not_listed', 'not_checked', 'unavailable', 'invalid'],
        help_text='not_listed requires a successful KGD search; failures and missing searches stay unknown.')
    checked_on = serializers.DateField(allow_null=True, help_text='Date of the saved search behind this result.')
    latest_attempt_status = serializers.CharField()
    entries = StatusListEntrySerializer(many=True)
    source_url = serializers.URLField()


def saved_status_list_check(company):
    """KGD lists of unreliable taxpayers as saved; never inferred from absence."""
    from apps.ai.services import _status_entries, restricted_checks
    from apps.ingestion.parsers.kgd_status import DOCUMENTATION_URL, KGD_STATUS_SOURCE
    fact = restricted_checks([company.pk], {company.pk: {'bin': company.bin}}, KGD_STATUS_SOURCE, _status_entries)[0]
    return {'status': fact['status'], 'checked_on': fact.get('checked_on'),
            'latest_attempt_status': fact['latest_status'], 'entries': fact.get('entries', []),
            'source_url': DOCUMENTATION_URL}


class FieldEvidenceSerializer(serializers.Serializer):
    field = serializers.CharField()
    source = serializers.CharField(allow_null=True)
    status = serializers.ChoiceField(choices=['source_backed', 'legacy', 'unconfirmed'])
    observed_at = serializers.DateTimeField(allow_null=True)
    url = serializers.URLField(allow_null=True)


class CompanyProfileSummarySerializer(serializers.Serializer):
    supplier_count = serializers.IntegerField()
    supplier_total = serializers.DecimalField(max_digits=24, decimal_places=2, coerce_to_string=True)
    customer_count = serializers.IntegerField()
    customer_total = serializers.DecimalField(max_digits=24, decimal_places=2, coerce_to_string=True)
    related_group_count = serializers.IntegerField(
        help_text='Active saved groups whose current graph contains this company.')
    current_director_count = serializers.IntegerField(
        help_text='Directorship records observed as current; observation is not a legal appointment date.')
    director_count = serializers.IntegerField(help_text='All saved directorship records, current and earlier.')


class CompanyDetailSerializer(CompanySerializer):
    registration_date = serializers.SerializerMethodField()
    summary = serializers.SerializerMethodField()
    kgd_checks = serializers.SerializerMethodField()
    register_check = serializers.SerializerMethodField()
    status_list_check = serializers.SerializerMethodField()
    website = serializers.SerializerMethodField()
    field_evidence = serializers.SerializerMethodField()

    class Meta(CompanySerializer.Meta):
        # Phone and email are contacts, often of a person (an entrepreneur): they are
        # served only by CompanyContactsView, to staff, with an access log line.
        fields = CompanySerializer.Meta.fields + ['oked', 'company_status', 'registration_date', 'address',
                 'description', 'resident_status', 'company_size', 'kopf', 'economic_sector', 'website',
                 'created_at', 'updated_at', 'adata_updated_at', 'kgd_checks', 'register_check', 'status_list_check',
                 'field_evidence', 'summary']
        read_only_fields = fields

    @extend_schema_field(serializers.DateField(
        allow_null=True, help_text='Null when unknown or when the source printed a placeholder such as 1970-01-01.'))
    def get_registration_date(self, company):
        return real_date(company.registration_date)

    @extend_schema_field(CompanyProfileSummarySerializer)
    def get_summary(self, company):
        # Saved records only; GET never refreshes anything.
        money = Value(Decimal('0.00'), output_field=DecimalField(max_digits=24, decimal_places=2))
        supplier, customer = Q(supplier=company), Q(customer=company)
        contracts = Contract.objects.current().filter(supplier | customer).aggregate(
            supplier_count=Count('pk', filter=supplier), supplier_total=Coalesce(Sum('amount', filter=supplier), money),
            customer_count=Count('pk', filter=customer), customer_total=Coalesce(Sum('amount', filter=customer), money))
        roles = Directorship.objects.filter(supplier=company).aggregate(
            current_director_count=Count('pk', filter=Q(is_current=True)), director_count=Count('pk'))
        return CompanyProfileSummarySerializer({
            **contracts, **roles, 'related_group_count': self.context.get('related_group_count', 0)}).data

    @extend_schema_field(KgdSummarySerializer(many=True))
    def get_kgd_checks(self, company):
        return KgdSummarySerializer(saved_kgd_summaries(company), many=True).data

    @extend_schema_field(RegisterCheckSerializer)
    def get_register_check(self, company):
        return RegisterCheckSerializer(saved_register_check(company)).data

    @extend_schema_field(StatusListCheckSerializer)
    def get_status_list_check(self, company):
        return StatusListCheckSerializer(saved_status_list_check(company)).data

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_website(self, company):
        return safe_source_url(company.website)

    @extend_schema_field(FieldEvidenceSerializer(many=True))
    def get_field_evidence(self, company):
        selected = {row.field: row.observation for row in company._api_selected_facts}
        result = []
        for field in ('name', 'registration_date', 'company_status', 'region', 'city', 'address',
                      'oked', 'company_size', 'economic_sector', 'description', 'website'):
            obs = selected.get(field)
            bound = bool(obs and obs.supplier_id == company.pk and obs.subject_key == f'company:{company.bin}')
            legacy = bound and obs.source == 'legacy'
            values = obs.normalized_values if bound and isinstance(obs.normalized_values, dict) else {}
            confirmed = bool(bound and not legacy and obs.status == 'success' and field in values
                             and str(values[field]) == str(getattr(company, field)))
            if field == 'registration_date' and real_date(company.registration_date) is None:
                confirmed = False
            result.append({'field': field, 'source': obs.source if bound else None,
                'status': 'source_backed' if confirmed else 'legacy' if legacy else 'unconfirmed',
                'observed_at': obs.observed_at if confirmed else None,
                'url': safe_source_url(obs.source_url) if bound and not legacy else None})
        return FieldEvidenceSerializer(result, many=True).data


class PersonSerializer(serializers.ModelSerializer):
    identity_status = serializers.SerializerMethodField()
    history_status = serializers.SerializerMethodField()

    class Meta:
        model = PersonIdentity
        fields = ['id', 'full_name', 'is_verified', 'identity_status', 'history_status']
        read_only_fields = fields

    @extend_schema_field(serializers.ChoiceField(choices=['identifier_verified', 'unverified']))
    def get_identity_status(self, person):
        return 'identifier_verified' if person.is_verified and person.iin else 'unverified'

    @extend_schema_field(serializers.CharField())
    def get_history_status(self, person):
        return 'verified_history_not_integrated'


class ObservedWindowMixin(serializers.Serializer):
    observed_since = serializers.DateField(allow_null=True, read_only=True, help_text=(
        'First collection date showing the role, or an earlier update date of a source record that already '
        'showed it. A collection date, not an appointment date.'))
    observed_since_basis = serializers.ChoiceField(choices=['collection', 'source_record'], allow_null=True,
                                                   read_only=True)
    observed_last = serializers.DateField(allow_null=True, read_only=True, help_text=(
        'Latest collection still showing a current role, or the collection that no longer showed it.'))
    observed_ended = serializers.BooleanField(read_only=True, help_text='The sources no longer show the role.')


class PersonCompanyCardSerializer(ObservedWindowMixin, serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    bin = serializers.CharField()
    region = serializers.CharField(help_text='Saved company region (may be empty).')
    roles = serializers.ListField(child=serializers.ChoiceField(choices=['director', 'owner']),
        help_text='Saved role kinds at this company; a director is not an owner.')
    is_current = serializers.BooleanField(help_text='At least one role is observed as current.')
    supplier_contract_count = serializers.IntegerField()
    start_date = serializers.DateField(allow_null=True,
        help_text='Earliest role start the source gives; null when no source gives one.')
    end_date = serializers.DateField(allow_null=True,
        help_text='Latest role end when every role has ended with a known date; otherwise null.')


class RelatedGroupLevelSerializer(serializers.Serializer):
    uuid = serializers.UUIDField()
    level = serializers.ChoiceField(choices=['strong', 'medium', 'weak'], allow_null=True)


class RelatedSupplierSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField(allow_blank=True)
    bin = serializers.CharField(allow_blank=True)
    groups = RelatedGroupLevelSerializer(many=True, help_text='Active saved groups shared with this person\'s companies.')
    strength = serializers.ChoiceField(choices=['strong', 'medium', 'weak'], allow_null=True,
        help_text='Strongest direct evidence to one of this person\'s companies; null when linked only through others.')
    signals = serializers.ListField(child=serializers.ChoiceField(
        choices=['director', 'owner', 'address', 'phone', 'email']))
    via_company_id = serializers.IntegerField(allow_null=True)


class SharedCustomerSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    bin = serializers.CharField(allow_blank=True)
    supplier_count = serializers.IntegerField(help_text='How many of this person\'s companies supplied it.')
    contracts = serializers.IntegerField(help_text='Contracts, each family counted once by its current version.')
    amount = serializers.DecimalField(max_digits=22, decimal_places=2)


class PersonDetailSerializer(PersonSerializer):
    same_name_count = serializers.SerializerMethodField()
    pending_match_count = serializers.SerializerMethodField()
    companies = serializers.SerializerMethodField()
    company_count = serializers.SerializerMethodField()
    related_group_count = serializers.SerializerMethodField()
    related_suppliers = serializers.SerializerMethodField()
    related_supplier_count = serializers.SerializerMethodField()
    shared_customers = serializers.SerializerMethodField()
    shared_customer_count = serializers.SerializerMethodField()

    class Meta(PersonSerializer.Meta):
        fields = PersonSerializer.Meta.fields + ['same_name_count', 'pending_match_count', 'companies',
                                                 'company_count', 'related_group_count', 'related_suppliers',
                                                 'related_supplier_count', 'shared_customers',
                                                 'shared_customer_count']

    COMPANY_LIMIT = 24

    def _companies(self, person):
        cached = getattr(person, '_api_company_cards', None)
        if cached is not None:
            return cached
        cards = {}
        for model, kind in ((Directorship, 'director'), (Ownership, 'owner')):
            for role in model.objects.filter(person_identity=person).select_related('supplier', 'source_observation'):
                company = role.supplier
                card = cards.setdefault(company.pk, {
                    'id': company.pk, 'name': company.name, 'bin': company.bin, 'region': company.region or '',
                    'roles': set(), 'is_current': False, 'starts': [], 'ends': [], 'windows': []})
                card['roles'].add(kind)
                card['windows'].append(role_window(role))
                card['is_current'] = card['is_current'] or role.is_current
                card['starts'].append(role.start_date)
                card['ends'].append(role.end_date)
        counts = dict(Contract.objects.current().filter(supplier_id__in=cards).values('supplier_id').annotate(
            total=Count('pk')).values_list('supplier_id', 'total'))
        ordered = sorted(cards.values(), key=lambda card: (not card['is_current'], card['name'], card['id']))
        person._api_company_cards = [{
            **{key: value for key, value in card.items() if key not in ('starts', 'ends', 'windows')},
            **merge_windows(card['windows']),
            'roles': sorted(card['roles']), 'supplier_contract_count': counts.get(card['id'], 0),
            # Dates only as the source gives them; retrieval time is not an appointment date.
            'start_date': min((day for day in card['starts'] if day), default=None),
            'end_date': (max(card['ends']) if not card['is_current'] and card['ends']
                         and all(card['ends']) else None)} for card in ordered]
        return person._api_company_cards

    def _network(self, person):
        cached = getattr(person, '_api_network', None)
        if cached is None:
            ids = [card['id'] for card in self._companies(person)]
            cached = person._api_network = (related_suppliers(ids), shared_customers(ids))
        return cached

    @extend_schema_field(RelatedSupplierSerializer(many=True))
    def get_related_suppliers(self, person):
        return RelatedSupplierSerializer(self._network(person)[0][0], many=True).data

    @extend_schema_field(serializers.IntegerField(help_text='All related suppliers; the list is capped.'))
    def get_related_supplier_count(self, person):
        return self._network(person)[0][1]

    @extend_schema_field(SharedCustomerSerializer(many=True))
    def get_shared_customers(self, person):
        return SharedCustomerSerializer(self._network(person)[1][0], many=True).data

    @extend_schema_field(serializers.IntegerField(help_text='All shared customers; the list is capped.'))
    def get_shared_customer_count(self, person):
        return self._network(person)[1][1]

    @extend_schema_field(PersonCompanyCardSerializer(many=True))
    def get_companies(self, person):
        return PersonCompanyCardSerializer(self._companies(person)[:self.COMPANY_LIMIT], many=True).data

    @extend_schema_field(serializers.IntegerField(help_text='All companies behind saved roles; the list is capped.'))
    def get_company_count(self, person):
        return len(self._companies(person))

    @extend_schema_field(serializers.IntegerField(
        help_text='Active saved groups linking this verified person to a member company by director/owner evidence.'))
    def get_related_group_count(self, person):
        return person_group_counts([person]).get(person.pk, 0)

    @extend_schema_field(serializers.IntegerField())
    def get_same_name_count(self, person):
        if not person.full_name.strip():
            return 0
        return PersonIdentity.objects.filter(full_name__iexact=person.full_name).exclude(pk=person.pk).count()

    @extend_schema_field(serializers.IntegerField())
    def get_pending_match_count(self, person):
        return IdentityCandidate.objects.filter(Q(left__person=person) | Q(right__person=person), status='pending').count()


class PersonCompanyPreviewSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    roles = serializers.ListField(child=serializers.ChoiceField(choices=['director', 'owner']),
        help_text='Saved role kinds behind this company preview; a director is not an owner.')
    region = serializers.CharField(help_text='Saved company region (may be empty).')


class PersonRoleContextSerializer(serializers.Serializer):
    has_current_role = serializers.BooleanField()
    company_count = serializers.IntegerField()
    role_count = serializers.IntegerField(help_text='Saved role records behind company_count (current ones when any).')
    companies = PersonCompanyPreviewSerializer(many=True)
    related_group_count = serializers.IntegerField(
        help_text='Active saved groups linking this verified person to a member company by director/owner evidence.')


class PersonDirectorySerializer(PersonSerializer):
    role_context = serializers.SerializerMethodField()

    class Meta(PersonSerializer.Meta):
        fields = PersonSerializer.Meta.fields + ['role_context']

    @extend_schema_field(PersonRoleContextSerializer)
    def get_role_context(self, person):
        roles = [*person._directory_directorships, *person._directory_ownerships]
        current = [role for role in roles if role.is_current]
        chosen = current or roles
        companies = {role.supplier_id: role.supplier.name for role in chosen}
        regions = {role.supplier_id: role.supplier.region or '' for role in chosen}
        kinds = {}
        for role in chosen:
            kinds.setdefault(role.supplier_id, set()).add('owner' if isinstance(role, Ownership) else 'director')
        ordered = sorted(companies.items(), key=lambda pair: (pair[1], pair[0]))
        return {'has_current_role': bool(current), 'company_count': len(companies),
                'role_count': len(chosen),
                'related_group_count': self.context.get('group_counts', {}).get(person.pk, 0),
                'companies': [{'id': pk, 'name': name, 'roles': sorted(kinds[pk]), 'region': regions[pk]}
                              for pk, name in ordered[:2]]}


class ContractVersionSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=20, decimal_places=2, coerce_to_string=True, read_only=True)
    source_url = serializers.URLField(source='goszakup_url', read_only=True, allow_null=True)

    class Meta:
        model = Contract
        fields = ['id', 'contract_number', 'kind', 'version', 'contract_date', 'amount', 'is_current_version',
                  'source_url']
        read_only_fields = fields


class ContractItemSerializer(serializers.ModelSerializer):
    quantity = serializers.DecimalField(max_digits=20, decimal_places=3, coerce_to_string=True, read_only=True, allow_null=True)
    unit_price = serializers.DecimalField(max_digits=20, decimal_places=2, coerce_to_string=True, read_only=True, allow_null=True)
    amount = serializers.DecimalField(max_digits=20, decimal_places=2, coerce_to_string=True, read_only=True, allow_null=True)

    class Meta:
        model = ContractItem
        fields = ['position', 'ktru', 'name', 'quantity', 'unit', 'unit_price', 'amount']
        read_only_fields = fields


class ContractSerializer(serializers.ModelSerializer):
    supplier = CompanySerializer(read_only=True)
    customer = CompanySerializer(read_only=True, allow_null=True)
    amount = serializers.DecimalField(max_digits=20, decimal_places=2, coerce_to_string=True, read_only=True,
        help_text="This registry record's amount: for an amendment, the contract total after it.")
    family_amount = serializers.DecimalField(source='_api_family_amount', max_digits=20, decimal_places=2,
        coerce_to_string=True, read_only=True,
        help_text='Contract total after the latest saved amendment (the latest saved version of the family).')
    amendment_count = serializers.IntegerField(source='_api_amendment_count', read_only=True,
        help_text='Saved amendments of the family; amounts are never summed across versions.')
    details_loaded = serializers.SerializerMethodField(help_text='The contract card (subject, kind) has been read.')
    source_url = serializers.URLField(source='goszakup_url', read_only=True, allow_null=True)
    source_observation_id = serializers.IntegerField(source='_api_observation_id', read_only=True, allow_null=True)
    source_observed_at = serializers.DateTimeField(source='_api_observed_at', read_only=True, allow_null=True)

    class Meta:
        model = Contract
        fields = ['id', 'contract_number', 'contract_gos_id', 'tender_id', 'title', 'subject', 'subject_kk',
                  'subject_type', 'procurement_method', 'kind', 'version', 'family_number', 'details_loaded',
                  'amount', 'family_amount', 'amendment_count',
                  'contract_date', 'winner', 'supplier', 'customer', 'customer_name', 'customer_bin',
                  'source_url', 'source_observation_id', 'source_observed_at', 'created_at']
        read_only_fields = fields

    def get_details_loaded(self, contract) -> bool:
        return contract.details_observation_id is not None


class ContractDetailSerializer(ContractSerializer):
    versions = serializers.SerializerMethodField(help_text='Every saved version of the family, oldest first.')
    items = ContractItemSerializer(many=True, read_only=True)

    class Meta(ContractSerializer.Meta):
        fields = ContractSerializer.Meta.fields + ['versions', 'items']
        read_only_fields = fields

    @extend_schema_field(ContractVersionSerializer(many=True))
    def get_versions(self, contract):
        rows = Contract.objects.filter(family_number=contract.family_number or contract.contract_number) \
            .order_by('version', 'contract_date', 'pk')[:200]
        return ContractVersionSerializer(rows, many=True).data


class EntitySourceReferenceSerializer(serializers.Serializer):
    observation_id = serializers.IntegerField()
    source = serializers.CharField()
    status = serializers.CharField()
    observed_at = serializers.DateTimeField(allow_null=True)
    parser_version = serializers.CharField()
    url = serializers.URLField(allow_null=True)


def observation_reference(observation, company_id):
    if observation is None or observation.supplier_id != company_id:
        return None
    return {'observation_id': observation.pk, 'source': observation.source, 'status': observation.status,
            'observed_at': observation.observed_at if observation.source != 'legacy' else None,
            'parser_version': observation.parser_version,
            'url': safe_source_url(observation.source_url)}


class DirectorshipSerializer(serializers.ModelSerializer):
    company = CompanySerializer(source='supplier', read_only=True)
    observed_since = serializers.SerializerMethodField(help_text=ObservedWindowMixin().fields['observed_since'].help_text)
    observed_since_basis = serializers.SerializerMethodField()
    observed_last = serializers.SerializerMethodField(help_text=ObservedWindowMixin().fields['observed_last'].help_text)
    observed_ended = serializers.SerializerMethodField()

    def _window(self, role):
        cached = getattr(role, '_api_window', None)
        if cached is None:
            cached = role._api_window = role_window(role)
        return cached

    @extend_schema_field(serializers.DateField(allow_null=True))
    def get_observed_since(self, role):
        return self._window(role)['observed_since']

    @extend_schema_field(serializers.ChoiceField(choices=['collection', 'source_record'], allow_null=True))
    def get_observed_since_basis(self, role):
        return self._window(role)['observed_since_basis']

    @extend_schema_field(serializers.DateField(allow_null=True))
    def get_observed_last(self, role):
        return self._window(role)['observed_last']

    @extend_schema_field(serializers.BooleanField())
    def get_observed_ended(self, role):
        return self._window(role)['observed_ended']
    person = PersonSerializer(source='person_identity', read_only=True, allow_null=True)
    observed_name = serializers.CharField(source='director.full_name', read_only=True)
    identity_verified = serializers.SerializerMethodField()
    currently_applicable = serializers.SerializerMethodField()
    temporal_status = serializers.SerializerMethodField()
    source_reference = serializers.SerializerMethodField()

    class Meta:
        model = Directorship
        fields = ['id', 'company', 'person', 'observed_name', 'identity_status', 'identity_verified',
                  'is_current', 'currently_applicable', 'temporal_status', 'start_date', 'end_date', 'observed_from', 'observed_until',
                  'observed_since', 'observed_since_basis', 'observed_last', 'observed_ended',
                  'source', 'source_reference']
        read_only_fields = fields

    @extend_schema_field(serializers.BooleanField())
    def get_identity_verified(self, role):
        observation = role.source_observation
        if observation and not isinstance(observation.normalized_values, dict):
            return False
        return is_confirmed_role(role)

    @extend_schema_field(serializers.BooleanField(allow_null=True,
        help_text='Known current legal interval uses [start_date, end_date); missing legal bounds yield null unless already outside a known bound.'))
    def get_currently_applicable(self, role):
        today = timezone.localdate()
        if not role.is_current or (role.start_date is not None and role.start_date > today) or (
                role.end_date is not None and role.end_date <= today):
            return False
        if role.start_date is None or role.end_date is None:
            return None
        return True

    @extend_schema_field(serializers.ChoiceField(choices=['unknown', 'in_period', 'not_in_period', 'observed_inactive']))
    def get_temporal_status(self, role):
        if not role.is_current:
            return 'observed_inactive'
        applicable = self.get_currently_applicable(role)
        return 'unknown' if applicable is None else 'in_period' if applicable else 'not_in_period'

    @extend_schema_field(EntitySourceReferenceSerializer(allow_null=True))
    def get_source_reference(self, role):
        result = observation_reference(role.source_observation, role.supplier_id)
        return EntitySourceReferenceSerializer(result).data if result else None


class OwnershipSerializer(DirectorshipSerializer):
    observed_name = serializers.CharField(source='owner.full_name', read_only=True)
    share_percent = serializers.DecimalField(max_digits=5, decimal_places=2, coerce_to_string=True, allow_null=True, read_only=True)

    class Meta(DirectorshipSerializer.Meta):
        model = Ownership
        fields = DirectorshipSerializer.Meta.fields + ['share_percent']
        read_only_fields = fields

    @extend_schema_field(serializers.BooleanField())
    def get_identity_verified(self, role):
        return confirmed_owner(role)


def contract_aggregate(field, value):
    # One row per contract family: the latest version carries the amended total.
    rows = Contract.objects.current().filter(**{field: OuterRef('pk')}).order_by().values(field)
    return rows.annotate(result=value).values('result')


@extend_schema_view(get=extend_schema(summary='List companies', parameters=[CompanyQuerySerializer], tags=['Companies']))
class CompanyListView(ApiListView):
    serializer_class = CompanyDirectorySerializer
    query_serializer_class = CompanyQuerySerializer

    def paginate_queryset(self, queryset):
        page = super().paginate_queryset(queryset)
        self.row_facts = company_row_facts(list(page) if page is not None else [])
        return page

    def get_serializer_context(self):
        return {**super().get_serializer_context(), 'row_facts': getattr(self, 'row_facts', {})}

    def get_queryset(self):
        query = getattr(self, 'query', {})
        money = DecimalField(max_digits=24, decimal_places=2)
        queryset = Supplier.objects.annotate(
            _api_supplier_count=Coalesce(Subquery(contract_aggregate('supplier', Count('pk')),
                                                  output_field=IntegerField()), 0),
            _api_supplier_total=Coalesce(Subquery(contract_aggregate('supplier', Sum('amount')), output_field=money),
                                         Value(Decimal('0.00')), output_field=money),
            _api_customer_count=Coalesce(Subquery(contract_aggregate('customer', Count('pk')),
                                                  output_field=IntegerField()), 0),
            contract_total=F('_api_supplier_total'))
        if 'profile_status' in query:
            queryset = company_profile_scope(queryset, checked=query['profile_status'] == 'checked')
        for field in ('bin', 'is_supplier', 'is_customer'):
            if field in query:
                queryset = queryset.filter(**{field: query[field]})
        if query.get('search'):
            queryset = queryset.filter(Q(name__icontains=query['search']) | Q(bin__icontains=query['search']))
        return queryset.order_by(query.get('ordering', 'name'), 'pk')


@extend_schema_view(get=extend_schema(summary='Read one company', tags=['Companies']))
class CompanyDetailView(ApiDetailView):
    serializer_class = CompanyDetailSerializer
    query_serializer_class = EmptyQuerySerializer
    queryset = Supplier.objects.prefetch_related(Prefetch('kgd_states', queryset=CompanyKgdState.objects.select_related(
        'latest_observation', 'last_successful_observation'), to_attr='_api_kgd_states'),
        Prefetch('selected_facts', queryset=SelectedFact.objects.select_related('observation'), to_attr='_api_selected_facts'))

    def get_serializer_context(self):
        context = super().get_serializer_context()
        company_id = self.kwargs.get(self.lookup_url_kwarg or self.lookup_field)
        if company_id is not None and str(company_id).isdigit():
            context['related_group_count'] = related_group_count(int(company_id))
        return context


security_log = logging.getLogger('iz2.security')


class CompanyContactsSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = ['id', 'phone', 'email']
        read_only_fields = fields


@extend_schema_view(get=extend_schema(summary='Read company contacts (staff)', tags=['Companies'],
    description='Phone and email of one company. Staff only; every read is logged with the account and company.'))
class CompanyContactsView(ApiDetailView):
    permission_classes = [IsAdminUser]
    serializer_class = CompanyContactsSerializer
    query_serializer_class = EmptyQuerySerializer
    queryset = Supplier.objects.only('id', 'phone', 'email')

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        security_log.info('contacts_read user=%s company=%s', request.user.pk, response.data['id'])
        return response


def related_group_count(company_id):
    """Active saved groups whose current graph lists this company (GET only)."""
    from apps.graph.models import RiskCluster
    member_lists = RiskCluster.objects.filter(is_active=True, current_snapshot__isnull=False).values_list(
        'current_snapshot__member_ids', flat=True)
    return sum(1 for members in member_lists if str(company_id) in {str(value) for value in members or ()})


@extend_schema_view(get=extend_schema(summary='List people', parameters=[PersonQuerySerializer], tags=['People']))
class PersonListView(ApiListView):
    serializer_class = PersonDirectorySerializer
    query_serializer_class = PersonQuerySerializer

    def paginate_queryset(self, queryset):
        page = super().paginate_queryset(queryset)
        self.group_counts = person_group_counts(list(page) if page is not None else [])
        return page

    def get_serializer_context(self):
        return {**super().get_serializer_context(), 'group_counts': getattr(self, 'group_counts', {})}

    def get_queryset(self):
        query = getattr(self, 'query', {})
        queryset = PersonIdentity.objects.all()
        if 'is_verified' in query:
            queryset = queryset.filter(is_verified=query['is_verified'])
        if 'has_current_role' in query:
            queryset = person_role_scope(queryset, current=query['has_current_role'])
        if query.get('search'):
            queryset = queryset.filter(full_name__icontains=query['search'])
        return queryset.order_by(query.get('ordering', 'full_name'), 'pk').prefetch_related(
            Prefetch('directorship_set', queryset=Directorship.objects.select_related('supplier'),
                     to_attr='_directory_directorships'),
            Prefetch('ownership_set', queryset=Ownership.objects.select_related('supplier'),
                     to_attr='_directory_ownerships'))


@extend_schema_view(get=extend_schema(summary='Read one person', tags=['People']))
class PersonDetailView(ApiDetailView):
    serializer_class = PersonDetailSerializer
    query_serializer_class = EmptyQuerySerializer
    queryset = PersonIdentity.objects.all()


def contract_queryset():
    latest = SourceObservation.objects.filter(contract_id=OuterRef('pk'), supplier_id=OuterRef('supplier_id'),
        status='success', subject_key__startswith='contract:').order_by('-observed_at', '-pk')
    family = Contract.objects.filter(family_number=OuterRef('family_number')).order_by()
    money = DecimalField(max_digits=20, decimal_places=2)
    return Contract.objects.select_related('supplier', 'customer').annotate(
        _api_observation_id=Subquery(latest.values('pk')[:1]),
        _api_observed_at=Subquery(latest.exclude(source='legacy').values('observed_at')[:1]),
        _api_family_amount=Coalesce(Subquery(family.filter(is_current_version=True).values('amount')[:1],
                                             output_field=money), F('amount'), output_field=money),
        _api_amendment_count=Coalesce(Subquery(family.filter(kind=Contract.Kind.AMENDMENT).values('family_number')
            .annotate(total=Count('pk')).values('total'), output_field=IntegerField()), 0))


@extend_schema_view(get=extend_schema(summary='List contracts', parameters=[ContractQuerySerializer], tags=['Contracts']))
class ContractListView(ApiListView):
    serializer_class = ContractSerializer
    query_serializer_class = ContractQuerySerializer

    def get_queryset(self):
        query = getattr(self, 'query', {})
        queryset = contract_queryset()
        if query.get('versions', 'family') == 'family':
            queryset = queryset.heads()
        for field in ('supplier_id', 'customer_id', 'winner'):
            if field in query:
                queryset = queryset.filter(**{field: query[field]})
        if query.get('date_from'):
            queryset = queryset.filter(contract_date__gte=query['date_from'])
        if query.get('date_to'):
            queryset = queryset.filter(contract_date__lte=query['date_to'])
        if query.get('search'):
            queryset = queryset.filter(Q(title__icontains=query['search']) | Q(contract_number__icontains=query['search'])
                                       | Q(subject__icontains=query['search']) | Q(subject_kk__icontains=query['search'])
                                       | Q(tender_id__icontains=query['search']))
        ordering = query.get('ordering', '-contract_date')
        if query.get('versions', 'family') == 'family' and ordering.lstrip('-') == 'amount':
            ordering = ordering.replace('amount', '_api_family_amount')
        return queryset.order_by(ordering, 'pk')


@extend_schema_view(get=extend_schema(summary='Read one contract', tags=['Contracts']))
class ContractDetailView(ApiDetailView):
    serializer_class = ContractDetailSerializer
    query_serializer_class = EmptyQuerySerializer
    queryset = contract_queryset().prefetch_related('items')


class RoleListView(ApiListView):
    query_serializer_class = RoleQuerySerializer
    role_model = None
    role_related_name = None

    def get_queryset(self):
        query = getattr(self, 'query', {})
        queryset = self.role_model.objects.select_related('supplier', self.role_related_name, 'person_identity', 'source_observation')
        for parameter, field in (('company_id', 'supplier_id'), ('person_id', 'person_identity_id'), ('is_current', 'is_current')):
            if parameter in query:
                queryset = queryset.filter(**{field: query[parameter]})
        if query.get('search'):
            queryset = queryset.filter(Q(supplier__name__icontains=query['search']) | Q(supplier__bin__icontains=query['search'])
                                       | Q(**{self.role_related_name + '__full_name__icontains': query['search']}))
        return queryset.order_by(query.get('ordering', 'id'), 'pk')


@extend_schema_view(get=extend_schema(summary='List director roles', parameters=[RoleQuerySerializer], tags=['People']))
class DirectorshipListView(RoleListView):
    serializer_class = DirectorshipSerializer
    role_model = Directorship
    role_related_name = 'director'


@extend_schema_view(get=extend_schema(summary='List owner roles', parameters=[RoleQuerySerializer], tags=['People']))
class OwnershipListView(RoleListView):
    serializer_class = OwnershipSerializer
    role_model = Ownership
    role_related_name = 'owner'
