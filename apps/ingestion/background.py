"""Durable bounded collection cycles shared by Celery and the management command."""
import json
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, F, OuterRef, Q, Subquery, Value
from django.db.models.functions import Concat
from django.utils import timezone

from apps.companies.models import Supplier
from apps.core.models import SystemSetting
from .leases import RunLease
from .models import SourceObservation, ContractRetry
from .parsers.companies import AMBIGUOUS_REGISTRY
from .parsers.kgd import LEGAL_TYPES, TAXPAYER_SOURCE
from .providers import SourceProviders

PREFIX = 'background-collection:'


class CycleLease(RunLease):
    KEY = 'background-collection-cycle'


def read_state(stage):
    value = SystemSetting.objects.filter(key=PREFIX + stage).values_list('value', flat=True).first()
    return json.loads(value) if value else {}


def save_state(stage, value):
    SystemSetting.objects.update_or_create(key=PREFIX + stage, defaults={'value': json.dumps(value)})


# A source whose recent results turn invalid or unavailable at these shares is
# flagged: invalid results usually mean a changed page layout, unavailable ones a
# failing host. Small samples are reported but never flagged.
HEALTH_MIN_SAMPLE = 20
HEALTH_INVALID_SHARE = 0.2
HEALTH_UNAVAILABLE_SHARE = 0.5
HEALTH_WINDOWS = {'last_24h': timedelta(hours=24), 'last_7d': timedelta(days=7)}
RESULT_STATUSES = ('success', 'not_found', 'invalid', 'unavailable', 'not_checked')
# Our own per-cycle cap or an already open host circuit: no request was sent, so
# these are deferred attempts, not source results.
DEFERRED_CODES = ('source_request_budget_exhausted', 'source_batch_circuit_open')


def _share(part, total):
    return round(part / total, 3) if total else None


def source_health(now=None):
    """Per-source result shares from fresh (uncached) observations, per window.

    Shares use the window's fresh observations minus deferred ones (no request
    sent) as denominator; an empty denominator gives null shares, not zero.
    Error codes are machine codes only.
    """
    now = now or timezone.now()
    report = {}
    for window, span in HEALTH_WINDOWS.items():
        recent = SourceObservation.objects.filter(observed_at__gte=now - span, from_cache=False)
        rows = recent.values('source').annotate(
            total=Count('id'), deferred=Count('id', filter=Q(error_code__in=DEFERRED_CODES)), **{
                status: Count('id', filter=Q(status=status) & ~Q(error_code__in=DEFERRED_CODES))
                for status in RESULT_STATUSES}).order_by('source')
        codes = {}
        for row in (recent.exclude(error_code='').values('source', 'error_code')
                    .annotate(n=Count('id')).order_by('source', '-n', 'error_code')):
            codes.setdefault(row['source'], [])
            if len(codes[row['source']]) < 3:
                codes[row['source']].append({'code': row['error_code'], 'count': row['n']})
        for row in rows:
            total = row['total'] - row['deferred']
            entry = {'observations': row['total'], 'deferred': row['deferred'], 'attempted': total,
                     **{status: row[status] for status in RESULT_STATUSES},
                     'success_share': _share(row['success'], total),
                     'invalid_share': _share(row['invalid'], total),
                     'unavailable_share': _share(row['unavailable'], total),
                     'top_errors': codes.get(row['source'], []), 'warnings': []}
            if total >= HEALTH_MIN_SAMPLE:
                if entry['invalid_share'] >= HEALTH_INVALID_SHARE:
                    entry['warnings'].append('invalid_share_high')
                if entry['unavailable_share'] >= HEALTH_UNAVAILABLE_SHARE:
                    entry['warnings'].append('unavailable_share_high')
            report.setdefault(row['source'], {})[window] = entry
    return report


def collection_status():
    from apps.contracts.models import Contract
    from .collection import enrichment_backlog
    from .models import CompanyKgdState
    provider = SourceProviders()
    try:
        kgd_ready = provider.kgd_ready
        kgd_counts = {'registration_success': CompanyKgdState.objects.filter(source='kgd_taxpayer',
            last_successful_observation__isnull=False).count(),
            'debt_success': CompanyKgdState.objects.filter(source='kgd_tax_debt', last_successful_observation__isnull=False).count(),
            'portal_configured': kgd_ready,
            'companies_with_debt_credential': Supplier.objects.filter(bin__in=[key for key, value in
                provider.kgd_client().account_tokens.items() if provider.kgd_client()._valid_token(value)]).count() if kgd_ready else 0}
    finally:
        provider.close()
    from .contract_details import progress as details_progress
    from .main_contracts import progress as mains_progress
    return {'latest_cycle': read_state('latest'),
            'sources': {stage: read_state(stage) for stage in ('goszakup_contracts', 'contract_history', 'contract_repair', 'contract_details', 'main_contracts', *SourceProviders.COMPANY_SOURCES, 'kgd', 'kgd_debt', 'ai')},
            'contract_details': details_progress(),
            'main_contracts': mains_progress(),
            'contract_repair': {'unresolved': ContractRetry.objects.filter(resolved_at=None).count()},
            'enrichment_backlog': enrichment_backlog(), 'kgd_coverage': kgd_counts,
            'source_health': source_health(),
            'totals': {'companies': Supplier.objects.count(), 'contracts': Contract.objects.current().count(), 'contract_records': Contract.objects.count()}}


STABLE_ERROR_CODES = (AMBIGUOUS_REGISTRY,)


def due_companies(source, *, version, now, limit=None, refresh_share=0.5):
    """Oldest attempted first; failures wait before retry and never starve new IDs."""
    latest = SourceObservation.objects.filter(supplier_id=OuterRef('pk'), source=source,
        subject_key=Concat(Value('company:'), OuterRef('bin'))).order_by('-observed_at', '-pk')
    companies = Supplier.objects.annotate(
        attempt_time=Subquery(latest.values('observed_at')[:1]),
        attempt_status=Subquery(latest.values('status')[:1]),
        attempt_version=Subquery(latest.values('parser_version')[:1]),
        attempt_error=Subquery(latest.values('error_code')[:1]),
    )
    fresh_cutoff = now - timedelta(days=settings.BACKGROUND_REFRESH_DAYS)
    retry_cutoff = now - timedelta(seconds=settings.BACKGROUND_RETRY_SECONDS)
    # Stable outcomes wait for the refresh period or a new parser version; an
    # ambiguous registry does not change in six hours and costs several requests.
    settled = (Q(attempt_status__in=['success', 'not_found'])
               | Q(attempt_status='invalid', attempt_error__in=STABLE_ERROR_CODES))
    eligible = (Q(attempt_time__isnull=True)
                | Q(attempt_status='success') & ~Q(attempt_version=version)
                | Q(attempt_time__lt=retry_cutoff) & (
                    ~settled | Q(attempt_time__lt=fresh_cutoff) | ~Q(attempt_version=version)))
    # Reserve a share of the batch (half by default) for previously attempted
    # records. A growing stream of new companies must not indefinitely starve
    # expired results and retries; while a profile backlog drains, new companies
    # get three quarters.
    eligible_companies = companies.filter(eligible)
    if limit is None:
        return eligible_companies.order_by(F('attempt_time').asc(nulls_first=True), 'pk')
    old_ids = list(eligible_companies.filter(attempt_time__isnull=False)
        .order_by('attempt_time', 'pk').values_list('pk', flat=True)[:int(limit * refresh_share)])
    other_ids = list(eligible_companies.exclude(pk__in=old_ids)
        .order_by(F('attempt_time').asc(nulls_first=True), 'pk').values_list('pk', flat=True)[:limit - len(old_ids)])
    return companies.filter(pk__in=old_ids + other_ids).order_by(F('attempt_time').asc(nulls_first=True), 'pk')


def registered_subject_type(company):
    """Use explicit saved registration evidence, never a person's name or ID shape."""
    if hasattr(company, 'saved_kgd'):
        prior_data = company.saved_kgd or {}
        registry_data = company.saved_registry or {}
    else:
        prior = company.source_observations.filter(source=TAXPAYER_SOURCE, status='success',
            subject_key=f'company:{company.bin}').order_by('-observed_at', '-pk').first()
        prior_data = prior.normalized_values if prior else {}
        registry = company.source_observations.filter(source='goszakup_supplier', status='success',
            subject_key=f'company:{company.bin}',
            parser_version__in=['2.2', '2.3', '2.5', SourceProviders.version_of('goszakup_supplier')], observed_at__gte=timezone.now() - timedelta(days=7)).order_by('-observed_at', '-pk').first()
        registry_data = registry.normalized_values if registry else {}
    if prior_data.get('bin') != company.bin:
        prior_data = {}
    if registry_data.get('bin') != company.bin:
        registry_data = {}
    if prior_data.get('kgd_taxpayer_type') in LEGAL_TYPES | {'IP'}:
        return prior_data['kgd_taxpayer_type']
    if not registry_data:
        return None
    form = str(registry_data.get('kopf') or '').strip().casefold()
    if form == 'индивидуальное (личное) предпринимательство':
        return 'IP'
    if form in {'товарищество с ограниченной ответственностью', 'акционерное общество',
                'государственное учреждение', 'республиканское государственное предприятие',
                'коммунальное государственное предприятие', 'коммунальное государственное учреждение'}:
        return 'UL'
    return None


def run_background_cycle(*, providers=None):
    from .collection import run_cycle
    return run_cycle(providers=providers)
