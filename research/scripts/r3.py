"""Explicit R3 CLI; R2 pilot and frozen definitions remain unchanged."""
import argparse
import json
from pathlib import Path
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'src'))
from iz2_research.final_run import execution_plan, run, validate
from iz2_research.common import safe_path, write_json


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='command', required=True)
    sub.add_parser('plan')
    sub.add_parser('control')
    final = sub.add_parser('final')
    final.add_argument('--control', required=True)
    check = sub.add_parser('validate')
    check.add_argument('run')
    args = p.parse_args()
    if args.command == 'plan':
        value = execution_plan()
        write_json(safe_path('reports/execution_manifest_r3.json'), value)
        result = {'status': 'saved', 'file': 'reports/execution_manifest_r3.json',
                  'parent_freeze_unchanged': True, 'code_fingerprint': value['provenance']['code_fingerprint']}
    elif args.command == 'control':
        result = run('control')
    elif args.command == 'final':
        result = run('final', args.control)
    else:
        result = validate(args.run)
    print(json.dumps(result, ensure_ascii=True, sort_keys=True))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('R3 command failed: ' + type(exc).__name__, file=sys.stderr)
        sys.exit(1)
