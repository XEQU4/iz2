"""Build the versioned KATO name directory used to place companies by region and city.

Usage:
    uv run --frozen python scripts/build_kato_directory.py <KATO.xlsx> <YYYY-MM-DD> <source URL>

The input is the classifier of administrative-territorial objects published by
the Bureau of National Statistics (stat.gov.kz). Only the 9-digit code and the
Russian name are kept; the output goes to apps/companies/data/kato.json with the
source URL, publication date and the SHA-256 of the input file.
Standard library only: the workbook is read as XML.
"""
import hashlib
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
OUTPUT = pathlib.Path(__file__).resolve().parents[1] / 'apps' / 'companies' / 'data' / 'kato.json'


def sheet_rows(path):
    with zipfile.ZipFile(path) as book:
        shared = [''.join(node.text or '' for node in item.iter(NS + 't'))
                  for item in ET.fromstring(book.read('xl/sharedStrings.xml')).findall(NS + 'si')]
        sheet = ET.fromstring(book.read('xl/worksheets/sheet1.xml'))
    for row in sheet.iter(NS + 'row'):
        cells = {}
        for cell in row.findall(NS + 'c'):
            column = re.match(r'[A-Z]+', cell.get('r')).group(0)
            value = cell.find(NS + 'v')
            if cell.get('t') == 's' and value is not None:
                cells[column] = shared[int(value.text)]
            elif cell.get('t') == 'inlineStr':
                cells[column] = ''.join(node.text or '' for node in cell.iter(NS + 't'))
            elif value is not None:
                cells[column] = value.text
        yield cells


def main(argv):
    if len(argv) != 4 or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', argv[2]) or not argv[3].startswith('https://'):
        raise SystemExit(__doc__)
    path = pathlib.Path(argv[1])
    rows = sheet_rows(path)
    header = next(rows)
    columns = {name: column for column, name in header.items()}
    if not {'te', 'rus_name'} <= set(columns):
        raise SystemExit('unexpected KATO header')
    names = {}
    for row in rows:
        code, name = (row.get(columns['te']) or '').strip(), re.sub(r'\s+', ' ', row.get(columns['rus_name']) or '').strip()
        if not re.fullmatch(r'[0-9]{9}', code) or not name:
            raise SystemExit('invalid KATO row')
        if names.setdefault(code, name) != name:
            raise SystemExit('duplicate KATO code')
    document = {'source_url': argv[3], 'published': argv[2],
                'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'count': len(names),
                'names': dict(sorted(names.items()))}
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, indent=0, sort_keys=False) + '\n', encoding='utf-8')
    print(f'{len(names)} codes -> {OUTPUT}')


if __name__ == '__main__':
    main(sys.argv)
