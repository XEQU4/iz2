"""Public contract card and subject list on the goszakup registry.

The registry list shows the procurement method where a subject would be; the
card at /egzcontract/cpublic/show/<id> carries the short subject in Russian and
Kazakh, whether the record is a main contract or an amendment, and the main
contract's registry number and link. The units tab lists the subject lines
(KTRU code, name, quantity, unit, price, amount).

Fetching and normalising only: persistence lives in ingestion.contract_details.
"""
from decimal import Decimal, InvalidOperation
import re

from bs4 import BeautifulSoup

from ..errors import SourceError, require_html_response
from ..normalizers import normalize_amount, normalize_date

SOURCE = 'goszakup_contract_details'
VERSION = 'details-1.0'
BASE_URL = 'https://old.goszakup.gov.kz'
MAX_ITEMS = 500
DETAIL_FIELDS = ('contract_gos_id', 'contract_number', 'kind', 'main_number', 'main_gos_id', 'subject',
                 'subject_kk', 'subject_type', 'planned_method', 'actual_method', 'announcement_number',
                 'announcement_date', 'sign_date', 'status', 'currency', 'financial_year', 'items',
                 'items_complete')

KINDS = {'основной договор': 'main', 'дополнительное соглашение': 'amendment'}
LABELS = {
    'Тип': 'kind',
    'Номер договора в реестре договоров': 'contract_number',
    'Номер основного договора в реестре договоров': 'main_number',
    'Номер объявления о проведении государственных закупок': 'announcement_number',
    'Дата объявления о проведении государственных закупок': 'announcement_date',
    'Дата заключения договора': 'sign_date',
    'Краткое содержание договора на казахском языке': 'subject_kk',
    'Краткое содержание договора на русском языке': 'subject',
    'Вид предмета закупок': 'subject_type',
    'Статус договора': 'status',
    'Планируемый способ осуществления закупки': 'planned_method',
    'Фактический способ осуществления закупки': 'actual_method',
    'Валюта договора': 'currency',
    'Финансовый год': 'financial_year',
    # The contract's amount after the procurement and every amendment; the
    # registry list shows the same value for a main contract.
    'Общая итоговая сумма договора': 'total_amount',
}
NOT_FOUND = 'contract_details_not_found'
NOT_FOUND_MARKER = 'Договор не найден'
UNIT_HEADERS = ('КТРУ', 'Наименование', 'Количество', 'Единица измерения', 'Цена за единицу', 'Сумма')


def card_url(contract_gos_id):
    return f'{BASE_URL}/ru/egzcontract/cpublic/show/{contract_gos_id}'


def units_url(contract_gos_id):
    return f'{BASE_URL}/ru/egzcontract/cpublic/units/{contract_gos_id}'


def _soup(html):
    if isinstance(html, bytes):
        return BeautifulSoup(html, 'html.parser', from_encoding='utf-8')
    return BeautifulSoup(html, 'html.parser')


def _text(value, limit=1000):
    value = re.sub(r'\s+', ' ', value or '').strip()
    return value[:limit]


def parse_card(html, contract_gos_id, contract_number):
    """Card fields for exactly this registry record, or SourceError."""
    soup = _soup(html)
    values = {}
    for row in soup.find_all('tr'):
        cells = row.find_all(['td', 'th'], recursive=False)
        if len(cells) != 2:
            continue
        label = _text(cells[0].get_text(' ', strip=True))
        field = LABELS.get(label)
        if field is None:
            continue
        value = _text(cells[1].get_text(' ', strip=True))
        if field in values and values[field] != value:
            raise SourceError('contract_details_ambiguous_field')
        values[field] = value
    if not values:
        # The portal answers 200 with a "contract not found" page for cards it
        # does not publish: a confirmed source state, not a changed layout.
        if NOT_FOUND_MARKER in soup.get_text(' ', strip=True):
            raise SourceError(NOT_FOUND)
        raise SourceError('contract_details_structure_invalid')
    if values.get('contract_number') != contract_number:
        raise SourceError('contract_details_identity_mismatch')
    kind = KINDS.get((values.get('kind') or '').casefold())
    if kind is None:
        raise SourceError('contract_details_kind_unknown')
    main_number = values.get('main_number') or ''
    if kind == 'main' and main_number and main_number != contract_number:
        raise SourceError('contract_details_main_mismatch')
    if kind == 'amendment' and (not main_number or main_number == contract_number):
        raise SourceError('contract_details_main_missing')
    # The main contract's card is linked by its registry number.
    main_gos_id = None
    if kind == 'amendment':
        for link in soup.find_all('a', href=True):
            match = re.search(r'/egzcontract/cpublic/show/([0-9]{1,18})(?:[/?#]|$)', link['href'])
            if match and _text(link.get_text(' ', strip=True)) == main_number:
                found = int(match.group(1))
                if main_gos_id not in (None, found):
                    raise SourceError('contract_details_main_ambiguous')
                main_gos_id = found
    try:
        announcement_date = normalize_date(values.get('announcement_date') or None)
        sign_date = normalize_date(values.get('sign_date') or None)
    except ValueError as error:
        raise SourceError('contract_details_date_invalid') from error
    try:
        total_amount = normalize_amount(values['total_amount']) if values.get('total_amount') else None
    except ValueError as error:
        raise SourceError('contract_details_amount_invalid') from error
    year = values.get('financial_year') or ''
    return {
        'contract_gos_id': contract_gos_id, 'contract_number': contract_number, 'kind': kind,
        'main_number': main_number if kind == 'amendment' else contract_number,
        'main_gos_id': main_gos_id if kind == 'amendment' else contract_gos_id,
        'subject': values.get('subject') or '', 'subject_kk': values.get('subject_kk') or '',
        'subject_type': _text(values.get('subject_type'), 100),
        'planned_method': _text(values.get('planned_method'), 500),
        'actual_method': _text(values.get('actual_method'), 500),
        'announcement_number': _text(values.get('announcement_number'), 100),
        'announcement_date': announcement_date, 'sign_date': sign_date,
        'status': _text(values.get('status'), 100), 'currency': _text(values.get('currency'), 10),
        'financial_year': int(year) if re.fullmatch(r'(19|20)[0-9]{2}', year) else None,
        # Not a saved detail field: only the main-contract loader uses it.
        'total_amount': total_amount,
    }


def _quantity(value):
    raw = re.sub(r'\s+', '', value or '').replace(',', '.')
    if not raw:
        return None
    if not re.fullmatch(r'[0-9]{1,15}(?:\.[0-9]{1,6})?', raw):
        raise SourceError('contract_units_value_invalid')
    try:
        return Decimal(raw).quantize(Decimal('0.001'))
    except InvalidOperation as error:
        raise SourceError('contract_units_value_invalid') from error


def _money(value):
    value = (value or '').strip()
    if not value:
        return None
    try:
        return normalize_amount(value)
    except ValueError as error:
        raise SourceError('contract_units_value_invalid') from error


def parse_units(html):
    """Subject lines of the units tab; an empty table is an empty list."""
    soup = _soup(html)
    for table in soup.find_all('table'):
        headers = [_text(th.get_text(' ', strip=True)) for th in table.find_all('th')]
        if not all(name in headers for name in UNIT_HEADERS):
            continue
        index = {name: headers.index(name) for name in UNIT_HEADERS}
        items = []
        for row in table.find_all('tr'):
            cells = [_text(td.get_text(' ', strip=True)) for td in row.find_all('td')]
            if not cells:
                continue
            if len(cells) != len(headers):
                if len(cells) == 1 and any(marker in cells[0].lower() for marker in ('нет данных', 'записи не найдены')):
                    continue
                raise SourceError('contract_units_row_invalid')
            name = cells[index['Наименование']]
            if not name:
                raise SourceError('contract_units_row_invalid')
            items.append({
                'position': len(items) + 1, 'ktru': cells[index['КТРУ']][:40], 'name': name,
                'quantity': _quantity(cells[index['Количество']]), 'unit': cells[index['Единица измерения']][:100],
                'unit_price': _money(cells[index['Цена за единицу']]), 'amount': _money(cells[index['Сумма']]),
            })
            if len(items) > MAX_ITEMS:
                raise SourceError('contract_units_too_many')
        return items
    raise SourceError('contract_units_structure_invalid')


class ContractDetailsParser:
    VERSION = VERSION

    def __init__(self, transport):
        self.transport = transport

    def _html(self, url):
        response = self.transport.get(url, timeout=30)
        require_html_response(response)
        return response.content if hasattr(response, 'content') and isinstance(response.content, bytes) else response.text

    def card(self, contract_gos_id, contract_number):
        """The card alone (one request)."""
        if type(contract_gos_id) is not int or contract_gos_id <= 0 or not contract_number:
            raise SourceError('contract_external_id_missing')
        return parse_card(self._html(card_url(contract_gos_id)), contract_gos_id, contract_number)

    def units(self, contract_gos_id):
        """The units tab alone (one request)."""
        return parse_units(self._html(units_url(contract_gos_id)))

    def fetch(self, contract_gos_id, contract_number):
        """Card plus units for one registry record (two requests)."""
        details = self.card(contract_gos_id, contract_number)
        details['items'] = self.units(contract_gos_id)
        details['items_complete'] = True
        return details
