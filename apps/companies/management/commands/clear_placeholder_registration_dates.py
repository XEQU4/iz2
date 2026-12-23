"""Clear registration dates that are a source placeholder, not a real date.

The Goszakup registry card prints 1970-01-01 when it has no certificate date.
Only the company's normalised field and its selected-fact pointer change; the
source observations keep exactly what the source returned. Nothing is
recollected, regrouped or regenerated. Running it again changes nothing.
"""
import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.companies.models import Supplier
from apps.ingestion.models import SelectedFact
from apps.ingestion.placeholders import PLACEHOLDER_DATES


class Command(BaseCommand):
    help = 'Clear registration dates saved from a source placeholder (1970-01-01); --dry-run lists them only'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='List the affected companies without changing them')
        parser.add_argument('--log-dir', default=str(Path(settings.BASE_DIR) / 'artifacts' / 'data-fixes'),
                            help='Directory for the JSON change log (inside the ignored artifacts/ by default)')

    def handle(self, *args, dry_run=False, log_dir=None, **options):
        with transaction.atomic():
            companies = list(Supplier.objects.select_for_update().filter(
                registration_date__in=PLACEHOLDER_DATES).order_by('pk').values('pk', 'registration_date'))
            ids = [row['pk'] for row in companies]
            # Only pointers whose selected observation itself carries the placeholder.
            facts = [fact for fact in SelectedFact.objects.select_for_update().filter(
                supplier_id__in=ids, field='registration_date').select_related('observation').order_by('pk')
                if str((fact.observation.normalized_values or {}).get('registration_date', ''))[:10]
                in {str(value) for value in PLACEHOLDER_DATES}]
            changes = [{'supplier_id': row['pk'], 'old_registration_date': str(row['registration_date']),
                        'new_registration_date': None,
                        'selected_fact': next(({'id': fact.pk, 'observation_id': fact.observation_id}
                                               for fact in facts if fact.supplier_id == row['pk']), None)}
                       for row in companies]
            for change in changes:
                fact = change['selected_fact']
                self.stdout.write(f"company {change['supplier_id']}: {change['old_registration_date']} -> empty"
                                  + (f"; selected fact {fact['id']} (observation {fact['observation_id']}) removed"
                                     if fact else ''))
            if dry_run:
                self.stdout.write(f'Dry run: {len(changes)} companies would change; nothing was written.')
                transaction.set_rollback(True)
                return
            if not changes:
                self.stdout.write('Nothing to change.')
                return
            # update() leaves updated_at alone: this corrects a stored value, it is not a new source check.
            updated = Supplier.objects.filter(pk__in=ids, registration_date__in=PLACEHOLDER_DATES).update(
                registration_date=None)
            removed, _ = SelectedFact.objects.filter(pk__in=[fact.pk for fact in facts]).delete()
            # Written before commit: a change without its log is rolled back.
            path = Path(log_dir)
            path.mkdir(parents=True, exist_ok=True)
            stamp = timezone.now().strftime('%Y%m%dT%H%M%S%fZ')
            log = path / f'placeholder_registration_dates_{stamp}.json'
            with log.open('x', encoding='utf-8') as handle:
                json.dump({'command': 'clear_placeholder_registration_dates', 'applied_at': timezone.now().isoformat(),
                           'companies_updated': updated, 'selected_facts_removed': removed,
                           'changes': changes}, handle, indent=2)
        self.stdout.write(f'Updated {updated} companies, removed {removed} selected facts. Log: {log}')
