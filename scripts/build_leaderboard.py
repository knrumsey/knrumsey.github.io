#!/usr/bin/env python3
"""Build compact, scenario-ranked synthetic benchmark data from duqling CSV results."""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('sim_study_testfuncs.csv')
OUTPUT = Path('data/leaderboard.json')
METRICS = ('CRPS', 'FVU')

scenarios = defaultdict(list)
with SOURCE.open(newline='', encoding='utf-8-sig') as stream:
    for row in csv.DictReader(stream):
        key = (row['id'], int(row['n_train']), float(row['NSR']), row['design_type'], int(row['replication']))
        if row['source'] != 'fun':
            raise ValueError('Only synthetic test-function results are supported')
        scenarios[key].append(row)

summaries = {}
for (function, n, noise, design, replication), rows in scenarios.items():
    methods = [row['method'] for row in rows]
    if len(methods) != len(set(methods)):
        raise ValueError(f'Duplicate method in scenario {function, n, noise, design, replication}')
    ranked = {}
    for metric in METRICS:
        values = [(float(row[metric]), row['method']) for row in rows]
        if not all(math.isfinite(value) for value, _ in values):
            raise ValueError(f'Non-finite {metric} in scenario {function, n, noise, design, replication}')
        values.sort()
        ranks = {}
        i = 0
        while i < len(values):
            j = i + 1
            while j < len(values) and values[j][0] == values[i][0]:
                j += 1
            for _, method in values[i:j]:
                ranks[method] = ((i + 1 + j) / 2, i == 0, i < 10)
            i = j
        ranked[metric] = ranks
    for row in rows:
        key = (function, n, noise, design, int(row['input_dim']), row['method'])
        item = summaries.setdefault(key, {'count': 0, 'rank': [0, 0], 'wins': [0, 0], 'top10': [0, 0], 'failures': 0, 'times': []})
        item['count'] += 1
        for i, metric in enumerate(METRICS):
            rank, win, top10 = ranked[metric][row['method']]
            item['rank'][i] += rank
            item['wins'][i] += int(win)
            item['top10'][i] += int(top10)
        if row['failure_type'] != 'none':
            item['failures'] += 1
        else:
            elapsed = float(row['time'])
            if math.isfinite(elapsed) and elapsed >= 0:
                item['times'].append(round(elapsed, 6))

data = {'version': 2, 'source': SOURCE.name, 'metrics': list(METRICS),
        'fields': ['function', 'n_train', 'nsr', 'design', 'dimension', 'method', 'runs', 'rank_sums', 'wins', 'failures', 'successful_times', 'top10'],
        'rows': [[*key, value['count'], value['rank'], value['wins'], value['failures'], value['times'], value['top10']]
                 for key, value in sorted(summaries.items())]}
OUTPUT.parent.mkdir(exist_ok=True)
OUTPUT.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False) + '\n', encoding='utf-8')
print(f'{len(scenarios)} scenarios, {sum(len(v) for v in scenarios.values())} runs, {len(summaries)} summaries -> {OUTPUT}')
