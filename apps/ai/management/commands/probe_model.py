"""Measure the local model's evidence selection on saved analyses without saving anything.

Each selected analysis goes through the same prepared request, validation,
one repair attempt and grounded rendering as a real generation. Nothing is
written: no explanation, job, state or cache entry. The report holds counts,
validation codes, timing and token totals only, never names or identifiers
from the evidence.
"""
import json
import statistics
import time
from collections import Counter
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import F

from django.utils import timezone

from apps.ai.models import AnalysisSnapshot, AnalysisState
from apps.ai.rules import RULES_VERSION, evaluate
from apps.ai.services import collect_inputs, plain
from apps.ai.presentation import DOCUMENT_VERSION, build_document, document_text
from apps.ai.providers import (PROMPT_VERSION, ProviderError, configuration, generate,
                               resolve_ollama_digest)


def _percentile(values, share):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(share * (len(ordered) - 1)))]


def unsaved_current_analysis(state):
    """The current rules applied in memory to the group's saved graph; never saved."""
    snapshot = state.cluster.current_snapshot
    inputs = plain(collect_inputs(snapshot, timezone.localdate()))
    findings, metrics, limits = evaluate(inputs)
    return AnalysisSnapshot(cluster=state.cluster, graph_snapshot=snapshot, version=0,
                            rules_version=RULES_VERSION, as_of=timezone.localdate(), inputs=inputs,
                            findings=findings, metrics=metrics, limitations=limits)


def summarise(rows, *, model, digest):
    """Aggregate per-analysis probe rows; undefined values stay None."""
    ok = [row for row in rows if row['status'] == 'ok']
    durations = [row['duration_ms'] for row in ok]
    tokens = [row['output_tokens'] for row in ok if row.get('output_tokens') is not None]
    return {
        'model': model,
        'resolved_model_digest': digest,
        'prompt_version': PROMPT_VERSION,
        'document_version': DOCUMENT_VERSION,
        'analyses': len(rows),
        'finding_codes': dict(Counter(code for row in rows for code in row.get('codes', []))),
        'ok': len(ok),
        'ok_rate': round(len(ok) / len(rows), 3) if rows else None,
        'first_attempt_ok': sum(row.get('attempts') == 1 for row in ok),
        'repaired_ok': sum(row.get('attempts') == 2 for row in ok),
        'failure_codes': dict(Counter(row['code'] for row in rows if row['status'] != 'ok')),
        'duration_ms': {'median': statistics.median(durations) if durations else None,
                        'p90': _percentile(durations, 0.9), 'max': max(durations) if durations else None},
        'output_tokens_median': statistics.median(tokens) if tokens else None,
        'limitation': 'Valid selection and rendering only; wording quality needs human review.',
    }


class Command(BaseCommand):
    help = 'Probe local-model evidence selection on saved analyses (read-only; nothing is saved).'

    def add_arguments(self, parser):
        parser.add_argument('--limit', type=int, default=10, help='Analyses to probe (1-200).')
        parser.add_argument('--output', help='Optional JSON report path under artifacts/.')
        parser.add_argument('--current-rules', action='store_true',
                            help='Apply the current rules in memory to each saved graph (nothing is saved).')

    def handle(self, *args, **options):
        limit = options['limit']
        if not 1 <= limit <= 200:
            raise CommandError('--limit must be between 1 and 200.')
        output = None
        if options['output']:
            root = (Path(settings.BASE_DIR) / 'artifacts').resolve()
            output = (Path(settings.BASE_DIR) / options['output']).resolve()
            if root not in output.parents:
                raise CommandError('The report must be written under artifacts/.')
        try:
            # Only the local provider: a probe must never spend on a paid API.
            config = configuration('ollama')
        except ProviderError as error:
            raise CommandError(str(error)) from None
        with transaction.atomic():
            if connection.vendor == 'postgresql':
                with connection.cursor() as cursor:
                    cursor.execute('SET TRANSACTION READ ONLY')
            states = (AnalysisState.objects.select_related('analysis', 'cluster__current_snapshot')
                      .filter(cluster__is_active=True,
                              analysis__graph_snapshot=F('cluster__current_snapshot'))
                      .order_by('cluster_id'))
            analyses = [unsaved_current_analysis(state) if options['current_rules'] else state.analysis
                        for state in states]
            analyses = [analysis for analysis in analyses
                        if any(item.get('code') != 'company_check_unknown' for item in analysis.findings)]
            # Groups with more findings exercise more of the closed grammar.
            analyses.sort(key=lambda analysis: (-len(analysis.findings), analysis.cluster_id))
            analyses = analyses[:limit]
            if not analyses:
                raise CommandError('No saved analyses with findings are available.')
            digest = resolve_ollama_digest(config)
            rows = []
            for index, analysis in enumerate(analyses, 1):
                started = time.monotonic()
                try:
                    plan, totals = generate(analysis, config)
                    document_text(build_document(analysis, plan))
                    row = {'status': 'ok', 'codes': sorted({item['code'] for item in analysis.findings}), 'attempts': totals.get('attempts'),
                           'duration_ms': totals.get('duration_ms'),
                           'output_tokens': totals.get('output_tokens'),
                           'findings': len(analysis.findings)}
                except ProviderError as error:
                    row = {'status': 'failed', 'code': str(error),
                           'codes': sorted({item['code'] for item in analysis.findings}),
                           'duration_ms': round((time.monotonic() - started) * 1000),
                           'findings': len(analysis.findings)}
                except (ValueError, KeyError, TypeError) as error:
                    row = {'status': 'failed', 'code': 'render_' + type(error).__name__,
                           'duration_ms': round((time.monotonic() - started) * 1000),
                           'findings': len(analysis.findings)}
                rows.append(row)
                self.stderr.write(f'{index}/{len(analyses)} {row["status"]} {row.get("code", "")}'
                                  f' {row["duration_ms"]} ms')
        summary = summarise(rows, model=config.model, digest=digest)
        summary['rules'] = RULES_VERSION if options['current_rules'] else 'saved analyses'
        report = {'summary': summary, 'rows': rows}
        if output:
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_text(json.dumps(report, indent=2), encoding='utf-8')
        self.stdout.write(json.dumps(report['summary'], indent=2))

