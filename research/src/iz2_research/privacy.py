"""Typed keyed pseudonyms after normalization, with an exact structural check."""
import copy
import hashlib
import hmac

from .common import canonical


def pseudonymize(prepared, key):
    mapping, reverse = {}, {}

    def token(namespace, value):
        label = canonical([namespace, value])
        result = 'p_' + hmac.new(key, label.encode('utf-8'), hashlib.sha256).hexdigest()
        if result in reverse and reverse[result] != [namespace, value]:
            raise ValueError('pseudonym_collision')
        mapping[label], reverse[result] = result, [namespace, value]
        return result

    output = {'representation':'opaque_tokens', 'nodes':[token('company', n) for n in prepared['nodes']],
              'node_attributes':[],'contacts':[], 'people':[]}
    for row in prepared['node_attributes']:
        output['node_attributes'].append({**row,'company_id':token('company',row['company_id'])})
    for row in prepared['contacts']:
        output['contacts'].append({'company_id':token('company',row['company_id']), 'kind':row['kind'],
                                   'value':token('contact:'+row['kind'],row['value']),
                                   'provenance':copy.deepcopy(row['provenance'])})
    for row in prepared['people']:
        output['people'].append({'company_id':token('company',row['company_id']), 'kind':row['kind'],
                                 'person_id':token('person',row['person_id'])})
    for field in ('nodes','node_attributes','contacts','people'):
        output[field] = sorted(output[field],key=canonical)
    return output, reverse


def restore_graph(graph, reverse):
    result = copy.deepcopy(graph)
    def original(value):
        return reverse[value][1]
    result['nodes'] = sorted(original(n) for n in result['nodes'])
    result['incidence'] = sorted([original(c),kind,feature,original(value),common]
                                for c,kind,feature,value,common in result['incidence'])
    for field in ('typed_pairs','pairs','co_membership_pairs'):
        result[field] = sorted([*sorted((original(row[0]),original(row[1]))),*row[2:]] for row in result[field])
    result['components'] = sorted(sorted(original(n) for n in group) for group in result['components'])
    return result
