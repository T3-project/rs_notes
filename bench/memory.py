"""Alternate the same workload between two Notes builds, using disposable fixture data."""
from pathlib import Path
from hashlib import sha256
import json
from math import ceil
import os
from statistics import median
import sys

from run import fixture, launch, scratch, base, emit


def compare(old, new, repeats, seconds):
    if repeats < 1 or seconds not in (5, 60):
        sys.exit('Use a positive number of trials and a delay of 5 or 60 seconds')
    root = Path(os.environ.get('NOTES_DATA', scratch))
    binaries = {'before': old.resolve(strict=True), 'after': new.resolve(strict=True)}
    for label, binary in binaries.items():
        home = root / label
        home.mkdir(mode=0o700)
        (home / 'run').mkdir(mode=0o700)
        folder = home / '.local/share/Notes'
        folder.mkdir(parents=True)
        fixture(folder, '100000')
        emit(event='build', size=label, sha256=sha256(binary.read_bytes()).hexdigest())
    for trial in range(repeats):
        for label in (list(binaries) if trial % 2 == 0 else list(reversed(binaries))):
            launch(root / label, seconds, label, trial, 20000, binary=binaries[label], probe=base / 'memory.js')


def report(stream):
    rows = [json.loads(line) for line in stream if line.startswith('{')]
    done = {(row['size'], row['trial']) for row in rows if row['event'] == 'done'}
    ready = {(row['size'], row['trial']) for row in rows if row['event'] == 'ready'}
    if not ready or ready != done or any(row['event'] == 'error' for row in rows):
        sys.exit('Incomplete trials')
    before = {trial for label, trial in done if label == 'before'}
    after = {trial for label, trial in done if label == 'after'}
    if not before or before != after:
        sys.exit('Unpaired trials')
    for label in ['before', 'after']:
        print(label)
        for event in ['idle1', 'idle5', 'idle60', 'typed', 'imageOpen', 'after1', 'after5', 'after60']:
            values = [row for row in rows if row['size'] == label and row['event'] == event]
            if not values:
                continue
            sizes = [row['memoryKiB'] / 1024 for row in values]
            print(f'{event}: {len(values)} samples, median {median(sizes):.1f} MiB, max {max(sizes):.1f} MiB')
            for name in sorted({p['name'] for row in values for p in row['processes']}):
                keys = ['Pss', 'Pss_Anon', 'Pss_File', 'Pss_Shmem']
                columns = [median(sum(p.get(k, 0) for p in row['processes'] if p['name'] == name)
                                  for row in values) / 1024 for k in keys]
                print('   ', name, *(round(value, 1) for value in columns))
        spans = [('idle1', 'typed'), ('after1', 'after5')]
        long_run = any(row['event'] == 'idle60' and row['size'] == label for row in rows)
        if long_run:
            spans = [('idle1', 'idle60'), ('idle60', 'typed'), ('after1', 'after60')]
        for start, end in spans:
            times = {(r['trial'], r['event']): r['cpuMs'] for r in rows
                     if r['size'] == label and r['event'] in (start, end)}
            cpu = [times[trial, end] - times[trial, start] for name, trial in done if name == label]
            print(start, 'to', end, 'median CPU milliseconds', median(cpu))
        events = ['scroll', 'typing']
        if long_run:
            events.append('longTyping')
        for event in events:
            intervals = sorted(x for r in rows if r['size'] == label and r['event'] == event for x in r['samples'])
            if not intervals:
                sys.exit('Missing frame samples')
            print(event, len(intervals), 'frames, median/p95(ms)',
                  round(median(intervals), 1), round(intervals[ceil(.95*len(intervals))-1], 1),
                  'over 33.4ms', sum(i > 33.4 for i in intervals))


if __name__ == '__main__':
    if sys.argv[1] == 'report':
        report(sys.stdin)
    else:
        compare(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]))
