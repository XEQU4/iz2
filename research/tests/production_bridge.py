"""Execute unchanged selected production AST bodies on in-memory safe fixtures only.

No application import or Django initialization. URL rendering and clock are stubs;
identity predicates, normalization, indexing and components are actual source AST.
"""
import ast
from collections import defaultdict
from datetime import date,datetime,timezone
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace as NS
from urllib.parse import urlsplit

PROJECT=Path(__file__).resolve().parents[2]


def production_namespace(as_of):
    env={'defaultdict':defaultdict,'hashlib':hashlib,'json':json,'urlsplit':urlsplit,
         'reverse':lambda *args,**kwargs:'/synthetic/',
         'timezone':NS(localdate=lambda:date.fromisoformat(as_of))}
    selections=[('apps/owners/querysets.py',{'is_confirmed_role'}),
                ('apps/graph/evidence.py',{'ALGORITHM_VERSION','COMMON_CONTACT_LIMIT','CONTACT_TYPES','EXCLUDED_EMAILS',
                 'digest','contact_value','applicable','confirmed_owner','source_reference','semantic_edge','EvidenceIndex'})]
    for relative,names in selections:
        path=PROJECT/relative
        tree=ast.parse(path.read_text(encoding='utf-8'))
        picked=[]
        found=set()
        for node in tree.body:
            node_names={node.name} if isinstance(node,(ast.FunctionDef,ast.ClassDef)) else (
                {t.id for t in node.targets if isinstance(t,ast.Name)} if isinstance(node,ast.Assign) else set())
            if node_names & names:
                picked.append(node)
                found.update(node_names & names)
        if found!=names:
            raise ValueError('production_ast_shape_changed')
        exec(compile(ast.Module(body=picked,type_ignores=[]),str(path),'exec'),env)
    return env


def manager(rows):
    return NS(all=lambda:list(rows))


def projection(data):
    env=production_namespace(data['meta']['as_of'])
    suppliers=[]
    for row in data['companies']:
        role_lists={'director':[],'owner':[]}
        for r in data['roles']:
            if r['company_id']!=row['id']:
                continue
            normalized={'director_iin':r['director_iin'],'director_iin_verified':r['director_iin_verified']}
            if r['owners_is_list']:
                normalized['owners']=r['owners']
            if not r['values_is_object']:
                normalized=[]
            person=NS(pk=r['person_id'],full_name='Same Fixture Name',is_verified=r['person_verified'],iin=r['person_iin'],
                      director_id=r['person_representation_id'] if r['kind']=='director' else None,
                      owner_id=r['person_representation_id'] if r['kind']=='owner' else None)
            observation=NS(pk=r['observation_id'],supplier_id=r['observation_company_id'],status=r['observation_status'],
                           source=r['observation_source'],normalized_values=normalized,source_url='',
                           observed_at=datetime(2026,1,1,tzinfo=timezone.utc))
            role=NS(is_current=r['is_current'],start_date=date.fromisoformat(r['start_date']) if r['start_date'] else None,
                    end_date=date.fromisoformat(r['end_date']) if r['end_date'] else None,identity_status=r['identity_status'],
                    person_identity_id=r['person_id'],source_observation_id=r['observation_id'],
                    person_identity=person,source_observation=observation,supplier_id=r['company_id'],source=r['source'],
                    director_id=r['representation_id'],owner_id=r['representation_id'])
            role_lists[r['kind']].append(role)
        facts=[]
        for f in data['contact_facts']:
            if f['company_id']==row['id']:
                facts.append(NS(field=f['field'],observation=NS(pk=f['observation_id'],supplier_id=f['observation_company_id'],
                    status=f['status'],source=f['source'],normalized_values={f['field']:f['normalized_value']},
                    source_url='',observed_at=datetime(2026,1,1,tzinfo=timezone.utc))))
        suppliers.append(NS(pk=row['id'],name='Fixture Supplier',bin=row['bin'],address=row['address'],phone=row['phone'],email=row['email'],
                            selected_facts=manager(facts),directorships=manager(role_lists['director']),ownerships=manager(role_lists['owner'])))
    index=env['EvidenceIndex'](suppliers,date.fromisoformat(data['meta']['as_of']))
    incidence=[]
    for edge in index.edges.values():
        node=index.nodes[edge['target']]
        if node['kind']=='person':
            feature,value='person',edge['target'][7:]
        else:
            feature,value='contact:'+node['contact_type'],node['name']
        incidence.append([edge['company_id'],edge['type'],feature,value,edge['common_contact']])
    components=[sorted(s.pk for s in group) for group in index.components()]
    included={n for group in components for n in group}
    components.extend([s.pk] for s in suppliers if s.pk not in included)
    return sorted(incidence),sorted(components)
