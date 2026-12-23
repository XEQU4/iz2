from datetime import date, timedelta
from decimal import Decimal
from types import SimpleNamespace

from django.db.models import Sum
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.contracts.models import Contract, ContractItem
from apps.ingestion.contract_details import collect_contract_details
from apps.ingestion.errors import SourceError
from apps.ingestion.main_contracts import collect_main_contracts, due_mains, progress
from apps.ingestion.models import IngestionIssue, IngestionRun, SourceObservation
from apps.ingestion.parsers.contract_details import parse_card
from apps.ingestion.services import save_contract
from .helpers import contract_record
from .test_contract_details import ITEM, FakeDetails, card, details

SUPPLIER, CUSTOMER = '000000000001', '000000000002'


def main_card(number='M/00', kind='main', amount=Decimal('100.00'), signed=date(2026, 1, 5)):
    return {**details(number, kind, main_gos_id=1), 'contract_gos_id': 1, 'total_amount': amount,
            'sign_date': signed, 'announcement_number': '77-1'}


class FakeMains:
    """Card, parties and units of main contracts; records the requests made."""

    def __init__(self, cards, parties=None, units=None):
        self.cards, self.parties, self.units_by_id = cards, parties or {}, units or {}
        self.calls = []
        self.contract_details = SimpleNamespace(card=self.card, units=self.units)
        self.contracts = SimpleNamespace(parse_bin_data=self.parse_bin_data)
        self.transport = None

    def _answer(self, value):
        if isinstance(value, Exception):
            raise value
        return value

    def card(self, gos_id, number):
        self.calls.append(('card', gos_id, number))
        return dict(self._answer(self.cards[gos_id]))

    def parse_bin_data(self, gos_id):
        self.calls.append(('parties', gos_id))
        return self._answer(self.parties.get(gos_id, {'supplier_bin': SUPPLIER, 'customer_bin': CUSTOMER}))

    def units(self, gos_id):
        self.calls.append(('units', gos_id))
        return self._answer(self.units_by_id.get(gos_id, [ITEM]))


class MainCardParserTests(TestCase):
    def test_total_amount_is_read_as_decimal(self):
        html = card('1-ЗЦП/00').replace('</table>', '<tr><td>Общая итоговая сумма договора</td>'
                                                   '<td>258 620.69</td></tr></table>')
        self.assertEqual(parse_card(html, 77, '1-ЗЦП/00')['total_amount'], Decimal('258620.69'))
        self.assertIsNone(parse_card(card('1-ЗЦП/00'), 77, '1-ЗЦП/00')['total_amount'])
        with self.assertRaises(SourceError) as error:
            parse_card(html.replace('258 620.69', 'много'), 77, '1-ЗЦП/00')
        self.assertEqual(error.exception.code, 'contract_details_amount_invalid')


class MainContractLoaderTests(TestCase):
    def setUp(self):
        # Only the amendment is in the saved period; its card names main contract M/00 (id 1).
        self.amendment = self.amendment_record('M/01')

    def amendment_record(self, number, gos_id=2, signed=date(2026, 3, 10), amount='150.00'):
        run = IngestionRun.objects.create(mode='head')
        save_contract(run, {**contract_record(gos_id), 'contract_number': number, 'amount': Decimal(amount),
                            'sign_date': signed, 'subject': 'Запрос ценовых предложений'})
        provider = SimpleNamespace(contract_details=FakeDetails(
            {gos_id: details(number, 'amendment', main='M/00', main_gos_id=1)}), transport=None)
        collect_contract_details(provider, limit=5)
        return Contract.objects.get(contract_gos_id=gos_id)

    def totals(self):
        return (Contract.objects.current().aggregate(total=Sum('amount'))['total'],
                Contract.objects.current().count(), Contract.objects.heads().count())

    def test_main_contract_joins_the_family_as_history_without_changing_sums(self):
        before = self.totals()
        self.assertEqual(progress()['missing'], 1)
        provider = FakeMains({1: main_card()})
        run = collect_main_contracts(provider, limit=5)
        self.assertEqual((run.status, run.counters['saved']), ('succeeded', 1))
        self.assertEqual([call[0] for call in provider.calls], ['card', 'parties', 'units'])
        self.assertEqual(provider.calls[0], ('card', 1, 'M/00'))
        main = Contract.objects.get(contract_gos_id=1)
        self.assertEqual((main.contract_number, main.kind, main.version, main.family_number),
                         ('M/00', 'main', 0, 'M/00'))
        self.assertEqual((main.amount, main.contract_date), (Decimal('100.00'), date(2026, 1, 5)))
        self.assertEqual((main.supplier.bin, main.customer.bin), (SUPPLIER, CUSTOMER))
        self.assertTrue(main.is_family_head and not main.is_current_version)
        self.amendment.refresh_from_db()
        self.assertTrue(self.amendment.is_current_version and not self.amendment.is_family_head)
        # Sums count the family once, by its latest version; one row per contract still.
        self.assertEqual(self.totals(), before)
        self.assertEqual(ContractItem.objects.get(contract=main).amount, Decimal('20.00'))
        self.assertEqual(main.details_observation.source, 'goszakup_contract_details')
        observation = SourceObservation.objects.get(source='goszakup_main_contracts', subject_key='contract:1')
        self.assertNotIn('supplier_name', observation.normalized_values)
        self.assertEqual(due_mains(), [])
        self.assertEqual(progress(), {'missing': 0, 'loaded': 1, 'waiting_retry': 0, 'not_attempted': 0})
        # Collected again later by the registry crawl, the main contract keeps its card details.
        save_contract(IngestionRun.objects.create(mode='history'), {
            **contract_record(1), 'contract_number': 'M/00', 'amount': Decimal('100.00'),
            'sign_date': date(2026, 1, 5), 'subject': 'Запрос ценовых предложений'})
        main.refresh_from_db()
        self.assertEqual((main.kind, main.is_family_head, main.is_current_version), ('main', True, False))
        self.assertEqual(self.totals(), before)

    def test_one_read_per_main_contract_with_several_amendments(self):
        self.amendment_record('M/02', gos_id=3, signed=date(2026, 4, 1), amount='170.00')
        selected = due_mains()
        self.assertEqual([(main_id, row.contract_number) for main_id, row in selected], [(1, 'M/02')])

    @override_settings(BACKGROUND_REFRESH_DAYS=7)
    def test_party_mismatch_is_refused_before_units_and_waits(self):
        for parties, code in (({'supplier_bin': '000000000009', 'customer_bin': CUSTOMER}, 'main_contract_supplier_mismatch'),
                              ({'supplier_bin': SUPPLIER, 'customer_bin': '000000000009'}, 'main_contract_customer_mismatch')):
            with self.subTest(code=code):
                SourceObservation.objects.filter(source='goszakup_main_contracts').delete()
                before = self.totals()
                provider = FakeMains({1: main_card()}, parties={1: parties})
                run = collect_main_contracts(provider, limit=5)
                self.assertEqual((run.status, run.counters['failed']), ('partial', 1))
                self.assertNotIn('units', [call[0] for call in provider.calls])
                self.assertFalse(Contract.objects.filter(contract_gos_id=1).exists())
                observation = SourceObservation.objects.get(source='goszakup_main_contracts')
                self.assertEqual((observation.status, observation.error_code), ('invalid', code))
                self.assertEqual(self.totals(), before)
                self.assertEqual(due_mains(now=timezone.now() + timedelta(days=2)), [])
                self.assertEqual(len(due_mains(now=timezone.now() + timedelta(days=8))), 1)

    def test_card_must_be_an_earlier_main_contract(self):
        cases = ((main_card(kind='amendment'), 'main_contract_kind_mismatch'),
                 (main_card(signed=date(2026, 5, 1)), 'main_contract_date_after_amendment'),
                 (main_card(amount=None), 'main_contract_fields_missing'))
        for answer, code in cases:
            with self.subTest(code=code):
                SourceObservation.objects.filter(source='goszakup_main_contracts').delete()
                collect_main_contracts(FakeMains({1: answer}), limit=5)
                self.assertEqual(SourceObservation.objects.get(source='goszakup_main_contracts').error_code, code)
                self.assertFalse(Contract.objects.filter(contract_gos_id=1).exists())

    @override_settings(BACKGROUND_RETRY_SECONDS=3600)
    def test_host_refusal_stops_without_marking_and_failures_retry_later(self):
        run = collect_main_contracts(FakeMains({1: SourceError('source_challenge_or_rate_limit')}), limit=5)
        self.assertEqual(run.error_code, 'source_challenge_or_rate_limit')
        self.assertFalse(SourceObservation.objects.filter(source='goszakup_main_contracts').exists())
        self.assertTrue(IngestionIssue.objects.filter(source='goszakup_main_contracts', subject_key='host').exists())
        self.assertEqual(len(due_mains()), 1)
        collect_main_contracts(FakeMains({1: SourceError('source_timeout')}), limit=5)
        self.assertEqual(due_mains(), [])
        self.assertEqual(len(due_mains(now=timezone.now() + timedelta(hours=2))), 1)


class CurrentVersionFenceTests(TestCase):
    amendment_record = MainContractLoaderTests.amendment_record
    totals = MainContractLoaderTests.totals

    def test_a_save_that_would_change_the_current_version_is_rolled_back(self):
        # An amendment numbered without a version suffix and signed the same day:
        # the main contract would outrank it, so nothing is saved.
        self.amendment_record('M-amend', gos_id=4, signed=date(2026, 1, 5))
        before = self.totals()
        collect_main_contracts(FakeMains({1: main_card()}), limit=5)
        self.assertEqual(SourceObservation.objects.get(source='goszakup_main_contracts').error_code,
                         'main_contract_would_change_current')
        self.assertFalse(Contract.objects.filter(contract_gos_id=1).exists())
        self.assertEqual(self.totals(), before)
