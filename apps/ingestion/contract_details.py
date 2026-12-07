"""Background enrichment of saved contracts from their public card and units tab.

Each saved registry record is read once (two requests: card and units). The
card gives the real subject, the main contract/amendment kind and the main
contract's registry number; the units tab gives the subject lines. Failures are
saved as observations and retried with a growing delay; a record is never
re-read once it has a successful observation of the current parser version.
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import F, OuterRef, Subquery
from django.utils import timezone

from apps.contracts.families import number_family, refresh_families
from apps.contracts.models import Contract, ContractItem
from .dto import ResultStatus, SourceResult
from .errors import SourceError
from .leases import LeaseLost, RunLease
from .models import IngestionIssue, IngestionRun, SourceObservation
from .observations import record_observation
from .parsers.contract_details import NOT_FOUND, SOURCE, VERSION, ContractDetailsParser, card_url

MODE = 'contract_details'
# Responses that say nothing about this record: the stage pauses, the record waits.
HOST_ERRORS = ('source_http_401', 'source_http_403', 'source_challenge_or_rate_limit',
               'source_request_budget_exhausted', 'source_batch_circuit_open', 'source_url_not_allowed')
MAX_RETRY_SECONDS = 7 * 86400


def subject_key(contract):
    return f'contract-details:{contract.contract_gos_id}'


def due_contracts(now=None, limit=None):
    """Saved records without current details; failures wait with a growing delay."""
    now = now or timezone.now()
    attempts = SourceObservation.objects.filter(source=SOURCE, contract_id=OuterRef('pk'))
    latest = attempts.order_by('-observed_at', '-pk')
    rows = (Contract.objects.exclude(contract_gos_id=None)
            .exclude(details_observation__parser_version=VERSION)
            .annotate(last_attempt=Subquery(latest.values('observed_at')[:1]),
                      last_status=Subquery(latest.values('status')[:1])))
    selected = []
    for row in rows.order_by(F('last_attempt').asc(nulls_first=True), '-contract_date', 'pk').only(
            'pk', 'contract_gos_id', 'contract_number', 'family_number'):
        if row.last_attempt is not None and row.last_status == ResultStatus.NOT_FOUND:
            # The portal does not publish this card: check again after the refresh period.
            if row.last_attempt > now - timedelta(days=settings.BACKGROUND_REFRESH_DAYS):
                continue
        elif row.last_attempt is not None:
            failed = SourceObservation.objects.filter(source=SOURCE, contract=row).exclude(status='success').count()
            delay = min(settings.BACKGROUND_RETRY_SECONDS * 2 ** min(max(failed - 1, 0), 5), MAX_RETRY_SECONDS)
            if row.last_attempt > now - timedelta(seconds=delay):
                continue
        selected.append(row)
        if limit is not None and len(selected) >= limit:
            break
    return selected


def progress():
    """Counts for the collection status page."""
    with_id = Contract.objects.exclude(contract_gos_id=None)
    done = with_id.filter(details_observation__parser_version=VERSION)
    attempted = with_id.filter(pk__in=SourceObservation.objects.filter(source=SOURCE).values('contract_id'))
    return {'contracts': with_id.count(), 'read': done.count(),
            'waiting_retry': attempted.exclude(pk__in=done.values('pk')).count(),
            'not_attempted': with_id.exclude(pk__in=attempted.values('pk')).count(),
            'not_published': with_id.exclude(pk__in=done.values('pk')).filter(pk__in=SourceObservation.objects.filter(
                source=SOURCE, status=ResultStatus.NOT_FOUND).values('contract_id')).count(),
            'items': ContractItem.objects.count()}


def apply_details(run, contract, details):
    """Save one successful card/units read; returns the observation."""
    result = SourceResult(SOURCE, subject_key(contract), ResultStatus.SUCCESS, data=details, raw=details,
                          parser_version=VERSION, source_url=card_url(contract.contract_gos_id))
    observation = record_observation(run, result, contract.supplier, contract)
    old_family = contract.family_number or contract.contract_number
    _, version = number_family(contract.contract_number)
    contract.kind = details['kind']
    contract.version = version
    contract.family_number = details['main_number'] if details['kind'] == Contract.Kind.AMENDMENT else contract.contract_number
    contract.main_gos_id = details['main_gos_id']
    contract.subject = details['subject'][:1000]
    contract.subject_kk = details['subject_kk'][:1000]
    contract.subject_type = details['subject_type']
    if details['actual_method']:
        contract.procurement_method = details['actual_method']
    contract.title = contract.subject or contract.procurement_method or contract.title
    contract.details_observation = observation
    contract.full_clean(validate_unique=False, validate_constraints=False)
    contract.save(update_fields=['kind', 'version', 'family_number', 'main_gos_id', 'subject', 'subject_kk',
                                 'subject_type', 'procurement_method', 'title', 'details_observation'])
    ContractItem.objects.filter(contract=contract).delete()
    ContractItem.objects.bulk_create([ContractItem(contract=contract, observation=observation, **item)
                                      for item in details['items']])
    refresh_families({old_family, contract.family_number})
    return observation


def record_failure(run, contract, code):
    status = (ResultStatus.NOT_FOUND if code == NOT_FOUND else
              ResultStatus.INVALID if code.startswith('contract_') else ResultStatus.UNAVAILABLE)
    result = SourceResult(SOURCE, subject_key(contract), status, parser_version=VERSION,
                          source_url=card_url(contract.contract_gos_id), error_code=code)
    record_observation(run, result, contract.supplier, contract)
    row, _ = IngestionIssue.objects.get_or_create(run=run, source=SOURCE, subject_key=subject_key(contract),
                                                  stage='contract_details', defaults={'error_code': code})
    row.error_code, row.resolved = code, False
    row.save(update_fields=['error_code', 'resolved'])


def collect_contract_details(provider, *, limit):
    """Read up to `limit` due records; host-level refusals stop the slice."""
    lease = RunLease.acquire()
    run = None
    counts = {'checked': 0, 'saved': 0, 'failed': 0}
    try:
        run = IngestionRun.objects.create(mode=MODE, stage='contract_details', options={'total': limit})
        lease.attach(run)
        parser = getattr(provider, 'contract_details', None) or ContractDetailsParser(provider.transport)
        for contract in due_contracts(limit=limit):
            lease.heartbeat()
            contract = Contract.objects.select_related('supplier').get(pk=contract.pk)
            try:
                details = parser.fetch(contract.contract_gos_id, contract.contract_number)
            except SourceError as error:
                if error.code == 'source_request_budget_exhausted':
                    break
                if error.code in HOST_ERRORS:
                    # Says nothing about this record: pause the stage, keep the record due.
                    with transaction.atomic():
                        lease.ensure_owned()
                        IngestionIssue.objects.get_or_create(run=run, source=SOURCE, subject_key='host',
                            stage='contract_details', defaults={'error_code': error.code})
                    run.error_code = error.code
                    break
                with transaction.atomic():
                    lease.ensure_owned()
                    record_failure(run, contract, error.code)
                counts['failed'] += 1
            else:
                try:
                    with transaction.atomic():
                        lease.ensure_owned()
                        apply_details(run, contract, details)
                        IngestionIssue.objects.filter(source=SOURCE, subject_key=subject_key(contract),
                                                      resolved=False).update(resolved=True)
                    counts['saved'] += 1
                except LeaseLost:
                    raise
                except Exception:
                    with transaction.atomic():
                        lease.ensure_owned()
                        record_failure(run, contract, 'contract_details_invalid_data')
                    counts['failed'] += 1
            counts['checked'] += 1
            with transaction.atomic():
                lease.ensure_owned()
                run.counters = counts.copy()
                run.save(update_fields=['counters', 'updated_at'])
        run.status = 'succeeded' if not (counts['failed'] or run.error_code) else 'partial' if counts['checked'] else 'failed'
        run.stage, run.counters, run.finished_at = 'complete', counts, timezone.now()
        with transaction.atomic():
            lease.ensure_owned()
            run.save()
        return run
    except LeaseLost:
        raise
    except Exception:
        if run is None:
            raise
        with transaction.atomic():
            lease.ensure_owned()
            run.status = 'partial' if counts['checked'] else 'failed'
            run.error_code, run.finished_at, run.counters = 'contract_details_failed', timezone.now(), counts
            run.save()
        return run
    finally:
        lease.release()
