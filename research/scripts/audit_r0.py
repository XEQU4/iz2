"""Bounded local PostgreSQL aggregates via psql; no Django or third-party imports."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import uuid

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT.parent
KEYS = {'PGDATABASE': 'DB_NAME', 'PGUSER': 'DB_USER', 'PGPASSWORD': 'DB_PASSWORD',
        'PGHOST': 'DB_HOST', 'PGPORT': 'DB_PORT'}


def safe_path(relative):
    path = ROOT / relative
    if not path.resolve().is_relative_to(ROOT) or any(p.is_symlink() for p in [path, *path.parents] if p != ROOT.parent):
        raise ValueError('output_path_outside_research')
    return path


def read_config(path):
    """Accept only simple literal dotenv values; never execute or interpolate them."""
    values = {}
    allowed = set(KEYS) | set(KEYS.values())
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        match = re.match(r'^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$', line)
        if not match or match[1] not in allowed:
            continue
        key, value = match.groups()
        if key in values:
            raise ValueError('duplicate_database_setting')
        if value.startswith(('"', "'")):
            quote = value[0]
            end = value.find(quote, 1)
            if end < 0 or (value[end + 1:].strip() and not value[end + 1:].lstrip().startswith('#')):
                raise ValueError('unsupported_database_setting')
            value = value[1:end]
        else:
            value = re.split(r'\s+#', value, maxsplit=1)[0].strip()
        if any(c in value for c in ('$', '`', '\\', '\n', '\r', '\0')):
            raise ValueError('unsupported_database_setting')
        values[key] = value
    return values


def connection_env(values):
    # Match settings.py precedence: environment overrides dotenv; PG names override DB names.
    merged = {**values, **{k: v for k, v in os.environ.items() if k in set(KEYS) | set(KEYS.values())}}
    config = {pg: merged.get(pg, merged.get(db, '5432' if pg == 'PGPORT' else '')) for pg, db in KEYS.items()}
    if config['PGHOST'] not in {'localhost', '127.0.0.1', '::1'}:
        raise ValueError('local_database_target_required')
    if not all(config.values()) or not config['PGPORT'].isdigit() or not 1 <= int(config['PGPORT']) <= 65535:
        raise ValueError('database_configuration_incomplete')
    if any(c in config['PGDATABASE'] for c in ('=', ':', '/', '\\')):
        raise ValueError('literal_database_name_required')
    env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
    env.update(config)
    env.update(PGCONNECT_TIMEOUT='5', PGAPPNAME='iz2_research_r0_readonly', PGCLIENTENCODING='UTF8',
               PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000 '
                         '-c lock_timeout=2000 -c idle_in_transaction_session_timeout=30000 '
                         '-c search_path=pg_catalog,public', PSQL_HISTORY=os.devnull)
    return env


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--psql', default=r'C:\Program Files\PostgreSQL\17\bin\psql.exe')
    parser.add_argument('--check-config', action='store_true', help='Validate local configuration without connecting.')
    args = parser.parse_args()
    env = connection_env(read_config(PROJECT / '.env'))
    if args.check_config:
        print(json.dumps({'configuration': 'valid', 'target': 'local', 'connection_attempted': False}))
        return 0
    sql_path = safe_path('sql/audit_r0.sql')
    sql = sql_path.read_text(encoding='utf-8')
    run_id = 'r0-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
    folder = safe_path('artifacts/audits/' + run_id)
    # Check ignore protection, including already tracked private paths, before any output.
    tracked = subprocess.run(['git', 'ls-files', '--', 'research/artifacts'], cwd=PROJECT,
                             capture_output=True, text=True, check=True)
    ignored = subprocess.run(['git', 'check-ignore', '-q', '--', str(folder / 'aggregate.json')],
                             cwd=PROJECT, capture_output=True)
    if tracked.stdout.strip() or ignored.returncode != 0:
        raise ValueError('private_output_not_protected')
    result = subprocess.run([args.psql, '-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
                            input=sql, env=env, capture_output=True, encoding='utf-8', timeout=90)
    if result.returncode != 0:
        # Raw libpq/SQL errors can contain connection details or source values.
        print(json.dumps({'status': 'blocked', 'reason': 'psql_failed', 'exit_code': result.returncode}))
        return 2
    rows = [json.loads(line) for line in result.stdout.splitlines() if line.strip()]
    if not rows or rows[0].get('section') != 'guard' or rows[-1].get('section') != 'complete':
        raise ValueError('incomplete_audit')
    git_head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=PROJECT, capture_output=True,
                              text=True, check=True).stdout.strip()
    folder.mkdir(parents=True, exist_ok=False)
    report = {'schema_version': 'r0-audit-1', 'run_id': run_id, 'status': 'executed',
              'git_commit': git_head, 'python': sys.version.split()[0],
              'sql_sha256': hashlib.sha256(sql_path.read_bytes()).hexdigest(),
              'runner_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              'rows': rows}
    with (folder / 'aggregate.json').open('x', encoding='utf-8') as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    print(json.dumps({'status': 'executed', 'run_id': run_id, 'sections': len(rows),
                      'output': (folder / 'aggregate.json').relative_to(ROOT).as_posix()}))
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        # Fail closed without serializing exceptions or secrets.
        print(json.dumps({'status': 'blocked', 'reason': type(error).__name__}))
        raise SystemExit(2)
