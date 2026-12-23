"""Evidence graph 5: supplier-only groups under a strict pair rule, plus a
separate list of weak signals for manual review.

Version 4 (apps.graph.evidence, kept unchanged as the research baseline) joined
any two companies that shared one contact. Version 5:

* indexes suppliers only; a customer is not grouped by its contacts;
* joins two suppliers when they share a verified person (current director or
  confirmed owner with a verified identifier), or when the pair shares at least
  two different contact types (for example address and phone);
* keeps every other shared contact (one type per pair) as a review candidate:
  a weak signal, with no review priority and no effect on groups.

Group membership stays transitive: A-B and B-C strong pairs form one group.
"""
from collections import defaultdict
from itertools import combinations

from .evidence import (COMMON_CONTACT_LIMIT, CONTACT_TYPES, EvidenceIndex, digest, semantic_edge)

ALGORITHM_VERSION = 'evidence-graph-5.0'
STRONG_CONTACT_TYPES = 2
CANDIDATE_LIMITATION = ('Weak signal: one shared contact type. It does not establish affiliation or a violation '
                        'and does not form a group.')


def graph_hash(payload, state='active'):
    return digest({'algorithm': ALGORITHM_VERSION, 'state': state, 'nodes': payload['nodes'],
                   'links': [semantic_edge(edge) for edge in payload['links']]})


class StrictEvidenceIndex(EvidenceIndex):
    """Same typed evidence as version 4; a stricter grouping rule over it."""

    def __init__(self, suppliers, as_of=None):
        super().__init__([supplier for supplier in suppliers if supplier.is_supplier], as_of)

    def usable_features(self):
        """Feature key -> members, without high-frequency contacts."""
        for key, members in self.features.items():
            if len(members) < 2:
                continue
            if self.feature_types[key] in CONTACT_TYPES and len(members) > COMMON_CONTACT_LIMIT:
                continue
            yield key, members

    def pair_types(self):
        """{(a, b): {kind: {feature keys}}} for pairs sharing a contact; persons apart."""
        pairs = defaultdict(lambda: defaultdict(set))
        persons = []
        for key, members in self.usable_features():
            kind = self.feature_types[key]
            if kind == 'person':
                persons.append(sorted(members))
                continue
            for a, b in combinations(sorted(members), 2):
                pairs[(a, b)][kind].add(key)
        return pairs, persons

    def strong_pairs(self):
        pairs, persons = self.pair_types()
        strong = [pair for pair, kinds in pairs.items() if len(kinds) >= STRONG_CONTACT_TYPES]
        for members in persons:
            strong.extend((members[0], member) for member in members[1:])
        return strong

    def components(self):
        parent = {pk: pk for pk in self.suppliers}

        def root(pk):
            while parent[pk] != pk:
                parent[pk] = parent[parent[pk]]
                pk = parent[pk]
            return pk

        for a, b in self.strong_pairs():
            parent[root(b)] = root(a)
        groups = defaultdict(list)
        for pk in sorted(parent):
            groups[root(pk)].append(self.suppliers[pk])
        return sorted((group for group in groups.values() if len(group) > 1),
                      key=lambda group: tuple(s.pk for s in group))

    def candidates(self, groups=None):
        """Shared contacts whose companies are not all in one group.

        One entry per shared contact value: its type, the companies and their
        typed evidence. A contact that two members of one group also share is
        listed only when it reaches companies outside that group.
        """
        groups = self.components() if groups is None else groups
        group_of = {supplier.pk: index for index, group in enumerate(groups) for supplier in group}
        result = []
        for key, members in self.usable_features():
            kind = self.feature_types[key]
            if kind == 'person':
                continue
            if len({group_of.get(pk, ('alone', pk)) for pk in members}) < 2:
                continue
            edges = [self.edges[edge] for pk in sorted(members) for edge in self.company_edges[pk]
                     if self.edges[edge]['target'] == key]
            result.append({'key': key, 'contact_type': kind, 'value': self.nodes[key]['name'],
                           'member_ids': sorted(members),
                           'payload': {'nodes': [self.nodes[f'company:{pk}'] for pk in sorted(members)] + [self.nodes[key]],
                                       'links': sorted(edges, key=lambda edge: edge['id']),
                                       'limitations': [CANDIDATE_LIMITATION]}})
        return sorted(result, key=lambda item: item['key'])
