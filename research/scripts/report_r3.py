"""Safe tables and figures from saved R3 aggregate tables; no raw data in figures."""
import argparse
import csv
import json
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
RESEARCH = Path(__file__).absolute().parents[1]
sys.path.insert(0, str(RESEARCH / 'src'))
os.environ['MPLCONFIGDIR'] = str(RESEARCH / '.cache' / 'matplotlib-r3')
os.environ['XDG_CACHE_HOME'] = str(RESEARCH / '.cache')
from iz2_research.common import ROOT, canonical, digest, read_json, safe_path, sha, write_json
from iz2_research.experiments import write_csv
from iz2_research.final_run import completed, parent_check
from iz2_research.methods import METHODS


def safe_tables(relative, validation_file):
    parent_check()
    folder = safe_path(relative)
    m = completed(folder)
    validation = read_json(safe_path(validation_file))
    if m['phase'] != 'final' or validation['run'] != relative or validation['status'] != 'passed' or validation['evaluations'] != 3195:
        raise ValueError('validated_final_required')
    outputs = {}
    for source, target in [('aggregate.json', 'reports/final_summary_r3.csv'),
                           ('paired_aggregate.json', 'reports/final_paired_summary_r3.csv')]:
        rows = read_json(folder / source)
        write_csv(safe_path(target), rows)
        # Parse the actual saved CSV and compare every value to the numeric aggregate.
        with safe_path(target).open(encoding='utf-8', newline='') as stream:
            actual = list(csv.DictReader(stream))
        expected = [{k: '' if row.get(k) is None else str(row.get(k)) for k in actual[0]} for row in rows]
        if actual != expected:
            raise ValueError('safe_csv_mismatch')
        outputs[target] = {'sha256': sha(safe_path(target)), 'rows': len(rows), 'source': source}
    result = {'status': 'complete', 'source_run': relative, 'run_id': m['run_id'],
              'dataset': m['config']['snapshot_id'], 'config': m['config'],
              'config_sha256': m['config_sha256'], 'execution_plan': m['execution_plan'],
              'canonical_experiment_sha256': m['canonical_experiment_sha256'],
              'validation': validation, 'tables': outputs, 'distribution': 'sanitized_aggregate_only_no_public_release'}
    write_json(safe_path('reports/tables_manifest_r3.json'), result)
    return {'status': 'complete', 'table_rows': {k: v['rows'] for k, v in outputs.items()}}


def read_table(path):
    with path.open(encoding='utf-8', newline='') as stream:
        rows = list(csv.DictReader(stream))
    for row in rows:
        for k, value in row.items():
            if k in ('level', 'n_runs') or k.endswith(('_mean', '_median', '_q05', '_q95', '_n_defined')):
                row[k] = float(value) if value else None
    return rows


def draw():
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import numpy as np
    matplotlib.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'axes.spines.top': False,
                               'axes.spines.right': False, 'svg.fonttype': 'none', 'svg.hashsalt': 'IZ2-R3-r2.1',
                               'figure.facecolor': 'white', 'savefig.facecolor': 'white'})
    meta = read_json(safe_path('reports/tables_manifest_r3.json'))
    table = safe_path('reports/final_summary_r3.csv')
    if sha(table) != meta['tables']['reports/final_summary_r3.csv']['sha256']:
        raise ValueError('source_table_changed')
    rows = read_table(table)
    out = safe_path('reports/figures_r3')
    out.mkdir(exist_ok=False)
    colors = ['#2463a5', '#cd6d25', '#24866b', '#96529a', '#393c46']
    markers = ['o', 's', '^', 'D', 'x']
    styles = ['-', '--', '-.', ':', '-']
    figures = []
    row_keys = ['origin', 'dataset', 'scenario', 'field', 'level', 'method', 'scope', 'reference']

    def source(name, selected, selection):
        write_csv(out / (name + '.csv'), selected)
        # Plot only the table just saved, not in-memory private records.
        return read_table(out / (name + '.csv')), {'figure': name, 'selection': selection,
               'source_table': 'final_summary_r3.csv', 'source_table_sha256': sha(table),
               'figure_table': name + '.csv', 'figure_table_sha256': sha(out / (name + '.csv')),
               'row_keys': [{k: r[k] for k in row_keys} for r in selected],
               'run_id': meta['run_id'], 'dataset': meta['dataset'], 'config_sha256': meta['config_sha256']}

    def save(fig, info, caption):
        fig.text(.025, .012, caption, fontsize=9, va='bottom')
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()
        outside = []
        for text in fig.findobj(matplotlib.text.Text):
            if text.get_visible() and text.get_text() and text.get_in_layout():
                box = text.get_window_extent(renderer)
                if box.x0 < -2 or box.y0 < -2 or box.x1 > fig.bbox.width + 2 or box.y1 > fig.bbox.height + 2:
                    outside.append(text.get_text())
        info['text_outside_canvas_count'] = len(outside)
        for extension in ('png', 'svg'):
            fig.savefig(out / (info['figure'] + '.' + extension), dpi=160, bbox_inches='tight', pad_inches=.18)
        info['caption'] = caption
        info['files'] = {ext: sha(out / (info['figure'] + '.' + ext)) for ext in ('png', 'svg')}
        figures.append(info)
        plt.close(fig)

    def curves(ax, data, metric, xlabel, ylabel, zero=None):
        groups = {}
        for method in METHODS:
            own = sorted([r for r in data if r['method'] == method], key=lambda r: r['level'])
            if zero is not None:
                own = [next(r for r in zero if r['method'] == method)] + own
            values = tuple((r['level'], r.get(metric + '_mean'), r.get(metric + '_q05'), r.get(metric + '_q95')) for r in own)
            groups.setdefault(values, []).append(method)
        descriptions = []
        for index, (values, methods) in enumerate(groups.items()):
            x = [v[0] for v in values]
            y = [np.nan if v[1] is None else v[1] for v in values]
            lo = [np.nan if v[2] is None else v[2] for v in values]
            hi = [np.nan if v[3] is None else v[3] for v in values]
            color = colors[METHODS.index(methods[0])]
            ax.plot(x, y, color=color, marker=markers[index], linestyle=styles[index], markersize=5,
                    label=' / '.join(methods), linewidth=1.7)
            ax.fill_between(x, lo, hi, color=color, alpha=.10)
            ax.vlines(x, lo, hi, color=color, alpha=.45, linewidth=1)
            if len(methods) > 1:
                descriptions.append(methods)
        ax.set_xlabel(xlabel)
        ax.set_ylabel(ylabel)
        ax.grid(alpha=.2)
        ax.legend(fontsize=8, loc='best')
        return descriptions

    selected = [r for r in rows if r['origin'] == 'real' and r['scenario'] == 'original'
                and r['scope'] == 'all' and r['reference'] == 'original_M0']
    data, info = source('A_original', selected, 'real / original / all / original_M0')
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.9))
    for ax, metric, title in zip(axes, ['grouped_nodes', 'distinct_pairs'], ['Сгруппированные участники', 'Различные прямые пары']):
        values = [next(r[metric + '_mean'] for r in data if r['method'] == m) for m in METHODS]
        bars = ax.bar(METHODS, values, color=colors)
        ax.bar_label(bars, fmt='%.0f', padding=3)
        ax.set_title(title)
        ax.set_ylabel('Число участников' if metric == 'grouped_nodes' else 'Число пар')
        ax.tick_params(axis='x', rotation=18)
        ax.set_ylim(0, max(values) * 1.2)
    fig.suptitle('A. Исходная структура пяти методов')
    fig.subplots_adjust(bottom=.24, top=.82, wspace=.25)
    save(fig, info, 'Реальный snapshot R1; N=400; исходный вход, n=1. Структура, а не оценка истинности.\nM2: 2 сгруппированных участника и 1 персональная пара; контактная ветвь пуста.')

    for scope, suffix in [('all', ''), ('fixed_S', '_S')]:
        selected = [r for r in rows if r['origin'] == 'real' and r['scenario'] in ('original', 'missing')
                    and r['scope'] == scope and r['reference'] == 'own_original_method']
        data, info = source('B_missing' + suffix, selected, 'real / original+missing / ' + scope + ' / own_original_method')
        zero = [r for r in data if r['scenario'] == 'original']
        fig, axes = plt.subplots(2, 3, figsize=(15, 9))
        overlaps = {}
        for column, (field, title) in enumerate([('address', 'Адрес'), ('phone', 'Телефон'), ('email', 'Email')]):
            panel = [r for r in data if r['field'] == field]
            for row, metric, label in [(0, 'co_membership_jaccard', 'Jaccard совместного членства'),
                                       (1, 'grouped_nodes', 'Сгруппированные участники')]:
                overlaps[field + '/' + metric] = curves(axes[row, column], panel, metric, 'Запрошенная доля пропусков', label, zero)
                axes[row, column].set_title(title)
                axes[row, column].set_xticks([0, .05, .1, .2, .3, .4], ['0%', '5%', '10%', '20%', '30%', '40%'])
                if row == 0:
                    axes[row, column].set_ylim(-.02, 1.05)
        info['coincident_method_curves'] = overlaps
        scope_label = 'N=400' if scope == 'all' else 'фиксированный S=33; ограничено готовое полное разбиение'
        fig.suptitle('B. Пропуски: устойчивость рядом со структурой — ' + scope_label)
        fig.subplots_adjust(bottom=.16, top=.91, hspace=.34, wspace=.25)
        save(fig, info, 'Реальный snapshot R1; эталон own_original_method; 0%: n=1, остальные уровни: n=30.\nЛиния — среднее, полоса/отрезки — q05–q95 вмешательств, не национальный доверительный интервал.\nСовпадающие кривые имеют объединённую подпись; все пять методов учтены. Null не заменяется нулём.')

    selected = [r for r in rows if r['origin'] == 'real' and r['scenario'] == 'service'
                and r['scope'] == 'all' and r['reference'] == 'own_original_method']
    data, info = source('C_service', selected, 'real / service / all / own_original_method')
    fig, axes = plt.subplots(2, 2, figsize=(13, 9))
    overlaps = {}
    for ax, metric, title in zip(axes.flat,
        ['direct_added', 'direct_lost', 'co_membership_added', 'co_membership_lost'],
        ['Добавленные прямые пары', 'Потерянные прямые пары', 'Добавленное совместное членство', 'Потерянное совместное членство']):
        overlaps[metric] = curves(ax, data, metric, 'k — участников с новым email', 'Число пар')
        ax.axvspan(20, 21, color='#c74440', alpha=.08)
        ax.axvline(20, color='#c74440', linestyle=':', alpha=.6)
        ax.axvline(21, color='#c74440', linestyle=':', alpha=.6)
        ax.set_xticks([2, 5, 10, 20, 21])
        ax.set_title(title)
    info['coincident_method_curves'] = overlaps
    fig.suptitle('C. Общий служебный email: добавления, потери и порог 20/21')
    fig.subplots_adjust(bottom=.15, top=.9, hspace=.35, wspace=.26)
    save(fig, info, 'Реальный snapshot R1; N=400; own_original_method; n=30 на k. Среднее и описательные q05–q95.\nПри k=21 новый контакт исключён, но потери от перезаписи прежнего поля могут сохраниться.\nОбъединённая подпись означает совпадение всей кривой и квантилей методов; это искусственное email-вмешательство.')

    selected = [r for r in rows if r['origin'] == 'real' and r['scenario'] == 'bridge'
                and r['scope'] == 'all' and r['reference'] == 'own_original_method']
    data, info = source('D_bridge', selected, 'real / bridge / all / own_original_method')
    fig, axes = plt.subplots(1, 2, figsize=(12, 5.5))
    for ax, metric, title in zip(axes, ['direct_added', 'co_membership_added'],
                                ['Добавленные прямые пары', 'Добавленные пары совместного членства']):
        own = [next(r for r in data if r['method'] == m) for m in METHODS]
        y = [r[metric + '_mean'] for r in own]
        bars = ax.bar(METHODS, y, color=colors)
        ax.bar_label(bars, fmt='%.2f', padding=5)
        ax.vlines(range(5), [r[metric + '_q05'] for r in own], [r[metric + '_q95'] for r in own], color='#111111', lw=1.5)
        ax.set_title(title)
        ax.set_ylabel('Число пар')
        ax.tick_params(axis='x', rotation=18)
        ax.set_ylim(0, max(r[metric + '_q95'] for r in own) * 1.25 + .1)
    fig.suptitle('D. Email-перемычка между двумя исходными компонентами M0')
    fig.subplots_adjust(bottom=.25, top=.82, wspace=.25)
    save(fig, info, 'Реальный snapshot R1; N=400; own_original_method; n=30. Столбцы — среднее, отрезки — q05–q95.\nДве компоненты выбираются по исходному M0 одинаково для всех методов. Квантили описывают вмешательства.')

    selected = [r for r in rows if r['origin'] == 'synthetic' and r['scope'] == 'all' and r['reference'] == 'original_M0']
    data, info = source('E_synthetic', selected, 'synthetic / all scenarios / all / original_M0; truth target=partition')
    names = ['true_one_type', 'true_two_types', 'intermediary_one_type', 'intermediary_two_types', 'weak_bridge', 'service20', 'service21', 'service21_missing1']
    labels = ['Истинная группа: один тип', 'Истинная группа: два типа', 'Посредник: один тип', 'Посредник: два типа',
              'Слабая перемычка', 'Служебный контакт: 20', 'Служебный контакт: 21', 'Пропуск: переход 21→20']
    cells = []
    for name in names:
        cells.append(['%d / %d / %d' % tuple(next(r for r in data if r['dataset'] == name and r['method'] == m)['truth_' + k + '_mean']
                                             for k in ('tp', 'fp', 'fn')) for m in METHODS])
    fig, ax = plt.subplots(figsize=(14, 6.5))
    ax.axis('off')
    table_artist = ax.table(cellText=[[label] + row for label, row in zip(labels, cells)],
                            colLabels=['Сценарий'] + list(METHODS), cellLoc='center',
                            colWidths=[.30, .14, .14, .14, .14, .14], bbox=[0, .05, 1, .85])
    table_artist.auto_set_font_size(False)
    table_artist.set_fontsize(10)
    for (r, c), cell in table_artist.get_celld().items():
        cell.set_edgecolor('#d2d7dc')
        if r == 0:
            cell.set_facecolor('#e7edf3')
            cell.set_text_props(weight='bold')
        elif r % 2 == 0:
            cell.set_facecolor('#f5f7f9')
    fig.suptitle('E. Синтетические демонстрации: TP / FP / FN совместного членства')
    fig.subplots_adjust(bottom=.18, top=.91)
    save(fig, info, 'Каждый сценарий: n=1; истина — заранее заданное разбиение, не прямые отношения. Все пять методов.\nСценарии уже видны в пилоте: это демонстрации, не отложенная валидация и не общий рейтинг методов.')
    write_json(out / 'manifest.json', {'status': 'generated', 'source_run': meta['source_run'],
               'config_sha256': meta['config_sha256'], 'plot_environment': read_json(safe_path('configs/plot_environment_r3.json')),
               'figures': figures, 'visual_review': 'pending_manual_inspection'})
    return {'status': 'generated', 'figures': len(figures), 'formats': ['png', 'svg'],
            'directory': 'reports/figures_r3', 'text_outside_canvas': {r['figure']: r['text_outside_canvas_count'] for r in figures}}


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='command', required=True)
    t = sub.add_parser('tables')
    t.add_argument('run')
    t.add_argument('validation')
    sub.add_parser('figures')
    args = p.parse_args()
    print(json.dumps(safe_tables(args.run, args.validation) if args.command == 'tables' else draw(), ensure_ascii=True))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('R3 reporting failed: ' + type(exc).__name__, file=sys.stderr)
        sys.exit(1)
