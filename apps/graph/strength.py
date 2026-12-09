"""Strength of the evidence between two companies and across a saved group.

A pure reading of a saved graph payload: GET never recalculates or saves
anything, and a saved graph always reads the same way. The levels describe how
much independent evidence links two companies; none of them establishes
affiliation or a violation.

* strong: the same verified person (current director or confirmed owner with a
  verified identifier), or three different shared contact types;
* medium: two different shared contact types (for example address and phone);
* weak: one shared contact type.

A high-frequency contact (shared by more companies than the evidence index
allows) is reported but never counts towards a level. A group's level is the
weakest link it needs: the strongest level at which all its members are still
connected (the bottleneck of a maximum spanning forest).
"""
from collections import defaultdict
from itertools import combinations

PERSON_TYPES = ('director', 'owner')
CONTACT_TYPES = ('address', 'phone', 'email')
SIGNAL_ORDER = PERSON_TYPES + CONTACT_TYPES
LEVELS = ('strong', 'medium', 'weak')
PAIR_LIMIT = 200
LIMITATION = 'A link is a reason to review, not evidence of affiliation or a violation.'


def pair_level(signals):
    """Level for a set of signal types shared by one pair, or None."""
    contacts = len(set(signals) & set(CONTACT_TYPES))
    if set(signals) & set(PERSON_TYPES) or contacts >= 3:
        return 'strong'
    if contacts == 2:
        return 'medium'
    return 'weak' if contacts == 1 else None


def _company_id(node_id):
    if isinstance(node_id, str) and node_id.startswith('company:'):
        try:
            return int(node_id.split(':', 1)[1])
        except ValueError:
            return None
    return None


def pair_evidence(payload, limit=PAIR_LIMIT):
    """Pairs of companies that share evidence in one saved graph, strongest first."""
    payload = payload if isinstance(payload, dict) else {}
    companies = sorted({pk for pk in (_company_id(node.get('id')) for node in payload.get('nodes', [])
                                      if isinstance(node, dict) and node.get('kind') == 'company') if pk})
    members, excluded = defaultdict(set), set()
    kinds = {}
    for link in payload.get('links', []):
        if not isinstance(link, dict) or link.get('type') not in SIGNAL_ORDER:
            continue
        company = _company_id(link.get('source'))
        target = link.get('target')
        if company is None or not isinstance(target, str):
            continue
        members[target].add(company)
        kinds[target] = link['type']
        if link.get('common_contact'):
            excluded.add(target)
    pairs = defaultdict(lambda: {'signals': set(), 'shared_values': 0, 'excluded_values': 0})
    for target, ids in members.items():
        for a, b in combinations(sorted(ids), 2):
            pair = pairs[(a, b)]
            if target in excluded:
                pair['excluded_values'] += 1
                continue
            pair['signals'].add(kinds[target])
            pair['shared_values'] += 1
    rows = []
    for (a, b), pair in pairs.items():
        level = pair_level(pair['signals'])
        if level is None:
            continue
        rows.append({'company_ids': [a, b], 'strength': level,
                     'signals': [kind for kind in SIGNAL_ORDER if kind in pair['signals']],
                     'signal_count': len(pair['signals']), 'shared_values': pair['shared_values'],
                     'excluded_values': pair['excluded_values']})
    rows.sort(key=lambda row: (LEVELS.index(row['strength']), -row['signal_count'], -row['shared_values'],
                               row['company_ids']))
    counts = {level: sum(1 for row in rows if row['strength'] == level) for level in LEVELS}
    return {'level': group_level(companies, rows), 'counts': counts, 'total_pairs': len(rows),
            'pairs': rows[:limit], 'limitation': LIMITATION}


def group_level(companies, rows):
    """The strongest level at which every company is connected, or None."""
    if len(companies) < 2:
        return None
    parent = {pk: pk for pk in companies}

    def root(pk):
        while parent[pk] != pk:
            parent[pk] = parent[parent[pk]]
            pk = parent[pk]
        return pk

    groups = len(companies)
    for level in LEVELS:
        for row in rows:
            if row['strength'] != level:
                continue
            a, b = row['company_ids']
            if a in parent and b in parent and root(a) != root(b):
                parent[root(b)] = root(a)
                groups -= 1
        if groups == 1:
            return level
    return None
