"""Check R3 prose numbers against exact table keys and repeated measurements."""
import argparse
from pathlib import Path
import sys
sys.dont_write_bytecode = True
ROOT = Path(__file__).absolute().parents[1]
sys.path[:0] = [str(ROOT / 'src'), str(ROOT / 'scripts')]
from iz2_research.common import canonical, read_json, safe_path, sha, write_json
from report_r3 import read_table

KEYS = ('origin', 'dataset', 'scenario', 'field', 'level', 'method', 'scope', 'reference')
DATASET = 'r1-20261019T102140Z-3d2535f2'


def verify(repeat):
    tables = {'T': read_table(safe_path('reports/final_summary_r3.csv')),
              'P': read_table(safe_path('reports/final_paired_summary_r3.csv'))}
    registry = []

    def row(scenario='original', field='none', level=0, method='M0', scope='all',
            reference='own_original_method', origin='real', dataset=DATASET, table='T', **more):
        keys = dict(origin=origin, dataset=dataset, scenario=scenario, field=field, level=level,
                    scope=scope, reference=reference, **more)
        if table == 'T':
            keys['method'] = method
        matches = [r for r in tables[table] if all(r[k] == v for k, v in keys.items())]
        if len(matches) != 1:
            raise ValueError('claim_key_not_unique')
        return table, keys, matches[0]

    def claim(source, column, displayed, context):
        table, key, r = source
        actual = r.get(column)
        if displayed is None:
            equal = actual is None
        else:
            digits = len(displayed.split('.')[1]) if '.' in displayed else 0
            equal = actual is not None and format(actual, '.' + str(digits) + 'f') == displayed
        if not equal:
            # Safe diagnostics contain only claim labels, never source identities.
            raise ValueError('claim_value_mismatch:' + context + ':' + column)
        registry.append({'claim_id': 'C%03d' % (len(registry) + 1), 'statement_context': context,
                         'displayed_value': displayed, 'actual_value': actual, 'table': table,
                         'key': key, 'column': column, 'n_runs': r['n_runs'],
                         'statistic': 'quantile' if column.endswith(('_q05', '_q95')) else 'mean',
                         'limitation': 'synthetic_demonstration_n1_not_holdout' if key['origin'] == 'synthetic'
                         else ('original_structure_not_truth' if key['scenario'] == 'original'
                               else 'intervention_variation_not_national_sampling_or_accuracy')})

    methods = ['M0', 'M1-address', 'M1-phone', 'M1-email', 'M2']
    cols = ['distinct_pairs_mean', 'co_membership_pairs_mean', 'grouped_nodes_mean', 'isolates_mean', 'co_membership_jaccard_mean']
    values = [['25','25','33','367','1'], ['10','10','12','388','0.40'], ['17','17','25','375','0.68'],
              ['24','24','31','369','0.96'], ['1','1','2','398','0.04']]
    for m, vals in zip(methods, values):
        for col, val in zip(cols, vals):
            claim(row(method=m, reference='original_M0'), col, val, 'Исходная структура: ' + m)
    for col, val in [('typed_address_mean','15'),('typed_phone_mean','8'),('typed_email_mean','1'),
                     ('typed_director_mean','1'),('components_including_singletons_mean','381'),
                     ('nontrivial_components_mean','14'),('largest_component_mean','4')]:
        claim(row(), col, val, 'Исходный M0: типы и компоненты')
    rates = [.05,.1,.2,.3,.4]
    vals = {'address':['0.9507','0.8893','0.8027','0.7093','0.6333'],
            'phone':['0.9653','0.9480','0.8973','0.8400','0.7880'],
            'email':['0.9947','0.9933','0.9853','0.9800','0.9760']}
    for field, nums in vals.items():
        for rate, num in zip(rates, nums):
            claim(row('missing',field,rate), 'co_membership_jaccard_mean', num, 'Пропуски M0')
    cols = ['changed_cells_mean','eligible_cells_mean','co_membership_jaccard_q05','co_membership_jaccard_q95',
            'distinct_pairs_mean','grouped_nodes_mean']
    for field, nums in [('address',['153','384','0.480','0.760','15.833','21.667']),
                        ('phone',['150','375','0.720','0.862','19.700','29.033']),
                        ('email',['145','363','0.960','1.000','24.400','31.800'])]:
        for col, num in zip(cols, nums): claim(row('missing',field,.4), col, num, 'Пропуски 40%')
    for k, nums in [(2,['1','0','1.233','0.9535']),(5,['10','0.0333','12.833','0.6680']),
                    (10,['45','0.0333','57.267','0.3104']),(20,['190','0.0333','234.300','0.0979']),
                    (21,['0','0.0333','0','0.9987'])]:
        for col, num in zip(['direct_added_mean','direct_lost_mean','co_membership_added_mean','co_membership_jaccard_mean'], nums):
            claim(row('service','email',k), col, num, 'Общий email M0')
    for col, num in [('distinct_pairs_mean','214.967'),('co_membership_pairs_mean','259.267'),('grouped_nodes_mean','51.4')]:
        claim(row('service','email',20), col, num, 'Общий email k=20: структура')
    for col in ['co_membership_jaccard_q05','co_membership_jaccard_q95']:
        claim(row('service','email',21), col, '1', 'Редкое событие вне центральных квантилей')
    for m, nums in zip(methods,[['1','5.167','0.167','32.833'],['1','2.133','0.167','13.033'],
                               ['1','3.567','0.167','25.300'],['0','0','0','31'],['0','0','0','2']]):
        for col, num in zip(['direct_added_mean','co_membership_added_mean','direct_lost_mean','grouped_nodes_mean'],nums):
            claim(row('bridge','email',2,method=m), col, num, 'Перемычка: ' + m)
    for col, num in [('co_membership_jaccard_mean','0.8267'),('co_membership_jaccard_q05','0.7453'),('co_membership_jaccard_q95','0.8768')]:
        claim(row('bridge','email',2), col, num, 'Перемычка M0: Jaccard')
    for col, num in [('co_membership_jaccard_mean','0.8618'),('co_membership_added_mean','5.367')]:
        claim(row('service','email',20,scope='fixed_S'), col, num, 'Дополнительный S')
    for col, num in [('grouped_nodes_mean','19.667'),('co_membership_jaccard_mean','0.5933')]:
        claim(row('missing','address',.4,table='P',reference='original_M0',left='M0',right='M2'), col, num, 'Парная разность M0 минус M2')
    synthetic = {'true_one_type':{'M0':['1','0','0'],'M2':['0','0','1']},
                 'true_two_types':{'M0':['1','0','0'],'M2':['1','0','0']},
                 'intermediary_one_type':{'M0':['2','4','0'],'M2':['2','0','0']},
                 'intermediary_two_types':{'M0':['2','4','0'],'M2':['2','4','0']},
                 'weak_bridge':{'M0':['2','4','0'],'M2':['0','0','2']},
                 'service20':{'M0':['0','190','0']},'service21_missing1':{'M0':['0','190','0']},
                 'service21':{'M0':['0','0','0']}}
    for scenario, by_method in synthetic.items():
        for method, nums in by_method.items():
            src = row(scenario,method=method,origin='synthetic',dataset=scenario,reference='original_M0')
            for col, num in zip(['truth_tp_mean','truth_fp_mean','truth_fn_mean'],nums): claim(src,col,num,'Синтетические TP/FP/FN')
    for scenario, method, vals in [('true_one_type','M2',[None,'0','0']),('service21','M0',[None,None,None])]:
        src = row(scenario,method=method,origin='synthetic',dataset=scenario,reference='original_M0')
        for col, num in zip(['truth_precision_mean','truth_recall_mean','truth_f1_mean'],vals): claim(src,col,num,'Неопределённость синтетических метрик')
    # Universal prose claims are checked over all matching rows, not selected examples.
    universal = []
    for r in tables['T']:
        if r['origin'] != 'real': continue
        if r['scenario'] == 'missing':
            assert r['direct_added_mean'] == r['co_membership_added_mean'] == 0
            universal.append('missing_no_added_pairs')
            if r['method'] == 'M2' and r['reference'] == 'own_original_method':
                assert r['co_membership_jaccard_mean'] == 1 and r['grouped_nodes_mean'] == 2
                universal.append('M2_missing_personal_pair_retained')
        if r['scenario'] == 'service' and r['method'] in ('M2','M1-email') and r['reference'] == 'own_original_method':
            assert r['direct_added_mean'] == r['co_membership_added_mean'] == 0
            universal.append('service_M2_M1email_no_added_pairs')
    records = read_json(safe_path(repeat) / 'records.json')
    one_method = [r for r in records if r['origin'] == 'real' and r['method'] == 'M0']
    counts = {s: sum(r['scenario'] == s for r in one_method) for s in ('original','missing','service','bridge')}
    assert counts == {'original':1,'missing':450,'service':150,'bridge':30}
    rare = {}
    for scenario, level, expected in [('bridge',2,5),('service',21,1)]:
        selected = [r for r in one_method if r['scenario'] == scenario and r['level'] == level]
        n = sum(r['metrics']['all']['own_original_method']['direct']['lost'] > 0 for r in selected)
        assert len(selected) == 30 and n == expected
        rare[scenario] = {'lost_pair_inputs':n,'inputs':len(selected),
                          'source':'records.json','filter':{'origin':'real','method':'M0','scenario':scenario,'level':level},
                          'column':'metrics.all.own_original_method.direct.lost','predicate':'>0'}
    manifest = read_json(safe_path(repeat) / 'manifest.json')
    assert manifest['input_count'] == 639 and len(records) == manifest['evaluation_count'] == 3195
    assert manifest['failed_evaluations'] == 0 and len(tables['T']) == len(tables['P']) == 600
    result = {'status':'passed','original_run':'results/r3-final-20261019T140209Z-0702a46f','repeat_run':repeat,
              'dataset':DATASET,'config':'configs/final_r3.json','config_sha256':manifest['config_sha256'],
              'results_summary_sha256':sha(safe_path('reports/results_summary.md')),
              'tables':{'T':'reports/final_summary_r3.csv','P':'reports/final_paired_summary_r3.csv'},
              'claims':registry,'checked_numeric_claims':len(registry),'universal_row_checks':len(universal),
              'real_input_counts':counts,'rare_event_checks':rare,'rounding':'exact_format_at_displayed_precision_no_metric_tolerance',
              'tool':'tools/verify_claims_r4.py','tool_sha256':sha(Path(__file__))}
    write_json(safe_path('reports/claims_registry_r4.json'),result)
    print(canonical({k:result[k] for k in ('status','checked_numeric_claims','universal_row_checks')}))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('repeat')
    args = p.parse_args()
    try:
        verify(args.repeat)
    except Exception as exc:
        print('Claim verification failed: ' + str(exc) if isinstance(exc, ValueError) else 'Claim verification failed: ' + type(exc).__name__, file=sys.stderr)
        sys.exit(1)
