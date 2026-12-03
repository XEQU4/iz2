"""Cell interventions on copies; no source writes, no edge deletion shortcuts."""
from copy import deepcopy
from decimal import Decimal, ROUND_FLOOR
import random
from collections import defaultdict
from itertools import combinations

from .baseline import CONTACT_TYPES, EXCLUDED_EMAILS, contact_value, preprocess
from .common import canonical, digest


def eligible(value, field):
    value = contact_value(field, value)
    return bool(value) and not (field == 'email' and value in EXCLUDED_EMAILS)


def derived_seed(namespace, dataset, mechanism, field, repetition):
    return int(digest([namespace, dataset, mechanism, field, repetition]), 16)


def permutation(values, seed):
    values = sorted(values)
    random.Random(seed).shuffle(values)
    return values


def input_hash(data):
    # Canonical table ordering; includes unchanged source evidence.
    return digest({k: sorted(v, key=canonical) if isinstance(v, list) else v for k, v in data.items()})


def change_cells(data, field, chosen, replacement, metadata):
    if field not in CONTACT_TYPES or len(chosen) != len(set(chosen)):
        raise ValueError('intervention_selection_invalid')
    out = deepcopy(data)
    rows = {r['id']: r for r in out['companies']}
    if not set(chosen) <= rows.keys():
        raise ValueError('intervention_selection_outside_nodes')
    facts = {(r['company_id'], r['field']): r for r in data['contact_facts']}
    changes = []
    for node in sorted(chosen):
        old = rows[node][field]
        new = contact_value(field, replacement)
        changed = contact_value(field, old) != new
        changes.append({'company_id': node, 'field': field, 'old_raw': old, 'new_normalized': new,
                        'changed': changed, 'was_missing': not bool(contact_value(field, old)),
                        'original_fact': deepcopy(facts.get((node, field))),
                        'intervention_origin': 'research_synthetic_intervention'})
        rows[node][field] = replacement
    def equalities(companies):
        groups = defaultdict(list)
        for row in companies:
            if eligible(row[field], field):
                groups[contact_value(field, row[field])].append(row['id'])
        return {pair for members in groups.values() for pair in combinations(sorted(members), 2)}
    before, after = equalities(data['companies']), equalities(out['companies'])
    return out, {**metadata, 'field': field, 'selected_count': len(chosen),
                 'changed_cells': sum(r['changed'] for r in changes),
                 'changed_companies': sum(r['changed'] for r in changes),
                 'original_missing_selected': sum(r['was_missing'] for r in changes),
                 'no_ops': sum(not r['changed'] for r in changes), 'repeated_selections': 0,
                 'contact_equalities_added_before_frequency_gate': len(after - before),
                 'contact_equalities_lost_before_frequency_gate': len(before - after),
                 'changes': changes}


def missing(data, field, rate, seed):
    if field not in CONTACT_TYPES or not Decimal('0') <= Decimal(str(rate)) <= Decimal('1'):
        raise ValueError('missing_rate_or_field_invalid')
    pool = [r['id'] for r in data['companies'] if eligible(r[field], field)]
    n = int((Decimal(str(rate)) * len(pool)).to_integral_value(rounding=ROUND_FLOOR))
    chosen = permutation(pool, seed)[:n]
    return change_cells(data, field, chosen, '', {'mechanism': 'missing', 'seed': str(seed),
                       'requested_rate': rate, 'requested_count': n, 'eligible_cells': len(pool),
                       'realised_rate': n / len(pool) if pool else None,
                       'realised_rate_undefined_reason': None if pool else 'empty_eligible_cells',
                       'initial_missing_cells': sum(not contact_value(field, r[field]) for r in data['companies'])})


def service(data, k, seed, components=None):
    field = 'email'
    pool = sorted(r['id'] for r in data['companies'])
    if components is None:
        if not 2 <= k <= len(pool):
            raise ValueError('service_count_invalid')
        chosen = permutation(pool, seed)[:k]
        mechanism = 'service'
    else:
        groups = sorted(sorted(g) for g in components if len(g) > 1)
        if len(groups) < 2 or k != 2:
            raise ValueError('bridge_pool_invalid')
        rng = random.Random(seed)
        selected = rng.sample(groups, 2)
        chosen = [rng.choice(g) for g in selected]
        mechanism = 'bridge'
    existing = {contact_value(field, r[field]) for r in data['companies']}
    counter = 0
    while True:
        value = 'research-' + digest([seed, mechanism, counter]) + '@example.invalid'
        if value not in existing and eligible(value, field):
            break
        counter += 1
    return change_cells(data, field, chosen, value,
                        {'mechanism': mechanism, 'seed': str(seed), 'requested_count': k,
                         'requested_rate': k / len(pool), 'eligible_cells': len(pool),
                         'realised_rate': k / len(pool), 'realised_rate_undefined_reason': None,
                         'initial_missing_cells': sum(not contact_value(field, r[field]) for r in data['companies']),
                         'selection': 'two_original_M0_nontrivial_components' if components else 'all_nodes',
                         'collision_retries': counter})


def prepare_intervened(data, journal):
    prepared, _ = preprocess(data)
    changes = {(r['company_id'], r['field']) for r in journal.get('changes', []) if r['changed']}
    for contact in prepared['contacts']:
        if (contact['company_id'], contact['kind']) in changes:
            contact['provenance'] = {'graph_source': 'research_synthetic_intervention',
                                     'selected_source': None, 'selected_status': None, 'observed_at': None}
    return prepared
