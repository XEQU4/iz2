"""probe_model measures local selection on saved analyses and saves nothing."""
import json
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from .grounding import selection_context
from .management.commands.probe_model import summarise
from .models import AnalysisJob, AnalysisState, Explanation
from .providers import ProviderError
from .services import prepare_analysis
from .test_grounding import closed_plan
from .tests import AnalysisFixtures


@override_settings(AI_PROVIDER='template', AI_MODEL='', AI_BASE_URL='')
class ProbeModelTests(AnalysisFixtures, TestCase):
    def run_probe(self, *args):
        out, err = StringIO(), StringIO()
        call_command('probe_model', *args, stdout=out, stderr=err)
        return json.loads(out.getvalue()), err.getvalue()

    def test_successful_and_failed_selections_are_counted_without_saving(self):
        cluster, _ = self.group()
        analysis, _ = prepare_analysis(cluster.pk)
        finding = analysis.findings[0]
        self.assertEqual(selection_context(analysis, finding)['finding_id'], finding['id'])
        saved = (Explanation.objects.count(), AnalysisJob.objects.count(), AnalysisState.objects.count())
        plan = closed_plan([finding['id']])
        with patch('apps.ai.management.commands.probe_model.generate',
                   return_value=(plan, {'attempts': 2, 'duration_ms': 1200, 'output_tokens': 90})), \
                patch('apps.ai.management.commands.probe_model.resolve_ollama_digest', return_value='abc123'):
            summary, progress = self.run_probe('--limit', '5')
        self.assertEqual((summary['analyses'], summary['ok'], summary['repaired_ok']), (1, 1, 1))
        self.assertEqual(summary['resolved_model_digest'], 'abc123')
        self.assertEqual(summary['model'], 'qwen3:4b')
        self.assertIn('1/1 ok', progress)
        with patch('apps.ai.management.commands.probe_model.generate',
                   side_effect=ProviderError('output_variant_invalid')), \
                patch('apps.ai.management.commands.probe_model.resolve_ollama_digest', return_value=None):
            summary, _ = self.run_probe()
        self.assertEqual(summary['ok_rate'], 0.0)
        self.assertEqual(summary['failure_codes'], {'output_variant_invalid': 1})
        self.assertEqual(saved, (Explanation.objects.count(), AnalysisJob.objects.count(),
                                 AnalysisState.objects.count()))
        # Current rules are applied in memory: the same group, nothing new is saved.
        from .models import AnalysisSnapshot
        analyses = AnalysisSnapshot.objects.count()
        with patch('apps.ai.management.commands.probe_model.generate',
                   return_value=(plan, {'attempts': 1, 'duration_ms': 900})), \
                patch('apps.ai.management.commands.probe_model.resolve_ollama_digest', return_value=None):
            current, _ = self.run_probe('--current-rules')
        self.assertEqual((current['ok'], current['rules']), (1, 'review-rules-5.3'))
        self.assertIn('shared_address', current['finding_codes'])
        self.assertEqual(AnalysisSnapshot.objects.count(), analyses)
        # No company names, identifiers or evidence values in the report.
        self.assertNotIn('Synthetic', json.dumps(summary))

    def test_arguments_and_empty_inputs_are_rejected(self):
        with self.assertRaisesMessage(CommandError, '--limit'):
            call_command('probe_model', '--limit', '0', stdout=StringIO())
        with self.assertRaisesMessage(CommandError, 'artifacts/'):
            call_command('probe_model', '--output', '../outside.json', stdout=StringIO())
        with self.assertRaisesMessage(CommandError, 'No saved analyses'):
            call_command('probe_model', stdout=StringIO(), stderr=StringIO())

    def test_frozen_set_fixes_inputs_and_texts_stay_private(self):
        import shutil
        import tempfile
        from pathlib import Path
        from django.conf import settings
        root = Path(settings.BASE_DIR) / 'artifacts'
        root.mkdir(exist_ok=True)
        folder = Path(tempfile.mkdtemp(prefix='probe-test-', dir=root))
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        relative = folder.relative_to(settings.BASE_DIR).as_posix()
        cluster, _ = self.group()
        prepare_analysis(cluster.pk)
        out = StringIO()
        call_command('probe_model', '--freeze-set', f'{relative}/set.json', stdout=out)
        frozen = json.loads(out.getvalue())
        self.assertEqual((frozen['items'], frozen['clusters']), (1, 1))
        data = json.loads((folder / 'set.json').read_text(encoding='utf-8'))
        self.assertEqual(data['rules_version'], 'review-rules-5.3')
        item = data['items'][0]
        self.assertEqual(item['item'], 1)
        # A frozen set is never overwritten.
        with self.assertRaisesMessage(CommandError, 'never overwritten'):
            call_command('probe_model', '--freeze-set', f'{relative}/set.json', stdout=StringIO())
        finding = next(entry for entry in item['findings'] if entry['code'] != 'company_check_unknown')
        ranked = sorted((entry for entry in item['findings'] if entry['code'] != 'company_check_unknown'),
                        key=lambda entry: (-entry.get('contribution', 0), entry['id']))
        plan = closed_plan([entry['id'] for entry in ranked[:1]])
        with patch('apps.ai.management.commands.probe_model.generate',
                   return_value=(plan, {'attempts': 1, 'duration_ms': 700})),                 patch('apps.ai.management.commands.probe_model.resolve_ollama_digest', return_value=None):
            summary, _ = self.run_probe('--set', f'{relative}/set.json', '--texts', f'{relative}/texts.json',
                                        '--output', f'{relative}/report.json')
        self.assertEqual((summary['ok'], summary['set']['items']), (1, 1))
        self.assertEqual(summary['rules'], 'review-rules-5.3')
        report = json.loads((folder / 'report.json').read_text(encoding='utf-8'))
        self.assertEqual(report['rows'][0]['item'], 1)
        self.assertNotIn('Synthetic', json.dumps(report))
        texts = json.loads((folder / 'texts.json').read_text(encoding='utf-8'))
        self.assertEqual(texts['items'][0]['item'], 1)
        self.assertTrue(texts['items'][0]['paragraphs'][0]['text'])
        self.assertTrue(any(entry['id'] == finding['id'] for entry in texts['items'][0]['findings']))
        # A changed input is refused instead of silently drifting between models.
        item['input_hash'] = '0' * 64
        (folder / 'set.json').write_text(json.dumps(data), encoding='utf-8')
        with self.assertRaisesMessage(CommandError, 'does not match its input hash'):
            call_command('probe_model', '--set', f'{relative}/set.json', stdout=StringIO())
        with self.assertRaisesMessage(CommandError, '--texts needs --set'):
            call_command('probe_model', '--texts', f'{relative}/t.json', stdout=StringIO())
        with self.assertRaisesMessage(CommandError, 'artifacts/'):
            call_command('probe_model', '--freeze-set', '../outside.json', stdout=StringIO())

    def test_summary_keeps_undefined_values_null(self):
        summary = summarise([{'status': 'failed', 'code': 'provider_timeout', 'duration_ms': 5}],
                            model='m', digest=None)
        self.assertEqual(summary['duration_ms'], {'median': None, 'p90': None, 'max': None})
        self.assertIsNone(summary['output_tokens_median'])
        self.assertIsNone(summarise([], model='m', digest=None)['ok_rate'])
