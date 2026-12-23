from django.test import SimpleTestCase

from apps.companies.kato import resolve, version
from apps.ingestion.parsers.companies import SupplierRegistryParser


class KatoTests(SimpleTestCase):
    def test_settlement_rural_district_and_city_administration(self):
        self.assertEqual(resolve('103230100'), {'kato': '103230100', 'region': 'область Абай', 'city': 'с.Карааул'})
        self.assertEqual(resolve('103230000')['city'], 'Абайский район')
        self.assertEqual(resolve('101000000')['city'], 'г.Семей')
        self.assertEqual(resolve('101010000')['city'], 'г.Семей')
        self.assertEqual(resolve('100000000')['city'], '')

    def test_republican_cities_are_their_own_region(self):
        self.assertEqual(resolve('751110000'), {'kato': '751110000', 'region': 'г.Алматы', 'city': 'г.Алматы'})

    def test_unknown_or_malformed_codes_resolve_nothing(self):
        for code in (None, '', '12345', '99999999x', '999999999'):
            self.assertIsNone(resolve(code))

    def test_directory_is_versioned(self):
        self.assertEqual(version(), 'kato-2026-11-17')

    def test_address_fallback_never_repeats_region_as_city(self):
        parser = SupplierRegistryParser(transport=type('T', (), {'session': None})())
        self.assertEqual(parser.parse_region_city('Казахстан, Алматинская область, ул. Абая 1'),
                         ('Алматинская область', None))
        self.assertEqual(parser.parse_region_city('Алматинская область, г.Конаев, ул. Абая 1'),
                         ('Алматинская область', 'г.Конаев'))


class SupplierCardKatoTests(SimpleTestCase):
    CARD = ('<html><body><table><tr><th>БИН участника</th><td>000000000001</td></tr>'
            '<tr><th>Наименование на рус. языке</th><td>Synthetic</td></tr></table>'
            '<div class="panel"><h4>Контактная информация</h4><table>'
            '<tr><th>Страна</th><th>КАТО</th><th>Полный адрес(рус)</th></tr>'
            '<tr><td>Казахстан</td><td>{kato}</td><td>Абай, КУРЫМБАЯ, Луговой1</td></tr>'
            '</table></div></body></html>')

    def parse(self, kato):
        from unittest.mock import Mock
        return SupplierRegistryParser(transport=Mock()).parse_supplier_page(self.CARD.format(kato=kato))

    def test_known_code_places_the_company(self):
        data = self.parse('103230100')
        self.assertEqual((data['region'], data['city'], data['kato'], data['location_source']),
                         ('область Абай', 'с.Карааул', '103230100', 'kato'))
        self.assertEqual(data['_raw']['region'], 'Абай')

    def test_unknown_code_falls_back_to_the_address_text(self):
        data = self.parse('999999999')
        self.assertEqual((data['region'], data['kato'], data['location_source']), ('Абай', None, 'address'))
