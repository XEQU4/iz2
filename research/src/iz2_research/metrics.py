"""Direct pairs, partition pairs and explicitly defined denominators."""
from itertools import combinations
from .baseline import summary


def fraction(numerator, denominator, reason):
    return {'value': numerator / denominator if denominator else None,
            'numerator': numerator, 'denominator': denominator,
            'undefined_reason': None if denominator else reason}


def pair_change(current, reference):
    a, b = set(map(tuple, current)), set(map(tuple, reference))
    return {'current': len(a), 'reference': len(b), 'retained': len(a & b),
            'lost': len(b - a), 'added': len(a - b),
            'retained_fraction': fraction(len(a & b), len(b), 'empty_reference_pairs'),
            'jaccard': fraction(len(a & b), len(a | b), 'empty_pair_union')}


def restrict(graph, subset):
    """Restrict the FULL partition, not the induced graph; retain outside-mediated paths."""
    subset = set(subset)
    if not subset <= set(graph['nodes']):
        raise ValueError('subset_outside_graph')
    components = sorted(sorted(set(g) & subset) for g in graph['components'] if set(g) & subset)
    return {**graph, 'nodes': sorted(subset), 'components': components,
            'incidence': [r for r in graph['incidence'] if r[0] in subset],
            'typed_pairs': [r for r in graph['typed_pairs'] if set(r[:2]) <= subset],
            'pairs': [r for r in graph['pairs'] if set(r) <= subset],
            'co_membership_pairs': sorted([list(p) for g in components for p in combinations(g, 2)])}


def measurements(graph, reference):
    if graph['nodes'] != reference['nodes']:
        raise ValueError('metric_node_sets_differ')
    n = len(graph['nodes'])
    return {'structure': summary(graph), 'pair_universe': n * (n - 1) // 2,
            'component_count_change': len(graph['components']) - len(reference['components']),
            'direct': pair_change(graph['pairs'], reference['pairs']),
            'co_membership': pair_change(graph['co_membership_pairs'], reference['co_membership_pairs'])}


def truth_metrics(graph, truth):
    flat = [n for g in truth for n in g]
    if len(flat) != len(set(flat)) or set(flat) != set(graph['nodes']):
        raise ValueError('truth_partition_invalid')
    expected = {p for g in truth for p in combinations(sorted(g), 2)}
    actual = set(map(tuple, graph['co_membership_pairs']))
    tp, fp, fn = len(actual & expected), len(actual - expected), len(expected - actual)
    return {'target': 'pairwise_co_membership', 'tp': tp, 'fp': fp, 'fn': fn,
            'precision': fraction(tp, tp + fp, 'no_predicted_positive_pairs'),
            'recall': fraction(tp, tp + fn, 'no_true_positive_pairs'),
            'f1': fraction(2 * tp, 2 * tp + fp + fn, 'no_true_or_predicted_positive_pairs')}
