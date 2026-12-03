"""Exact R4 comparison and table regeneration; separate from frozen experiment code."""
import argparse
from collections import Counter
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).absolute().parents[1]
sys.path[:0] = [str(ROOT / 'src'), str(ROOT / 'scripts')]
from iz2_research.common import canonical, digest, new_folder, read_json, safe_path, sha, write_json
from iz2_research.experiments import aggregate, aggregate_differences, paired_differences, write_csv
from iz2_research.final_run import completed, execution_plan, expected_conditions
from iz2_research.metrics import restrict
from report_r3 import read_table

KEYS = ('origin', 'dataset', 'scenario', 'field', 'level', 'method', 'scope', 'reference')


def exact(a, b):
    """Preserve types, nulls and all deterministic floating digits; no tolerance."""
    return canonical(a) == canonical(b)


def unique(rows, field):
    result = {r[field]: r for r in rows}
    if len(result) != len(rows):
        raise ValueError('duplicate_key')
    return result


def compare(left, right):
    tool_hash = sha(Path(__file__))
    a, b = safe_path(left), safe_path(right)
    if a == b:
        raise ValueError('distinct_runs_required')
    ma, mb = completed(a), completed(b)
    if ma['phase'] != 'final' or mb['phase'] != 'final':
        raise ValueError('final_runs_required')
    plan = execution_plan()
    if not exact(ma['execution_plan'], plan) or not exact(mb['execution_plan'], plan):
        raise ValueError('execution_plan_changed')
    out = new_folder('results', 'r4-comparison')
    (out / 'tables').mkdir()
    mismatches = Counter()
    checks = Counter()

    def check(label, x, y):
        checks[label] += 1
        if not exact(x, y):
            mismatches[label] += 1

    for field in ('config', 'config_sha256', 'snapshot_manifest_sha256', 'as_of',
                  'phase', 'status', 'input_count', 'evaluation_count', 'failed_evaluations', 'control_run'):
        check('manifest_' + field, ma[field], mb[field])

    ia = unique(read_json(a / 'index.json'), 'input_id')
    ib = unique(read_json(b / 'index.json'), 'input_id')
    missing, extra = len(ia.keys() - ib.keys()), len(ib.keys() - ia.keys())
    all_records = [[], []]
    all_diffs = [[], []]
    conditions = [[], []]
    fixed_sets = [{}, {}]
    ordered_hashes = [[], []]
    # Define S from each run's original M0, without exposing node identities.
    for side, folder, index in ((0, a, ia), (1, b, ib)):
        for name, item in index.items():
            if name == 'real-000' or not name.startswith('real-'):
                ex = read_json(folder / item['file'])['experiment']
                g = ex['graphs'][name + '/M0']
                fixed_sets[side][name] = sorted(n for c in g['components'] if len(c) > 1 for n in c)
        for item in index.values():
            ordered_hashes[side].append(item['experiment_sha256'])
    check('fixed_S_definitions', fixed_sets[0], fixed_sets[1])
    for name in sorted(ia.keys() & ib.keys()):
        bundles = [read_json(folder / index[name]['file']) for folder, index in ((a, ia), (b, ib))]
        exs = [v['experiment'] for v in bundles]
        for side, ex in enumerate(exs):
            index = (ia, ib)[side]
            check('indexed_experiment_hash', digest(ex), index[name]['experiment_sha256'])
            all_records[side].extend(ex['records'])
            all_diffs[side].extend(ex['paired_differences'])
            r = ex['records'][0]
            conditions[side].append(tuple(r[k] for k in ('origin', 'scenario', 'field', 'level', 'repetition')))
        execution = [{k: v for k, v in x['execution'].items() if k != 'run_id'} for x in bundles]
        check('input_execution_except_run_id', *execution)
        for layer in ('input', 'records', 'graphs', 'paired_differences'):
            check(layer, exs[0][layer], exs[1][layer])
        ga, gb = exs[0]['graphs'], exs[1]['graphs']
        check('graph_key_set', sorted(ga), sorted(gb))
        subset_key = 'real-000' if name.startswith('real-') else ('service21' if name == 'service21_missing1' else name)
        for graph_id in sorted(ga.keys() & gb.keys()):
            for layer in ('nodes', 'incidence', 'typed_pairs', 'pairs', 'components', 'co_membership_pairs'):
                check('graph_' + layer, ga[graph_id][layer], gb[graph_id][layer])
            check('full_partition_with_isolates', ga[graph_id]['components'], gb[graph_id]['components'])
            check('fixed_S_graph_and_partition', restrict(ga[graph_id], fixed_sets[0][subset_key]),
                  restrict(gb[graph_id], fixed_sets[1][subset_key]))
    expected = sorted(expected_conditions(ma['config']), key=canonical)
    for side, folder in enumerate((a, b)):
        check('complete_unique_conditions', sorted(conditions[side], key=canonical), expected)
        check('flat_records_match_bundles', unique(all_records[side], 'evaluation_id'),
              unique(read_json(folder / 'records.json'), 'evaluation_id'))
    ra, rb = [unique(rows, 'evaluation_id') for rows in all_records]
    missing_evals, extra_evals = len(ra.keys() - rb.keys()), len(rb.keys() - ra.keys())
    for key in sorted(ra.keys() & rb.keys()):
        check('per_evaluation_exact', ra[key], rb[key])
    check('all_paired_measurements', all_diffs[0], all_diffs[1])
    # Recalculate from repeated per-run records, not from the old aggregates.
    repeat_records = read_json(b / 'records.json')
    regenerated = aggregate(repeat_records)
    regenerated_pairs = aggregate_differences(repeat_records, paired_differences(repeat_records))
    table_checks = []
    for rows, source, public in ((regenerated, 'aggregate.json', 'final_summary_r3.csv'),
                                 (regenerated_pairs, 'paired_aggregate.json', 'final_paired_summary_r3.csv')):
        check(source + '_repeat', rows, read_json(b / source))
        check(source + '_original', rows, read_json(a / source))
        dest = out / 'tables' / public
        # R3 reports read sorted-key JSON before CSV serialization. Match that
        # column order; no cell, float or statistic is changed.
        write_csv(dest, json.loads(canonical(rows)))
        original = safe_path('reports/' + public)
        check(public + '_bytes', sha(dest), sha(original))
        table_checks.append({'file': public, 'rows': len(rows), 'original_sha256': sha(original),
                             'repeat_sha256': sha(dest), 'byte_equal': sha(dest) == sha(original)})
    numeric = read_table(out / 'tables' / 'final_summary_r3.csv')
    by_key = {tuple(r[k] for k in KEYS): r for r in numeric}
    if len(by_key) != len(numeric):
        raise ValueError('duplicate_aggregate_key')
    figures = read_json(safe_path('reports/figures_r3/manifest.json'))
    figure_checks = []
    for fig in figures['figures']:
        selected = [by_key[tuple(k[n] for n in KEYS)] for k in fig['row_keys']]
        target = out / 'tables' / fig['figure_table']
        write_csv(target, selected)
        original = safe_path('reports/figures_r3/' + fig['figure_table'])
        check('figure_' + fig['figure'], read_table(target), read_table(original))
        check('figure_original_hash', sha(original), fig['figure_table_sha256'])
        for ext, h in fig['files'].items():
            check('figure_render_unchanged', sha(safe_path('reports/figures_r3/' + fig['figure'] + '.' + ext)), h)
        figure_checks.append({'figure': fig['figure'], 'rows': len(selected), 'caption': fig['caption'],
                              'original_sha256': sha(original), 'repeat_sha256': sha(target),
                              'numeric_equal': exact(read_table(target), read_table(original))})
    canonical_hashes = []
    for side, (folder, manifest) in enumerate(((a, ma), (b, mb))):
        calculated = digest({'config': manifest['config'], 'input_experiment_hashes': ordered_hashes[side],
                             'aggregate': read_json(folder / 'aggregate.json'),
                             'paired_aggregate': read_json(folder / 'paired_aggregate.json')})
        check('canonical_hash_integrity', calculated, manifest['canonical_experiment_sha256'])
        canonical_hashes.append(calculated)
    check('canonical_hash_equal', *canonical_hashes)
    success = not mismatches and not (missing or extra or missing_evals or extra_evals)
    report = {'status': 'passed' if success else 'failed', 'original_run': left, 'repeat_run': right,
              'comparison_directory': out.relative_to(ROOT).as_posix(),
              'compared_inputs': len(ia.keys() & ib.keys()), 'compared_evaluations': len(ra.keys() & rb.keys()),
              'missing_inputs': missing, 'extra_inputs': extra, 'missing_evaluations': missing_evals,
              'extra_evaluations': extra_evals, 'mismatches': dict(mismatches), 'mismatch_count': sum(mismatches.values()),
              'checks': dict(checks), 'canonical_hashes': canonical_hashes, 'tables': table_checks, 'figures': figure_checks,
              'snapshot_manifest_sha256': ma['snapshot_manifest_sha256'], 'config_sha256': ma['config_sha256'],
              'code_fingerprint': plan['provenance']['code_fingerprint'],
              'run_manifest_sha256': [sha(a / 'manifest.json'), sha(b / 'manifest.json')],
              'comparison_tool': 'tools/compare_r4.py', 'comparison_tool_sha256': tool_hash,
              'tool_is_outside_frozen_runner_fingerprint': True,
              'excluded_metadata': ['batch_run_id', 'timestamps', 'duration'],
              'component_labels': 'sorted_memberships_no_arbitrary_labels', 'numeric_tolerance': 0,
              'interpretation': 'same_code_fixed_input_repeat_not_external_validation'}
    if sha(Path(__file__)) != tool_hash:
        raise ValueError('comparison_tool_changed_during_execution')
    write_json(out / 'comparison.json', report)
    print(canonical({'status': report['status'], 'report': str((out / 'comparison.json').relative_to(ROOT)),
                     'compared_inputs': report['compared_inputs'], 'compared_evaluations': report['compared_evaluations'],
                     'mismatch_count': report['mismatch_count']}))
    return success


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('left')
    parser.add_argument('right')
    args = parser.parse_args()
    try:
        sys.exit(0 if compare(args.left, args.right) else 1)
    except Exception as exc:
        print('R4 comparison failed: ' + type(exc).__name__, file=sys.stderr)
        sys.exit(1)
