"""Validated immutable snapshot loading. No database or application imports."""
from .common import ROOT, read_json, safe_path, sha

DATA_TABLES = ('companies','contact_facts','roles','type_evidence','contract_days')


def validate(data):
    schema = read_json(safe_path('schemas/snapshot_r1.json'))
    for table in DATA_TABLES:
        if not isinstance(data[table],list):
            raise ValueError('snapshot_table_shape_invalid')
        for row in data[table]:
            if not isinstance(row,dict) or set(row) != set(schema['tables'][table]):
                raise ValueError('snapshot_columns_invalid')
    ids = [r['id'] for r in data['companies']]
    if any(not isinstance(i,str) or not i for i in ids) or len(ids)!=len(set(ids)):
        raise ValueError('snapshot_company_ids_invalid')
    if len(ids)!=data['meta']['company_count'] or len(data['roles'])!=data['meta']['current_role_count']:
        raise ValueError('snapshot_control_counts_invalid')
    if sum(r['count'] for r in data['contract_days'])!=data['meta']['contract_count']:
        raise ValueError('snapshot_contract_count_invalid')
    if set(ids)!={r['company_id'] for r in data['contract_days']}:
        raise ValueError('snapshot_cohort_mismatch')
    if any(not isinstance(r['bin'],str) for r in data['companies']):
        raise ValueError('snapshot_identifier_type_invalid')
    for row in data['roles']:
        if row['person_iin'] is not None and not isinstance(row['person_iin'],str):
            raise ValueError('snapshot_person_identifier_type_invalid')
        if any(not isinstance(item,dict) or set(item)!={'iin','iin_verified'} for item in row['owners']):
            raise ValueError('snapshot_owner_projection_invalid')
    meta=data['meta']
    if not (meta['read_only']=='on' and meta['default_read_only']=='on' and meta['isolation']=='repeatable read'
            and meta['local_target'] is True and meta['target_matches_config'] is True):
        raise ValueError('snapshot_readonly_guard_invalid')


def load_snapshot(relative):
    folder = safe_path(relative)
    if not folder.is_relative_to(ROOT/'artifacts/raw'):
        raise ValueError('raw_snapshot_path_required')
    manifest = read_json(folder/'manifest.json')
    if manifest['status']!='complete' or manifest['schema_version']!='r1.0':
        raise ValueError('snapshot_not_complete')
    expected = set(DATA_TABLES)|{'meta','schema','normalization_probes'}
    if set(manifest['files'])!={name+'.json' for name in expected}:
        raise ValueError('snapshot_manifest_files_invalid')
    for name, expected_hash in manifest['files'].items():
        if sha(folder/name)!=expected_hash:
            raise ValueError('snapshot_hash_mismatch')
    data={name:read_json(folder/(name+'.json')) for name in expected}
    validate(data)
    return data,manifest
