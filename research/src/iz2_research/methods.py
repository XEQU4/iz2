"""R2 comparators on exactly the frozen R1 prepared representation."""
from collections import defaultdict
from itertools import combinations

from .baseline import CONTACT_TYPES, bfs_components, build_graph

METHODS = ('M0', 'M1-address', 'M1-phone', 'M1-email', 'M2')


def method_graph(prepared, method):
    if method not in METHODS:
        raise ValueError('unknown_method')
    if method.startswith('M1-'):
        prepared = {**prepared, 'contacts': [r for r in prepared['contacts']
                                            if r['kind'] != method[3:]]}
    graph = build_graph(prepared)
    if method != 'M2':
        return graph
    types = defaultdict(set)
    for a, b, kind in graph['typed_pairs']:
        types[(a, b)].add(kind)
    allowed = {pair for pair, kinds in types.items()
               if kinds - set(CONTACT_TYPES) or len(kinds & set(CONTACT_TYPES)) >= 2}
    # Keep all eligible evidence types for accepted pairs. Incidence remains observed evidence.
    typed = [r for r in graph['typed_pairs'] if tuple(r[:2]) in allowed]
    pairs = sorted(allowed)
    components = bfs_components(graph['nodes'], pairs)
    co = sorted(p for group in components for p in combinations(group, 2))
    return {**graph, 'typed_pairs': typed, 'pairs': [list(p) for p in pairs],
            'components': components, 'co_membership_pairs': [list(p) for p in co]}
