"""Explicit live export and offline baseline commands; safe diagnostics only."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='command',required=True)
    export=sub.add_parser('export',help='One bounded local read-only extraction; no external sources.')
    export.add_argument('--psql',default=r'C:\Program Files\PostgreSQL\17\bin\psql.exe')
    run=sub.add_parser('run',help='Offline snapshot -> preprocessing -> M0; no database access.')
    run.add_argument('--snapshot',required=True,help='Path relative to research/.')
    compare=sub.add_parser('compare',help='Offline canonical comparison of two completed runs.')
    compare.add_argument('--left',required=True)
    compare.add_argument('--right',required=True)
    args=parser.parse_args()
    if args.command=='export':
        from iz2_research.export import export_snapshot
        result=export_snapshot(args.psql)
    elif args.command=='run':
        from iz2_research.pipeline import run_baseline
        result=run_baseline(args.snapshot)
    else:
        from iz2_research.pipeline import compare_runs
        result=compare_runs(args.left,args.right)
    print(json.dumps(result,ensure_ascii=False))


if __name__=='__main__':
    try:
        main()
    except Exception as error:
        # Never expose values, connection strings, subprocess output or traceback locals.
        print(json.dumps({'status':'failed','error_type':type(error).__name__}))
        raise SystemExit(2)
