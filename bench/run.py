"""Run under Xvfb and an isolated dbus-run-session in a new scratch directory."""
from compression import zstd
import hashlib
import sqlite3
import struct
import zlib
import uuid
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


def image(db):
    # One uncompressed 4K PNG. Multiple notes reference the same BLOB.
    def chunk(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    width, height = 3840, 2160
    scanline = b'\x00' + b'\x88' * width
    png = (b'\x89PNG\r\n\x1a\n' +
           chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 0, 0, 0, 0)) +
           chunk(b'IDAT', zlib.compress(scanline * height, level=0)) + chunk(b'IEND', b''))
    key = hashlib.sha256(png).hexdigest() + '.png'
    db.execute('INSERT INTO assets VALUES(?,?,?,?)', (key, width, height, png))
    return key


def pack(raw, archived):
    if len(raw) >= 512:
        level = 6 if archived else 1
        body = zstd.compress(raw, level=level)
        saves_space = len(body) < len(raw) if archived else len(body) * 10 <= len(raw) * 9
        if saves_space:
            return level, body
    return 0, raw


def fixture(config,size):
    n=int(size)
    path=config/'library.sqlite3'
    db=sqlite3.connect(path)
    db.executescript((base.parent/'src-tauri/src/schema.sql').read_text())
    db.execute("INSERT INTO library VALUES(?, 'library')",(str(uuid.uuid4()),))
    db.execute("INSERT INTO preferences VALUES(1, '{}')")
    live=n if n<100000 else 20000
    asset = image(db)
    for i in range(n):
        key=f'00000000-0000-4000-9000-{i:012d}'
        title=f'Note{i:05}'
        text=('đặcbiệt ' if not i else '')+'điện thoại '+str(i)
        text+='a'*((4096 if not i else 256)-len(text.encode()))
        doc=dict(type='doc',content=[dict(type='paragraph',content=[dict(type='text',text=text)])])
        large = i % 250 == 248
        if large:
            line = 'long text ' * 52
            doc['content'].extend(dict(type='paragraph', content=[dict(type='text', text=line)])
                                  for _ in range(128))
            doc['content'].append(dict(type='paragraph', content=[
                dict(type='noteImage', attrs=dict(key=asset, caption='4K', width=100))]))
            text += '\n' + (line + '\n') * 128 + '4K'
        raw=encode(doc)
        level, body = pack(raw, i >= live)
        db.execute("INSERT INTO notes(id,folder,title,folded,preview,created,updated,pinned,archived) VALUES(?,?,?,?,?,?,?,?,?)",
                   (key,'quicknotes',title,title.lower(),text[:160],stamp,stamp,i==0,stamp if i>=live else None))
        db.execute('INSERT INTO note_documents VALUES(?,?,?,?)',(key,level,len(raw),body))
        if large:
            db.execute('INSERT INTO note_assets VALUES(?,?)', (key, asset))
        if i<live:
            db.execute("INSERT INTO note_search(rowid,body) VALUES(?,?)",(i+1,text.lower().replace('đặcbiệt','dacbiet').replace('điện thoại','dien thoai')))
    db.commit()
    db.close()
    emit(size=size,event='fixture',count=n,active=live,bytes=path.stat().st_size)
    return path,live


def process_memory(pid):
    proc = Path('/proc') / str(pid)
    try:
        name = (proc / 'comm').read_text().strip()
        counters = {}
        for line in (proc / 'smaps_rollup').read_text().splitlines():
            key, _, rest = line.partition(':')
            if key in ('Pss', 'Pss_Anon', 'Pss_File', 'Pss_Shmem', 'Private_Dirty', 'Rss'):
                counters[key] = int(rest.split()[0])
        # First field after the parenthesized comm is field 3 (state).
        fields = (proc / 'stat').read_text().rsplit(')', 1)[1].split()
        cpu = (int(fields[11]) + int(fields[12])) * 1000 / os.sysconf('SC_CLK_TCK')
        yield dict(name=name, cpuMs=cpu, **counters)
        children = set()
        for entry in (proc / 'task').glob('*/children'):
            try:
                children.update(entry.read_text().split())
            except FileNotFoundError:
                pass  # Short-lived WebKit worker.
        for child in children:
            yield from process_memory(child)
    except (FileNotFoundError, ProcessLookupError):
        return


def launch(home, cycles, size, trial, n, *, binary=None, probe=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith('XDG_')}
    script = probe or base / ('steady.js' if os.environ.get('STEADY') else 'probe.js')
    backend = os.environ.get('NOTES_BACKEND', 'x11')
    if backend == 'wayland':
        env['WAYLAND_DISPLAY'] = str(Path(os.environ['XDG_RUNTIME_DIR']) / os.environ['WAYLAND_DISPLAY'])
    env.update(HOME=str(home), XDG_RUNTIME_DIR=str(home/'run'), GTK_MODULES=str(scratch/'probe.so'),
               NOTES_PROBE=str(script), NOTES_CYCLES=str(cycles if trial % 2 == 0 else -cycles), GDK_BACKEND=backend)
    start = time.monotonic()
    with subprocess.Popen([str(binary or scratch/'rs_notes')], env=env, stdout=subprocess.PIPE,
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
                event = row['event']
                if event in ('ready', 'idle1', 'idle5', 'idle60', 'typed', 'imageOpen', 'after1', 'after5', 'after60'):
                    items = list(process_memory(proc.pid))
                    total = sum(item['Pss'] for item in items)
                    if not total or not any(p['name'].startswith('WebKitWeb') for p in items):
                        raise RuntimeError('Incomplete process tree')
                    if event == 'ready':
                        row.update(elapsed=elapsed, pssKiB=total)
                    else:
                        row.update(memoryKiB=total, processes=items, cpuMs=sum(p['cpuMs'] for p in items))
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


def run(size, repeats, cycles, binaries=None):
    base_dir = Path(os.environ.get('NOTES_DATA', scratch))
    profiles = []
    for label, binary in (binaries or {'': scratch / 'rs_notes'}).items():
        key = f'{label}-{size}' if label else size
        home = base_dir / ('profile-' + key)
        home.mkdir(mode=0o700)
        (home / 'run').mkdir(mode=0o700)
        config = home / '.local/share/Notes'
        config.mkdir(parents=True)
        path, active = fixture(config, size)
        profiles.append((key, binary, home, path, active))

    for trial in range(-3, repeats):
        # Alternate order so neither build always runs first.
        for key, binary, home, path, active in (profiles if trial % 2 == 0 else reversed(profiles)):
            launch(home, cycles if trial >= 0 else 0, key, trial, active, binary=binary)
            db = sqlite3.connect(path)
            try:
                codec, data = db.execute(
                    'SELECT codec,body FROM note_documents JOIN notes ON id=note WHERE pinned'
                ).fetchone()
                text = json.loads(zstd.decompress(data) if codec else data)['content'][0]['content'][0]['text']
                if text.count('x') != max(0, trial + 1) * cycles:
                    raise RuntimeError(f'Unexpected saved text in {key} trial {trial}')
            finally:
                db.close()
    emit(event='verified', size=size)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pair', type=Path, nargs=2, metavar=('BEFORE', 'AFTER'))
    parser.add_argument('repeats', type=int)
    parser.add_argument('cycles', type=int)
    parser.add_argument('groups', nargs='+')
    args = parser.parse_args()
    builds = None
    if args.pair:
        builds = {key: path.resolve(strict=True) for key, path in zip(('before', 'after'), args.pair)}
        for label, path in builds.items():
            emit(event='build', size=label, sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    for group in args.groups:
        run(group, args.repeats, args.cycles, builds)
