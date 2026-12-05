"""goszakup OWS client on fixtures shaped like the public help page examples.

Response shapes (keys, pagination, the 404 body) follow
https://ows.goszakup.gov.kz/help; identifiers, names and amounts are synthetic.
No test sends a request: every transport is a mock.
"""
import json
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import Mock

from django.test import SimpleTestCase, TestCase, override_settings

from apps.companies.models import Supplier
from apps.ingestion.dto import ResultStatus
from apps.ingestion.errors import SourceError
from apps.ingestion.models import IngestionRun
from apps.ingestion.observations import normalize_company_result, record_observation
from apps.ingestion.parsers.ows import (DEFAULT_BASE_URL, OwsClient, parse_contract, parse_page, parse_rnu,
                                        parse_subject, valid_base_url)
from apps.ingestion.parsers.rnu import RNU_SOURCE
from apps.ingestion.providers import SourceProviders
from apps.ingestion.transport import HttpTransport

SUPPLIER = '000000000001'
CUSTOMER = '000000000002'
TOKEN = 'synthetic-ows-token-0000000001'
TODAY = date(2026, 12, 4)

# /contract list page (help page example shape).
CONTRACT_PAGE = {
    'total': 3726048, 'limit': 50, 'next_page': '/contract?page=next&search_after=4996100',
    'items': [{'id': 4998364, 'contract_number': '9', 'contract_number_sys': '000000000002/180009/00',
               'trd_buy_id': 0, 'trd_buy_number_anno': None, 'ref_contract_type_id': 1,
               'ref_contract_status_id': 190, 'crdate': '2018-02-20 11:34:55', 'contract_sum_wnds': 60000,
               'supplier_id': 167688, 'supplier_biin': SUPPLIER, 'customer_id': 29891, 'customer_bin': CUSTOMER,
               'index_date': '2018-02-20 11:52:05', 'system_id': 3}]}
# /contract/{id} detail adds sign_date, descriptions and more.
CONTRACT_DETAIL = {**CONTRACT_PAGE['items'][0], 'sign_date': '2018-02-21 00:00:00', 'fin_year': 2018,
                   'contract_sum_wnds': Decimal('60000.50'), 'description_ru': 'Synthetic supply',
                   'ref_currency_code': 'KZT', 'last_update_date': '2018-02-22 10:00:00'}
# /rnu/{biin} entries (help page field names).
RNU_ENTRY = {'id': 5249, 'pid': 9142, 'customer_name_ru': 'Synthetic customer', 'customer_biin': CUSTOMER,
             'supplier_name_ru': 'Synthetic supplier', 'supplier_biin': SUPPLIER, 'supplier_innunp': None,
             'court_decision': 'D-1', 'court_decision_date': '2026-01-10 00:00:00',
             'start_date': '2026-01-15 09:00:00', 'end_date': '2028-01-15 00:00:00', 'ref_reason_id': 1,
             'index_date': '2026-01-15 09:05:00', 'system_id': 3, 'kato_list': ['710000000'], 'founders': None}
NOT_LISTED = {'name': 'Not Found', 'message': 'Поставщик не найден в реестре', 'code': 0, 'status': 404,
              'type': 'yii\\web\\NotFoundHttpException'}
# /subject/biin/{biin}.
SUBJECT = {'pid': 8097, 'bin': SUPPLIER, 'iin': None, 'inn': None, 'unp': None, 'regdate': '2018-01-03 09:06:17',
           'crdate': '2018-01-03 06:01:16', 'index_date': '2018-01-03 03:01:18', 'name_ru': 'Synthetic supplier',
           'name_kz': 'Synthetic supplier', 'email': 'office@example.org', 'phone': '+7 700 000 0000',
           'website': '', 'customer': 0, 'organizer': 0, 'supplier': 1, 'type_supplier': 1,
           'address': [{'id': 1, 'pid': 8097, 'address_type': 1, 'address': 'Synthetic street 1',
                        'kato_code': '710000000', 'phone': '', 'country_code': 'KZ'}]}


def client(*responses, enabled=True, token=TOKEN):
    transport = Mock()
    transport.fetch_json.side_effect = list(responses)
    return OwsClient(transport, token=token, base_url=DEFAULT_BASE_URL, enabled=enabled), transport


class OwsParsingTests(SimpleTestCase):
    def test_list_page_yields_items_and_search_after_cursor(self):
        items, cursor = parse_page(CONTRACT_PAGE)
        self.assertEqual((len(items), cursor), (1, '4996100'))
        self.assertEqual(parse_page({**CONTRACT_PAGE, 'next_page': ''})[1], None)
        for broken in ({**CONTRACT_PAGE, 'next_page': '/contract?search_after=x'}, {'items': {}},
                       {**CONTRACT_PAGE, 'next_page': None}, []):
            with self.subTest(broken=str(broken)[:40]), self.assertRaises(SourceError):
                parse_page(broken)

    def test_contract_maps_to_registry_record_with_decimal_amount(self):
        listed = parse_contract(CONTRACT_PAGE['items'][0])
        self.assertEqual((listed['contract_gos_id'], listed['contract_number']), (4998364, '9'))
        self.assertEqual((listed['supplier_bin'], listed['customer_bin']), (SUPPLIER, CUSTOMER))
        self.assertEqual(listed['amount'], Decimal('60000'))
        self.assertIsNone(listed['sign_date'])  # list items carry only a creation time
        detail = parse_contract(CONTRACT_DETAIL)
        self.assertEqual(detail['sign_date'], date(2018, 2, 21))
        self.assertEqual(detail['amount'], Decimal('60000.50'))
        self.assertEqual(detail['subject'], 'Synthetic supply')
        for change, code in (({'supplier_biin': '12'}, 'ows_contract_party_invalid'),
                             ({'customer_bin': None}, 'ows_contract_invalid'),
                             ({'contract_sum_wnds': 1.5}, 'ows_contract_amount_invalid'),
                             ({'id': 0}, 'ows_id_invalid'), ({'sign_date': 'soon'}, 'ows_contract_date_invalid')):
            with self.subTest(code=code), self.assertRaisesMessage(SourceError, code):
                parse_contract({**CONTRACT_DETAIL, **change})

    def test_register_keeps_current_entries_for_this_supplier_only(self):
        expired = {**RNU_ENTRY, 'id': 1, 'court_decision': 'D-0', 'end_date': '2025-01-01 00:00:00'}
        data = parse_rnu([RNU_ENTRY, expired, RNU_ENTRY], SUPPLIER, TODAY)
        self.assertEqual(data, {'bin': SUPPLIER, 'rnu_listed': True, 'rnu_entry_count': 1, 'rnu_entries': [
            {'customer_name': 'Synthetic customer', 'customer_bin': CUSTOMER, 'decision_number': 'D-1',
             'decision_date': '2026-01-10', 'included_at': '2026-01-15'}]})
        self.assertFalse(parse_rnu([expired], SUPPLIER, TODAY)['rnu_listed'])
        # A single object and a paged list are accepted; another supplier is not.
        self.assertTrue(parse_rnu(RNU_ENTRY, SUPPLIER, TODAY)['rnu_listed'])
        self.assertTrue(parse_rnu({'total': 1, 'limit': 50, 'next_page': '', 'items': [RNU_ENTRY]},
                                  SUPPLIER, TODAY)['rnu_listed'])
        with self.assertRaisesMessage(SourceError, 'rnu_card_identity_invalid'):
            parse_rnu([{**RNU_ENTRY, 'supplier_biin': '000000000003'}], SUPPLIER, TODAY)
        with self.assertRaisesMessage(SourceError, 'rnu_structure_invalid'):
            parse_rnu('nothing', SUPPLIER, TODAY)

    def test_subject_card_has_contacts_but_no_director(self):
        data = parse_subject(SUBJECT, SUPPLIER)
        self.assertEqual(data['name'], 'Synthetic supplier')
        self.assertEqual((data['address'], data['kato']), ('Synthetic street 1', '710000000'))
        self.assertEqual((data['participant_roles'], data['supplier_id']), ('Поставщик', 8097))
        self.assertEqual(data['registration_date'], date(2018, 1, 3))
        self.assertNotIn('director', data)
        # Unix time zero is the registry's empty value, not a registration date.
        self.assertIsNone(parse_subject({**SUBJECT, 'regdate': '1970-01-01 00:00:00'}, SUPPLIER)['registration_date'])
        with self.assertRaisesMessage(SourceError, 'supplier_card_identity_mismatch'):
            parse_subject({**SUBJECT, 'bin': '000000000003'}, SUPPLIER)

    def test_base_url_is_pinned_to_the_ows_host(self):
        for value in (DEFAULT_BASE_URL, 'https://ows.goszakup.gov.kz', 'https://ows.goszakup.gov.kz/v2/'):
            self.assertTrue(valid_base_url(value), value)
        for value in ('http://ows.goszakup.gov.kz/v3', 'https://ows.goszakup.gov.kz.example/v3',
                      'https://ows.goszakup.gov.kz/v3?token=x', 'https://user@ows.goszakup.gov.kz/v3',
                      'https://ows.goszakup.gov.kz/other', ''):
            self.assertFalse(valid_base_url(value), value)


class OwsClientTests(SimpleTestCase):
    def test_disabled_or_tokenless_client_sends_nothing(self):
        for options in ({'enabled': False}, {'token': ''}, {'token': 'short'}, {'token': 'has space in it 12345'}):
            ows, transport = client(**options)
            with self.subTest(options=options):
                self.assertFalse(ows.ready)
                with self.assertRaisesMessage(SourceError, 'ows_not_configured'):
                    ows.rnu(SUPPLIER)
        transport.fetch_json.assert_not_called()

    def test_register_lookup_sends_token_in_header_only(self):
        ows, transport = client((200, [RNU_ENTRY]))
        self.assertTrue(ows.rnu(SUPPLIER, today=TODAY)['rnu_listed'])
        url = transport.fetch_json.call_args.args[0]
        self.assertEqual(url, f'{DEFAULT_BASE_URL}/rnu/{SUPPLIER}')
        self.assertNotIn(TOKEN, url)
        self.assertEqual(transport.fetch_json.call_args.kwargs['headers'], {'Authorization': f'Bearer {TOKEN}'})

    def test_only_the_documented_not_found_answer_is_a_clean_register(self):
        ows, _ = client((404, NOT_LISTED))
        self.assertEqual(ows.rnu(SUPPLIER, today=TODAY),
                         {'bin': SUPPLIER, 'rnu_listed': False, 'rnu_entry_count': 0, 'rnu_entries': []})
        for body in ({**NOT_LISTED, 'message': 'Страница не найдена.'}, {'status': 404}, []):
            ows, _ = client((404, body))
            with self.subTest(body=str(body)[:40]), self.assertRaisesMessage(SourceError, 'ows_not_found_unrecognised'):
                ows.rnu(SUPPLIER, today=TODAY)

    def test_contract_completion_binds_parties_by_id_and_number(self):
        record = {'contract_gos_id': 4998364, 'contract_number': '9', '_raw': {'contract_number': '9'}}
        ows, transport = client((200, CONTRACT_DETAIL))
        completed = ows.complete_record(record)
        self.assertEqual((completed['supplier_bin'], completed['customer_bin']), (SUPPLIER, CUSTOMER))
        self.assertEqual(completed['_raw']['supplier_bin'], SUPPLIER)
        self.assertNotIn('supplier_bin', record)  # the page record is not mutated
        self.assertEqual(transport.fetch_json.call_args.args[0], f'{DEFAULT_BASE_URL}/contract/4998364')
        ows, _ = client((200, {**CONTRACT_DETAIL, 'contract_number': '10'}))
        with self.assertRaisesMessage(SourceError, 'ows_contract_identity_mismatch'):
            ows.complete_record(record)

    def test_contract_pages_follow_the_cursor(self):
        ows, transport = client((200, CONTRACT_PAGE), (200, {**CONTRACT_PAGE, 'next_page': ''}))
        records, cursor = ows.contracts_page()
        self.assertEqual((len(records), cursor), (1, '4996100'))
        _, cursor = ows.contracts_page(cursor, supplier=SUPPLIER)
        self.assertIsNone(cursor)
        self.assertEqual(transport.fetch_json.call_args.args[0],
                         f'{DEFAULT_BASE_URL}/contract/supplier/{SUPPLIER}?page=next&search_after=4996100')


def json_response(status, payload):
    return SimpleNamespace(status_code=status, text=json.dumps(payload, ensure_ascii=False),
                           headers={'Content-Type': 'application/json; charset=UTF-8'})


class OwsTransportTests(SimpleTestCase):
    def transport(self, responses):
        session = Mock()
        session.get.side_effect = responses
        return HttpTransport(session=session, clock=lambda: 0.0, sleeper=lambda seconds: None,
                             min_interval=0, retries=0), session

    def test_documented_404_is_returned_only_when_allowed(self):
        client_, _ = self.transport([json_response(404, NOT_LISTED), json_response(404, NOT_LISTED)])
        url = f'{DEFAULT_BASE_URL}/rnu/{SUPPLIER}'
        headers = {'Authorization': f'Bearer {TOKEN}'}
        self.assertEqual(client_.fetch_json(url, headers=headers, allow_not_found=True), (404, NOT_LISTED))
        with self.assertRaisesMessage(SourceError, 'source_http_404'):
            client_.fetch_json(url, headers=headers)

    def test_bearer_token_never_leaves_the_ows_host(self):
        client_, session = self.transport([])
        for url in ('https://old.goszakup.gov.kz/ru/registry/rnu', 'https://portal.kgd.gov.kz/x',
                    'https://pk.adata.kz/company/1'):
            with self.subTest(url=url), self.assertRaisesMessage(SourceError, 'source_url_not_allowed'):
                client_.fetch_json(url, headers={'Authorization': f'Bearer {TOKEN}'})
        with self.assertRaisesMessage(SourceError, 'source_url_not_allowed'):
            client_.fetch_json(f'{DEFAULT_BASE_URL}/rnu/{SUPPLIER}', headers={'X-Portal-Token': TOKEN})
        session.get.assert_not_called()


class OwsProviderTests(TestCase):
    def test_without_the_switch_the_html_register_is_used(self):
        transport = Mock()
        transport.get.return_value = SimpleNamespace(text='<html>Maintenance</html>')
        with override_settings(GOSZAKUP_USE_OWS=False, GOSZAKUP_API_TOKEN=TOKEN):
            result = SourceProviders(transport=transport).company(RNU_SOURCE, SUPPLIER)
        self.assertEqual(result.error_code, 'rnu_structure_invalid')
        transport.fetch_json.assert_not_called()
        with override_settings(GOSZAKUP_USE_OWS=True, GOSZAKUP_API_TOKEN=''):
            SourceProviders(transport=transport).company(RNU_SOURCE, SUPPLIER)
        transport.fetch_json.assert_not_called()

    @override_settings(GOSZAKUP_USE_OWS=True, GOSZAKUP_API_TOKEN=TOKEN, GOSZAKUP_OWS_BASE_URL=DEFAULT_BASE_URL)
    def test_enabled_register_is_saved_with_the_ows_url_and_register_fields(self):
        company = Supplier.objects.create(bin=SUPPLIER, name='Synthetic supplier')
        transport = Mock()
        transport.fetch_json.return_value = (200, [RNU_ENTRY])
        providers = SourceProviders(transport=transport)
        result = normalize_company_result(providers.company(RNU_SOURCE, SUPPLIER), company)
        self.assertEqual(result.status, ResultStatus.SUCCESS)
        observation = record_observation(IngestionRun.objects.create(mode='enrich'), result, company)
        self.assertEqual(observation.source_url, f'{DEFAULT_BASE_URL}/rnu/{SUPPLIER}')
        self.assertEqual(set(observation.normalized_values), {'bin', 'rnu_listed', 'rnu_entry_count', 'rnu_entries'})
        transport.get.assert_not_called()
        # An unrecognised 404 is a source failure, not a clean register.
        transport.fetch_json.return_value = (404, {'status': 404, 'message': 'Страница не найдена.'})
        failed = providers.company(RNU_SOURCE, SUPPLIER)
        self.assertEqual((failed.status, failed.error_code), (ResultStatus.UNAVAILABLE, 'ows_not_found_unrecognised'))

    @override_settings(GOSZAKUP_USE_OWS=True, GOSZAKUP_API_TOKEN=TOKEN, GOSZAKUP_OWS_BASE_URL=DEFAULT_BASE_URL)
    def test_enabled_contract_completion_rejects_unbound_records_into_retry(self):
        transport = Mock()
        transport.fetch_json.return_value = (200, {**CONTRACT_DETAIL, 'contract_number': 'other'})
        providers = SourceProviders(transport=transport)
        with self.assertRaisesMessage(SourceError, 'contract_party_identifier_invalid'):
            providers.complete_contract({'contract_gos_id': 4998364, 'contract_number': '9'})
        transport.get.assert_not_called()
        transport.fetch_json.side_effect = SourceError('source_http_503')
        with self.assertRaisesMessage(SourceError, 'source_http_503'):
            providers.complete_contract({'contract_gos_id': 4998364, 'contract_number': '9'})

    def test_participant_card_stays_on_html_even_when_enabled(self):
        transport = Mock()
        transport.get.side_effect = SourceError('source_http_503')
        with override_settings(GOSZAKUP_USE_OWS=True, GOSZAKUP_API_TOKEN=TOKEN):
            result = SourceProviders(transport=transport).company('goszakup_supplier', SUPPLIER)
        self.assertEqual(result.error_code, 'source_http_503')
        transport.fetch_json.assert_not_called()
