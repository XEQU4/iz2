"""Snapshot to preprocessing to M0, fully offline; private outputs only."""
from collections import Counter
import csv
import secrets

from .baseline import preprocess,build_graph,summary,contact_value
from .common import ROOT,CONFIG,canonical,digest,new_folder,protect,read_json,safe_path,sha,write_json,provenance
from .privacy import pseudonymize,restore_graph
from .snapshot import load_snapshot


def run_baseline(relative):
    data,source=load_snapshot(relative)
    if read_json(safe_path('configs/m0_r1.json'))!=CONFIG:
        raise ValueError('configuration_disagreement')
    folder=new_folder('results','m0')
    try:
        prepared,quality=preprocess(data)
        raw_graph=build_graph(prepared)
        private=protect('artifacts/private/'+source['snapshot_id'])
        private.mkdir(parents=True,exist_ok=True)
        keyfile=private/'pseudonym_key.json'
        if not keyfile.exists():
            write_json(keyfile,{'key_hex':secrets.token_bytes(32).hex(),'purpose':'typed_hmac_sha256_after_normalization'})
        key=bytes.fromhex(read_json(keyfile)['key_hex'])
        transformed,mapping=pseudonymize(prepared,key)
        graph=build_graph(transformed)
        if restore_graph(graph,mapping)!=raw_graph:
            raise ValueError('pseudonymization_changed_graph')
        write_json(private/(folder.name+'-mapping.json'),mapping)
        measures=summary(graph)
        dates=Counter()
        for row in data['contract_days']:
            dates[row['contract_date']]+=row['count']
        quality['contract_dates']=dict(sorted(dates.items()))
        quality['contract_provenance']={k:sum(row[k] for row in data['contract_days']) for k in ('count','with_legacy','with_registry_success')}
        quality['normalization_probes']=[{'label':r['label'],
            'strip_equal':r['value'].strip()==r['sql_strip'],
            'graph_value_equal':contact_value(r['kind'],r['value'])==(r['sql_lower'] if r['kind']=='email' else r['sql_strip'])}
            for r in data['normalization_probes']]
        canonical_result={'config':{**CONFIG,'as_of':data['meta']['as_of']},'prepared':transformed,
                          'graph':graph,'quality':quality,'summary':measures}
        write_json(folder/'canonical.json',canonical_result)
        write_json(folder/'summary.json',measures)
        write_json(folder/'quality.json',quality)
        tables=folder/'tables'
        tables.mkdir()
        with (tables/'component_sizes.csv').open('x',encoding='utf-8',newline='') as stream:
            writer=csv.DictWriter(stream,fieldnames=['size','count'])
            writer.writeheader()
            writer.writerows(measures['component_size_distribution'])
        with (tables/'structure.csv').open('x',encoding='utf-8',newline='') as stream:
            writer=csv.writer(stream)
            writer.writerow(['metric','value'])
            for name,value in measures.items():
                if not isinstance(value,(dict,list)):
                    writer.writerow([name,'' if value is None else value])
        manifest={'status':'complete','run_id':folder.name,'snapshot_id':source['snapshot_id'],
                  'snapshot_manifest_sha256':sha(safe_path(relative)/'manifest.json'),
                  'pseudonym_key_sha256':sha(keyfile),
                  'config':canonical_result['config'],'provenance':provenance(),
                  'canonical_sha256':digest(canonical_result),
                  'checks':{'bfs_equals_union_find':True,'pseudonymization_graph_equal':True,'singletons_included':True},
                  'files':{p.relative_to(folder).as_posix():sha(p) for p in sorted(folder.rglob('*')) if p.is_file()}}
        write_json(folder/'manifest.json',manifest)
        return {'status':'complete','run':folder.relative_to(ROOT).as_posix(),'summary':measures,'checks':manifest['checks']}
    except Exception:
        write_json(folder/'failure.json',{'status':'failed','reason':'offline_pipeline_failed'})
        raise


def compare_runs(left,right):
    a,b=safe_path(left),safe_path(right)
    if a==b or not all(p.is_relative_to(ROOT/'results') for p in (a,b)):
        raise ValueError('two_distinct_run_directories_required')
    manifests=[read_json(p/'manifest.json') for p in (a,b)]
    for folder,manifest in zip((a,b),manifests):
        if manifest['status']!='complete':
            raise ValueError('run_incomplete')
        for name,expected in manifest['files'].items():
            path=safe_path(folder.relative_to(ROOT)/name)
            if not path.is_relative_to(folder) or sha(path)!=expected:
                raise ValueError('run_hash_mismatch')
    values=[read_json(p/'canonical.json') for p in (a,b)]
    if (manifests[0]['snapshot_manifest_sha256']!=manifests[1]['snapshot_manifest_sha256']
            or manifests[0]['provenance']['code_fingerprint']!=manifests[1]['provenance']['code_fingerprint']
            or canonical(values[0])!=canonical(values[1])):
        raise ValueError('offline_repetition_mismatch')
    folder=new_folder('results','comparison')
    result={'status':'passed','runs':[a.name,b.name],'snapshot_id':manifests[0]['snapshot_id'],
            'canonical_sha256':digest(values[0]),'summary':values[0]['summary'],
            'checks':{'same_input_manifest':True,'same_code':True,'canonical_results_equal':True}}
    write_json(folder/'comparison.json',result)
    return {**result,'output':folder.relative_to(ROOT).as_posix()}
