"""Offline-only R2 interface; never imports the export adapter."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).absolute().parents[1] / 'src'))
from iz2_research.experiments import run_pilot, compare_pilots, verify_r1


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('verify')
    commands.add_parser('pilot')
    compare = commands.add_parser('compare')
    compare.add_argument('left')
    compare.add_argument('right')
    args = parser.parse_args()
    if args.command == 'verify':
        verify_r1()
        result = {'status': 'passed', 'r1_code_snapshot_and_canonical_structure': True}
    elif args.command == 'pilot':
        result = run_pilot()
    else:
        result = compare_pilots(args.left, args.right)
    print(json.dumps(result, ensure_ascii=True, sort_keys=True))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('R2 command failed: ' + type(exc).__name__, file=sys.stderr)
        sys.exit(1)
