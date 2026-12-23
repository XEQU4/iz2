"""Blinded human review of local-model wording selections (stdlib only).

    sheet: texts-*.json from `probe_model --set ... --texts ...` -> review.html,
           labels.csv (blank scores) and key.json (candidate -> models)
    score: labels.csv + key.json -> per-model means and counts as JSON

Every input and output must be under artifacts/: texts contain evidence. The
key is written separately so the reviewer can score without seeing which model
produced which candidate. Identical selections for one item become a single
candidate and are scored once. See docs/MODEL_EVALUATION.md for the rubric.
"""
import argparse
import csv
import html
import json
import random
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = (ROOT / 'artifacts').resolve()
SCORES = ('focus', 'checks', 'readability')
COLUMNS = ('item', 'candidate', *SCORES, 'faithfulness_issue', 'overall', 'note')
LABELS = 'ABCDEFGH'


def private(value):
    path = (ROOT / value).resolve()
    if ARTIFACTS not in path.parents:
        raise SystemExit('Inputs and outputs must be under artifacts/.')
    return path


def candidate_key(entry):
    return json.dumps({'paragraphs': entry['paragraphs'], 'checks': entry['checks']}, sort_keys=True)


def build(texts, seed):
    """Per item: shuffled distinct candidates; the key maps labels back to models."""
    sets = {data['set_sha256'] for data in texts}
    if len(sets) != 1:
        raise SystemExit('Texts come from different evaluation sets.')
    models = [data['model'] for data in texts]
    if len(set(models)) != len(models):
        raise SystemExit('Each model may appear once.')
    by_item = defaultdict(dict)
    for data in texts:
        for entry in data['items']:
            by_item[entry['item']][data['model']] = entry
    rng = random.Random(seed)
    items, key = [], {}
    for item in sorted(by_item):
        groups = defaultdict(list)
        entries = by_item[item]
        for model, entry in entries.items():
            groups[candidate_key(entry)].append(model)
        order = list(groups.items())
        rng.shuffle(order)
        candidates = []
        for label, (text_key, owners) in zip(LABELS, order):
            entry = entries[owners[0]]
            candidates.append({'label': label, 'paragraphs': entry['paragraphs'], 'checks': entry['checks']})
            key[f'{item}:{label}'] = sorted(owners)
        missing = sorted(set(models) - set(entries))
        first = next(iter(entries.values()))
        items.append({'item': item, 'findings': first['findings'], 'candidates': candidates,
                      'failed_models': len(missing)})
        for model in missing:
            key.setdefault(f'{item}:failed', []).append(model)
    return items, key, models


def render(items, models):
    def esc(value):
        return html.escape(str(value))
    parts = ['<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Model wording review</title>',
             '<style>body{font:15px/1.5 system-ui,sans-serif;max-width:980px;margin:24px auto;padding:0 16px}'
             'section{border-top:2px solid #333;padding:12px 0}h2{margin:0 0 6px}'
             '.cand{border:1px solid #bbb;border-radius:6px;padding:8px 12px;margin:8px 0}'
             '.muted{color:#666}table{border-collapse:collapse}td{padding:1px 10px 1px 0}</style>',
             f'<h1>Model wording review</h1><p class="muted">{len(items)} items, {len(models)} models, '
             'candidates blinded. Score each candidate in labels.csv using docs/MODEL_EVALUATION.md. '
             'Do not open key.json before scoring.</p>']
    for item in items:
        parts.append(f'<section><h2>Item {item["item"]}</h2><table>')
        for finding in item['findings']:
            parts.append(f'<tr><td class="muted">{esc(finding["id"])}</td><td>{esc(finding["title"])}</td>'
                         f'<td>{esc(finding["points"])} pts</td></tr>')
        parts.append('</table>')
        if len(item['candidates']) == 1 and not item['failed_models']:
            parts.append('<p class="muted">All models chose the same wording: score candidate A once.</p>')
        if item['failed_models']:
            parts.append(f'<p class="muted">{item["failed_models"]} model(s) produced no valid selection.</p>')
        for candidate in item['candidates']:
            parts.append(f'<div class="cand"><strong>Candidate {candidate["label"]}</strong>')
            for paragraph in candidate['paragraphs']:
                parts.append(f'<p>{esc(paragraph["text"])} <span class="muted">[{esc(paragraph["finding_id"])}]'
                             '</span></p>')
            parts.append('<p><em>Checks:</em></p><ul>')
            for check in candidate['checks']:
                parts.append(f'<li>{esc(check["text"])} <span class="muted">[{esc(check["finding_id"])}]</span></li>')
            parts.append('</ul></div>')
        parts.append('</section>')
    return ''.join(parts)


def score(labels, key):
    """Per-model means over scored candidates; a candidate shared by models counts for each."""
    per_model = defaultdict(lambda: defaultdict(list))
    for row in labels:
        owners = key.get(f'{row["item"]}:{row["candidate"]}')
        if owners is None:
            raise SystemExit(f'Unknown candidate {row["item"]}:{row["candidate"]}.')
        values = {}
        for name in (*SCORES, 'overall'):
            raw = (row.get(name) or '').strip()
            if raw == '':
                continue
            value = int(raw)
            if not (1 <= value <= 5 if name == 'overall' else 0 <= value <= 2):
                raise SystemExit(f'{name} out of range in {row["item"]}:{row["candidate"]}.')
            values[name] = value
        issue = (row.get('faithfulness_issue') or '').strip().lower() in ('1', 'yes', 'y', 'true')
        for model in owners:
            for name, value in values.items():
                per_model[model][name].append(value)
            if values:
                per_model[model]['items'].append(int(row['item']))
                per_model[model]['issues'].append(int(issue))
    failed = defaultdict(int)
    for name, owners in key.items():
        if name.endswith(':failed'):
            for model in owners:
                failed[model] += 1
    result = {}
    for model in sorted(set(per_model) | set(failed)):
        data = per_model[model]
        result[model] = {
            'scored_items': len(set(data['items'])),
            'failed_items': failed[model],
            'faithfulness_issues': sum(data['issues']),
            **{name: {'mean': round(statistics.mean(data[name]), 3) if data[name] else None, 'n': len(data[name])}
               for name in (*SCORES, 'overall')},
        }
    return {'models': result, 'limitation': 'Items from one group are not independent; differences are '
                                            'indicative only and need the item counts beside them.'}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest='command', required=True)
    sheet = commands.add_parser('sheet')
    sheet.add_argument('texts', nargs='+')
    sheet.add_argument('--out', required=True, help='New folder under artifacts/.')
    sheet.add_argument('--seed', type=int, default=20261204)
    scoring = commands.add_parser('score')
    scoring.add_argument('labels')
    scoring.add_argument('key')
    args = parser.parse_args(argv)
    if args.command == 'sheet':
        out = private(args.out)
        texts = [json.loads(private(path).read_text(encoding='utf-8')) for path in args.texts]
        items, key, models = build(texts, args.seed)
        out.mkdir(parents=True, exist_ok=False)
        (out / 'review.html').write_text(render(items, models), encoding='utf-8')
        (out / 'key.json').write_text(json.dumps({'models': models, 'seed': args.seed, 'candidates': key},
                                                 indent=1), encoding='utf-8')
        with (out / 'labels.csv').open('w', encoding='utf-8', newline='') as handle:
            writer = csv.writer(handle)
            writer.writerow(COLUMNS)
            for item in items:
                for candidate in item['candidates']:
                    writer.writerow([item['item'], candidate['label'], '', '', '', '', '', ''])
        print(json.dumps({'items': len(items), 'candidates': sum(len(item['candidates']) for item in items),
                          'single_candidate_items': sum(len(item['candidates']) == 1 for item in items)}))
    else:
        with private(args.labels).open(encoding='utf-8', newline='') as handle:
            labels = list(csv.DictReader(handle))
        key = json.loads(private(args.key).read_text(encoding='utf-8'))['candidates']
        print(json.dumps(score(labels, key), indent=2))


if __name__ == '__main__':
    sys.exit(main())
