"""Pure supplier-scoped M0. Ingestion normalization is deliberately not applied."""
from collections import Counter, defaultdict, deque
from datetime import date
from itertools import combinations

from .common import canonical, CONFIG

CONTACT_TYPES = ('address', 'phone', 'email')
EXCLUDED_EMAILS = {'info@adata.kz', 'support@adata.kz'}


def contact_value(kind, value):
    value = value.strip() if isinstance(value, str) else ''
    return value.lower() if kind == 'email' else value


def role_decision(role, as_of):
    """Mirror production applicability and identity predicates, with rejection reasons."""
    today = date.fromisoformat(as_of)
    if not role['is_current']:
        return 'not_current'
    start = date.fromisoformat(role['start_date']) if role['start_date'] else None
    end = date.fromisoformat(role['end_date']) if role['end_date'] else None
    if (start and start > today) or (end and end <= today):
        return 'outside_current_interval'
    if not (role['identity_status'] == 'verified' and role['person_id'] and role['observation_id']):
        return 'unverified_or_missing_reference'
    if not (role['person_verified'] and role['person_iin']
            and role['person_representation_id'] == role['representation_id']):
        return 'person_binding_invalid'
    if not (role['observation_company_id'] == role['company_id'] and role['observation_status'] == 'success'
            and role['observation_source'] == role['source']):
        return 'observation_binding_invalid'
    if role['kind'] == 'director':
        # Production would fail on a non-object .get(); do not silently improve it.
        if not role['values_is_object']:
            raise ValueError('director_observation_shape_invalid')
        verified = role['director_iin_verified'] is True and role['director_iin'] == role['person_iin']
    elif role['kind'] == 'owner':
        verified = role['values_is_object'] and role['owners_is_list'] and any(
            item.get('iin_verified') is True and item.get('iin') == role['person_iin']
            for item in role['owners'] if isinstance(item, dict))
    else:
        raise ValueError('unknown_role_kind')
    return 'eligible' if verified else 'identifier_evidence_invalid'


def unique_rows(rows, keys):
    found, duplicates = {}, 0
    for row in rows:
        key = tuple(row[k] for k in keys)
        if key in found:
            if canonical(found[key]) != canonical(row):
                raise ValueError('conflicting_duplicate_record')
            duplicates += 1
        found[key] = row
    return [found[k] for k in sorted(found)], duplicates


def preprocess(data):
    companies, duplicate_companies = unique_rows(data['companies'], ['id'])
    roles, duplicate_roles = unique_rows(data['roles'], ['kind', 'id'])
    facts, duplicate_facts = unique_rows(data['contact_facts'], ['company_id', 'field'])
    nodes = [s['id'] for s in companies]
    node_set = set(nodes)
    if len(nodes) > 5000:
        raise ValueError('node_budget_exceeded')
    selected = {(f['company_id'], f['field']): f for f in facts}
    type_rows, _ = unique_rows(data['type_evidence'], ['company_id'])
    types = {r['company_id']: r for r in type_rows}
    counters = Counter()
    filled, sql_differences, provenance = Counter(), Counter(), Counter()
    subject_types, contacts, people, node_attributes = Counter(), [], [], []
    for supplier in companies:
        row = types.get(supplier['id'])
        subject_type = 'unknown'
        if row and (row['observation_id'] and row['source'] == 'kgd_taxpayer' and row['status'] == 'success'
                    and row['observation_company_id'] == supplier['id']
                    and row['subject_key'] == 'company:' + supplier['bin'] and row['payload_bin'] == supplier['bin']
                    and row['taxpayer_type'] in ('UL', 'UL_NR', 'IP')):
            subject_type = row['taxpayer_type']
        subject_types[subject_type] += 1
        node_attributes.append({'company_id':supplier['id'],'subject_type':subject_type,
                                'is_supplier':supplier['is_supplier'],'is_customer':supplier['is_customer']})
        for kind in CONTACT_TYPES:
            value = contact_value(kind, supplier[kind])
            sql_differences[kind] += value != supplier['sql_' + kind]
            if not value:
                counters['empty_' + kind] += 1
                continue
            filled[kind] += 1
            if kind == 'email' and value in EXCLUDED_EMAILS:
                counters['excluded_service_email'] += 1
                continue
            fact = selected.get((supplier['id'], kind))
            source_ok = bool(fact and fact['status'] == 'success' and fact['observation_company_id'] == supplier['id'])
            if source_ok and not fact['values_is_object']:
                raise ValueError('contact_observation_shape_invalid')
            source_ok = source_ok and contact_value(kind, fact['normalized_value']) == value
            contacts.append({'company_id':supplier['id'],'kind':kind,'value':value,
                             'provenance':{'graph_source':'source_observation' if source_ok else 'project_record_unconfirmed',
                                           'selected_source':fact['source'] if fact else None,
                                           'selected_status':fact['status'] if fact else None,
                                           'observed_at':fact.get('observed_at') if fact else None}})
            provenance[kind + (':source_observation' if source_ok else ':project_record_unconfirmed')] += 1
            if fact:
                provenance[kind + ':selected'] += 1
                provenance[kind + ':legacy'] += fact['source'] == 'legacy'
                provenance[kind + ':wrong_subject'] += fact['subject_key'] != 'company:' + supplier['bin']
                provenance[kind + ':wrong_payload_identifier'] += fact['payload_bin'] != supplier['bin']
    for role in roles:
        if role['company_id'] not in node_set:
            raise ValueError('role_outside_cohort')
        decision = role_decision(role, data['meta']['as_of'])
        counters['roles_' + decision] += 1
        if decision == 'eligible':
            people.append({'company_id': role['company_id'], 'person_id': role['person_id'], 'kind': role['kind']})
    for row in facts + type_rows + data['contract_days']:
        if row['company_id'] not in node_set:
            raise ValueError('evidence_outside_cohort')
    prepared = {'representation': 'normalized_values', 'nodes': sorted(nodes),
                'node_attributes':sorted(node_attributes,key=canonical),
                'contacts': sorted(contacts, key=canonical), 'people': sorted(people, key=canonical)}
    quality = {'company_count': len(nodes), 'subject_types': dict(sorted(subject_types.items())),
               'filled': dict(filled), 'sql_python_actual_differences': dict(sql_differences),
               'contact_provenance': dict(sorted(provenance.items())), 'decisions': dict(sorted(counters.items())),
               'identical_duplicates': {'companies': duplicate_companies, 'roles': duplicate_roles, 'facts': duplicate_facts}}
    return prepared, quality


def bfs_components(nodes, pairs):
    adjacency = {node: set() for node in nodes}
    for a, b in pairs:
        adjacency[a].add(b)
        adjacency[b].add(a)
    visited, result = set(), []
    for node in sorted(nodes):
        if node in visited:
            continue
        pending, group = deque([node]), []
        visited.add(node)
        while pending:
            item = pending.popleft()
            group.append(item)
            for other in sorted(adjacency[item] - visited):
                visited.add(other)
                pending.append(other)
        result.append(sorted(group))
    return sorted(result)


def build_graph(prepared):
    """Use normalized values or opaque tokens verbatim; never normalize tokens."""
    if prepared['representation'] not in {'normalized_values', 'opaque_tokens'}:
        raise ValueError('unknown_prepared_representation')
    nodes = sorted(set(prepared['nodes']))
    node_set = set(nodes)
    incidence = set()
    for row in prepared['contacts']:
        if row['kind'] not in CONTACT_TYPES or not row['value']:
            raise ValueError('invalid_prepared_contact')
        incidence.add((row['company_id'], row['kind'], 'contact:' + row['kind'], row['value']))
    for row in prepared['people']:
        if row['kind'] not in {'director', 'owner'} or not row['person_id']:
            raise ValueError('invalid_prepared_person')
        incidence.add((row['company_id'], row['kind'], 'person', row['person_id']))
    members, kinds = defaultdict(set), defaultdict(set)
    for company, kind, feature_type, value in incidence:
        if company not in node_set:
            raise ValueError('incidence_outside_nodes')
        members[(feature_type, value)].add(company)
        kinds[(feature_type, value, company)].add(kind)
    parent = {n: n for n in nodes}

    def find(node):
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    typed, pair_budget = set(), 0
    for (feature_type, value), owners in sorted(members.items()):
        if feature_type != 'person' and len(owners) > CONFIG['common_contact_limit']:
            continue
        owners = sorted(owners)
        pair_budget += len(owners) * (len(owners) - 1) // 2
        if pair_budget > 1000000:
            raise ValueError('pair_budget_exceeded')
        for company in owners[1:]:
            parent[find(company)] = find(owners[0])
        for a, b in combinations(owners, 2):
            if feature_type != 'person':
                typed.add((a, b, feature_type.split(':')[1]))
            else:
                left, right = kinds[(feature_type, value, a)], kinds[(feature_type, value, b)]
                for kind in left & right:
                    typed.add((a, b, kind))
                if any(x != y for x in left for y in right):
                    typed.add((a, b, 'cross_role'))
    pairs = sorted({(a, b) for a, b, _ in typed})
    grouped = defaultdict(list)
    for node in nodes:
        grouped[find(node)].append(node)
    components = sorted(sorted(g) for g in grouped.values())
    if components != bfs_components(nodes, pairs):
        raise ValueError('component_implementations_disagree')
    if sum(len(g)*(len(g)-1)//2 for g in components) > 1000000:
        raise ValueError('comembership_budget_exceeded')
    co_pairs = sorted(pair for group in components for pair in combinations(group, 2))
    return {'nodes': nodes,
            'incidence': [list(row) + [row[2] != 'person' and len(members[(row[2], row[3])]) > 20]
                          for row in sorted(incidence)],
            'typed_pairs': [list(row) for row in sorted(typed)], 'pairs': [list(row) for row in pairs],
            'components': components, 'co_membership_pairs': [list(row) for row in co_pairs]}


def summary(graph):
    sizes = Counter(len(g) for g in graph['components'])
    isolates = sizes[1]
    n = len(graph['nodes'])
    contact_pairs = defaultdict(set)
    for a, b, kind in graph['typed_pairs']:
        if kind in CONTACT_TYPES:
            contact_pairs[(a, b)].add(kind)
    return {'nodes': n, 'incidence_edges': len(graph['incidence']),
            'incidence_by_type': dict(sorted(Counter(r[1] for r in graph['incidence']).items())),
            'common_contact_incidence': sum(r[4] for r in graph['incidence']),
            'typed_pairs': len(graph['typed_pairs']), 'typed_pairs_by_type': dict(sorted(Counter(r[2] for r in graph['typed_pairs']).items())),
            'distinct_pairs': len(graph['pairs']), 'contact_distinct_pairs': len(contact_pairs),
            'multi_contact_type_pairs': sum(len(kinds)>=2 for kinds in contact_pairs.values()),
            'isolates': isolates, 'components_including_singletons': len(graph['components']),
            'nontrivial_components': sum(count for size,count in sizes.items() if size>1),
            'largest_component': max(sizes,default=0), 'grouped_nodes': n-isolates,
            'grouped_fraction': (n-isolates)/n if n else None,
            'grouped_fraction_undefined_reason': None if n else 'empty_node_set',
            'co_membership_pairs': len(graph['co_membership_pairs']),
            'component_size_distribution': [{'size':size,'count':count} for size,count in sorted(sizes.items())]}
