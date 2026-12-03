"""Inspect private pilot outputs, publish only aggregate tables, and verify frozen hashes."""
import argparse
import csv
import json
import re
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'src'))
from iz2_research.common import ROOT, PROJECT, digest, read_json, safe_path, sha, write_json, provenance
from iz2_research.experiments import aggregate, aggregate_differences, paired_differences, verify_r1, write_csv


def private_text_match(text, value):
    """Do not mistake a digit substring inside a computed decimal for a source identifier."""
    for match in re.finditer(re.escape(value), text):
        if value.isascii() and value.isdigit():
            left, right = match.start(), match.end()
            while left and text[left - 1] in '0123456789.+-eE':
                left -= 1
            while right < len(text) and text[right] in '0123456789.+-eE':
                right += 1
            token = text[left:right]
            if token != value and '.' in token and re.fullmatch(r'[+-]?\d+\.\d+(?:[eE][+-]?\d+)?', token):
                continue
        return True
    return False


def checked_result(relative):
    folder = safe_path(relative)
    if not folder.is_relative_to(ROOT / 'results'):
        raise ValueError('result_folder_required')
    m = read_json(folder / 'manifest.json')
    if m['status'] != 'complete' or m['phase'] != 'pilot_R2' or (folder / 'failure.json').exists():
        raise ValueError('incomplete_pilot')
    for name, expected in m['files'].items():
        if sha(safe_path(folder.relative_to(ROOT) / name)) != expected:
            raise ValueError('pilot_file_hash_mismatch')
    r = read_json(folder / 'canonical.json')
    if digest(r) != m['canonical_sha256'] or aggregate(r['records']) != r['aggregate']:
        raise ValueError('pilot_aggregate_mismatch')
    pairs = paired_differences(r['records'])
    if pairs != r['paired_differences'] or aggregate_differences(r['records'], pairs) != r['paired_aggregate']:
        raise ValueError('paired_aggregate_mismatch')
    return folder, m, r


def scan_public():
    data, _, _ = verify_r1()
    sensitive = set()
    for row in data['companies']:
        sensitive.update(v for k, v in row.items() if k in ('bin', 'address', 'phone', 'email') and isinstance(v, str) and len(v.strip()) >= 8)
    sensitive.update(row['person_iin'] for row in data['roles'] if row['person_iin'] and len(row['person_iin']) >= 8)
    paths = []
    for directory in ('src', 'scripts', 'tests', 'schemas', 'configs', 'reports'):
        paths.extend(p for p in (ROOT / directory).rglob('*') if p.is_file() and p.suffix in ('.py', '.sql', '.json', '.md', '.csv'))
    paths.append(ROOT / 'README.md')
    hits = []
    for path in paths:
        text = path.read_text(encoding='utf-8-sig')
        if any(private_text_match(text, v) for v in sensitive):
            hits.append(path.relative_to(ROOT).as_posix())
    if hits:
        # No raw values are printed, even on failure.
        raise ValueError('private_value_detected_in_shareable_file')
    return {'files_scanned': len(paths), 'sensitive_values_checked': len(sensitive), 'matches': 0,
            'scope': 'source_bin_contacts_person_iin_length_at_least_8_excluding_digit_substrings_in_decimals',
            'limit': 'not_an_anonymity_or_distribution_rights_certificate'}


def publish(left, right):
    a, ma, ra = checked_result(left)
    b, mb, rb = checked_result(right)
    if a == b or ra != rb or ma['provenance'] != mb['provenance']:
        raise ValueError('repeat_required')
    if ma['provenance'] != provenance():
        raise ValueError('pilot_code_not_current')
    for name, key in [('pilot_summary_r2.csv', 'aggregate'), ('pilot_paired_summary_r2.csv', 'paired_aggregate')]:
        path = safe_path('reports/' + name)
        if not path.exists():
            write_csv(path, ra[key])
        else:
            check_public_table(path, ra[key])
    final = read_json(safe_path('configs/final_r3.json'))
    freeze = {'status': 'technically_frozen_R3_not_executed', 'literature_alignment': 'pending',
              'version': 'r2.1', 'snapshot_id': final['snapshot_id'],
              'snapshot_manifest_sha256': ma['snapshot_manifest_sha256'],
              'pilot_runs': [a.name, b.name], 'canonical_pilot_sha256': ma['canonical_sha256'],
              'provenance': provenance(), 'config': final,
              'final_config_sha256': sha(safe_path('configs/final_r3.json')),
              'synthetic_spec_sha256': sha(safe_path('configs/synthetic_r2.json')),
              'files': {p: sha(safe_path(p)) for p in ('configs/pilot_r2.json', 'configs/final_r3.json',
                        'configs/synthetic_r2.json', 'reports/synthetic_spec_r2.md', 'reports/experiment_protocol.md',
                        'reports/experiment_design.md')},
              'checks': ma['checks'], 'distribution': 'no_data_release_authorized'}
    write_json(safe_path('reports/protocol_freeze_r2_v2.json'), freeze)
    return {'status': 'saved', 'aggregate_rows': len(ra['aggregate']), 'paired_aggregate_rows': len(ra['paired_aggregate']),
            'freeze': 'reports/protocol_freeze_r2_v2.json'}


def check_public_table(path, rows):
    with path.open(encoding='utf-8', newline='') as stream:
        actual = list(csv.DictReader(stream))
    expected = [{k: '' if v is None else str(v) for k, v in row.items()} for row in rows]
    fields = set().union(*(row.keys() for row in expected))
    if not actual or actual != [{k: row.get(k, '') for k in actual[0]} for row in expected] or set(actual[0]) != fields:
        raise ValueError('published_table_differs')


def verify_freeze():
    f = read_json(safe_path('reports/protocol_freeze_r2_v2.json'))
    if f['provenance'] != provenance():
        raise ValueError('frozen_code_changed')
    for name, expected in f['files'].items():
        if sha(safe_path(name)) != expected:
            raise ValueError('frozen_protocol_changed')
    verify_r1()
    runs = [checked_result('results/' + name) for name in f['pilot_runs']]
    if runs[0][2] != runs[1][2]:
        raise ValueError('frozen_repeat_changed')
    for filename, key in [('pilot_summary_r2.csv', 'aggregate'), ('pilot_paired_summary_r2.csv', 'paired_aggregate')]:
        check_public_table(safe_path('reports/' + filename), runs[0][2][key])
    return {'status': 'passed', 'freeze_hashes_equal': True, 'repeat_equal': True,
            'public_tables_equal_private_aggregates': True, 'privacy_scan': scan_public()}


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='command', required=True)
    pub = sub.add_parser('publish-safe')
    pub.add_argument('left')
    pub.add_argument('right')
    sub.add_parser('verify-freeze')
    sub.add_parser('scan')
    args = p.parse_args()
    if args.command == 'publish-safe':
        result = publish(args.left, args.right)
    elif args.command == 'verify-freeze':
        result = verify_freeze()
    else:
        result = scan_public()
    print(json.dumps(result, ensure_ascii=True, sort_keys=True))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('R2 review failed: ' + type(exc).__name__, file=sys.stderr)
        sys.exit(1)
