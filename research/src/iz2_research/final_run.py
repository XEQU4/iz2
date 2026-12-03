"""Explicit R3 execution with frozen R2 methods and per-input private storage."""
from collections import Counter
from time import perf_counter

from .baseline import preprocess, summary
from .common import ROOT, PROJECT, canonical, digest, new_folder, provenance, read_json, safe_path, sha, write_json
from .experiments import (SNAPSHOT, verify_r1, real_inputs, aggregate, aggregate_differences,
                          paired_differences, write_csv)
from .interventions import input_hash, prepare_intervened
from .methods import METHODS, method_graph
from .metrics import measurements, restrict, truth_metrics
from .snapshot import load_snapshot
from .synthetic import scenarios

FREEZE = 'reports/protocol_freeze_r2_v2.json'
ARCHIVE = 'reports/protocol_r2_1_frozen.md'
PILOT = 'results/pilot-r2-20261019T105421Z-a614efdf'


def parent_check():
    freeze = read_json(safe_path(FREEZE))
    for name, expected in freeze['provenance']['file_sha256'].items():
        if sha(PROJECT / name) != expected:
            raise ValueError('frozen_R2_source_changed')
    for name, expected in freeze['files'].items():
        actual = ARCHIVE if name == 'reports/experiment_protocol.md' else name
        if sha(safe_path(actual)) != expected:
            raise ValueError('frozen_R2_definition_changed')
    if sha(safe_path(SNAPSHOT) / 'manifest.json') != freeze['snapshot_manifest_sha256']:
        raise ValueError('snapshot_manifest_changed')
    return freeze


def execution_plan():
    freeze = parent_check()
    current = provenance()
    old = freeze['provenance']['file_sha256']
    return {'version': 'R3-execution-1', 'parent_freeze': FREEZE,
            'parent_freeze_sha256': sha(safe_path(FREEZE)),
            'parent_code_fingerprint': freeze['provenance']['code_fingerprint'],
            'frozen_protocol_copy': ARCHIVE, 'frozen_protocol_sha256': sha(safe_path(ARCHIVE)),
            'decision': read_json(safe_path('reports/decision_r3_20261019.json')),
            'decision_sha256': sha(safe_path('reports/decision_r3_20261019.json')),
            'provenance': current,
            'added_code_files': sorted(set(current['file_sha256']) - set(old)),
            'changed_frozen_code_files': [], 'experimental_rules_changed': False,
            'final_config_sha256': freeze['final_config_sha256'],
            'synthetic_spec_sha256': freeze['synthetic_spec_sha256'],
            'expected_final': {'real_inputs': 631, 'synthetic_inputs': 8, 'evaluations': 3195},
            'storage': 'per_input_bundles_with_canonical_experiment_hashes',
            'independent_full_final_repeat': 'reserved_for_R4',
            'plot_environment': read_json(safe_path('configs/plot_environment_r3.json')),
            'plot_requirements_sha256': sha(safe_path('requirements-plots-r3.lock'))}


def expected_conditions(config):
    conditions = [('real', 'original', 'none', 0, None)]
    conditions += [('real', 'missing', field, rate, rep) for field in config['missing_fields']
                   for rep in config['seeds'] for rate in config['missing_rates_nonzero']]
    conditions += [('real', 'service', 'email', k, rep) for rep in config['seeds'] for k in config['service_k']]
    conditions += [('real', 'bridge', 'email', 2, rep) for rep in config['seeds']]
    conditions += [('synthetic', name, 'none', 0, None) for name, _, _, _ in scenarios()]
    return set(conditions)


def evaluate(input_id, origin, dataset, scenario, field, level, repetition, seed,
             prepared, hash_, refs, subset, truth=None, journal=None):
    records, graphs = [], {}
    for method in METHODS:
        graph = method_graph(prepared, method)
        graph_key = input_id + '/' + method
        graphs[graph_key] = graph
        scores, truth_scores = {}, {}
        for scope, selected in [('all', graph['nodes']), ('fixed_S', subset)]:
            scoped = restrict(graph, selected)
            scores[scope] = {name: measurements(scoped, restrict(ref, selected))
                             for name, ref in [('original_M0', refs['M0']), ('own_original_method', refs[method])]}
            if truth is not None:
                truth_scores[scope] = truth_metrics(scoped, [sorted(set(g) & set(selected)) for g in truth if set(g) & set(selected)])
        records.append({'evaluation_id': graph_key, 'status': 'complete', 'input_id': input_id,
                        'input_sha256': hash_, 'origin': origin, 'dataset': dataset, 'scenario': scenario,
                        'field': field, 'level': level, 'repetition': repetition, 'seed': seed,
                        'method': method, 'metrics': scores, 'truth': truth_scores,
                        'intervention_counts': {k: v for k, v in (journal or {}).items()
                                                if isinstance(v, (int, float)) and k != 'seed'}})
    return records, graphs


def input_stream(data, source, prepared, config):
    refs = {m: method_graph(prepared, m) for m in METHODS}
    fixed_s = sorted(n for g in refs['M0']['components'] if len(g) > 1 for n in g)
    if len(fixed_s) != 33 or summary(refs['M0'])['distinct_pairs'] != 25:
        raise ValueError('baseline_controls_mismatch')
    for index, (scenario, field, level, rep, seed, altered, journal) in enumerate(real_inputs(data, config, refs['M0'])):
        input_id = 'real-%03d' % index
        changed = prepare_intervened(altered, journal)
        hash_ = input_hash(altered)
        inp = {'input_id': input_id, 'input_sha256': hash_, 'prepared_sha256': digest(changed),
               'prepared': changed, 'journal': journal}
        args = (input_id, 'real', source['snapshot_id'], scenario, field, level, rep, seed,
                changed, hash_, refs, fixed_s, None, journal)
        yield inp, args
    cases = list(scenarios())
    synthetic_refs = {name: {m: method_graph(p, m) for m in METHODS} for name, p, _, _ in cases}
    for name, p, truth, truth_hash in cases:
        ref_name = 'service21' if name == 'service21_missing1' else name
        references = synthetic_refs[ref_name]
        subset = sorted(n for g in references['M0']['components'] if len(g) > 1 for n in g)
        inp = {'input_id': name, 'input_sha256': digest(p), 'prepared': p,
               'truth': truth, 'truth_sha256': truth_hash, 'reference_dataset': ref_name}
        yield inp, (name, 'synthetic', name, name, 'none', 0, None, None, p, digest(p), references, subset, truth, None)


def completed(folder):
    if not folder.is_relative_to(ROOT / 'results'):
        raise ValueError('private_run_required')
    manifest = read_json(folder / 'manifest.json')
    if manifest['status'] != 'complete' or (folder / 'failure.json').exists():
        raise ValueError('run_incomplete')
    for name, expected in manifest['files'].items():
        p = safe_path(folder.relative_to(ROOT) / name)
        if not p.is_relative_to(folder) or sha(p) != expected:
            raise ValueError('run_file_hash_mismatch')
    return manifest


def run(phase, control=None):
    if phase not in ('control', 'final'):
        raise ValueError('explicit_phase_required')
    plan = execution_plan()
    config_path = 'configs/pilot_r2.json' if phase == 'control' else 'configs/final_r3.json'
    config = read_json(safe_path(config_path))
    if phase == 'final':
        if not control:
            raise ValueError('R3_control_pilot_required')
        control_manifest = completed(safe_path(control))
        proof = read_json(safe_path(control) / 'control_comparison.json')
        if (control_manifest['phase'] != 'control' or not proof['experimental_canonical_equal_R2']
                or control_manifest['execution_plan'] != plan):
            raise ValueError('control_code_or_proof_mismatch')
    data, source, prepared = verify_r1()
    before = input_hash(data)
    original = {m: method_graph(prepared, m) for m in METHODS}
    fixed_s = sorted(n for g in original['M0']['components'] if len(g) > 1 for n in g)
    folder = new_folder('results', 'r3-' + phase)
    (folder / 'inputs').mkdir()
    metadata = {'run_id': folder.name, 'phase': phase, 'config': config,
                'config_sha256': sha(safe_path(config_path)), 'execution_plan': plan,
                'snapshot_manifest_sha256': sha(safe_path(SNAPSHOT) / 'manifest.json'),
                'as_of': data['meta']['as_of'], 'control_run': control, 'private': True}
    write_json(folder / 'started.json', {**metadata, 'status': 'running'})
    start = perf_counter()
    try:
        records, index, all_differences = [], [], []
        old = read_json(safe_path(PILOT) / 'canonical.json') if phase == 'control' else None
        for inp, args in input_stream(data, source, prepared, config):
            rows, graphs = evaluate(*args)
            diffs = paired_differences(rows)
            experiment = {'input': inp, 'records': rows, 'graphs': graphs, 'paired_differences': diffs}
            relative = 'inputs/' + inp['input_id'] + '.json'
            execution = {'run_id': folder.name + '/' + inp['input_id'], 'status': 'complete',
                         'phase': phase, 'as_of': data['meta']['as_of'],
                         'code_fingerprint': plan['provenance']['code_fingerprint'],
                         'config_sha256': metadata['config_sha256'], 'metadata_file': '../started.json'}
            write_json(folder / relative, {'execution': execution, 'experiment': experiment})
            if old is not None:
                old_input = next(x for x in old['inputs'] if x['input_id'] == inp['input_id'])
                old_rows = [r for r in old['records'] if r['input_id'] == inp['input_id']]
                old_graphs = {k: v for k, v in old['graphs'].items() if k.split('/')[0] == inp['input_id']}
                if inp != old_input or rows != old_rows or graphs != old_graphs:
                    raise ValueError('R3_control_changed_experimental_results')
            index.append({'input_id': inp['input_id'], 'file': relative, 'input_sha256': inp['input_sha256'],
                          'experiment_sha256': digest(experiment), 'evaluations': len(rows)})
            records.extend(rows)
            all_differences.extend(diffs)
            if len(index) % 50 == 0:
                print(canonical({'status': 'running', 'phase': phase, 'completed_inputs': len(index)}), flush=True)
        if input_hash(data) != before:
            raise ValueError('source_data_mutated')
        load_snapshot(SNAPSHOT)
        aggregate_rows = aggregate(records)
        paired_rows = aggregate_differences(records, all_differences)
        write_json(folder / 'index.json', index)
        write_json(folder / 'records.json', records)
        write_json(folder / 'aggregate.json', aggregate_rows)
        write_json(folder / 'paired_aggregate.json', paired_rows)
        write_csv(folder / 'aggregate.csv', aggregate_rows)
        write_csv(folder / 'paired_aggregate.csv', paired_rows)
        if old is not None:
            if (records != old['records'] or aggregate_rows != old['aggregate'] or paired_rows != old['paired_aggregate']
                    or all_differences != old['paired_differences'] or fixed_s != old['fixed_S'] or config != old['config']):
                raise ValueError('R3_control_aggregate_mismatch')
            write_json(folder / 'control_comparison.json', {'status': 'passed',
                       'experimental_canonical_equal_R2': True, 'reference': PILOT,
                       'reference_canonical_sha256': digest(old),
                       'allowed_metadata_changes': ['run_id', 'timestamps', 'duration', 'storage_layout',
                                                   'execution_plan', 'code_fingerprint', 'provenance']})
        fingerprint = digest({'config': config, 'input_experiment_hashes': [r['experiment_sha256'] for r in index],
                              'aggregate': aggregate_rows, 'paired_aggregate': paired_rows})
        manifest = {**metadata, 'status': 'complete', 'duration_seconds': perf_counter() - start,
                    'input_count': len(index), 'evaluation_count': len(records), 'failed_evaluations': 0,
                    'canonical_experiment_sha256': fingerprint,
                    'files': {p.relative_to(folder).as_posix(): sha(p) for p in folder.rglob('*') if p.is_file()}}
        write_json(folder / 'manifest.json', manifest)
        return {'status': 'complete', 'run': folder.relative_to(ROOT).as_posix(), 'inputs': len(index),
                'evaluations': len(records), 'duration_seconds': manifest['duration_seconds'],
                'canonical_experiment_sha256': fingerprint}
    except Exception as exc:
        write_json(folder / 'failure.json', {**metadata, 'status': 'failed', 'error_class': type(exc).__name__})
        raise


def validate(relative):
    """Check saved graphs/measurements and regenerate only interventions, not a second final pipeline."""
    parent_check()
    folder = safe_path(relative)
    manifest = completed(folder)
    config = manifest['config']
    config_file = 'configs/pilot_r2.json' if manifest['phase'] == 'control' else 'configs/final_r3.json'
    if config != read_json(safe_path(config_file)) or manifest['config_sha256'] != sha(safe_path(config_file)):
        raise ValueError('execution_config_not_frozen')
    data, source, prepared = verify_r1()
    index = read_json(folder / 'index.json')
    records = read_json(folder / 'records.json')
    seen, reconstructed, differences = [], [], []
    seen_input_ids = set()
    original_people = prepared['people']
    nested = {}
    expected_stream = input_stream(data, source, prepared, config)
    for item in index:
        if item['input_id'] in seen_input_ids:
            raise ValueError('duplicate_input')
        seen_input_ids.add(item['input_id'])
        bundle = read_json(folder / item['file'])
        ex = bundle['experiment']
        if digest(ex) != item['experiment_sha256'] or bundle['execution']['status'] != 'complete':
            raise ValueError('input_experiment_invalid')
        expected_input, args = next(expected_stream)
        if ex['input'] != expected_input:
            raise ValueError('saved_intervention_mismatch')
        rows = ex['records']
        if len(rows) != 5 or {r['method'] for r in rows} != set(METHODS):
            raise ValueError('methods_incomplete')
        if any(r['status'] != 'complete' or r['input_sha256'] != item['input_sha256'] for r in rows):
            raise ValueError('paired_hash_or_status_invalid')
        first = rows[0]
        for row in rows:
            if tuple(row[k] for k in ('input_id', 'origin', 'dataset', 'scenario', 'field', 'level', 'repetition', 'seed')) != args[:8]:
                raise ValueError('execution_seed_or_condition_mismatch')
        condition = tuple(first[k] for k in ('origin', 'scenario', 'field', 'level', 'repetition'))
        if any(tuple(r[k] for k in ('origin', 'scenario', 'field', 'level', 'repetition')) != condition for r in rows):
            raise ValueError('method_conditions_differ')
        seen.append(condition)
        subset = args[11]
        refs, truth = args[10], args[12]
        if first['origin'] == 'real':
            if ex['input']['prepared']['people'] != original_people or len(subset) != 33:
                raise ValueError('roles_or_S_changed')
            if first['scenario'] == 'missing':
                journal = ex['input']['journal']
                chosen = {r['company_id'] for r in journal['changes']}
                key = (first['field'], first['repetition'])
                if not nested.get(key, set()) <= chosen:
                    raise ValueError('missing_levels_not_nested')
                nested[key] = chosen
                if journal['changed_cells'] != journal['requested_count'] or journal['no_ops'] != 0:
                    raise ValueError('missing_count_mismatch')
        for row in rows:
            graph = ex['graphs'][row['evaluation_id']]
            if graph['nodes'] != ex['input']['prepared']['nodes']:
                raise ValueError('node_set_changed')
            for scope, selected in [('all', graph['nodes']), ('fixed_S', subset)]:
                scoped = restrict(graph, selected)
                for ref, ref_graph in [('original_M0', refs['M0']), ('own_original_method', refs[row['method']])]:
                    measure = measurements(scoped, restrict(ref_graph, selected))
                    if measure != row['metrics'][scope][ref]:
                        raise ValueError('saved_metrics_mismatch')
                    for layer in ('direct', 'co_membership'):
                        delta = measure[layer]
                        if delta['current'] != delta['retained'] + delta['added'] or delta['reference'] != delta['retained'] + delta['lost']:
                            raise ValueError('pair_accounting_mismatch')
                if truth is not None:
                    expected = truth_metrics(scoped, [sorted(set(g) & set(selected)) for g in truth if set(g) & set(selected)])
                    if expected != row['truth'][scope]:
                        raise ValueError('truth_metrics_mismatch')
        paired = paired_differences(rows)
        if paired != ex['paired_differences']:
            raise ValueError('paired_differences_mismatch')
        reconstructed.extend(rows)
        differences.extend(paired)
    if next(expected_stream, None) is not None or set(seen) != expected_conditions(config) or len(seen) != len(set(seen)):
        raise ValueError('condition_grid_incomplete_or_duplicated')
    if reconstructed != records or len(records) != manifest['evaluation_count']:
        raise ValueError('record_index_mismatch')
    agg = aggregate(records)
    paired_agg = aggregate_differences(records, differences)
    if agg != read_json(folder / 'aggregate.json') or paired_agg != read_json(folder / 'paired_aggregate.json'):
        raise ValueError('aggregate_recalculation_mismatch')
    for row in agg + paired_agg:
        n = 1 if row['origin'] == 'synthetic' or row['scenario'] == 'original' else len(config['seeds'])
        if row['n_runs'] != n or any(v > n for k, v in row.items() if k.endswith('_n_defined')):
            raise ValueError('repetition_denominator_invalid')
    counts = Counter(r['origin'] for r in records)
    expected_counts = {'real': 95, 'synthetic': 40} if manifest['phase'] == 'control' else {'real': 3155, 'synthetic': 40}
    if dict(counts) != expected_counts or manifest['input_count'] != len(index):
        raise ValueError('execution_size_invalid')
    report = {'status': 'passed', 'run': relative, 'phase': manifest['phase'],
              'inputs': len(index), 'evaluations': len(records), 'evaluations_by_origin': dict(counts),
              'successful_evaluations': len(records), 'failed_evaluations': 0,
              'aggregate_rows': len(agg), 'paired_aggregate_rows': len(paired_agg),
              'checks': ['complete_unique_grid', 'five_paired_methods', 'saved_interventions_reproduced',
                         'source_snapshot_R1_canonical_unchanged', 'roles_asof_nodes_S_unchanged',
                         'requested_realised_and_provenance_equal', 'missing_nested', 'pair_accounting',
                         'saved_graph_metrics_null_reasons', 'aggregate_and_paired_recomputed', 'n_runs_n_defined'],
              'full_independent_final_repeat': False}
    out = new_folder('results', 'r3-validation')
    write_json(out / 'validation.json', report)
    return {**report, 'validation_file': (out / 'validation.json').relative_to(ROOT).as_posix()}
