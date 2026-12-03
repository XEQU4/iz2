"""Bounded offline R2 pilot. R3 execution deliberately requires a later task."""
from collections import defaultdict
import csv
from itertools import combinations
import statistics
from time import perf_counter

from .baseline import preprocess, build_graph
from .common import (ROOT, PROJECT, canonical, digest, new_folder, provenance,
                     read_json, safe_path, sha, write_json)
from .interventions import derived_seed, input_hash, missing, service, prepare_intervened
from .methods import METHODS, method_graph
from .metrics import measurements, restrict, truth_metrics
from .privacy import pseudonymize
from .snapshot import load_snapshot
from .synthetic import scenarios

SNAPSHOT = 'artifacts/raw/r1-20261019T102140Z-3d2535f2'
R1_RUN = 'results/m0-20261019T102346Z-39bab065'


def verify_r1():
    data, source = load_snapshot(SNAPSHOT)
    old = read_json(safe_path('reports/r1_manifest.json'))['final_run_provenance']
    for name, expected in old['file_sha256'].items():
        if sha(PROJECT / name) != expected:
            raise ValueError('frozen_r1_code_changed')
    folder = safe_path(R1_RUN)
    manifest = read_json(folder / 'manifest.json')
    for name, expected in manifest['files'].items():
        if sha(folder / name) != expected:
            raise ValueError('saved_r1_result_changed')
    prepared = preprocess(data)[0]
    keyfile = safe_path('artifacts/private/' + source['snapshot_id'] + '/pseudonym_key.json')
    key = bytes.fromhex(read_json(keyfile)['key_hex'])
    transformed, _ = pseudonymize(prepared, key)
    old_result = read_json(folder / 'canonical.json')
    if transformed != old_result['prepared'] or build_graph(transformed) != old_result['graph']:
        raise ValueError('r1_canonical_structure_mismatch')
    return data, source, prepared


def real_inputs(data, config, original_graph):
    yield 'original', 'none', 0, None, None, data, {'mechanism': 'original', 'changes': []}
    dataset = config['snapshot_id']
    for field in config['missing_fields']:
        for repetition in config['seeds']:
            seed = derived_seed(config['seed_namespace'], dataset, 'missing', field, repetition)
            for rate in config['missing_rates_nonzero']:
                altered, journal = missing(data, field, rate, seed)
                yield 'missing', field, rate, repetition, str(seed), altered, journal
    for repetition in config['seeds']:
        seed = derived_seed(config['seed_namespace'], dataset, 'service', 'email', repetition)
        for k in config['service_k']:
            altered, journal = service(data, k, seed)
            yield 'service', 'email', k, repetition, str(seed), altered, journal
        seed = derived_seed(config['seed_namespace'], dataset, 'bridge', 'email', repetition)
        altered, journal = service(data, 2, seed, original_graph['components'])
        yield 'bridge', 'email', 2, repetition, str(seed), altered, journal


def flat_measurement(measure, truth=None):
    result = {k: v for k, v in measure['structure'].items()
              if not k.endswith('_undefined_reason') and (isinstance(v, (int, float)) or v is None)}
    # Counters absent from one graph still have an explicit zero.
    for kind in ('address', 'phone', 'email', 'director', 'owner', 'cross_role'):
        result['typed_' + kind] = measure['structure']['typed_pairs_by_type'].get(kind, 0)
    result['pair_universe'] = measure['pair_universe']
    result['component_count_change'] = measure['component_count_change']
    for layer in ('direct', 'co_membership'):
        for key in ('retained', 'lost', 'added', 'current', 'reference'):
            result[layer + '_' + key] = measure[layer][key]
        for key in ('retained_fraction', 'jaccard'):
            result[layer + '_' + key] = measure[layer][key]['value']
    if truth:
        for name in ('tp', 'fp', 'fn'):
            result['truth_' + name] = truth[name]
        for name in ('precision', 'recall', 'f1'):
            result['truth_' + name] = truth[name]['value']
    return result


def quantile(values, q):
    values = sorted(values)
    position = (len(values) - 1) * q
    lower = int(position)
    return values[lower] + (values[min(lower + 1, len(values) - 1)] - values[lower]) * (position - lower)


def aggregate(records):
    groups = defaultdict(list)
    for r in records:
        for scope, refs in r['metrics'].items():
            for reference, measure in refs.items():
                key = (r['origin'], r['dataset'], r['scenario'], r['field'], r['level'], r['method'], scope, reference)
                groups[key].append({**flat_measurement(measure, r['truth'].get(scope)), **r.get('intervention_counts', {})})
    rows = []
    for key, measurements_ in sorted(groups.items(), key=lambda x: canonical(x[0])):
        row = dict(zip(('origin', 'dataset', 'scenario', 'field', 'level', 'method', 'scope', 'reference'), key))
        row['n_runs'] = len(measurements_)
        for metric in sorted(set().union(*(m.keys() for m in measurements_))):
            values = [m.get(metric) for m in measurements_ if isinstance(m.get(metric), (int, float))]
            row[metric + '_n_defined'] = len(values)
            for label, fn in [('mean', statistics.mean), ('median', statistics.median),
                              ('q05', lambda v: quantile(v, .05)), ('q95', lambda v: quantile(v, .95))]:
                row[metric + '_' + label] = fn(values) if values else None
        rows.append(row)
    return rows


def write_csv(path, rows):
    fields = list(dict.fromkeys(k for row in rows for k in row))
    safe_path(path.relative_to(ROOT))
    with path.open('x', encoding='utf-8', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def paired_differences(records):
    groups = defaultdict(dict)
    for r in records:
        groups[r['input_id']][r['method']] = r
    results = []
    for input_id, methods in groups.items():
        if set(methods) != set(METHODS) or len({r['input_sha256'] for r in methods.values()}) != 1:
            raise ValueError('paired_inputs_invalid')
        for a, b in combinations(METHODS, 2):
            for scope in ('all', 'fixed_S'):
                # A common reference makes differences comparable; own-method reference stays separate.
                left = flat_measurement(methods[a]['metrics'][scope]['original_M0'], methods[a]['truth'].get(scope))
                right = flat_measurement(methods[b]['metrics'][scope]['original_M0'], methods[b]['truth'].get(scope))
                results.append({'input_id': input_id, 'left': a, 'right': b, 'scope': scope,
                                'reference': 'original_M0', 'difference_direction': 'left_minus_right',
                                'differences': {k: left[k] - right[k] if isinstance(left[k], (int, float))
                                                and isinstance(right[k], (int, float)) else None for k in left}})
    return results


def aggregate_differences(records, differences):
    inputs = {r['input_id']: r for r in records}
    groups = defaultdict(list)
    for row in differences:
        r = inputs[row['input_id']]
        key = (r['origin'], r['dataset'], r['scenario'], r['field'], r['level'], row['left'], row['right'], row['scope'])
        groups[key].append(row['differences'])
    rows = []
    for key, measurements_ in sorted(groups.items(), key=lambda x: canonical(x[0])):
        row = dict(zip(('origin', 'dataset', 'scenario', 'field', 'level', 'left', 'right', 'scope'), key))
        row.update(reference='original_M0', difference_direction='left_minus_right', n_runs=len(measurements_))
        for metric in sorted(set().union(*(r.keys() for r in measurements_))):
            values = [r[metric] for r in measurements_ if isinstance(r[metric], (int, float))]
            row[metric + '_n_defined'] = len(values)
            for label, fn in [('mean', statistics.mean), ('median', statistics.median),
                              ('q05', lambda v: quantile(v, .05)), ('q95', lambda v: quantile(v, .95))]:
                row[metric + '_' + label] = fn(values) if values else None
        rows.append(row)
    return rows


def run_pilot(config_relative='configs/pilot_r2.json'):
    config = read_json(safe_path(config_relative))
    if config['phase'] != 'pilot_R2' or config['methods'] != list(METHODS) or len(config['seeds']) != 3:
        raise ValueError('only_bounded_R2_pilot_authorized')
    if config['missing_rates_nonzero'] != [.2] or config['service_k'] != [20, 21]:
        raise ValueError('pilot_budget_exceeded')
    data, source, prepared = verify_r1()
    before = input_hash(data)
    original = {m: method_graph(prepared, m) for m in METHODS}
    fixed_s = sorted(n for g in original['M0']['components'] if len(g) > 1 for n in g)
    if len(fixed_s) != 33:
        raise ValueError('fixed_S_control_mismatch')
    folder = new_folder('results', 'pilot-r2')
    started = perf_counter()
    metadata = {'run_id': folder.name, 'phase': 'pilot_R2', 'config': config,
                'config_sha256': sha(safe_path(config_relative)), 'provenance': provenance(),
                'snapshot_manifest_sha256': sha(safe_path(SNAPSHOT) / 'manifest.json'),
                'synthetic_spec_sha256': sha(safe_path('configs/synthetic_r2.json')),
                'as_of': data['meta']['as_of'], 'distribution': 'unknown_private_only'}
    write_json(folder / 'started.json', {**metadata, 'status': 'running'})
    try:
        records, inputs, graphs = [], [], {}

        def evaluate(input_id, origin, dataset, scenario, field, level, repetition, seed,
                     prepared_input, hash_, refs, subset, truth=None, journal=None):
            for method in METHODS:
                graph = method_graph(prepared_input, method)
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
                                'input_sha256': hash_, 'origin': origin, 'dataset': dataset,
                                'scenario': scenario, 'field': field, 'level': level, 'repetition': repetition,
                                'seed': seed, 'method': method, 'metrics': scores, 'truth': truth_scores})
                records[-1]['intervention_counts'] = {k: v for k, v in (journal or {}).items()
                                                     if isinstance(v, (int, float)) and k != 'seed'}

        for index, (scenario, field, level, repetition, seed, altered, journal) in enumerate(real_inputs(data, config, original['M0'])):
            input_id = 'real-%03d' % index
            changed = prepare_intervened(altered, journal)
            hash_ = input_hash(altered)
            inputs.append({'input_id': input_id, 'input_sha256': hash_, 'prepared_sha256': digest(changed),
                           'prepared': changed, 'journal': journal})
            evaluate(input_id, 'real', source['snapshot_id'], scenario, field, level, repetition, seed,
                     changed, hash_, original, fixed_s, journal=journal)
        synthetic_cases = list(scenarios())
        synthetic_refs = {name: {m: method_graph(p, m) for m in METHODS} for name, p, _, _ in synthetic_cases}
        for name, p, truth, truth_hash in synthetic_cases:
            # The 21->20 case explicitly compares against its unchanged 21-cell parent.
            ref_name = 'service21' if name == 'service21_missing1' else name
            refs = synthetic_refs[ref_name]
            subset = sorted(n for g in refs['M0']['components'] if len(g) > 1 for n in g)
            inputs.append({'input_id': name, 'input_sha256': digest(p), 'prepared': p,
                           'truth': truth, 'truth_sha256': truth_hash, 'reference_dataset': ref_name})
            evaluate(name, 'synthetic', name, name, 'none', 0, None, None, p, digest(p), refs, subset, truth)
        if input_hash(data) != before:
            raise ValueError('input_mutated')
        load_snapshot(SNAPSHOT)
        differences = paired_differences(records)
        result = {'config': config, 'records': records, 'inputs': inputs, 'graphs': graphs,
                  'fixed_S': fixed_s, 'paired_differences': differences, 'aggregate': aggregate(records),
                  'paired_aggregate': aggregate_differences(records, differences)}
        write_json(folder / 'canonical.json', result)
        write_csv(folder / 'aggregate.csv', result['aggregate'])
        write_csv(folder / 'paired_aggregate.csv', result['paired_aggregate'])
        # Each evaluation is a run record with shared environment expanded explicitly.
        write_json(folder / 'run_records.json', [{**metadata, **r, 'run_id': folder.name + '/' + r['evaluation_id']}
                                                for r in records])
        checks = {'r1_code_hashes_equal': True, 'r1_canonical_graph_equal': True,
                  'snapshot_hashes_equal_before_after': True, 'paired_input_hashes_equal': True,
                  'fixed_S_count': len(fixed_s), 'source_database_accessed': False}
        manifest = {**metadata, 'status': 'complete', 'duration_seconds': perf_counter() - started,
                    'input_count': len(inputs), 'evaluation_count': len(records), 'checks': checks,
                    'canonical_sha256': digest(result),
                    'files': {p.name: sha(p) for p in folder.iterdir() if p.is_file()}}
        write_json(folder / 'manifest.json', manifest)
        return {'run': folder.relative_to(ROOT).as_posix(), 'status': 'complete', 'checks': checks,
                'inputs': len(inputs), 'evaluations': len(records), 'canonical_sha256': digest(result),
                'duration_seconds': manifest['duration_seconds']}
    except Exception as exc:
        write_json(folder / 'failure.json', {**metadata, 'status': 'failed', 'error_class': type(exc).__name__})
        raise


def compare_pilots(left, right):
    folders = [safe_path(p) for p in (left, right)]
    if folders[0] == folders[1] or any(not p.is_relative_to(ROOT / 'results') for p in folders):
        raise ValueError('distinct_result_folders_required')
    manifests, values = [], []
    for folder in folders:
        m = read_json(folder / 'manifest.json')
        if m['status'] != 'complete' or m['phase'] != 'pilot_R2' or (folder / 'failure.json').exists():
            raise ValueError('pilot_not_complete')
        for name, expected in m['files'].items():
            p = safe_path(folder.relative_to(ROOT) / name)
            if not p.is_relative_to(folder) or sha(p) != expected:
                raise ValueError('pilot_output_hash_mismatch')
        value = read_json(folder / 'canonical.json')
        if digest(value) != m['canonical_sha256']:
            raise ValueError('pilot_canonical_hash_mismatch')
        manifests.append(m)
        values.append(value)
    if values[0] != values[1] or manifests[0]['provenance'] != manifests[1]['provenance']:
        raise ValueError('pilot_repeat_mismatch')
    folder = new_folder('results', 'pilot-comparison-r2')
    result = {'status': 'passed', 'runs': [p.name for p in folders],
              'canonical_sha256': manifests[0]['canonical_sha256'],
              'checks': {'canonical_equal': True, 'code_equal': True, 'all_output_hashes_verified': True}}
    write_json(folder / 'comparison.json', result)
    return {**result, 'output': folder.relative_to(ROOT).as_posix()}
