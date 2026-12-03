"""Deterministic mechanism demonstrations. Truth is read before contacts are generated."""
from .common import read_json, safe_path, digest


def scenarios():
    spec = read_json(safe_path('configs/synthetic_r2.json'))
    for case in spec['scenarios']:
        nodes = ['synthetic-%02d' % n for n in range(case['n'])]
        truth = [[nodes[i] for i in block] for block in case['truth']]
        if sorted(n for g in truth for n in g) != nodes:
            raise ValueError('synthetic_truth_invalid')
        truth_hash = digest(truth)
        contacts = []
        for observation in case['observations']:
            for i in observation['members']:
                contacts.append({'company_id': nodes[i], 'kind': observation['field'],
                                 'value': observation['value'], 'provenance': {'graph_source': 'synthetic_generator'}})
        prepared = {'representation': 'normalized_values', 'nodes': nodes, 'node_attributes': [],
                    'contacts': contacts, 'people': []}
        yield case['name'], prepared, truth, truth_hash
