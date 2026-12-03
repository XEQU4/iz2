"""Research-only paths, immutable outputs and reproducibility metadata."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import stat
import subprocess
import sys
import uuid

ROOT = Path(__file__).absolute().parents[2]
PROJECT = ROOT.parent
SCOPE = 'participants_with_at_least_one_saved_supplier_contract'
CONFIG = {'method': 'M0', 'algorithm': 'evidence-graph-4.0', 'adapter_version': 'r1.0',
          'scope': SCOPE, 'frequency_scope': SCOPE, 'outside_paths': False,
          'common_contact_limit': 20, 'include_singletons': True,
          'normalization': 'graph_strip_email_lower_only', 'seed': None,
          'origin': 'saved_project_records_with_mixed_provenance'}


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode('utf-8')).hexdigest()


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def safe_path(relative):
    rel = Path(relative)
    if rel.is_absolute() or '..' in rel.parts or ROOT.resolve() != ROOT:
        raise ValueError('research_path_rejected')
    path = ROOT / rel
    if not path.resolve().is_relative_to(ROOT):
        raise ValueError('research_path_rejected')
    for part in [path, *path.parents]:
        if part == PROJECT:
            break
        if part.exists() or part.is_symlink():
            info = part.lstat()
            if part.is_symlink() or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                raise ValueError('research_reparse_path_rejected')
    return path


def protect(relative):
    path = safe_path(relative)
    area = Path(relative).parts[0]
    if area not in {'artifacts', 'results'}:
        raise ValueError('private_area_required')
    tracked = subprocess.run(['git', 'ls-files', '--', 'research/' + area], cwd=PROJECT,
                             capture_output=True, check=True).stdout
    ignored = subprocess.run(['git', 'check-ignore', '-q', '--', str(path / 'probe.json')],
                             cwd=PROJECT, capture_output=True)
    if tracked.strip() or ignored.returncode != 0:
        raise ValueError('private_area_not_protected')
    return path


def new_folder(area, prefix):
    identity = prefix + '-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
    folder = protect(area + '/' + identity)
    folder.mkdir(parents=True, exist_ok=False)
    return folder


def write_json(path, value):
    safe_path(path.relative_to(ROOT))
    with path.open('x', encoding='utf-8', newline='\n') as stream:
        stream.write(json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False) + '\n')


def read_json(path):
    safe_path(path.relative_to(ROOT))
    return json.loads(path.read_text(encoding='utf-8'))


def provenance():
    names = ['apps/graph/evidence.py', 'apps/owners/querysets.py', 'apps/ingestion/normalizers.py',
             'apps/owners/models.py', 'apps/ingestion/models.py', 'apps/companies/models.py',
             'apps/contracts/models.py', 'AGENTS.md', 'ARTICLE_CONTEXT.md']
    for folder in ('src', 'scripts', 'sql', 'tests', 'schemas', 'configs'):
        names.extend(p.relative_to(PROJECT).as_posix() for p in (ROOT / folder).rglob('*')
                     if p.is_file() and p.suffix in {'.py', '.sql', '.json'})
    names += ['research/requirements.txt', 'research/.gitignore']
    files = {name: sha(PROJECT / name) for name in sorted(set(names))}
    git = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=PROJECT, capture_output=True, check=True).stdout.decode().strip()
    dirty = subprocess.run(['git', 'diff', '--binary', 'HEAD'], cwd=PROJECT, capture_output=True, check=True).stdout
    return {'git_commit': git, 'tracked_diff_sha256': hashlib.sha256(dirty).hexdigest(),
            'file_sha256': files, 'code_fingerprint': digest(files),
            'python': sys.version, 'platform': sys.platform}
