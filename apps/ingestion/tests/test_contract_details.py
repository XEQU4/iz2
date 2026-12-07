from datetime import date, timedelta
from decimal import Decimal
from types import SimpleNamespace

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.contracts.families import number_family, refresh_families
from apps.contracts.models import Contract, ContractItem
from apps.ingestion.contract_details import collect_contract_details, due_contracts, progress
from apps.ingestion.errors import SourceError
from apps.ingestion.models import IngestionIssue, SourceObservation
from apps.ingestion.parsers.contract_details import parse_card, parse_units
from apps.ingestion.services import save_contract
from apps.ingestion.models import IngestionRun
from .helpers import contract_record


def card(number, kind='Основной договор', main='', main_link=None, subject='Поставка бумаги'):
    link = f'<a href="/ru/egzcontract/cpublic/show/{main_link}">{main}</a>' if main_link else main
    return f'''<html><body><table>
      <tr><td>Тип</td><td>{kind}</td></tr>
      <tr><td>Номер договора в реестре договоров</td><td>{number}</td></tr>
      <tr><td>Номер основного договора в реестре договоров</td><td>{link}</td></tr>
      <tr><td>Краткое содержание договора на русском языке</td><td> {subject} </td></tr>
      <tr><td>Краткое содержание договора на казахском языке</td><td>Қағаз жеткізу</td></tr>
      <tr><td>Вид предмета закупок</td><td>Товар</td></tr>
      <tr><td>Фактический способ осуществления закупки</td><td>Запрос ценовых предложений</td></tr>
      <tr><td>Дата заключения договора</td><td>2026-03-01</td></tr>
      <tr><td>Финансовый год</td><td>2026</td></tr>
    </table></body></html>'''


UNITS = '''<table><thead><tr><th>#</th><th>Ид</th><th>П/П</th><th>КТРУ</th><th>Наименование</th><th>Количество</th>
  <th>Единица измерения</th><th>Цена за единицу</th><th>Сумма</th></tr></thead><tbody>
  <tr><td>1</td><td>9</td><td>1</td><td>171912.100.000000</td><td>Бумага</td><td>10</td><td>Пачка</td>
      <td>1 500.50</td><td>15 005.00</td></tr>
  <tr><td>2</td><td>10</td><td>2</td><td></td><td>Доставка</td><td>1,5</td><td>Услуга</td><td>100</td><td>150</td></tr>
</tbody></table>'''


class CardParserTests(TestCase):
    def test_main_contract_card(self):
        details = parse_card(card('1-ЗЦП/00'), 77, '1-ЗЦП/00')
        self.assertEqual(details['kind'], 'main')
        self.assertEqual((details['main_number'], details['main_gos_id']), ('1-ЗЦП/00', 77))
        self.assertEqual(details['subject'], 'Поставка бумаги')
        self.assertEqual(details['subject_type'], 'Товар')
        self.assertEqual(details['actual_method'], 'Запрос ценовых предложений')
        self.assertEqual(details['sign_date'], date(2026, 3, 1))
        self.assertEqual(details['financial_year'], 2026)

    def test_amendment_links_its_main_contract(self):
        details = parse_card(card('1-ЗЦП/01', 'Дополнительное соглашение', '1-ЗЦП/00', 55), 78, '1-ЗЦП/01')
        self.assertEqual((details['kind'], details['main_number'], details['main_gos_id']), ('amendment', '1-ЗЦП/00', 55))

    def test_identity_and_structure_are_checked(self):
        for html, code in ((card('2-ЗЦП/00'), 'contract_details_identity_mismatch'),
                           ('<html><body>no table</body></html>', 'contract_details_structure_invalid'),
                           (card('1-ЗЦП/00', 'Иное'), 'contract_details_kind_unknown'),
                           (card('1-ЗЦП/01', 'Дополнительное соглашение'), 'contract_details_main_missing')):
            with self.subTest(code=code), self.assertRaises(SourceError) as error:
                parse_card(html, 77, '1-ЗЦП/01' if 'Дополнительное' in html else '1-ЗЦП/00')
            self.assertEqual(error.exception.code, code)

    def test_unpublished_card_is_a_confirmed_not_found(self):
        page = '<html><body><h1>Портал</h1><p>Договор не найден</p></body></html>'
        with self.assertRaises(SourceError) as error:
            parse_card(page, 77, '1-ЗЦП/00')
        self.assertEqual(error.exception.code, 'contract_details_not_found')

    def test_units_are_decimal_lines(self):
        items = parse_units(UNITS)
        self.assertEqual([item['name'] for item in items], ['Бумага', 'Доставка'])
        self.assertEqual(items[0]['amount'], Decimal('15005.00'))
        self.assertEqual(items[0]['unit_price'], Decimal('1500.50'))
        self.assertEqual(items[1]['quantity'], Decimal('1.500'))
        self.assertEqual(items[0]['ktru'], '171912.100.000000')

    def test_empty_units_table_and_missing_table(self):
        empty = UNITS.split('<tbody>')[0] + '<tbody><tr><td colspan="9">Нет данных</td></tr></tbody></table>'
        self.assertEqual(parse_units(empty), [])
        with self.assertRaises(SourceError):
            parse_units('<table><tr><th>Другое</th></tr></table>')


class FamilyTests(TestCase):
    def test_number_family(self):
        self.assertEqual(number_family('1-ЗЦП/02'), ('1-ЗЦП/00', 2))
        self.assertEqual(number_family('ABC'), ('ABC', 0))
        self.assertEqual(number_family('7/0003'), ('7/0000', 3))

    def save(self, identifier, number, amount, day):
        record = {**contract_record(identifier), 'contract_number': number, 'amount': Decimal(amount),
                  'sign_date': date(2026, 1, day), 'subject': 'Из одного источника'}
        return save_contract(IngestionRun.objects.create(mode='head'), record)

    def test_amendments_are_counted_once_by_latest_version(self):
        self.save(1, 'X/00', '100.00', 1)
        self.save(2, 'X/01', '120.00', 2)
        self.save(3, 'Y/00', '50.00', 3)
        rows = {row.contract_number: row for row in Contract.objects.all()}
        self.assertEqual((rows['X/00'].kind, rows['X/01'].kind), ('main', 'amendment'))
        self.assertEqual(rows['X/00'].procurement_method, 'Из одного источника')
        self.assertEqual(sorted(Contract.objects.current().values_list('contract_number', flat=True)), ['X/01', 'Y/00'])
        self.assertEqual(sorted(Contract.objects.heads().values_list('contract_number', flat=True)), ['X/00', 'Y/00'])
        self.assertEqual(sum(row.amount for row in Contract.objects.current()), Decimal('170.00'))

    def test_family_without_its_main_contract_is_headed_by_the_earliest_version(self):
        self.save(4, 'Z/02', '90.00', 5)
        self.save(5, 'Z/01', '80.00', 4)
        rows = {row.contract_number: row for row in Contract.objects.all()}
        self.assertTrue(rows['Z/02'].is_current_version and not rows['Z/02'].is_family_head)
        self.assertTrue(rows['Z/01'].is_family_head and not rows['Z/01'].is_current_version)
        self.assertEqual(refresh_families(), 0)


class FakeDetails:
    def __init__(self, results):
        self.results, self.calls = results, []

    def fetch(self, gos_id, number):
        self.calls.append(gos_id)
        result = self.results[gos_id]
        if isinstance(result, Exception):
            raise result
        return result


def details(number, kind='main', main=None, main_gos_id=None, subject='Бумага', items=()):
    return {'contract_gos_id': 0, 'contract_number': number, 'kind': kind, 'main_number': main or number,
            'main_gos_id': main_gos_id, 'subject': subject, 'subject_kk': '', 'subject_type': 'Товар',
            'planned_method': '', 'actual_method': 'Открытый конкурс', 'announcement_number': '',
            'announcement_date': None, 'sign_date': None, 'status': '', 'currency': 'KZT', 'financial_year': 2026,
            'items': list(items), 'items_complete': True}


ITEM = {'position': 1, 'ktru': '1', 'name': 'Бумага', 'quantity': Decimal('2.000'), 'unit': 'шт',
        'unit_price': Decimal('10.00'), 'amount': Decimal('20.00')}


class CollectionTests(TestCase):
    def setUp(self):
        run = IngestionRun.objects.create(mode='head')
        for identifier, number in ((1, 'A/00'), (2, 'A-old/01')):
            save_contract(run, {**contract_record(identifier), 'contract_number': number,
                                'subject': 'Из одного источника'})

    def provider(self, results):
        return SimpleNamespace(contract_details=FakeDetails(results), transport=None)

    def test_details_fill_subject_items_and_link_amendment_to_its_main_number(self):
        provider = self.provider({1: details('A/00', items=[ITEM]),
                                  2: details('A-old/01', 'amendment', main='A/00', main_gos_id=1)})
        run = collect_contract_details(provider, limit=5)
        self.assertEqual((run.status, run.counters['saved']), ('succeeded', 2))
        main, amendment = Contract.objects.get(contract_gos_id=1), Contract.objects.get(contract_gos_id=2)
        self.assertEqual((main.title, main.subject, main.procurement_method), ('Бумага', 'Бумага', 'Открытый конкурс'))
        self.assertEqual(amendment.family_number, 'A/00')
        self.assertEqual((amendment.main_gos_id, amendment.version), (1, 1))
        self.assertTrue(amendment.is_current_version and not amendment.is_family_head)
        self.assertTrue(main.is_family_head and not main.is_current_version)
        self.assertEqual(ContractItem.objects.get(contract=main).amount, Decimal('20.00'))
        self.assertEqual(progress()['read'], 2)
        # Read records are not due again; a registry re-save keeps the subject.
        self.assertEqual(due_contracts(), [])
        save_contract(IngestionRun.objects.create(mode='head'), {**contract_record(1), 'contract_number': 'A/00',
                                                                  'subject': 'Из одного источника'})
        main.refresh_from_db()
        self.assertEqual((main.title, main.procurement_method), ('Бумага', 'Из одного источника'))
        amendment.refresh_from_db()
        self.assertEqual(amendment.family_number, 'A/00')

    @override_settings(BACKGROUND_RETRY_SECONDS=3600)
    def test_record_failures_wait_and_host_refusal_stops_without_marking(self):
        provider = self.provider({1: SourceError('contract_details_identity_mismatch'),
                                  2: SourceError('source_challenge_or_rate_limit')})
        run = collect_contract_details(provider, limit=5)
        self.assertEqual(run.error_code, 'source_challenge_or_rate_limit')
        self.assertEqual(SourceObservation.objects.get(source='goszakup_contract_details').status, 'invalid')
        self.assertTrue(IngestionIssue.objects.filter(subject_key='host', resolved=False).exists())
        self.assertEqual([row.contract_gos_id for row in due_contracts()], [2])
        later = timezone.now() + timedelta(hours=2)
        self.assertEqual(sorted(row.contract_gos_id for row in due_contracts(now=later)), [1, 2])

    @override_settings(BACKGROUND_RETRY_SECONDS=3600, BACKGROUND_REFRESH_DAYS=7)
    def test_unpublished_card_waits_for_the_refresh_period(self):
        provider = self.provider({1: SourceError('contract_details_not_found'), 2: details('A-old/01')})
        collect_contract_details(provider, limit=5)
        observation = SourceObservation.objects.get(source='goszakup_contract_details', contract__contract_gos_id=1)
        self.assertEqual(observation.status, 'not_found')
        self.assertEqual(progress()['not_published'], 1)
        self.assertEqual(due_contracts(now=timezone.now() + timedelta(days=2)), [])
        self.assertEqual([row.contract_gos_id for row in due_contracts(now=timezone.now() + timedelta(days=8))], [1])

    def test_budget_exhaustion_is_not_a_failure(self):
        provider = self.provider({1: SourceError('source_request_budget_exhausted'), 2: details('A-old/01')})
        run = collect_contract_details(provider, limit=5)
        self.assertEqual((run.status, run.error_code), ('succeeded', ''))
        self.assertFalse(SourceObservation.objects.filter(source='goszakup_contract_details').exists())
