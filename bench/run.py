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
                if row['event'] in ('idle1','idle5', 'idle60'):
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


def run(size,repeats,cycles):
    home=Path(os.environ.get('NOTES_DATA',scratch))/('profile-'+size)
    home.mkdir(mode=0o700)
    (home/'run').mkdir(mode=0o700)
    config=home/'.local/share/Notes'
    config.mkdir(parents=True)
    path,n=fixture(config,size)
    for trial in range(-3,repeats):
        launch(home,cycles if trial>=0 else 0,size,trial,n)
        db=sqlite3.connect(path)
        codec,data=db.execute('SELECT codec,body FROM note_documents JOIN notes ON id=note WHERE pinned').fetchone()
        assert json.loads(zstd.decompress(data) if codec else data)['content'][0]['content'][0]['text'].count('x')==max(0,trial+1)*cycles
        db.close()
    emit(event='verified',size=size)


if __name__ == '__main__':
    for group in sys.argv[3:]:
        run(group, int(sys.argv[1]), int(sys.argv[2]))
