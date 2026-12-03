"""Create initial pilot/future-final definitions once, before any pilot execution."""
from pathlib import Path
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'src'))
from iz2_research.common import safe_path, write_json
from iz2_research.methods import METHODS


def definitions():
    cases = []
    def add(name, n, truth, observations, assumption):
        cases.append({'name': name, 'n': n, 'truth': truth, 'observations': observations,
                      'assumption': assumption, 'truth_target': 'partition_only'})
    def obs(field, members, value):
        return {'field': field, 'members': members, 'value': value}
    add('true_one_type', 3, [[0, 1], [2]], [obs('email', [0, 1], 'group@example.invalid')],
        'Одна истинная пара наблюдается только через один контакт; M2 может потерять её.')
    add('true_two_types', 3, [[0, 1], [2]],
        [obs('email', [0, 1], 'group@example.invalid'), obs('address', [0, 1], 'SYNTHETIC GROUP ADDRESS')],
        'Та же независимо заданная истина наблюдается через два типа.')
    internal = [obs('address', [0, 1], 'SYNTHETIC GROUP A'), obs('address', [2, 3], 'SYNTHETIC GROUP B')]
    add('intermediary_one_type', 4, [[0, 1], [2, 3]],
        internal + [obs('email', [0, 1, 2, 3], 'intermediary@example.invalid')],
        'Две истинные группы используют один email посредника; адреса задают внутригрупповую наблюдаемость.')
    add('intermediary_two_types', 4, [[0, 1], [2, 3]],
        [obs('email', [0, 1, 2, 3], 'intermediary@example.invalid'),
         obs('address', [0, 1, 2, 3], 'SYNTHETIC INTERMEDIARY ADDRESS')],
        'Два типа принадлежат одному посреднику и зависимы; оба метода могут объединить разные группы.')
    add('weak_bridge', 4, [[0, 1], [2, 3]],
        internal + [obs('email', [1, 2], 'bridge@example.invalid')],
        'Один контакт соединяет участников разных истинных групп; прямые пары не равны совместному членству.')
    for n in (20, 21):
        add('service' + str(n), n, [[i] for i in range(n)],
            [obs('email', list(range(n)), 'service@example.invalid')],
            'Истина состоит из одиночек; единственный общий контакт служебный. Проверка порога >20.')
    add('service21_missing1', 21, [[i] for i in range(21)],
        [obs('email', list(range(20)), 'service@example.invalid')],
        'Копия service21 с удалённой ячейкой узла 20; истина и все 21 узел неизменны. Эталон устойчивости service21.')
    write_json(safe_path('configs/synthetic_r2.json'),
               {'version': 'synthetic-r2.1', 'generator': 'deterministic', 'seed': None,
                'distribution': 'mechanism_demonstration_not_representative', 'scenarios': cases})
    common = {'version': 'r2.1', 'snapshot_id': 'r1-20261019T102140Z-3d2535f2',
              'as_of': '2026-10-19', 'methods': list(METHODS), 'zero_condition': 'once_per_dataset',
              'missing_fields': ['address', 'phone', 'email'], 'missing_selection': 'nested_permutation_prefix_floor_decimal',
              'missing_eligibility': 'nonempty_after_M0_normalization_and_technical_exclusions_before_frequency_gate',
              'service_field': 'email', 'service_pool': 'all_400_including_missing',
              'service_policy': 'overwrite_or_fill_new_collision_checked_example.invalid',
              'service_levels_paired': 'nested_participant_prefixes_same_new_value_within_repetition',
              'bridge_field': 'email', 'bridge_k': 2, 'bridge_pool': 'two_uniform_original_M0_nontrivial_components_then_uniform_member',
              'personal_policy': 'unchanged_R1', 'common_contact_limit': 20, 'frequency_scope': 'full_400_after_intervention',
              'fixed_S': 'original_M0_nontrivial_nodes_33_no_reselection', 'pair_universes_real': {'all': 79800, 'fixed_S': 528},
              'references': ['original_M0', 'own_original_method'],
              'synthetic_spec': 'configs/synthetic_r2.json', 'synthetic_repetitions': 1,
              'metrics': ['structure_with_size_distribution', 'typed_direct_pairs', 'distinct_direct_pairs',
                          'co_membership_pairs', 'direct_retained_lost_added', 'co_retained_lost_added',
                          'retained_fraction', 'co_membership_jaccard', 'synthetic_partition_tp_fp_fn_precision_recall_f1'],
              'undefined': 'null_with_reason_and_denominator',
              'aggregation': {'unit': 'intervention_realisation', 'group_by': ['origin', 'dataset', 'scenario', 'field', 'level', 'method', 'scope', 'reference'],
                              'statistics': ['n_total', 'n_defined', 'mean', 'median', 'q05', 'q95'],
                              'quantile': 'linear_at_(n-1)*q', 'paired_differences': 'all_method_pairs_left_minus_right_common_original_M0_reference',
                              'not_a_national_confidence_interval': True},
              'literature_alignment': 'pending', 'public_release': False}
    write_json(safe_path('configs/pilot_r2.json'), {**common, 'phase': 'pilot_R2',
               'seed_namespace': 'IZ2_R2_PILOT_v1', 'seeds': [1000, 1001, 1002],
               'missing_rates_nonzero': [.2], 'service_k': [20, 21], 'repetitions': 3})
    write_json(safe_path('configs/final_r3.json'), {**common, 'phase': 'final_R3',
               'seed_namespace': 'IZ2_R3_FINAL_v1', 'seeds': list(range(30)),
               'missing_rates_nonzero': [.05, .1, .2, .3, .4], 'service_k': [2, 5, 10, 20, 21], 'repetitions': 30})


if __name__ == '__main__':
    definitions()
    print('R2 definitions created; existing definitions are never overwritten.')
