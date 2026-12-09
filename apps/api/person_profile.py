"""Director profile context: suppliers linked through saved groups and shared customers.

Everything starts from the companies behind this exact saved identity's role
records (a ``PersonIdentity``); people are never joined by name. GET only reads
saved groups and contracts.

* Related suppliers are the other members of active saved groups that contain
  one of these companies, with the strength of their direct evidence to it
  (``apps.graph.strength``) or none when they are linked only through others.
* Shared customers bought from at least two of these companies; each contract
  family is counted once by its current version. A shared customer is ordinary
  procurement, not evidence of a relationship.
"""
from django.db.models import Count, Sum

from apps.companies.models import Supplier
from apps.contracts.models import Contract
from apps.graph.models import RiskCluster
from apps.graph.strength import LEVELS, pair_evidence

RELATED_LIMIT = 24
CUSTOMER_LIMIT = 20


def related_suppliers(company_ids, limit=RELATED_LIMIT):
    own = set(company_ids)
    if not own:
        return [], 0
    found = {}
    rows = (RiskCluster.objects.filter(is_active=True, current_snapshot__isnull=False)
            .values_list('uuid', 'current_snapshot__member_ids', 'current_snapshot__payload'))
    for uuid, members, payload in rows:
        members = {value for value in members or () if isinstance(value, int)}
        if not members & own:
            continue
        payload = payload or {}
        names = {node.get('company_id'): node for node in payload.get('nodes') or ()
                 if isinstance(node, dict) and node.get('kind') == 'company'}
        evidence = pair_evidence(payload, limit=None)
        direct = {}
        for pair in evidence['pairs']:
            a, b = pair['company_ids']
            if (a in own) == (b in own):
                continue
            other, mine = (b, a) if a in own else (a, b)
            best = direct.get(other)
            if best is None or LEVELS.index(pair['strength']) < LEVELS.index(best['strength']):
                direct[other] = {'strength': pair['strength'], 'signals': pair['signals'], 'via_company_id': mine}
        for other in sorted(members - own):
            node = names.get(other, {})
            entry = found.setdefault(other, {'id': other, 'name': node.get('name') or '', 'bin': node.get('bin') or '',
                                             'groups': [], 'strength': None, 'signals': [], 'via_company_id': None})
            entry['groups'].append({'uuid': uuid, 'level': evidence['level']})
            pair = direct.get(other)
            if pair and (entry['strength'] is None
                         or LEVELS.index(pair['strength']) < LEVELS.index(entry['strength'])):
                entry.update(pair)
    ordered = sorted(found.values(), key=lambda row: (
        LEVELS.index(row['strength']) if row['strength'] else len(LEVELS), row['name'], row['id']))
    return ordered[:limit], len(ordered)


def shared_customers(company_ids, limit=CUSTOMER_LIMIT):
    own = sorted(set(company_ids))
    if len(own) < 2:
        return [], 0
    rows = (Contract.objects.current().filter(supplier_id__in=own).exclude(customer=None)
            .values('customer_id').annotate(suppliers=Count('supplier_id', distinct=True), contracts=Count('pk'),
                                           amount=Sum('amount'))
            .filter(suppliers__gte=2).order_by('-suppliers', '-amount', 'customer_id'))
    total = rows.count()
    rows = list(rows[:limit])
    companies = {company.pk: company for company in Supplier.objects.filter(
        pk__in=[row['customer_id'] for row in rows]).only('pk', 'name', 'bin')}
    return [{'id': row['customer_id'], 'name': companies[row['customer_id']].name,
             'bin': companies[row['customer_id']].bin, 'supplier_count': row['suppliers'],
             'contracts': row['contracts'], 'amount': row['amount']}
            for row in rows if row['customer_id'] in companies], total
