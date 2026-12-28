"""Run under Xvfb and an isolated dbus-run-session in a new scratch directory."""
import hashlib
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import sys
import time

base = Path(__file__).resolve().parent
scratch = Path.cwd()
stamp = '2026-01-01T00:00:00.000Z'


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()


def emit(**data):
    print(encode(data).decode(), flush=True)


def fixture(root, size):
    n = {'heavy': 1000, 'rich': 100}.get(size) or int(size)
    notes, docs = [], []
    (root / '.rs_notes').mkdir(parents=True)
    (root / 'Notes').mkdir()
    for i in range(n):
        title = f'Note{i:05}'
        path = f'Notes/{title}.md'
        text = ('đặcbiệt ' if not i else '') + 'điện thoại ' + str(i)
        length = 4096 if not i else (27000 if size == 'heavy' else 256)
        text += 'a' * (length - len(text.encode()))
        blocks = [dict(type='paragraph', content=[dict(type='text', text=text)])]
        md = text + '\n'
        if size == 'rich':
            for _ in range(20):
                cell = dict(type='tableCell', content=[dict(type='paragraph', content=[dict(type='text', text='cell')])])
                blocks.extend([dict(type='taskList', content=[dict(type='taskItem', attrs=dict(checked=False),
                    content=[dict(type='paragraph', content=[dict(type='text', text='task')])])]),
                    dict(type='table', content=[dict(type='tableRow', content=[cell, cell])])])
                md += '\n- [ ] task\n\n| cell | cell |\n| --- | --- |\n'
        (root / path).write_bytes(md.encode())
        notes.append(dict(id=title, folderId='f', title=title, content=dict(type='doc', content=blocks),
                          plainText=text + ('\ntask\ncell\tcell' * 20 if size == 'rich' else ''),
                          createdAt=stamp, updatedAt=stamp, pinned=i == 0, deletedAt=None))
        docs.append(dict(id=title, path=path, markdown=md, external=False))
    workspace = dict(version=1, folders=[dict(id='f', name='Notes')], notes=notes)
    raw = encode(dict(workspace=workspace, documents=docs))
    assert len(encode(workspace)) <= 64 * 1024**2
    emit(size=size, event='fixture', count=n, snapshot=len(encode(workspace)), index=len(raw),
         sha256=hashlib.sha256(raw).hexdigest())
    return raw, n


def pss(pid):
    proc = Path('/proc') / str(pid)
    try:
        total = sum(int(line.split()[1]) for line in (proc/'smaps_rollup').read_text().splitlines()
                    if line.startswith('Pss:'))
        children = set(c for f in (proc/'task').glob('*/children') for c in f.read_text().split())
        return total + sum(pss(c) for c in children)
    except (OSError, ProcessLookupError):
        return 0


def launch(home, cycles, size, trial, n):
    env = {k: v for k, v in os.environ.items() if not k.startswith('XDG_')}
    env.update(HOME=str(home), XDG_RUNTIME_DIR=str(home/'run'), GTK_MODULES=str(scratch/'probe.so'),
               NOTES_PROBE=str(base/('steady.js' if os.environ.get('STEADY') else 'probe.js')), NOTES_CYCLES=str(cycles if trial % 2 == 0 else -cycles), GDK_BACKEND='x11')
    start = time.monotonic()
    with subprocess.Popen([str(scratch/'rs_notes')], env=env, stdout=subprocess.PIPE,
                          start_new_session=True, bufsize=0) as proc:
        try:
            while select.select([proc.stdout], [], [], 90)[0]:
                line = proc.stdout.readline()
                elapsed = (time.monotonic() - start)*1000
                if not line:
                    raise RuntimeError('app exited')
                if not line.startswith(b'BENCH '):
                    continue
                row = json.loads(line[6:])
                if row['event'] == 'ready':
                    row.update(elapsed=elapsed, pssKiB=pss(proc.pid))
                if row['event'] in ('idle5', 'idle60'):
                    row.update(memoryKiB=pss(proc.pid))
                emit(size=size, trial=trial, **row)
                if row['event'] == 'error':
                    raise RuntimeError(row)
                if row['event'] == 'search':
                    expected = {'dacbiet': 1, 'missingxyz': 0}.get(row['query'], n)
                    if row['count'] != expected:
                        raise RuntimeError(row)
                if row['event'] == 'done':
                    return
            raise TimeoutError(size)
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGTERM)
                proc.wait(timeout=10)


def run(size, repeats, cycles):
    if size not in ('rich', 'heavy') and not (size.isdecimal() and 0 < int(size) <= 20000):
        raise ValueError(size)
    home = Path(os.environ.get('NOTES_DATA', scratch)) / ('profile-' + size)
    home.mkdir(mode=0o700)
    (home/'run').mkdir(mode=0o700)
    config = home/'.local/share/dev.moc.notes'
    config.mkdir(parents=True)
    root = home/'vault'
    raw, n = fixture(root, size)
    (config/'vault.json').write_bytes(encode(dict(root=str(root), migrate=False)))
    index = root/'.rs_notes/workspace.json'
    first = root/'Notes/Note00000.md'
    original = first.read_bytes()
    for trial in range(-3, repeats):
        index.write_bytes(raw)
        first.write_bytes(original)
        edits = cycles if trial >= 0 else 0
        launch(home, edits, size, trial, n)
        if not edits:
            assert index.read_bytes() == raw
        else:
            changed = json.loads(index.read_bytes())
            note = changed['workspace']['notes'][0]
            assert note['id'] == 'Note00000'
            assert note['plainText'].count('x') == edits
            assert first.read_bytes().count(b'x') == edits
    emit(event='verified', size=size)


if __name__ == '__main__':
    for group in sys.argv[3:]:
        run(group, int(sys.argv[1]), int(sys.argv[2]))
