"""Synthetic register (РНУ) pages: listing, confirmed absence and unusable layouts."""
from types import SimpleNamespace
from unittest.mock import Mock

from django.test import SimpleTestCase, TestCase

from apps.companies.models import Supplier
from apps.ingestion.dto import ResultStatus
from apps.ingestion.errors import SourceError
from apps.ingestion.models import IngestionRun, SourceObservation
from apps.ingestion.observations import normalize_company_result, record_observation
from apps.ingestion.parsers.rnu import RNU_SOURCE, RnuParser, parse_card, parse_search
from apps.ingestion.providers import SourceProviders

BIN = '000000000001'
HEAD = ('<tr><th>№</th><th>Наименование недобросовестного участника</th>'
        '<th>БИН/ИИН</th><th>ИНН/УНП</th></tr>')
CARD_HEAD = ('<tr><th>№</th><th>Наименование заказчика</th><th>БИН заказчика</th>'
             '<th>Наименование поставщика</th><th>БИН/ИИН поставщика</th><th>ИНН/УНП поставщика</th>'
             '<th>Номер решения суда/уполномоченного органа</th><th>Дата решения суда/уполномоченного органа</th>'
             '<th>Дата и время отправки заявки от заказчика</th><th>Дата и время включения заявки УО</th></tr>')


def search(*rows):
    body = ''.join(f'<tr><td>1-1</td><td>Synthetic company</td><td>{identifier}</td><td></td></tr>'
                   if link is None else
                   f'<tr><td><a href="{link}">1-1</a></td><td>Synthetic company</td><td>{identifier}</td><td></td></tr>'
                   for identifier, link in rows)
    return f'<html><table><thead>{HEAD}</thead><tbody>{body}</tbody></table></html>'


def card(*rows):
    body = ''.join(
        '<tr><td>1</td><td>Synthetic customer</td><td>000000000009</td><td>Synthetic company</td>'
        f'<td>{supplier}</td><td></td><td>{number}</td><td>2026-01-10 00:00:00</td>'
        f'<td>2026-01-12 10:00:00</td><td>{included}</td></tr>' for supplier, number, included in rows)
    return f'<html><table>{CARD_HEAD}{body}</table></html>'


LINK = f'https://old.goszakup.gov.kz/ru/registry/rnu/7/{BIN}'


class RnuParserTests(SimpleTestCase):
    def test_listed_company_returns_dated_entries(self):
        transport = Mock()
        transport.get.side_effect = [SimpleNamespace(text=search((BIN, LINK))),
                                     SimpleNamespace(text=card((BIN, 'D-2', '2026-02-01 09:00:00'),
                                                               (BIN, 'D-1', '2026-01-15 09:00:00')))]
        data = RnuParser(transport).lookup(BIN)
        self.assertTrue(data['rnu_listed'])
        self.assertEqual(data['rnu_entry_count'], 2)
        self.assertEqual([item['included_at'] for item in data['rnu_entries']], ['2026-01-15', '2026-02-01'])
        self.assertEqual(data['rnu_entries'][0], {
            'customer_name': 'Synthetic customer', 'customer_bin': '000000000009', 'decision_number': 'D-1',
            'decision_date': '2026-01-10', 'included_at': '2026-01-15'})
        self.assertEqual(transport.get.call_args_list[1].args[0], LINK.replace('https://old.goszakup.gov.kz', RnuParser.BASE_URL))

    def test_clean_empty_table_is_confirmed_absence(self):
        transport = Mock()
        transport.get.return_value = SimpleNamespace(text=search())
        self.assertEqual(RnuParser(transport).lookup(BIN),
                         {'bin': BIN, 'rnu_listed': False, 'rnu_entry_count': 0, 'rnu_entries': []})

    def test_other_identifiers_in_a_partial_match_are_not_this_company(self):
        other = 'https://old.goszakup.gov.kz/ru/registry/rnu/7/000000000011'
        self.assertEqual(parse_search(search(('000000000011', other)), BIN), [])

    def test_unrecognised_layout_is_not_absence(self):
        for html in ('<html>Maintenance</html>', '<table><tr><th>БИН</th></tr></table>'):
            with self.subTest(html=html), self.assertRaisesMessage(SourceError, 'rnu_structure_invalid'):
                parse_search(html, BIN)

    def test_foreign_or_malformed_card_links_are_rejected(self):
        for link in ('https://example.org/ru/registry/rnu/7/' + BIN, '/ru/registry/rnu/7/000000000002',
                     '/ru/registry/other/7/' + BIN, LINK + '?x=1', 'javascript:alert(1)'):
            with self.subTest(link=link), self.assertRaisesMessage(SourceError, 'rnu_link_invalid'):
                parse_search(search((BIN, link)), BIN)
        with self.assertRaisesMessage(SourceError, 'rnu_link_invalid'):
            parse_search(search((BIN, None)), BIN)

    def test_card_rows_must_name_the_requested_company(self):
        with self.assertRaisesMessage(SourceError, 'rnu_card_identity_invalid'):
            parse_card(card(('000000000002', 'D-1', '2026-01-15 09:00:00')), BIN)
        with self.assertRaisesMessage(SourceError, 'rnu_card_empty'):
            parse_card(card(), BIN)
        with self.assertRaisesMessage(SourceError, 'rnu_date_invalid'):
            parse_card(card((BIN, 'D-1', 'yesterday')), BIN)


class RnuObservationTests(TestCase):
    def test_provider_result_is_saved_with_register_fields_only(self):
        company = Supplier.objects.create(bin=BIN, name='Synthetic company')
        transport = Mock()
        transport.get.side_effect = [SimpleNamespace(text=search((BIN, LINK))),
                                     SimpleNamespace(text=card((BIN, 'D-1', '2026-01-15 09:00:00')))]
        providers = SourceProviders(transport=transport)
        result = normalize_company_result(providers.company(RNU_SOURCE, BIN), company)
        self.assertEqual(result.status, ResultStatus.SUCCESS)
        observation = record_observation(IngestionRun.objects.create(mode='enrich'), result, company)
        self.assertEqual(set(observation.normalized_values), {'bin', 'rnu_listed', 'rnu_entry_count', 'rnu_entries'})
        self.assertEqual(observation.source_url, f'https://old.goszakup.gov.kz/ru/registry/rnu?filter[biin]={BIN}')
        self.assertTrue(SourceObservation.objects.get().normalized_values['rnu_listed'])

    def test_unusable_layout_is_an_invalid_result_not_absence(self):
        transport = Mock()
        transport.get.return_value = SimpleNamespace(text='<html>Maintenance</html>')
        result = SourceProviders(transport=transport).company(RNU_SOURCE, BIN)
        self.assertEqual(result.status, ResultStatus.INVALID)
        self.assertEqual(result.error_code, 'rnu_structure_invalid')
        self.assertEqual(result.data, {})
