"""Measure the local model's evidence selection on saved analyses without saving anything.

Each selected analysis goes through the same prepared request, validation,
one repair attempt and grounded rendering as a real generation. Nothing is
written to the database: no explanation, job, state or cache entry. The report
holds counts, validation codes, timing and token totals only, never names or
identifiers from the evidence.

For a model comparison, --freeze-set writes a fixed evaluation set (each
distinct saved graph state once, under the current rules, in memory) and
--set probes every model on exactly those analyses. --texts writes the
selected wording for human review. Sets and texts contain evidence and stay
private under artifacts/.
"""
import hashlib
import json
import statistics
import time
from collections import Counter
from datetime import date
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import F

from django.utils import timezone

from apps.ai.grounding import render_grounded_narrative
from apps.ai.models import AnalysisSnapshot, AnalysisState
from apps.ai.rules import RULES_VERSION, evaluate
from apps.ai.services import collect_inputs, input_hash, plain
from apps.ai.presentation import DOCUMENT_VERSION, TITLES, build_document, document_text
from apps.graph.models import GraphSnapshot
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


SET_FORMAT = 'model-evaluation-set-1'


def _useful(findings):
    return any(item.get('code') != 'company_check_unknown' for item in findings)


def freeze_items(limit):
    """Each distinct saved graph state once, evaluated in memory under the current rules.

    Graph snapshots are immutable; company checks are read as currently saved.
    States whose inputs hash identically are one item, so a group that was
    re-versioned without new evidence is not counted twice.
    """
    items, seen, eligible = [], set(), 0
    for snapshot in GraphSnapshot.objects.order_by('cluster_id', 'version').iterator():
        inputs = plain(collect_inputs(snapshot, snapshot.as_of))
        findings, metrics, limits = (plain(part) for part in evaluate(inputs))
        key = input_hash(inputs)
        if not _useful(findings) or key in seen:
            continue
        seen.add(key)
        eligible += 1
        items.append({'cluster_id': snapshot.cluster_id, 'graph_snapshot_id': snapshot.pk,
                      'graph_version': snapshot.version, 'as_of': snapshot.as_of.isoformat(),
                      'input_hash': key, 'inputs': inputs, 'findings': findings, 'metrics': metrics,
                      'limitations': limits})
    # Groups with more findings exercise more of the closed grammar.
    items.sort(key=lambda item: (-len(item['findings']), item['cluster_id'], item['graph_version']))
    items = items[:limit]
    for number, item in enumerate(items, 1):
        item['item'] = number
    return items, eligible


def load_set(path):
    """Unsaved analyses from a frozen set; a changed input fails instead of drifting."""
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        raise CommandError('The evaluation set cannot be read.') from None
    if not isinstance(data, dict) or data.get('format') != SET_FORMAT or not data.get('items'):
        raise CommandError('Not an evaluation set.')
    analyses = []
    for item in data['items']:
        if input_hash(item['inputs']) != item['input_hash']:
            raise CommandError(f'Evaluation set item {item["item"]} does not match its input hash.')
        analysis = AnalysisSnapshot(cluster_id=item['cluster_id'], graph_snapshot_id=item['graph_snapshot_id'],
                                    version=0, rules_version=data['rules_version'],
                                    as_of=date.fromisoformat(item['as_of']), inputs=item['inputs'],
                                    findings=item['findings'], metrics=item['metrics'],
                                    limitations=item['limitations'])
        analysis.set_item = item['item']
        analyses.append(analysis)
    return data, analyses


def review_text(analysis, plan):
    """The model's selected narrative for human review, plus the findings it chose from."""
    narrative = render_grounded_narrative(analysis, plan)
    findings = sorted((item for item in analysis.findings if item.get('code') != 'company_check_unknown'),
                      key=lambda item: (-item.get('contribution', 0), item['id']))
    return {'findings': [{'id': item['id'], 'title': TITLES.get(item['code'], item['code']),
                          'points': item.get('contribution', 0)} for item in findings],
            'paragraphs': [{'finding_id': part['finding_ids'][0], 'text': part['text']}
                           for part in narrative['paragraphs']],
            'checks': [{'finding_id': part['finding_ids'][0], 'text': part['text']}
                       for part in narrative['checks']]}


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
        parser.add_argument('--limit', type=int, help='Analyses to probe or freeze (1-200; default 10, '
                                                         'or the whole set with --set).')
        parser.add_argument('--output', help='Optional JSON report path under artifacts/.')
        parser.add_argument('--current-rules', action='store_true',
                            help='Apply the current rules in memory to each saved graph (nothing is saved).')
        parser.add_argument('--freeze-set', help='Write a fixed evaluation set under artifacts/ and stop.')
        parser.add_argument('--set', dest='set_path', help='Probe the analyses of a frozen evaluation set.')
        parser.add_argument('--texts', help='With --set: write the selected wording under artifacts/ for review.')

    @staticmethod
    def private_path(value):
        root = (Path(settings.BASE_DIR) / 'artifacts').resolve()
        path = (Path(settings.BASE_DIR) / value).resolve()
        if root not in path.parents:
            raise CommandError('Reports, sets and texts must be under artifacts/.')
        return path

    def handle(self, *args, **options):
        limit = options['limit']
        if limit is not None and not 1 <= limit <= 200:
            raise CommandError('--limit must be between 1 and 200.')
        if options['texts'] and not options['set_path']:
            raise CommandError('--texts needs --set: review texts must refer to a frozen set.')
        if options['set_path'] and (options['current_rules'] or options['freeze_set']):
            raise CommandError('--set already fixes the rules and analyses.')
        output = self.private_path(options['output']) if options['output'] else None
        texts_path = self.private_path(options['texts']) if options['texts'] else None
        if options['freeze_set']:
            return self.freeze(self.private_path(options['freeze_set']), limit or 100)
        set_data = None
        if options['set_path']:
            set_path = self.private_path(options['set_path'])
            set_data, set_analyses = load_set(set_path)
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
            if set_data is not None:
                analyses = set_analyses[:limit] if limit else set_analyses
            else:
                analyses = [unsaved_current_analysis(state) if options['current_rules'] else state.analysis
                            for state in states]
                analyses = [analysis for analysis in analyses if _useful(analysis.findings)]
                # Groups with more findings exercise more of the closed grammar.
                analyses.sort(key=lambda analysis: (-len(analysis.findings), analysis.cluster_id))
                analyses = analyses[:limit or 10]
            if not analyses:
                raise CommandError('No saved analyses with findings are available.')
            digest = resolve_ollama_digest(config)
            rows, texts = [], []
            for index, analysis in enumerate(analyses, 1):
                started = time.monotonic()
                try:
                    plan, totals = generate(analysis, config)
                    document_text(build_document(analysis, plan))
                    row = {'status': 'ok', 'codes': sorted({item['code'] for item in analysis.findings}), 'attempts': totals.get('attempts'),
                           'duration_ms': totals.get('duration_ms'),
                           'output_tokens': totals.get('output_tokens'),
                           'findings': len(analysis.findings)}
                    if texts_path:
                        texts.append({'item': analysis.set_item, **review_text(analysis, plan)})
                except ProviderError as error:
                    row = {'status': 'failed', 'code': str(error),
                           'codes': sorted({item['code'] for item in analysis.findings}),
                           'duration_ms': round((time.monotonic() - started) * 1000),
                           'findings': len(analysis.findings)}
                except (ValueError, KeyError, TypeError) as error:
                    row = {'status': 'failed', 'code': 'render_' + type(error).__name__,
                           'duration_ms': round((time.monotonic() - started) * 1000),
                           'findings': len(analysis.findings)}
                if set_data is not None:
                    row['item'] = analysis.set_item
                rows.append(row)
                self.stderr.write(f'{index}/{len(analyses)} {row["status"]} {row.get("code", "")}'
                                  f' {row["duration_ms"]} ms')
        summary = summarise(rows, model=config.model, digest=digest)
        summary['rules'] = (set_data['rules_version'] if set_data is not None
                            else RULES_VERSION if options['current_rules'] else 'saved analyses')
        if set_data is not None:
            summary['set'] = {'sha256': hashlib.sha256(set_path.read_bytes()).hexdigest(),
                              'items': len(set_data['items'])}
        report = {'summary': summary, 'rows': rows}
        if output:
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_text(json.dumps(report, indent=2), encoding='utf-8')
        if texts_path:
            texts_path.parent.mkdir(parents=True, exist_ok=True)
            texts_path.write_text(json.dumps({'model': config.model, 'resolved_model_digest': digest,
                                              'set_sha256': summary['set']['sha256'], 'items': texts},
                                             indent=2, ensure_ascii=False), encoding='utf-8')
        self.stdout.write(json.dumps(report['summary'], indent=2))

    def freeze(self, path, limit):
        if path.exists():
            raise CommandError('The evaluation set already exists; a frozen set is never overwritten.')
        with transaction.atomic():
            if connection.vendor == 'postgresql':
                with connection.cursor() as cursor:
                    cursor.execute('SET TRANSACTION READ ONLY')
            items, eligible = freeze_items(limit)
        if not items:
            raise CommandError('No saved graph states with findings are available.')
        data = {'format': SET_FORMAT, 'created_at': timezone.now().isoformat(), 'rules_version': RULES_VERSION,
                'document_version': DOCUMENT_VERSION, 'distinct_states': eligible, 'items': items}
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('x', encoding='utf-8') as handle:
            json.dump(data, handle, indent=1, ensure_ascii=False)
        summary = {'items': len(items), 'distinct_states': eligible,
                   'clusters': len({item['cluster_id'] for item in items}), 'rules': RULES_VERSION,
                   'finding_codes': dict(Counter(finding['code'] for item in items for finding in item['findings'])),
                   'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
        self.stdout.write(json.dumps(summary, indent=2))

