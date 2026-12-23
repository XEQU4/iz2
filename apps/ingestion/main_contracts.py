"""Load main contracts that are known only through a saved amendment.

An amendment's card names its main contract's registry number and links its
card. When the main contract itself was signed before the saved period, the
family has no main record: the registry history shows the amendment only. This
stage reads the main contract's card (amount, signing date, subject, kind), its
party page (supplier and customer identifiers) and its units tab, three requests
per main contract, and saves it only when its number, kind and both parties match
the amendment.

The main contract joins the family as its head (history and display); the
amendment stays the current version, so family sums are unchanged. A save that
would change the family's current version is refused and rolled back.
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.contracts.families import number_family
from apps.contracts.models import Contract
from .contract_details import HOST_ERRORS, MAX_RETRY_SECONDS, apply_details
from .dto import ResultStatus, SourceResult
from .errors import SourceError
from .leases import LeaseLost, RunLease
from .models import IngestionIssue, IngestionRun, SourceObservation
from .normalizers import normalize_bin
from .observations import record_observation
from .parsers.contract_details import NOT_FOUND, card_url

SOURCE = 'goszakup_main_contracts'
VERSION = 'main-1.0'
MODE = 'main_contracts'
# A confirmed source state: the next check waits for the refresh period.
SETTLED = ('contract_details_identity_mismatch', 'contract_details_main_mismatch',
           'main_contract_supplier_mismatch', 'main_contract_customer_mismatch', 'main_contract_kind_mismatch',
           'main_contract_number_unexpected', 'main_contract_date_after_amendment',
           'main_contract_would_change_current')


def subject_key(main_gos_id):
    return f'main-contract:{main_gos_id}'


def candidates():
    """One read amendment per missing main contract: the family's current version."""
    known_ids = Contract.objects.exclude(contract_gos_id=None).values('contract_gos_id')
    rows = (Contract.objects.filter(kind=Contract.Kind.AMENDMENT, details_observation__isnull=False)
            .exclude(main_gos_id=None).exclude(main_gos_id__in=known_ids)
            .select_related('supplier', 'customer').order_by('-is_current_version', '-version', '-contract_date', 'pk'))
    existing = set(Contract.objects.filter(contract_number__in=rows.values('family_number'))
                   .values_list('contract_number', flat=True))
    chosen = {}
    for row in rows:
        if row.family_number and row.family_number not in existing:
            chosen.setdefault(row.main_gos_id, row)
    return chosen


def due_mains(now=None, limit=None):
    """Missing main contracts not yet tried first; failures wait with a growing delay."""
    now = now or timezone.now()
    chosen = candidates()
    history = {}
    for row in (SourceObservation.objects.filter(source=SOURCE, subject_key__in=[subject_key(key) for key in chosen])
                .order_by('observed_at', 'pk').values('subject_key', 'observed_at', 'status', 'error_code')):
        history.setdefault(row['subject_key'], []).append(row)
    waiting = []
    for main_gos_id, amendment in chosen.items():
        attempts = history.get(subject_key(main_gos_id), [])
        if attempts:
            last = attempts[-1]
            if last['status'] == ResultStatus.NOT_FOUND or last['error_code'] in SETTLED:
                delay = settings.BACKGROUND_REFRESH_DAYS * 86400
            else:
                failed = sum(1 for row in attempts if row['status'] != ResultStatus.SUCCESS)
                delay = min(settings.BACKGROUND_RETRY_SECONDS * 2 ** min(max(failed - 1, 0), 5), MAX_RETRY_SECONDS)
            if last['observed_at'] > now - timedelta(seconds=delay):
                continue
        waiting.append((attempts[-1]['observed_at'] if attempts else None, -amendment.contract_date.toordinal(),
                        main_gos_id, amendment))
    waiting.sort(key=lambda row: (row[0] is not None, row[0] or now, row[1], row[2]))
    selected = [(main_gos_id, amendment) for _, _, main_gos_id, amendment in waiting]
    return selected[:limit] if limit is not None else selected


def progress():
    """Counts for the collection status page."""
    chosen = candidates()
    loaded = (SourceObservation.objects.filter(source=SOURCE, status=ResultStatus.SUCCESS,
                                         subject_key__startswith='main-contract:').values('subject_key').distinct())
    attempted = set(SourceObservation.objects.filter(source=SOURCE, subject_key__in=[subject_key(key) for key in chosen])
                    .values_list('subject_key', flat=True))
    return {'missing': len(chosen), 'loaded': loaded.count(), 'waiting_retry': len(attempted),
            'not_attempted': len(chosen) - len(attempted)}


def check(amendment, details, parties):
    """Refusal code when the read main contract does not belong to this family, else None."""
    if details['kind'] != Contract.Kind.MAIN:
        return 'main_contract_kind_mismatch'
    if number_family(details['contract_number'])[1] != 0:
        return 'main_contract_number_unexpected'
    if details['total_amount'] is None or details['sign_date'] is None:
        return 'main_contract_fields_missing'
    if details['sign_date'] > amendment.contract_date:
        return 'main_contract_date_after_amendment'
    if normalize_bin(parties['supplier_bin']) != amendment.supplier.bin:
        return 'main_contract_supplier_mismatch'
    if amendment.customer is None or normalize_bin(parties['customer_bin']) != amendment.customer.bin:
        return 'main_contract_customer_mismatch'
    return None


class Refused(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def save_main(run, amendment, main_gos_id, details, parties):
    """Save the main contract and its card details; the family's current version must not change."""
    from .services import save_contract

    family = amendment.family_number
    current = set(Contract.objects.filter(family_number=family, is_current_version=True).values_list('pk', flat=True))
    raw = {'contract_number': details['contract_number'], 'contract_gos_id': main_gos_id,
           'supplier_bin': parties['supplier_bin'], 'customer_bin': parties['customer_bin'],
           'amount': details['total_amount'], 'sign_date': details['sign_date'],
           'subject': details['actual_method'] or details['planned_method'] or details['subject'],
           'purchase_number': details['announcement_number']}
    item = {**raw, 'supplier_name': amendment.supplier.name,
            'customer_name': amendment.customer_name or amendment.customer.name, '_raw': raw}
    contract = save_contract(run, item, source=SOURCE, parser_version=VERSION, company_names=False)
    apply_details(run, contract, details)
    if contract.family_number != family:
        raise Refused('main_contract_family_mismatch')
    after = set(Contract.objects.filter(family_number=family, is_current_version=True).values_list('pk', flat=True))
    if after != current:
        raise Refused('main_contract_would_change_current')
    return contract


def record_failure(run, amendment, main_gos_id, code):
    status = (ResultStatus.NOT_FOUND if code == NOT_FOUND else
              ResultStatus.INVALID if code.startswith(('contract_', 'main_contract_')) else ResultStatus.UNAVAILABLE)
    result = SourceResult(SOURCE, subject_key(main_gos_id), status, parser_version=VERSION,
                          source_url=card_url(main_gos_id), error_code=code)
    record_observation(run, result, amendment.supplier, amendment)
    row, _ = IngestionIssue.objects.get_or_create(run=run, source=SOURCE, subject_key=subject_key(main_gos_id),
                                                  stage=MODE, defaults={'error_code': code})
    row.error_code, row.resolved = code, False
    row.save(update_fields=['error_code', 'resolved'])


def read_main(provider, amendment, main_gos_id):
    """Card, then parties (a mismatch stops before the units request), then units."""
    details = provider.contract_details.card(main_gos_id, amendment.family_number)
    parties = provider.contracts.parse_bin_data(main_gos_id)
    code = check(amendment, details, parties)
    if code:
        raise Refused(code)
    details['items'] = provider.contract_details.units(main_gos_id)
    details['items_complete'] = True
    return details, parties


def collect_main_contracts(provider, *, limit):
    """Load up to `limit` due main contracts; host-level refusals stop the slice."""
    lease = RunLease.acquire()
    run = None
    counts = {'checked': 0, 'saved': 0, 'failed': 0}
    try:
        run = IngestionRun.objects.create(mode=MODE, stage=MODE, options={'total': limit})
        lease.attach(run)
        for main_gos_id, amendment in due_mains(limit=limit):
            lease.heartbeat()
            try:
                details, parties = read_main(provider, amendment, main_gos_id)
            except (SourceError, Refused) as error:
                if error.code == 'source_request_budget_exhausted':
                    break
                if error.code in HOST_ERRORS:
                    with transaction.atomic():
                        lease.ensure_owned()
                        IngestionIssue.objects.get_or_create(run=run, source=SOURCE, subject_key='host', stage=MODE,
                                                             defaults={'error_code': error.code})
                    run.error_code = error.code
                    break
                with transaction.atomic():
                    lease.ensure_owned()
                    record_failure(run, amendment, main_gos_id, error.code)
                counts['failed'] += 1
            else:
                try:
                    with transaction.atomic():
                        lease.ensure_owned()
                        contract = save_main(run, amendment, main_gos_id, details, parties)
                        record_observation(run, SourceResult(
                            SOURCE, subject_key(main_gos_id), ResultStatus.SUCCESS,
                            data={'contract_number': contract.contract_number, 'contract_gos_id': main_gos_id},
                            raw={'contract_number': contract.contract_number, 'contract_gos_id': main_gos_id},
                            parser_version=VERSION, source_url=card_url(main_gos_id)), contract.supplier, contract)
                        IngestionIssue.objects.filter(source=SOURCE, subject_key=subject_key(main_gos_id),
                                                      resolved=False).update(resolved=True)
                    counts['saved'] += 1
                except LeaseLost:
                    raise
                except Exception as error:
                    code = error.code if isinstance(error, Refused) else 'main_contract_invalid_data'
                    with transaction.atomic():
                        lease.ensure_owned()
                        record_failure(run, amendment, main_gos_id, code)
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
            run.error_code, run.finished_at, run.counters = 'main_contracts_failed', timezone.now(), counts
            run.save()
        return run
    finally:
        lease.release()
