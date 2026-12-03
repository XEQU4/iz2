"""Build and verify an internal allowlisted package; never copy private datasets."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import uuid
import zipfile
import xml.etree.ElementTree as ET

sys.dont_write_bytecode = True
ROOT = Path(__file__).absolute().parents[1]
sys.path[:0] = [str(ROOT / 'src'), str(ROOT / 'scripts')]
from iz2_research.common import PROJECT, canonical, read_json, safe_path, sha, write_json
from iz2_research.experiments import verify_r1
from iz2_research.final_run import execution_plan
from review_r2 import private_text_match


def build():
    allow_path = safe_path('tools/release_allowlist_r4.json')
    allow = read_json(allow_path)['files']
    if len(allow) != len(set(allow)):
        raise ValueError('duplicate_allowlist_path')
    forbidden = {'artifacts','results','releases','raw','processed','datasets','data','private','secrets',
                 '.venv','.cache','__pycache__','tmp','inputs','canonical','memberships'}
    selected = []
    for name in allow:
        rel = Path(name)
        if set(rel.parts) & forbidden or any(p.startswith('.env') for p in rel.parts):
            raise ValueError('forbidden_package_path')
        path = safe_path(name)
        if not path.is_file() or path.suffix not in {'.py','.json','.md','.csv','.png','.svg','.sql','.txt','.in','.lock'}:
            raise ValueError('unsupported_package_file')
        selected.append((name,path))
    comparison = read_json(safe_path('reports/reproducibility_r4.json'))
    claims = read_json(safe_path('reports/claims_registry_r4.json'))
    if comparison['status'] != 'passed' or claims['status'] != 'passed':
        raise ValueError('passed_R4_required')
    if execution_plan() != read_json(safe_path('reports/execution_manifest_r3.json')):
        raise ValueError('frozen_runner_changed')
    data, _, _ = verify_r1()
    sensitive = set()
    for row in data['companies']:
        sensitive.update(v for k,v in row.items() if k in ('bin','address','phone','email')
                         and isinstance(v,str) and len(v.strip()) >= 8)
    sensitive.update(row['person_iin'] for row in data['roles'] if row['person_iin'] and len(row['person_iin']) >= 8)
    figures = read_json(safe_path('reports/figures_r3/manifest.json'))
    png_hashes = {f['figure'] + '.png':f['files']['png'] for f in figures['figures']}
    text_count = png_count = 0
    for name, path in selected:
        if path.suffix == '.png':
            if path.parent != safe_path('reports/figures_r3') or sha(path) != png_hashes.get(path.name):
                raise ValueError('unreviewed_binary')
            png_count += 1
            continue
        text = path.read_text(encoding='utf-8-sig')
        if path.suffix == '.svg':
            text = ' '.join(ET.fromstring(text).itertext())
        if any(private_text_match(text, value) for value in sensitive):
            raise ValueError('private_value_detected_in_allowlisted_file')
        text_count += 1
    release_root = safe_path('releases')
    tracked = subprocess.run(['git','ls-files','--','research/releases'],cwd=PROJECT,capture_output=True,check=True).stdout
    ignored = subprocess.run(['git','check-ignore','-q','--','research/releases/probe.zip'],cwd=PROJECT,capture_output=True)
    if tracked.strip() or ignored.returncode:
        raise ValueError('release_directory_not_protected')
    identity = 'r4-internal-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
    folder = safe_path('releases/' + identity)
    folder.mkdir(parents=True,exist_ok=False)
    entries = {name:{'sha256':sha(path),'bytes':path.stat().st_size} for name,path in selected}
    manifest = {'version':'r4-internal-1','release_id':identity,'distribution':'internal_only_not_published_or_sent',
                'source_distribution_rights':'unknown','contains_private_snapshot':False,
                'standalone_real_reproduction':False,'standalone_synthetic_CLI_verified':False,
                'required_local_inputs':'existing_IZ2_checkout_frozen_R1_snapshot_same_private_key_R1_reference_run_control_R2_reference',
                'allowlist':'tools/release_allowlist_r4.json','allowlist_sha256':sha(allow_path),
                'builder':'tools/build_release_r4.py','builder_sha256':sha(Path(__file__)),
                'files':entries,'privacy_scan':{'text_files':text_count,'reviewed_png_files':png_count,
                    'known_private_values':len(sensitive),'matches':0,
                    'scope':'source_bins_contacts_person_iins_length_at_least_8_except_digit_substrings_in_decimals',
                    'limitation':'not_anonymity_or_legal_publication_permission'},
                'original_run':comparison['original_run'],'repeat_run':comparison['repeat_run'],
                'canonical_experiment_sha256':comparison['canonical_hashes'][0]}
    write_json(folder / 'MANIFEST.json',manifest)
    notice = ('Внутренний технический пакет IZ2 R4. Не опубликован и не отправлен.\n'
              'Реального snapshot, ключа, maps, memberships и журналов контактов здесь нет.\n'
              'Для полного повторения нужны существующий checkout IZ2, frozen R1 snapshot, прежний приватный ключ, '
              'R1 reference run и control/R2 reference по research/README.md.\n'
              'Пакет сам по себе не воспроизводит реальный эксперимент. Отдельный standalone synthetic CLI не проверен.\n'
              'Права распространения данных неизвестны; проверка известных значений не разрешает публикацию.\n'
              'MANIFEST.json содержит явный состав и SHA-256. Корневые инструкции приложения не включены.\n')
    (folder / 'README_INTERNAL.md').write_text(notice,encoding='utf-8',newline='\n')
    archive = folder / 'iz2-r4-internal.zip'
    with zipfile.ZipFile(archive,'x',compression=zipfile.ZIP_DEFLATED) as z:
        for name,path in selected:
            z.write(path,'research/' + name)
        z.write(folder / 'MANIFEST.json','MANIFEST.json')
        z.write(folder / 'README_INTERNAL.md','README_INTERNAL.md')
    with zipfile.ZipFile(archive) as z:
        expected = {'research/' + name for name in allow} | {'MANIFEST.json','README_INTERNAL.md'}
        if set(z.namelist()) != expected or len(z.namelist()) != len(expected) or z.testzip() is not None:
            raise ValueError('archive_inventory_or_crc_failed')
        for name, item in entries.items():
            if hashlib.sha256(z.read('research/' + name)).hexdigest() != item['sha256']:
                raise ValueError('archive_hash_failed')
        if z.read('MANIFEST.json') != (folder / 'MANIFEST.json').read_bytes():
            raise ValueError('archive_manifest_failed')
        if z.read('README_INTERNAL.md') != (folder / 'README_INTERNAL.md').read_bytes():
            raise ValueError('archive_notice_failed')
    report = {**manifest,'status':'verified','package':archive.relative_to(ROOT).as_posix(),
              'archive_sha256':sha(archive),'archive_bytes':archive.stat().st_size,
              'archive_entries':len(expected),'manifest_sha256':sha(folder / 'MANIFEST.json'),
              'checks':['allowlist_only','ignored_untracked_release','safe_paths_no_reparse','known_value_scan',
                        'reviewed_figures_only','exact_archive_inventory','zip_CRC','all_file_SHA256','frozen_runner_unchanged']}
    write_json(safe_path('reports/release_manifest_r4.json'),report)
    print(canonical({k:report[k] for k in ('status','package','archive_sha256','archive_entries','privacy_scan')}))


if __name__ == '__main__':
    try:
        build()
    except Exception as exc:
        print('Internal package failed: ' + type(exc).__name__,file=sys.stderr)
        sys.exit(1)
