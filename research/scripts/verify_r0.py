"""Check saved aggregate consistency and freeze code hashes without database access."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

from audit_r0 import ROOT, PROJECT, safe_path


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--first', required=True, help='First aggregate path relative to research/.')
    parser.add_argument('--final', required=True, help='Final aggregate path relative to research/.')
    args = parser.parse_args()
    paths = [safe_path(args.first), safe_path(args.final)]
    reports = [json.loads(p.read_text(encoding='utf-8')) for p in paths]
    first, final = [{r['section']: r for r in report['rows']} for report in reports]
    common = sorted(set(first) & set(final) - {'guard'})
    mismatches = [name for name in common if first[name] != final[name]]
    if mismatches:
        raise ValueError('aggregate_comparison_failed')
    checks = {
        'same_existing_sections': True,
        'date_counts_equal_contract_total': sum(r['contracts'] for r in final['contract_dates']['rows']) == final['contracts']['total'],
        'subject_type_counts_equal_catalogue': sum(r['catalogue'] for r in final['subject_types_last_success']['rows']) == final['catalogue']['total'],
        'subject_type_counts_equal_suppliers': sum(r['contract_suppliers'] for r in final['subject_types_last_success']['rows']) == final['contracts']['distinct_suppliers'],
        'typed_pairs_equal_contact_sum': sum(r['eligible_pairs_within_type'] or 0 for r in final['contacts']['rows'] if r['cohort']=='catalogue') == final['contact_pair_overlap']['typed_pairs'],
        'unique_pairs_not_greater_than_typed': final['contact_pair_overlap']['distinct_pairs'] <= final['contact_pair_overlap']['typed_pairs'],
        'selected_totals_equal_filled': all(next(r['total'] for r in final['selected_contacts']['rows'] if r['field']==c['kind']) == c['filled'] for c in final['contacts']['rows'] if c['cohort']=='catalogue'),
        'read_only_at_start_and_end': final['guard']['read_only']=='on' and final['complete']['read_only']=='on',
    }
    if not all(checks.values()):
        raise ValueError('aggregate_invariant_failed')
    source_paths = [
        'AGENTS.md','ARTICLE_CONTEXT.md','docs/ROADMAP.md','docs/ARCHITECTURE.md','docs/FINAL_AUDIT.md',
        'apps/companies/models.py','apps/contracts/models.py','apps/owners/models.py','apps/owners/querysets.py',
        'apps/graph/models.py','apps/graph/evidence.py','apps/graph/services.py','apps/ai/rules.py',
        'apps/ingestion/models.py','apps/ingestion/dto.py','apps/ingestion/normalizers.py',
        'apps/ingestion/observations.py','apps/ingestion/identities.py','apps/ingestion/quality.py',
        'apps/ingestion/services.py','apps/ingestion/crawl.py','apps/ingestion/parsers/contracts.py',
        'apps/ingestion/parsers/companies.py','apps/ingestion/parsers/adata.py','apps/ingestion/parsers/kgd.py',
        'apps/companies/migrations/0006_supplier_is_customer_supplier_is_supplier.py',
        'apps/contracts/migrations/0005_fix_unique_keys.py',
        'apps/ingestion/migrations/0003_legacy_provenance.py','apps/ingestion/migrations/0004_isolate_legacy_people.py',
        'apps/graph/migrations/0005_evidenceedge_graphinputstate_graphsnapshot_and_more.py',
        'scripts/check_local_ai.py','config/settings.py','docker-compose.yml',
        'research/scripts/audit_r0.py','research/scripts/verify_r0.py','research/sql/audit_r0.sql',
        'research/tests/test_audit_safety.py','research/requirements.txt','research/.gitignore',
    ]
    files = {name: sha(PROJECT / name) for name in sorted(source_paths)}
    git_diff = subprocess.run(['git','diff','--binary','HEAD','--','AGENTS.md','ARTICLE_CONTEXT.md'],
                             cwd=PROJECT,capture_output=True,check=True).stdout
    manifest = {'schema_version':'r0-code-manifest-1','git_commit':reports[-1]['git_commit'],
                'preexisting_modified_files':['AGENTS.md','ARTICLE_CONTEXT.md'],
                'context_diff_sha256':hashlib.sha256(git_diff).hexdigest(),
                'file_sha256':files,
                'code_and_context_fingerprint':hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest(),
                'audit_runs':[{'run_id':r['run_id'],'aggregate_sha256':sha(p),'sql_sha256':r['sql_sha256'],
                               'runner_sha256':r['runner_sha256']} for r,p in zip(reports,paths)],
                'common_sections_compared':common,'checks':checks,
                'scope':'R0 aggregate audit; no frozen row dataset or experiment run'}
    output = safe_path('reports/code_manifest.json')
    output.parent.mkdir(parents=True,exist_ok=True)
    with output.open('x',encoding='utf-8') as stream:
        json.dump(manifest,stream,indent=2,ensure_ascii=False)
        stream.write('\n')
    print(json.dumps({'status':'passed','checks':len(checks),'common_sections':len(common),'hashed_files':len(files)}))


if __name__ == '__main__':
    main()
