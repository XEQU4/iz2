"""Public register of unscrupulous procurement participants (РНУ) on goszakup.

A successful search either lists the exact identifier (with the dated register
entries from its card) or returns the recognisable empty results table. Any
other layout is a source failure, never a confirmed absence. A listing is a
dated company fact from the register; it is not a finding about a person.
"""
import re
from datetime import datetime
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

from ..errors import SourceError
from ..normalizers import normalize_bin

RNU_SOURCE = 'goszakup_rnu'
RNU_FIELDS = frozenset({'bin', 'rnu_listed', 'rnu_entry_count', 'rnu_entries'})
MAX_ENTRIES = 50
_CARD_PATH = re.compile(r'^/ru/registry/rnu/([0-9]{1,12})/([0-9]{12})/?$')
_ENTRY_HEADERS = {
    'Наименование заказчика': 'customer_name',
    'БИН заказчика': 'customer_bin',
    'БИН/ИИН поставщика': 'supplier_bin',
    'Номер решения суда/уполномоченного органа': 'decision_number',
    'Дата решения суда/уполномоченного органа': 'decision_date',
    'Дата и время включения заявки УО': 'included_at',
}


def _date(value):
    """Register timestamps are local 'YYYY-MM-DD HH:MM:SS'; keep the calendar date."""
    value = (value or '').strip()
    if not value:
        return None
    for pattern in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%d', '%d.%m.%Y'):
        try:
            return datetime.strptime(value, pattern).date().isoformat()
        except ValueError:
            continue
    raise SourceError('rnu_date_invalid')


def _text(value, limit):
    value = ' '.join((value or '').split())
    if len(value) > limit:
        raise SourceError('rnu_field_invalid')
    return value


def _results_table(soup, required):
    for table in soup.find_all('table'):
        if table.find_parent(['header', 'footer', 'nav']):
            continue
        headings = [th.get_text(' ', strip=True) for th in table.find_all('th')]
        if all(any(name == heading for heading in headings) for name in required):
            return table, headings
    return None, None


def parse_search(html, bin_number):
    """Return card paths whose row carries the exact identifier, or [] for a clean empty table."""
    bin_number = normalize_bin(bin_number)
    soup = BeautifulSoup(html, 'html.parser')
    table, headings = _results_table(soup, ('Наименование недобросовестного участника', 'БИН/ИИН'))
    if table is None:
        raise SourceError('rnu_structure_invalid')
    column = headings.index('БИН/ИИН')
    body = table.find('tbody')
    if body is None:
        raise SourceError('rnu_structure_invalid')
    rows = body.find_all('tr')
    cards = set()
    for row in rows:
        cells = row.find_all('td')
        if not cells:
            continue
        if len(cells) == 1 and any(marker in cells[0].get_text(' ', strip=True).lower()
                                   for marker in ('нет данных', 'ничего не найдено', 'записи не найдены')):
            continue
        if len(cells) != len(headings):
            raise SourceError('rnu_structure_invalid')
        if cells[column].get_text(strip=True) != bin_number:
            # The search may match partially; other identifiers are other companies.
            continue
        links = [link['href'] for link in row.find_all('a', href=True)]
        paths = set()
        for href in links:
            url = urlsplit(href)
            if url.scheme not in ('', 'https') or url.hostname not in (None, 'old.goszakup.gov.kz'):
                raise SourceError('rnu_link_invalid')
            match = _CARD_PATH.match(url.path)
            if not match or match.group(2) != bin_number or url.query or url.fragment:
                raise SourceError('rnu_link_invalid')
            paths.add(url.path.rstrip('/'))
        if len(paths) != 1:
            raise SourceError('rnu_link_invalid')
        cards |= paths
    return sorted(cards)


def parse_card(html, bin_number):
    """Dated register entries for one supplier; every row must name the same identifier."""
    bin_number = normalize_bin(bin_number)
    soup = BeautifulSoup(html, 'html.parser')
    table, headings = _results_table(soup, tuple(_ENTRY_HEADERS))
    if table is None:
        raise SourceError('rnu_card_structure_invalid')
    entries = []
    for row in table.find_all('tr'):
        cells = row.find_all('td')
        if not cells:
            continue
        if len(cells) != len(headings):
            raise SourceError('rnu_card_structure_invalid')
        values = {_ENTRY_HEADERS[name]: cells[index].get_text(' ', strip=True)
                  for index, name in enumerate(headings) if name in _ENTRY_HEADERS}
        if values['supplier_bin'] != bin_number:
            raise SourceError('rnu_card_identity_invalid')
        customer_bin = values['customer_bin'].strip()
        if customer_bin and not re.fullmatch(r'[0-9]{12}', customer_bin):
            raise SourceError('rnu_field_invalid')
        entries.append({
            'customer_name': _text(values['customer_name'], 500),
            'customer_bin': customer_bin,
            'decision_number': _text(values['decision_number'], 100),
            'decision_date': _date(values['decision_date']),
            'included_at': _date(values['included_at']),
        })
        if len(entries) > MAX_ENTRIES:
            raise SourceError('rnu_card_too_large')
    if not entries:
        raise SourceError('rnu_card_empty')
    return sorted(entries, key=lambda item: (item['included_at'] or '', item['decision_number']))


class RnuParser:
    BASE_URL = 'https://old.goszakup.gov.kz'

    def __init__(self, transport):
        self.transport = transport

    def search_url(self, bin_number):
        return f'{self.BASE_URL}/ru/registry/rnu?filter[biin]={normalize_bin(bin_number)}'

    def lookup(self, bin_number):
        bin_number = normalize_bin(bin_number)
        cards = parse_search(self.transport.get(self.search_url(bin_number)).text, bin_number)
        entries = []
        for path in cards:
            entries.extend(parse_card(self.transport.get(self.BASE_URL + path).text, bin_number))
        if len(entries) > MAX_ENTRIES:
            raise SourceError('rnu_card_too_large')
        return {'bin': bin_number, 'rnu_listed': bool(entries), 'rnu_entry_count': len(entries),
                'rnu_entries': entries}
