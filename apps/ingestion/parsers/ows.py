"""goszakup OWS API client (contracts, participants, register of unscrupulous suppliers).

Off by default. It is used only when GOSZAKUP_USE_OWS is set and a token is
configured (GOSZAKUP_API_TOKEN, issued by the Ministry of Finance on request).
Without both, every caller keeps using the HTML registry parsers.

Shapes follow the public help page https://ows.goszakup.gov.kz/help: list
endpoints return {total, limit, next_page, items} and are paged with
page=next&search_after=<last id>; a missing register entry is a 404 with a
documented JSON error body. The v3 documentation itself was not reachable
(HTTP 403) when this client was written, so the base path is configurable
(GOSZAKUP_OWS_BASE_URL) and must be confirmed on the first live run; see
docs/DATA_READINESS.md. No request in this module is made without a token.

The token travels only in the Authorization header, never in a URL, a saved
source URL or an error code.
"""
import re
from datetime import datetime
from urllib.parse import parse_qs, urlsplit

from ..errors import SourceError
from ..placeholders import real_date
from django.utils import timezone

from ..normalizers import normalize_amount, normalize_bin

OWS_HOST = 'ows.goszakup.gov.kz'
DEFAULT_BASE_URL = f'https://{OWS_HOST}/v3'
VERSION = 'ows-1.0'
# The documented register answer for a supplier that is not listed. A generic
# 404 ("Страница не найдена", a wrong path) must never read as a clean register.
RNU_NOT_FOUND = 'поставщик не найден в реестре'
MAX_PAGE_ITEMS = 500
MAX_RNU_ENTRIES = 50
TOKEN_PATTERN = re.compile(r'[A-Za-z0-9._~+/=-]{16,512}')


def valid_base_url(value):
    parsed = urlsplit(value or '')
    return (parsed.scheme == 'https' and parsed.hostname == OWS_HOST and parsed.port in (None, 443)
            and not (parsed.username or parsed.password or parsed.query or parsed.fragment)
            and re.fullmatch(r'(/v[0-9]+)?', parsed.path.rstrip('/')) is not None)


def _datetime_date(value, code):
    """'2018-02-20 11:34:55' or an ISO timestamp -> date; empty stays None."""
    if value in (None, ''):
        return None
    if not isinstance(value, str) or len(value) > 40:
        raise SourceError(code)
    text = value.strip()
    for pattern, length in (('%Y-%m-%d %H:%M:%S', 19), ('%Y-%m-%dT%H:%M:%S', 19), ('%Y-%m-%d', 10)):
        try:
            return datetime.strptime(text[:length], pattern).date()
        except ValueError:
            continue
    raise SourceError(code)


def _text(value, limit=1000):
    if value is None:
        return ''
    if not isinstance(value, (str, int)) or isinstance(value, bool) or len(str(value)) > limit:
        raise SourceError('ows_field_invalid')
    return ' '.join(str(value).split())


def _identifier(value, code):
    try:
        return normalize_bin(str(value)) if value not in (None, '') else None
    except ValueError:
        raise SourceError(code) from None


def _positive_id(value):
    text = str(value) if isinstance(value, (int, str)) and not isinstance(value, bool) else ''
    if not re.fullmatch(r'[1-9][0-9]{0,17}', text):
        raise SourceError('ows_id_invalid')
    return int(text)


def parse_contract(item):
    """One contract object -> the registry record shape, with both parties' identifiers."""
    if not isinstance(item, dict):
        raise SourceError('ows_contract_invalid')
    number = _text(item.get('contract_number'), 200)
    supplier = _identifier(item.get('supplier_biin'), 'ows_contract_party_invalid')
    customer = _identifier(item.get('customer_bin'), 'ows_contract_party_invalid')
    if not number or not supplier or not customer:
        raise SourceError('ows_contract_invalid')
    value = item.get('contract_sum_wnds')
    try:
        # Money arrives as int or Decimal (the transport parses floats as Decimal);
        # a binary float or a boolean is refused rather than rounded.
        if isinstance(value, (bool, float)):
            raise ValueError('amount_type_invalid')
        amount = normalize_amount(str(value)) if value is not None else None
    except ValueError:
        raise SourceError('ows_contract_amount_invalid') from None
    # sign_date is on detail responses; list items carry only the creation time.
    signed = _datetime_date(item.get('sign_date'), 'ows_contract_date_invalid')
    record = {'contract_gos_id': _positive_id(item.get('id')), 'contract_number': number,
              'supplier_bin': supplier, 'customer_bin': customer, 'amount': amount,
              'sign_date': signed, 'purchase_number': _text(item.get('trd_buy_number_anno'), 200),
              'subject': _text(item.get('description_ru'), 2000)}
    record['_raw'] = {key: item.get(key) for key in (
        'id', 'contract_number', 'supplier_biin', 'customer_bin', 'contract_sum_wnds', 'sign_date',
        'trd_buy_number_anno')}
    return record


def parse_page(payload):
    """A list response -> (items, search_after cursor or None at the end)."""
    if (not isinstance(payload, dict) or not isinstance(payload.get('items'), list)
            or len(payload['items']) > MAX_PAGE_ITEMS or not isinstance(payload.get('next_page'), str)):
        raise SourceError('ows_page_invalid')
    following = payload['next_page']
    if not following:
        return payload['items'], None
    query = parse_qs(urlsplit(following).query)
    cursor = query.get('search_after', [''])[0]
    if query.get('page') != ['next'] or not re.fullmatch(r'[0-9]{1,18}', cursor):
        raise SourceError('ows_page_cursor_invalid')
    return payload['items'], cursor


def parse_rnu(payload, bin_number, today):
    """Register entries for exactly this supplier; [] only from a documented not-found answer."""
    if isinstance(payload, dict) and 'items' in payload:
        items, _ = parse_page(payload)
    elif isinstance(payload, dict):
        items = [payload]
    elif isinstance(payload, list):
        items = payload
    else:
        raise SourceError('rnu_structure_invalid')
    if len(items) > MAX_RNU_ENTRIES:
        raise SourceError('rnu_structure_invalid')
    entries = set()
    for item in items:
        if not isinstance(item, dict) or _identifier(item.get('supplier_biin'), 'rnu_card_identity_invalid') != bin_number:
            raise SourceError('rnu_card_identity_invalid')
        ends = _datetime_date(item.get('end_date'), 'rnu_date_invalid')
        if ends is not None and ends < today:
            # An inclusion whose term has ended is not a current listing.
            continue
        decided = _datetime_date(item.get('court_decision_date'), 'rnu_date_invalid')
        included = _datetime_date(item.get('start_date'), 'rnu_date_invalid')
        entries.add((_text(item.get('customer_name_ru'), 500),
                     _identifier(item.get('customer_biin'), 'rnu_card_identity_invalid') or '',
                     _text(item.get('court_decision'), 200),
                     decided.isoformat() if decided else '', included.isoformat() if included else ''))
    rows = [{'customer_name': name, 'customer_bin': customer, 'decision_number': number,
             'decision_date': decided or None, 'included_at': included or None}
            for name, customer, number, decided, included in sorted(entries, key=lambda row: (row[4], row[2]))]
    return {'bin': bin_number, 'rnu_listed': bool(rows), 'rnu_entry_count': len(rows), 'rnu_entries': rows}


def parse_subject(payload, bin_number):
    """A participant card. It carries no head of organisation, so it cannot replace the HTML card's director."""
    if not isinstance(payload, dict):
        raise SourceError('supplier_fields_invalid')
    identifier = _identifier(payload.get('bin') or payload.get('iin'), 'supplier_card_identity_invalid')
    if identifier != bin_number:
        raise SourceError('supplier_card_identity_mismatch')
    addresses = payload.get('address') or []
    if not isinstance(addresses, list):
        raise SourceError('supplier_fields_invalid')
    legal = next((item for item in addresses if isinstance(item, dict) and str(item.get('address_type')) == '1'),
                 addresses[0] if addresses and isinstance(addresses[0], dict) else {})
    roles = [label for key, label in (('supplier', 'Поставщик'), ('customer', 'Заказчик'),
                                      ('organizer', 'Организатор')) if str(payload.get(key)) == '1']
    registered = real_date(_datetime_date(payload.get('regdate'), 'supplier_fields_invalid'))
    return {'bin': identifier, 'name': _text(payload.get('name_ru'), 500) or None,
            'address': _text(legal.get('address'), 1000) or None, 'kato': _text(legal.get('kato_code'), 20) or None,
            'email': _text(payload.get('email'), 300) or None, 'phone': _text(payload.get('phone'), 100) or None,
            'website': _text(payload.get('website'), 300) or None,
            'registration_date': registered,
            'participant_roles': ', '.join(roles) or None, 'supplier_id': _positive_id(payload.get('pid'))}


class OwsClient:
    def __init__(self, transport, *, token='', base_url=DEFAULT_BASE_URL, enabled=False):
        self.transport = transport
        self.token = token if isinstance(token, str) else ''
        self.base_url = (base_url or '').rstrip('/')
        self.enabled = enabled

    @property
    def ready(self):
        return bool(self.enabled and TOKEN_PATTERN.fullmatch(self.token) and valid_base_url(self.base_url))

    def url(self, path):
        return self.base_url + path

    def _get(self, path, *, allow_not_found=False):
        if not self.ready:
            raise SourceError('ows_not_configured')
        status, payload = self.transport.fetch_json(self.url(path), allow_not_found=allow_not_found,
                                                    headers={'Authorization': f'Bearer {self.token}'})
        return status, payload

    @staticmethod
    def _documented_not_found(payload, marker):
        message = payload.get('message') if isinstance(payload, dict) else None
        return (isinstance(payload, dict) and payload.get('status') == 404 and isinstance(message, str)
                and ' '.join(message.lower().split()).rstrip('.') == marker)

    def contract(self, contract_id):
        _, payload = self._get(f'/contract/{_positive_id(contract_id)}')
        return parse_contract(payload)

    def complete_record(self, record):
        """Both parties of a registry contract, bound by id and contract number."""
        found = self.contract(record['contract_gos_id'])
        if found['contract_number'] != ' '.join(str(record['contract_number']).split()):
            raise SourceError('ows_contract_identity_mismatch')
        completed = {**record, '_raw': {**dict(record.get('_raw') or {}),
                                        'supplier_bin': found['_raw']['supplier_biin'],
                                        'customer_bin': found['_raw']['customer_bin']}}
        completed.update(supplier_bin=found['supplier_bin'], customer_bin=found['customer_bin'])
        return completed

    def contracts_page(self, search_after=None, *, supplier=None):
        """One list page (newest first) -> (records, next cursor or None)."""
        path = f'/contract/supplier/{normalize_bin(supplier)}' if supplier else '/contract'
        if search_after is not None:
            path += f'?page=next&search_after={_positive_id(search_after)}'
        _, payload = self._get(path)
        items, cursor = parse_page(payload)
        return [parse_contract(item) for item in items], cursor

    def rnu(self, bin_number, *, today=None):
        bin_number = normalize_bin(bin_number)
        status, payload = self._get(f'/rnu/{bin_number}', allow_not_found=True)
        if status == 404:
            if not self._documented_not_found(payload, RNU_NOT_FOUND):
                # A wrong path or a changed service is a failure, never a clean register.
                raise SourceError('ows_not_found_unrecognised')
            return {'bin': bin_number, 'rnu_listed': False, 'rnu_entry_count': 0, 'rnu_entries': []}
        # Business dates use Asia/Qyzylorda (the configured local time zone).
        return parse_rnu(payload, bin_number, today or timezone.localdate())

    def subject(self, bin_number):
        bin_number = normalize_bin(bin_number)
        # The participant 404 wording is not documented: every 404 stays a failure
        # until a live check confirms it.
        _, payload = self._get(f'/subject/biin/{bin_number}')
        return parse_subject(payload, bin_number)
