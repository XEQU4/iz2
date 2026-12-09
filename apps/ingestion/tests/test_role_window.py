"""Role observation windows: collection dates and source-record update dates, never appointment dates."""
from datetime import date, datetime, timedelta, timezone as dt_timezone
from pathlib import Path
from unittest.mock import Mock

from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from apps.api.role_window import merge_windows, role_window
from apps.api.testing import sign_in
from apps.companies.models import Supplier
from apps.ingestion.dto import ResultStatus, SourceResult
from apps.ingestion.identities import synchronize_director
from apps.ingestion.models import IngestionRun
from apps.ingestion.observations import record_observation
from apps.ingestion.parsers.companies import SupplierRegistryParser
from apps.owners.models import Directorship


class RegistryUpdateDateParserTests(SimpleTestCase):
    def parse(self, value):
        base = (Path(__file__).resolve().parents[3] / 'tests/fixtures/supplier_card.html').read_text(encoding='utf-8')
        row = f'<table><tr><th>Дата последнего обновления</th><td>{value}</td></tr></table>'
        return SupplierRegistryParser(transport=Mock()).parse_supplier_page(base.replace('</body>', row + '</body>'))

    def test_the_card_update_date_is_kept_as_a_date(self):
        self.assertEqual(self.parse('2024-01-25 10:54:40')['registry_updated_on'], date(2024, 1, 25))

    def test_an_unreadable_update_date_is_left_out_without_failing_the_card(self):
        data = self.parse('unknown')
        self.assertIsNone(data['registry_updated_on'])
        self.assertEqual(data['bin'], '000000000001')


class RoleSourceUpdateDateTests(TestCase):
    def setUp(self):
        self.run = IngestionRun.objects.create(mode='enrich')
        self.company = Supplier.objects.create(bin='000000000001', name='Synthetic company')
        self.start = datetime(2026, 12, 1, 6, 0, tzinfo=dt_timezone.utc)

    def sync(self, when, updated=None, name='Synthetic person', identifier='000000000010'):
        facts = {'bin': self.company.bin, 'director_name': name, 'director_iin': identifier,
                 'director_iin_verified': True}
        if updated is not None:
            facts['registry_updated_on'] = updated
        observation = record_observation(self.run, SourceResult(
            'goszakup_supplier', f'company:{self.company.bin}', ResultStatus.SUCCESS, data=facts, observed_at=when),
            self.company)
        synchronize_director(self.company, observation)
        return observation

    def test_the_earliest_card_update_showing_the_director_is_kept(self):
        self.sync(self.start, '2025-03-01')
        self.sync(self.start + timedelta(days=1), '2025-06-01')
        self.assertEqual(Directorship.objects.get().source_updated_on, date(2025, 3, 1))
        self.sync(self.start + timedelta(days=2), '2024-11-20')
        self.assertEqual(Directorship.objects.get().source_updated_on, date(2024, 11, 20))

    def test_an_update_date_after_the_retrieval_or_unreadable_is_ignored(self):
        self.sync(self.start, '2027-01-01')
        self.sync(self.start + timedelta(days=1), 'not a date')
        self.assertIsNone(Directorship.objects.get().source_updated_on)

    def test_a_new_director_does_not_inherit_the_previous_card_date(self):
        self.sync(self.start, '2025-03-01')
        self.sync(self.start + timedelta(days=1), '2026-11-30', name='Synthetic successor', identifier='000000000011')
        current = Directorship.objects.get(is_current=True)
        self.assertEqual(current.source_updated_on, date(2026, 11, 30))
        previous = Directorship.objects.get(is_current=False)
        self.assertEqual(previous.source_updated_on, date(2025, 3, 1))

    def test_window_uses_the_earlier_bound_and_says_which(self):
        observation = self.sync(self.start, '2025-03-01')
        role = Directorship.objects.select_related('source_observation').get()
        self.assertEqual(role_window(role), {'observed_since': date(2025, 3, 1), 'observed_since_basis': 'source_record',
                                             'observed_last': timezone.localdate(observation.observed_at),
                                             'observed_ended': False})
        role.source_updated_on = None
        self.assertEqual(role_window(role)['observed_since_basis'], 'collection')

    def test_an_inactive_role_ends_at_the_collection_that_no_longer_showed_it(self):
        self.sync(self.start)
        later = self.sync(self.start + timedelta(days=5), name='Synthetic successor', identifier='000000000011')
        role = Directorship.objects.get(is_current=False)
        window = role_window(role)
        self.assertEqual((window['observed_last'], window['observed_ended']),
                         (timezone.localdate(later.observed_at), True))

    def test_legacy_roles_have_no_window(self):
        self.sync(self.start)
        role = Directorship.objects.get()
        role.source = 'legacy'
        self.assertEqual(role_window(role)['observed_since'], None)

    def test_a_card_merges_the_earliest_start_and_the_latest_current_confirmation(self):
        merged = merge_windows([
            {'observed_since': date(2025, 1, 1), 'observed_since_basis': 'collection',
             'observed_last': date(2025, 5, 1), 'observed_ended': True},
            {'observed_since': date(2024, 1, 1), 'observed_since_basis': 'source_record',
             'observed_last': date(2026, 12, 1), 'observed_ended': False}])
        self.assertEqual(merged, {'observed_since': date(2024, 1, 1), 'observed_since_basis': 'source_record',
                                  'observed_last': date(2026, 12, 1), 'observed_ended': False})

    def test_role_list_and_person_card_publish_the_window(self):
        sign_in(self.client)
        self.sync(self.start, '2025-03-01')
        role = Directorship.objects.get()
        body = self.client.get(f'/api/v1/directorships/?company_id={self.company.pk}').json()
        row = body['results'][0]
        self.assertEqual((row['observed_since'], row['observed_since_basis'], row['observed_ended']),
                         ('2025-03-01', 'source_record', False))
        person = self.client.get(f'/api/v1/people/{role.person_identity_id}/').json()
        card = person['companies'][0]
        self.assertEqual((card['observed_since'], card['observed_since_basis']), ('2025-03-01', 'source_record'))
        self.assertIsNone(card['start_date'])
