"""Summarize run.py JSON lines, ignoring warmups and incomplete runs."""
from collections import defaultdict
import json
from math import ceil
from statistics import median
import sys


def summarize(rows):
    samples = defaultdict(list)
    done = {(r['size'], r['trial']) for r in rows if r['event'] == 'done'}
    for row in rows:
        size, trial = row['size'], row.get('trial', -1)
        if trial < 0 or (size, trial) not in done:
            continue
        event = row['event']
        if event == 'search':
            event += '/' + (row['query'] or 'clear')
        if 'elapsed' in row:
            samples[size, event].append(row['elapsed'])
        if 'pssKiB' in row:
            samples[size, 'PSS MiB'].append(row['pssKiB'] / 1024)
        if 'memoryKiB' in row:
            samples[size, event+' PSS MiB'].append(row['memoryKiB']/1024)
        if 'typing' in row:
            samples[size, 'insert'].append(row['typing'])
    for (size, metric), values in samples.items():
        values.sort()
        n = len(values)
        p95 = f'{values[ceil(.95*n)-1]:.1f}' if n >= 20 else '—'
        print(f'| {size} | {metric} | {n} | {values[0]:.1f} | {median(values):.1f} | {p95} | {values[-1]:.1f} |')


if __name__ == '__main__':
    rows = [json.loads(line) for line in sys.stdin if line.startswith('{')]
    if not rows:
        sys.exit('No samples')
    print('| Group | Metric | n | Min | p50 | p95 | Max |')
    print('|---|---|---:|---:|---:|---:|---:|')
    summarize(rows)
    if {r['size'] for r in rows if r['event'] == 'fixture'} != {
            r['size'] for r in rows if r['event'] == 'verified'}:
        sys.exit('Incomplete fixture')
