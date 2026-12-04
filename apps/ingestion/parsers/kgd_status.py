"""KGD lists of unreliable taxpayers: inactive, false enterprises, invalid registration, bankrupt.

The official "Search for unreliable taxpayers" API service on portal.kgd.gov.kz
(X-Portal-Token, POST JSON) returns, for an exact identifier, the taxpayer and
its list entries. A successful empty array is a confirmed absence from every
list at that check; any other shape is a source failure, never a clean result.

Only status-list categories are kept: category, report date, act number and act
date. Names, director identifiers and the tax-arrears list amounts are dropped
here; arrears belong to the separate company-specific debt service.
"""
from datetime import datetime

from ..dto import ResultStatus, SourceResult
from ..errors import SourceError
from ..normalizers import normalize_bin

KGD_STATUS_SOURCE = 'kgd_status_lists'
SEARCH_URL = 'https://portal.kgd.gov.kz/services/isnaportal/public/taxpayer-data/search'
DOCUMENTATION_URL = 'https://portal.kgd.gov.kz/en/pages/api-services/unreliable-taxpayers'
# Service category code -> saved category. Other categories (tax-arrears lists,
# missing-address agents) are outside this check and are not stored.
STATUS_CATEGORIES = {
    'PSEUDO_ENTERPRISE_LIST': 'false_enterprise',
    'REGISTRATION_INVALID_LIST': 'registration_invalid',
    'REREGISTRATION_INVALID_LIST': 'reregistration_invalid',
    'INACTIVE_LIST': 'inactive',
    'BANKRUPT_LIST': 'bankrupt',
}
CATEGORIES = tuple(STATUS_CATEGORIES.values())
KGD_STATUS_FIELDS = frozenset({'bin', 'kgd_status_listed', 'kgd_status_entries'})
MAX_RECORDS = 5
MAX_ENTRIES = 100


def _date(value):
    if value in (None, ''):
        return None
    if not isinstance(value, str) or len(value) > 40:
        raise SourceError('kgd_status_date_invalid')
    value = value.strip()
    for pattern, length in (('%Y-%m-%d', 10), ('%Y-%m-%dT%H:%M:%S', 19), ('%d.%m.%Y', 10)):
        try:
            return datetime.strptime(value[:length], pattern).date().isoformat()
        except ValueError:
            continue
    raise SourceError('kgd_status_date_invalid')


def _text(value, limit):
    if value is None:
        return ''
    if not isinstance(value, (str, int)) or len(str(value)) > limit:
        raise SourceError('kgd_status_field_invalid')
    return ' '.join(str(value).split())


def parse_search(payload, bin_number):
    """Saved status-list entries for exactly this identifier; [] is a confirmed absence."""
    bin_number = normalize_bin(bin_number)
    if not isinstance(payload, list) or len(payload) > MAX_RECORDS:
        raise SourceError('kgd_status_structure_invalid')
    entries = set()
    for record in payload:
        if not isinstance(record, dict) or not isinstance(record.get('taxpayerDataList', []), list):
            raise SourceError('kgd_status_structure_invalid')
        if str(record.get('iin') or '').strip() != bin_number:
            # The service searches by the identifier; another code is another taxpayer.
            raise SourceError('kgd_status_identity_mismatch')
        items = record.get('taxpayerDataList') or []
        if len(items) > MAX_ENTRIES:
            raise SourceError('kgd_status_too_large')
        for item in items:
            if not isinstance(item, dict):
                raise SourceError('kgd_status_structure_invalid')
            category = STATUS_CATEGORIES.get(item.get('unreliableTaxpayerDataCategory'))
            if category is None:
                continue
            entries.add((category, _date(item.get('dataReportDate')), _text(item.get('actNumber'), 100),
                         _date(item.get('actCreateDate'))))
    order = {name: index for index, name in enumerate(CATEGORIES)}
    return [{'category': category, 'report_date': report, 'act_number': number, 'act_date': act}
            for category, report, number, act in sorted(
                entries, key=lambda item: (order[item[0]], item[1] or '', item[2], item[3] or ''))]


class KgdStatusParser:
    VERSION = '1.0'

    def __init__(self, transport, *, enabled=False, portal_token=''):
        self.transport = transport
        self.enabled = enabled
        self.portal_token = portal_token

    @property
    def ready(self):
        token = self.portal_token
        return bool(self.enabled and isinstance(token, str) and 16 <= len(token) <= 512
                    and token.isprintable() and not any(character.isspace() for character in token))

    def fetch(self, bin_number):
        bin_number = normalize_bin(bin_number)
        subject = f'company:{bin_number}'

        def result(status, code='', data=None):
            return SourceResult(KGD_STATUS_SOURCE, subject, status, data=data or {}, raw=data or {},
                                parser_version=self.VERSION, source_url=DOCUMENTATION_URL, error_code=code)

        if not self.enabled:
            return result(ResultStatus.NOT_CHECKED, 'kgd_checks_disabled')
        if not self.ready:
            return result(ResultStatus.NOT_CHECKED, 'kgd_portal_token_missing')
        try:
            payload = self.transport.post_json(SEARCH_URL, {'taxPayerCode': bin_number, 'language': 'rus'},
                                               headers={'X-Portal-Token': self.portal_token})
            entries = parse_search(payload, bin_number)
        except SourceError as error:
            invalid = any(word in error.code for word in ('invalid', 'mismatch', 'too_large'))
            return result(ResultStatus.INVALID if invalid else ResultStatus.UNAVAILABLE, error.code)
        return result(ResultStatus.SUCCESS, data={'bin': bin_number, 'kgd_status_listed': bool(entries),
                                                  'kgd_status_entries': entries})
