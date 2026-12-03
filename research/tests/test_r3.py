"""Tests for the new execution path; frozen scientific functions are reused."""
import sys
from pathlib import Path
import unittest
from unittest.mock import patch
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'src'))
from iz2_research.common import read_json, safe_path, digest
from iz2_research.final_run import expected_conditions, evaluate, parent_check, run
from iz2_research.baseline import preprocess
from iz2_research.methods import METHODS, method_graph
from iz2_research.metrics import measurements
from iz2_research.interventions import input_hash
from test_baseline_r1 import dataset, company, role


class R3Tests(unittest.TestCase):
    def test_final_condition_grid(self):
        c = read_json(safe_path('configs/final_r3.json'))
        grid = expected_conditions(c)
        self.assertEqual(len(grid), 639)
        self.assertEqual(sum(r[0] == 'real' for r in grid), 631)
        self.assertEqual(sum(r[1] == 'missing' for r in grid), 450)
        self.assertEqual(sum(r[1] == 'service' for r in grid), 150)
        self.assertEqual(sum(r[1] == 'bridge' for r in grid), 30)
        self.assertEqual(sum(r[1] == 'original' for r in grid), 1)

    def test_pilot_grid_unchanged(self):
        self.assertEqual(len(expected_conditions(read_json(safe_path('configs/pilot_r2.json')))), 27)

    def test_parent_freeze_and_archived_protocol(self):
        f = parent_check()
        self.assertEqual(f['version'], 'r2.1')

    def test_evaluate_keeps_five_methods_and_input_hash(self):
        d = dataset([company(1, email='x@example.invalid'), company(2, email='x@example.invalid'), company(3)])
        p = preprocess(d)[0]
        before = digest(p)
        refs = {m: method_graph(p, m) for m in METHODS}
        rows, graphs = evaluate('fixture', 'synthetic', 'fixture', 'original', 'none', 0, None, None,
                                p, input_hash(d), refs, ['1', '2'], [['1', '2'], ['3']])
        self.assertEqual(len(rows), 5)
        self.assertEqual(len({r['input_sha256'] for r in rows}), 1)
        self.assertEqual(digest(p), before)
        for row in rows:
            self.assertEqual(row['metrics']['all']['original_M0'], measurements(refs[row['method']], refs['M0']))
            self.assertEqual(graphs[row['evaluation_id']], refs[row['method']])

    def test_evaluate_preserves_person_policy(self):
        d = dataset([company(1), company(2)], [role(1), role(2, kind='owner')])
        p = preprocess(d)[0]
        refs = {m: method_graph(p, m) for m in METHODS}
        rows, graphs = evaluate('fixture', 'real', 'fixture', 'original', 'none', 0, None, None,
                                p, input_hash(d), refs, ['1', '2'])
        self.assertTrue(all(len(g['pairs']) == 1 for g in graphs.values()))
        self.assertTrue(all(r['truth'] == {} for r in rows))

    def test_final_requires_control_before_writes(self):
        with patch('iz2_research.final_run.execution_plan', return_value={}), \
             patch('iz2_research.final_run.new_folder', side_effect=AssertionError('must not write')):
            with self.assertRaises(ValueError):
                run('final')

    def test_unknown_phase_rejected(self):
        with self.assertRaises(ValueError):
            run('pilot')

    def test_final_seeds_disjoint_namespace(self):
        a = read_json(safe_path('configs/final_r3.json'))
        b = read_json(safe_path('configs/pilot_r2.json'))
        self.assertNotEqual(a['seed_namespace'], b['seed_namespace'])
        self.assertEqual(a['seeds'], list(range(30)))
        self.assertTrue(set(a['seeds']).isdisjoint(b['seeds']))


if __name__ == '__main__':
    unittest.main()
