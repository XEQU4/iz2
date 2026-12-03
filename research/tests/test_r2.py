"""R2 semantic checks on safe fixtures; no application startup or source access."""
from copy import deepcopy
from itertools import combinations
from pathlib import Path
import random
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'src'))
from test_baseline_r1 import company, dataset, role
from iz2_research.baseline import preprocess, build_graph, summary
from iz2_research.common import digest, read_json, safe_path, write_json
from iz2_research.experiments import (aggregate, aggregate_differences, paired_differences, quantile, real_inputs,
                                     run_pilot, verify_r1)
from iz2_research.interventions import (change_cells, derived_seed, input_hash, missing,
                                       prepare_intervened, service)
from iz2_research.methods import METHODS, method_graph
from iz2_research.metrics import measurements, pair_change, restrict, truth_metrics
from iz2_research.synthetic import scenarios


def graph(data, method='M0'):
    return method_graph(preprocess(data)[0], method)


class MethodTests(unittest.TestCase):
    def test_ablation_each_type_and_unchanged_people(self):
        rows = [company(1, address='A', phone='P', email='a@example.invalid'),
                company(2, address='A', phone='P', email='a@example.invalid'), company(3), company(4)]
        data = dataset(rows, [role(3), role(4, kind='owner')])
        for method in METHODS:
            g = graph(data, method)
            self.assertIn(['3', '4', 'cross_role'], g['typed_pairs'])
            kinds = {k for a, b, k in g['typed_pairs'] if a == '1'}
            self.assertEqual(kinds, {'address', 'phone', 'email'} - ({method[3:]} if method.startswith('M1-') else set()))

    def test_m2_requires_types_for_same_pair(self):
        d = dataset([company(1, address='A'), company(2, address='A', phone='P'), company(3, phone='P')])
        self.assertEqual(graph(d, 'M2')['pairs'], [])
        self.assertEqual(len(graph(d)['co_membership_pairs']), 3)

    def test_m2_duplicate_type_not_second_type(self):
        p = preprocess(dataset([company(1, address='A'), company(2, address='A')]))[0]
        p['contacts'] *= 2
        self.assertEqual(method_graph(p, 'M2')['pairs'], [])

    def test_m2_exclusion_and_frequency_before_types(self):
        d = dataset([company(i, email='info@adata.kz', address='A', phone='P' if i < 2 else '') for i in range(21)])
        self.assertEqual(graph(d, 'M2')['pairs'], [])
        d['companies'].pop()
        d['contract_days'].pop()
        self.assertEqual(graph(d, 'M2')['pairs'], [['0', '1']])

    def test_invalid_person_not_rescued_by_method(self):
        d = dataset([company(1), company(2)], [role(1), role(2, director_iin_verified=False)])
        for method in METHODS:
            self.assertEqual(graph(d, method)['pairs'], [])

    def test_person_mixed_roles_all_methods(self):
        d = dataset([company(1), company(2)], [role(1), role(1, kind='owner'), role(2), role(2, kind='owner')])
        for method in METHODS:
            self.assertEqual({r[2] for r in graph(d, method)['typed_pairs']}, {'director', 'owner', 'cross_role'})

    def test_empty_and_isolates_all_methods(self):
        for method in METHODS:
            self.assertEqual(graph(dataset(), method)['components'], [])
            self.assertEqual(graph(dataset([company(1), company(2)]), method)['components'], [['1'], ['2']])

    def test_row_order_all_methods(self):
        d = dataset([company(i, address=str(i // 3), email='x@example.invalid' if i < 4 else '') for i in range(10)])
        p = preprocess(d)[0]
        q = deepcopy(p)
        for key in ('nodes', 'node_attributes', 'contacts', 'people'):
            q[key].reverse()
        for method in METHODS:
            self.assertEqual(method_graph(p, method), method_graph(q, method))


class InterventionTests(unittest.TestCase):
    def test_nested_floor_eligible_and_boundaries(self):
        d = dataset([company(i, email='g@example.invalid') for i in range(11)] + [company(11), company(12, email='info@adata.kz')])
        previous = set()
        for rate, count in [(0, 0), (.05, 0), (.1, 1), (.2, 2), (.3, 3), (1, 11)]:
            changed, journal = missing(d, 'email', rate, 8)
            chosen = {r['company_id'] for r in journal['changes']}
            self.assertTrue(previous <= chosen)
            self.assertEqual(journal['changed_cells'], count)
            self.assertEqual(journal['eligible_cells'], 11)
            self.assertEqual(journal['no_ops'], 0)
            self.assertEqual(journal['initial_missing_cells'], 1)
            self.assertEqual(len(changed['companies']), 13)
            previous = chosen
        for rate in (-.1, 1.01):
            with self.assertRaises(ValueError):
                missing(d, 'email', rate, 8)

    def test_empty_denominator(self):
        _, journal = missing(dataset([company(1)]), 'phone', .2, 1)
        self.assertIsNone(journal['realised_rate'])
        self.assertEqual(journal['realised_rate_undefined_reason'], 'empty_eligible_cells')

    def test_missing_21_to_20_creates_pairs(self):
        d = dataset([company(i, email='g@example.invalid') for i in range(21)])
        changed, journal = missing(d, 'email', .05, 1)
        self.assertEqual(journal['changed_cells'], 1)
        self.assertEqual(len(graph(d)['pairs']), 0)
        self.assertEqual(len(graph(changed)['pairs']), 190)

    def test_noop_and_duplicate_selection(self):
        d = dataset([company(1, email='A@EXAMPLE.INVALID')])
        _, journal = change_cells(d, 'email', ['1'], 'a@example.invalid', {})
        self.assertEqual(journal['no_ops'], 1)
        self.assertEqual(journal['changed_cells'], 0)
        with self.assertRaises(ValueError):
            change_cells(d, 'email', ['1', '1'], '', {})

    def test_overwrite_losses_additions_and_missing(self):
        d = dataset([company(1, email='old@example.invalid'), company(2, email='old@example.invalid'), company(3)])
        changed, journal = change_cells(d, 'email', ['1', '3'], 'new@example.invalid', {})
        delta = measurements(graph(changed), graph(d))
        self.assertEqual((delta['direct']['lost'], delta['direct']['added']), (1, 1))
        self.assertEqual((journal['changed_cells'], journal['original_missing_selected']), (2, 1))
        self.assertEqual(journal['contact_equalities_added_before_frequency_gate'], 1)
        self.assertEqual(journal['contact_equalities_lost_before_frequency_gate'], 1)

    def test_service_boundary_new_value_and_nested(self):
        d = dataset([company(i) for i in range(25)])
        a, ja = service(d, 20, 4)
        b, jb = service(d, 21, 4)
        self.assertEqual((len(graph(a)['pairs']), len(graph(b)['pairs'])), (190, 0))
        self.assertTrue({r['company_id'] for r in ja['changes']} < {r['company_id'] for r in jb['changes']})
        self.assertEqual(ja['changes'][0]['new_normalized'], jb['changes'][0]['new_normalized'])
        self.assertEqual(jb['changed_cells'], 21)
        self.assertEqual(jb['original_missing_selected'], 21)

    def test_collision_retries(self):
        value = 'research-' + digest([4, 'service', 0]) + '@example.invalid'
        d = dataset([company(1, email=value), company(2)])
        _, journal = service(d, 2, 4)
        self.assertEqual(journal['collision_retries'], 1)

    def test_bridge_uses_two_original_groups(self):
        d = dataset([company(i, address=str(i // 2)) for i in range(6)])
        original = graph(d)
        changed, journal = service(d, 2, 42, original['components'])
        chosen = {r['company_id'] for r in journal['changes']}
        self.assertEqual(sum(bool(set(g) & chosen) for g in original['components']), 2)
        self.assertEqual(len(graph(changed)['components']), 2)
        with self.assertRaises(ValueError):
            service(d, 2, 42, [list('012345')])

    def test_no_original_provenance_claim_on_changed_cell(self):
        d = dataset([company(1, email='old@example.invalid'), company(2)])
        changed, journal = service(d, 2, 7)
        p = prepare_intervened(changed, journal)
        self.assertTrue(all(r['provenance']['graph_source'] == 'research_synthetic_intervention' for r in p['contacts']))
        self.assertTrue(all(r['provenance']['selected_source'] is None for r in p['contacts']))

    def test_seed_namespaces_and_row_order_invariance(self):
        a = derived_seed('pilot', 'data', 'missing', 'phone', 0)
        self.assertNotEqual(a, derived_seed('final', 'data', 'missing', 'phone', 0))
        d = dataset([company(i, phone=str(i)) for i in range(30)])
        reverse = deepcopy(d)
        reverse['companies'].reverse()
        reverse['contract_days'].reverse()
        for function in (lambda x: missing(x, 'phone', .3, a), lambda x: service(x, 21, a)):
            x, jx = function(d)
            y, jy = function(reverse)
            self.assertEqual(input_hash(x), input_hash(y))
            self.assertEqual(jx, jy)

    def test_no_mutation_and_paired_shared_input(self):
        d = dataset([company(i, email='x@example.invalid') for i in range(25)])
        before = input_hash(d)
        changed, journal = missing(d, 'email', .2, 1)
        p = prepare_intervened(changed, journal)
        h = digest(p)
        for method in METHODS:
            method_graph(p, method)
            self.assertEqual(digest(p), h)
        self.assertEqual(input_hash(d), before)

    def test_zero_condition_once_and_three_pilot_repetitions(self):
        config = read_json(safe_path('configs/pilot_r2.json'))
        d = dataset([company(i, address=str(i // 2)) for i in range(25)])
        inputs = list(real_inputs(d, config, graph(d)))
        self.assertEqual(len(inputs), 19)
        self.assertEqual(sum(r[0] == 'original' for r in inputs), 1)
        self.assertEqual({r[3] for r in inputs if r[0] == 'bridge'}, {1000, 1001, 1002})


class MetricTests(unittest.TestCase):
    def test_manual_pair_change(self):
        c = pair_change([['a', 'b'], ['b', 'c']], [['a', 'b'], ['a', 'c']])
        self.assertEqual((c['retained'], c['lost'], c['added']), (1, 1, 1))
        self.assertEqual(c['jaccard']['value'], 1 / 3)
        self.assertEqual(c['retained_fraction']['value'], .5)

    def test_empty_pair_denominators(self):
        c = pair_change([], [])
        self.assertIsNone(c['jaccard']['value'])
        self.assertEqual(c['jaccard']['undefined_reason'], 'empty_pair_union')
        self.assertIsNone(c['retained_fraction']['value'])
        self.assertEqual(pair_change([], [['a', 'b']])['jaccard']['value'], 0)

    def test_direct_vs_transitive_pairs(self):
        g = graph(dataset([company(1, address='A'), company(2, address='A', phone='P'), company(3, phone='P')]))
        self.assertEqual((len(g['pairs']), len(g['co_membership_pairs'])), (2, 3))

    def test_restrict_partition_keeps_path_outside_S(self):
        g = graph(dataset([company(1, address='A'), company(2, address='A', phone='P'), company(3, phone='P')]))
        selected = restrict(g, ['1', '3'])
        self.assertEqual(selected['pairs'], [])
        self.assertEqual(selected['components'], [['1', '3']])
        self.assertEqual(selected['co_membership_pairs'], [['1', '3']])
        self.assertEqual(measurements(selected, selected)['pair_universe'], 1)

    def test_S_does_not_recompute_frequency(self):
        g = graph(dataset([company(i, email='service@example.invalid') for i in range(21)]))
        self.assertEqual(restrict(g, ['0', '1'])['pairs'], [])

    def test_manual_truth_and_undefined(self):
        g = graph(dataset([company(1, address='A'), company(2, address='A'), company(3, address='A'), company(4)]))
        scores = truth_metrics(g, [['1', '2'], ['3', '4']])
        self.assertEqual((scores['tp'], scores['fp'], scores['fn']), (1, 2, 1))
        self.assertEqual(scores['precision']['value'], 1 / 3)
        self.assertEqual(scores['recall']['value'], .5)
        self.assertEqual(scores['f1']['value'], .4)
        empty = graph(dataset([company(1), company(2)]))
        scores = truth_metrics(empty, [['1'], ['2']])
        self.assertTrue(all(scores[k]['value'] is None for k in ('precision', 'recall', 'f1')))
        scores = truth_metrics(empty, [['1', '2']])
        self.assertIsNone(scores['precision']['value'])
        self.assertEqual(scores['f1']['value'], 0)

    def test_quantile_manual(self):
        self.assertEqual(quantile([10, 0, 20], .05), 1)
        self.assertEqual(quantile([10, 0, 20], .95), 19)
        self.assertEqual(quantile([4], .95), 4)

    def test_aggregate_pairs_null_counts_and_grouping(self):
        d = dataset([company(1, email='g@example.invalid'), company(2, email='g@example.invalid')])
        records = []
        ref = graph(d)
        for repetition in range(3):
            for method in METHODS:
                g = graph(d, method)
                refs = {'original_M0': measurements(g, ref), 'own_original_method': measurements(g, g)}
                records.append({'input_id': str(repetition), 'input_sha256': 'same-' + str(repetition),
                                'origin': 'synthetic', 'dataset': 'fixture', 'scenario': 'fixture',
                                'field': 'email', 'level': 1, 'method': method, 'truth': {},
                                'metrics': {'all': refs, 'fixed_S': refs}})
        rows = aggregate(records)
        row = next(r for r in rows if r['method'] == 'M2' and r['scope'] == 'all' and r['reference'] == 'own_original_method')
        self.assertEqual(row['n_runs'], 3)
        self.assertEqual(row['co_membership_jaccard_n_defined'], 0)
        self.assertIsNone(row['co_membership_jaccard_mean'])
        paired = aggregate_differences(records, paired_differences(records))
        row = next(r for r in paired if r['left'] == 'M0' and r['right'] == 'M2' and r['scope'] == 'all')
        self.assertEqual(row['distinct_pairs_mean'], 1)
        self.assertEqual(row['distinct_pairs_q05'], 1)
        self.assertEqual(row['n_runs'], 3)


class PipelineTests(unittest.TestCase):
    def test_privacy_numeric_false_positive_and_actual_token(self):
        sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'scripts'))
        from review_r2 import private_text_match
        value = '12345678901'
        self.assertTrue(private_text_match('id=' + value, value))
        self.assertTrue(private_text_match('"' + value + '"', value))
        self.assertFalse(private_text_match('0.' + value + '234', value))
        self.assertTrue(private_text_match('x@example.invalid', 'x@example.invalid'))

    def test_synthetic_truth_independent_of_methods(self):
        with patch('iz2_research.methods.method_graph', side_effect=AssertionError('must not call methods')):
            generated = list(scenarios())
        self.assertEqual(len(generated), 8)
        cases = {name: (p, truth, h) for name, p, truth, h in generated}
        self.assertEqual(cases['true_one_type'][1:], cases['true_two_types'][1:])
        self.assertEqual(cases['service21'][1:], cases['service21_missing1'][1:])

    def test_synthetic_mechanisms_expected_failures_and_threshold(self):
        cases = {name: (p, truth) for name, p, truth, _ in scenarios()}
        p, truth = cases['true_one_type']
        self.assertEqual(truth_metrics(method_graph(p, 'M2'), truth)['fn'], 1)
        p, truth = cases['intermediary_two_types']
        self.assertEqual(truth_metrics(method_graph(p, 'M2'), truth)['fp'], 4)
        for name, expected in [('service20', 190), ('service21', 0), ('service21_missing1', 190)]:
            self.assertEqual(len(method_graph(cases[name][0], 'M0')['pairs']), expected)

    def test_frozen_snapshot_and_R1_canonical(self):
        # Assertion errors never contain source rows or identifiers.
        data, source, _ = verify_r1()
        self.assertEqual(len(data['companies']), 400)
        self.assertEqual(len(source['files']), 8)

    def test_existing_completed_run_cannot_be_overwritten(self):
        path = safe_path('results/m0-20261019T102346Z-39bab065/manifest.json')
        with self.assertRaises(FileExistsError):
            write_json(path, {'must_not_write': True})

    def test_final_config_rejected_by_pilot_runner(self):
        with self.assertRaises(ValueError):
            run_pilot('configs/final_r3.json')

    def test_paired_hash_mismatch_rejected(self):
        records = [{'input_id': 'x', 'method': m, 'input_sha256': str(i)} for i, m in enumerate(METHODS)]
        with self.assertRaises(ValueError):
            paired_differences(records)


if __name__ == '__main__':
    unittest.main()
