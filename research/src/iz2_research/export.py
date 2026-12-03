"""The only R1 database entry point; fixed local read-only SQL with bounded output."""
import importlib.util
import json
import subprocess

from .common import ROOT, PROJECT, CONFIG, new_folder, protect, safe_path, write_json, provenance, sha
from .snapshot import validate


def export_snapshot(psql):
    # Reuse the inspected R0 literal configuration parser without invoking its main.
    spec=importlib.util.spec_from_file_location('r0_connection',ROOT/'scripts/audit_r0.py')
    helper=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    env=helper.connection_env(helper.read_config(PROJECT/'.env'))
    env['PGAPPNAME']='iz2_research_r1_readonly'
    protect('artifacts/raw')
    source_before=provenance()
    sql=safe_path('sql/export_r1.sql')
    completed=subprocess.run([psql,'-X','-w','-qAt','-v','ON_ERROR_STOP=1','-f','-'],
                             input=sql.read_text(encoding='utf-8'),env=env,capture_output=True,
                             encoding='utf-8',timeout=90)
    if completed.returncode:
        raise ValueError('readonly_export_failed')
    if len(completed.stdout.encode('utf-8'))>32*1024*1024:
        raise ValueError('snapshot_byte_budget_exceeded')
    rows=[json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    if not rows or rows[-1]!={'table':'complete','data':{'read_only':'on'}}:
        raise ValueError('snapshot_incomplete')
    data={row['table']:row['data'] for row in rows[:-1]}
    if len(data)!=len(rows)-1:
        raise ValueError('duplicate_export_table')
    validate(data)
    source_after=provenance()
    if source_before!=source_after:
        raise ValueError('code_changed_during_extraction')
    folder=new_folder('artifacts/raw','r1')
    try:
        for name,value in data.items():
            if name not in {'meta','companies','contact_facts','roles','type_evidence','contract_days','schema','normalization_probes'}:
                raise ValueError('unexpected_export_table')
            write_json(folder/(name+'.json'),value)
        manifest={'schema_version':'r1.0','snapshot_id':folder.name,'status':'complete','config':CONFIG,
                  'distribution_status':'unknown','provenance':source_after,'control':data['meta'],
                  'row_counts':{name:len(value) for name,value in data.items() if isinstance(value,list)},
                  'files':{name+'.json':sha(folder/(name+'.json')) for name in sorted(data)},
                  'sql_sha256':sha(sql),'input_origin':'working_saved_records_not_independent_truth'}
        write_json(folder/'manifest.json',manifest)
    except Exception:
        write_json(folder/'failure.json',{'status':'failed','reason':'snapshot_write_failed'})
        raise
    return {'status':'complete','snapshot':folder.relative_to(ROOT).as_posix(),
            'company_count':data['meta']['company_count'],'contract_count':data['meta']['contract_count'],
            'current_role_count':data['meta']['current_role_count'],'role_is_superuser':data['meta']['role_is_superuser']}
