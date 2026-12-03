"""Safe independent scenarios; no live database, Django, sources or model calls."""
import copy
from datetime import date
from pathlib import Path
import random
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from iz2_research.baseline import contact_value,preprocess,build_graph,summary,role_decision
from iz2_research.common import safe_path
from iz2_research.privacy import pseudonymize,restore_graph
from production_bridge import projection,production_namespace


def company(n,**values):
    row={'id':str(n),'bin':'fixture-company-'+str(n),'is_supplier':True,'is_customer':False,
         'address':'','phone':'','email':''}
    row.update(values)
    for kind in ('address','phone','email'):
        raw=row[kind]
        row['sql_'+kind]=(raw.strip(' ').lower() if kind=='email' else raw.strip(' ')) if isinstance(raw,str) else None
    return row


def role(company_id,person='person-A',kind='director',**overrides):
    row={'id':str(company_id)+'-'+kind,'company_id':str(company_id),'kind':kind,
         'person_id':person,'representation_id':'representation-'+person,
         'person_representation_id':'representation-'+person,'observation_id':'observation-'+str(company_id),
         'identity_status':'verified','person_verified':True,'person_iin':'fixture-identifier-'+person,
         'source':'fixture','observation_source':'fixture','observation_status':'success',
         'observation_company_id':str(company_id),'values_is_object':True,
         'director_iin':'fixture-identifier-'+person,'director_iin_verified':True,
         'owners_is_list':True,'owners':[{'iin':'fixture-identifier-'+person,'iin_verified':True}],
         'is_current':True,'start_date':None,'end_date':None,'observed_from':None,'observed_until':None,
         'parser_version':'fixture','observed_at':'2026-01-01T00:00:00+00:00'}
    row.update(overrides)
    return row


def dataset(companies=(),roles=(),facts=()):
    return {'meta':{'as_of':'2026-10-19'},'companies':list(companies),'roles':list(roles),
            'contact_facts':list(facts),'type_evidence':[],
            'contract_days':[{'company_id':r['id'],'contract_date':'2026-06-19','count':1} for r in companies]}


class BaselineTests(unittest.TestCase):
    def checked(self,data):
        prepared,quality=preprocess(data)
        graph=build_graph(prepared)
        incidence,components=projection(data)
        self.assertEqual(graph['incidence'],incidence)
        self.assertEqual(graph['components'],components)
        return graph,quality

    def test_empty_graph(self):
        graph,_=self.checked(dataset())
        self.assertEqual(graph['components'],[])
        self.assertIsNone(summary(graph)['grouped_fraction'])

    def test_empty_values_and_isolates(self):
        graph,_=self.checked(dataset([company(1),company(2,phone=' \t\u00a0'),company(3,email=None)]))
        self.assertEqual(len(graph['components']),3)
        self.assertEqual(graph['pairs'],[])

    def test_unicode_strip_and_email_case(self):
        graph,quality=self.checked(dataset([company(1,email='\u2003MiXeD@INVALID\u00a0'),company(2,email='mixed@invalid')]))
        self.assertEqual(graph['typed_pairs'],[['1','2','email']])
        self.assertEqual(quality['sql_python_actual_differences']['email'],1)
        env=production_namespace('2026-10-19')
        for value in ('\tA@INVALID\t','\u0130\u03a3@INVALID','\u00a0X\u00a0'):
            self.assertEqual(contact_value('email',value),env['contact_value']('email',value))

    def test_no_ingestion_phone_normalization(self):
        graph,_=self.checked(dataset([company(1,phone='8 (fixture)'),company(2,phone='7fixture')]))
        self.assertEqual(graph['pairs'],[])

    def test_service_email_exclusions(self):
        graph,_=self.checked(dataset([company(1,email=' INFO@ADATA.KZ '),company(2,email='info@adata.kz')]))
        self.assertEqual(graph['incidence'],[])

    def test_contact_types_do_not_merge(self):
        graph,_=self.checked(dataset([company(1,address='same'),company(2,phone='same')]))
        self.assertEqual(graph['pairs'],[])

    def test_transitive_path(self):
        graph,_=self.checked(dataset([company(1,phone='p'),company(2,phone='p',email='x@invalid'),company(3,email='x@invalid'),company(4)]))
        self.assertEqual(graph['components'],[['1','2','3'],['4']])
        self.assertEqual(len(graph['pairs']),2)
        self.assertEqual(len(graph['co_membership_pairs']),3)

    def test_multiple_contact_types_one_pair(self):
        graph,_=self.checked(dataset([company(1,phone='p',address='a'),company(2,phone='p',address='a')]))
        self.assertEqual(summary(graph)['multi_contact_type_pairs'],1)
        self.assertEqual(len(graph['typed_pairs']),2)
        self.assertEqual(len(graph['pairs']),1)

    def test_threshold_twenty(self):
        graph,_=self.checked(dataset([company(i,phone='mass') for i in range(20)]))
        self.assertEqual(len(graph['pairs']),190)
        self.assertEqual(len(graph['components']),1)

    def test_threshold_twenty_one(self):
        graph,_=self.checked(dataset([company(i,phone='mass') for i in range(21)]))
        self.assertEqual(len(graph['pairs']),0)
        self.assertEqual(len(graph['components']),21)
        self.assertEqual(summary(graph)['common_contact_incidence'],21)

    def test_missingness_threshold_can_add_edges(self):
        rows=[company(i,phone='mass') for i in range(21)]
        before,_=self.checked(dataset(rows))
        rows[-1]=company(20)
        after,_=self.checked(dataset(rows))
        self.assertEqual(len(before['pairs']),0)
        self.assertEqual(len(after['pairs']),190)

    def test_identical_duplicates_and_conflicts(self):
        a=company(1,phone='p')
        prepared,quality=preprocess(dataset([a,copy.deepcopy(a),company(2,phone='p')]))
        self.assertEqual(len(build_graph(prepared)['pairs']),1)
        self.assertEqual(quality['identical_duplicates']['companies'],1)
        with self.assertRaises(ValueError):
            preprocess(dataset([a,company(1,phone='conflict')]))

    def test_duplicate_roles_and_edges(self):
        a=role(1)
        graph,quality=self.checked(dataset([company(1),company(2)],[a,copy.deepcopy(a),role(2),role(1,id='another')]))
        self.assertEqual(len(graph['typed_pairs']),1)
        self.assertEqual(len(graph['incidence']),2)
        self.assertEqual(quality['identical_duplicates']['roles'],1)

    def test_different_people_same_names_do_not_merge(self):
        graph,_=self.checked(dataset([company(1),company(2)],[role(1,'A'),role(2,'B')]))
        self.assertEqual(graph['pairs'],[])

    def test_unverified_and_wrong_bindings(self):
        mutations=[{'identity_status':'unverified'},{'person_verified':False},{'person_iin':''},
                   {'person_representation_id':'foreign'},{'observation_company_id':'foreign'},
                   {'observation_source':'foreign'},{'observation_status':'unavailable'},
                   {'director_iin':'different'},{'director_iin_verified':1},{'director_iin_verified':'true'},
                   {'person_id':None},{'observation_id':None}]
        for mutation in mutations:
            with self.subTest(mutation=list(mutation)):
                graph,_=self.checked(dataset([company(1),company(2)],[role(1),role(2,**mutation)]))
                self.assertEqual(graph['pairs'],[])

    def test_date_boundaries(self):
        for changes,eligible in [({'start_date':'2026-10-19'},True),({'start_date':'2026-10-20'},False),
                                 ({'end_date':'2026-10-19'},False),({'end_date':'2026-10-20'},True),
                                 ({'is_current':False},False),({},True)]:
            with self.subTest(changes=changes):
                graph,_=self.checked(dataset([company(1),company(2)],[role(1),role(2,**changes)]))
                self.assertEqual(bool(graph['pairs']),eligible)

    def test_owner_and_cross_role(self):
        graph,_=self.checked(dataset([company(1),company(2),company(3)],
                                      [role(1,kind='owner'),role(2,kind='owner'),role(3,kind='director')]))
        self.assertEqual(graph['typed_pairs'],[['1','2','owner'],['1','3','cross_role'],['2','3','cross_role']])

    def test_owner_requires_exact_identifier_and_boolean(self):
        for changes in ({'owners_is_list':False},{'values_is_object':False},
                        {'owners':[{'iin':'fixture-identifier-person-A','iin_verified':1}]},
                        {'owners':[{'iin':'different','iin_verified':True}]}):
            graph,_=self.checked(dataset([company(1),company(2)],[role(1,kind='owner'),role(2,kind='owner',**changes)]))
            self.assertEqual(graph['pairs'],[])

    def test_source_provenance_does_not_gate_contact_edges(self):
        fact={'company_id':'1','field':'phone','observation_id':'o','observation_company_id':'foreign',
              'source':'legacy','status':'not_checked','normalized_value':'other','values_is_object':True,
              'subject_key':'wrong','payload_bin':'wrong'}
        graph,quality=self.checked(dataset([company(1,phone='p'),company(2,phone='p')],facts=[fact]))
        self.assertEqual(len(graph['pairs']),1)
        self.assertEqual(quality['contact_provenance']['phone:project_record_unconfirmed'],2)

    def test_row_order_invariance(self):
        data=dataset([company(i,phone=str(i//2)) for i in range(9)],[role(0),role(8)])
        graph,_=self.checked(data)
        shuffled=copy.deepcopy(data)
        random.Random(41).shuffle(shuffled['companies'])
        random.Random(42).shuffle(shuffled['roles'])
        other,_=self.checked(shuffled)
        self.assertEqual(graph,other)

    def test_pseudonyms_preserve_every_graph_layer(self):
        data=dataset([company(1,phone='same',address='same'),company(2,phone='same'),company(3)],
                     [role(2,kind='director'),role(3,kind='owner')])
        prepared,_=preprocess(data)
        transformed,mapping=pseudonymize(prepared,b'fixture-key')
        with patch('iz2_research.baseline.contact_value',side_effect=AssertionError('opaque token normalized')):
            after=build_graph(transformed)
        self.assertEqual(restore_graph(after,mapping),build_graph(prepared))
        self.assertEqual(pseudonymize(prepared,b'fixture-key'),(transformed,mapping))
        self.assertNotEqual(transformed,pseudonymize(prepared,b'other-fixture-key')[0])
        values={r['kind']:r['value'] for r in transformed['contacts'] if r['company_id']==transformed['contacts'][0]['company_id']}
        self.assertEqual(len(set(mapping)),len(mapping))

    def test_path_escape_rejected(self):
        for path in ('../outside','artifacts/../../outside',str(Path.cwd()/'outside')):
            with self.subTest(path=path),self.assertRaises(ValueError):
                safe_path(path)


if __name__=='__main__':
    unittest.main()
