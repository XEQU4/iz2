"""Immutable-file and extraction-schema failure checks using synthetic records."""
import copy
from pathlib import Path
import sys
import tempfile
import unittest

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from iz2_research.common import safe_path,write_json,read_json
from iz2_research.snapshot import validate,load_snapshot
from test_baseline_r1 import company,role


def valid_snapshot():
    return {'companies':[company(1)],'contact_facts':[],'roles':[role(1)],'type_evidence':[],
            'contract_days':[{'company_id':'1','contract_date':'2026-06-19','count':1,'with_legacy':1,'with_registry_success':0}],
            'meta':{'company_count':1,'current_role_count':1,'contract_count':1,'read_only':'on','default_read_only':'on',
                    'isolation':'repeatable read','local_target':True,'target_matches_config':True}}


class SnapshotTests(unittest.TestCase):
    def test_valid_minimal_schema(self):
        validate(valid_snapshot())

    def test_extra_identifying_fields_rejected(self):
        data=valid_snapshot()
        data['companies'][0]['name']='Fixture name should not be exported'
        with self.assertRaises(ValueError):
            validate(data)

    def test_missing_field_rejected(self):
        data=valid_snapshot()
        del data['roles'][0]['person_iin']
        with self.assertRaises(ValueError):
            validate(data)

    def test_changed_cohort_or_count_rejected(self):
        data=valid_snapshot()
        data['contract_days'][0]['company_id']='outside'
        with self.assertRaises(ValueError):
            validate(data)
        data=valid_snapshot()
        data['meta']['company_count']=2
        with self.assertRaises(ValueError):
            validate(data)

    def test_readwrite_guard_rejected(self):
        data=valid_snapshot()
        data['meta']['read_only']='off'
        with self.assertRaises(ValueError):
            validate(data)

    def test_identifier_number_rejected(self):
        data=valid_snapshot()
        data['companies'][0]['bin']=123
        with self.assertRaises(ValueError):
            validate(data)

    def test_existing_file_not_overwritten(self):
        root=safe_path('tmp/tests')
        root.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as directory:
            path=Path(directory)/'value.json'
            write_json(path,{'frozen':True})
            with self.assertRaises(FileExistsError):
                write_json(path,{'frozen':False})
            self.assertEqual(read_json(path),{'frozen':True})

    def test_nonraw_snapshot_location_rejected(self):
        with self.assertRaises(ValueError):
            load_snapshot('results')


if __name__=='__main__':
    unittest.main()
