"""Exercise Linux native printing on a Release binary. Run in an empty scratch directory."""
from pathlib import Path
from subprocess import check_output, run
from zipfile import ZipFile
import json
import os
import re
import shlex
import sqlite3
import sys
import uuid

from run import image, pack, encode, stamp

base = Path(__file__).resolve().parent


def fixture(home):
    data = home / '.local/share/Notes'
    data.mkdir(parents=True)
    db = sqlite3.connect(data / 'library.sqlite3')
    db.executescript((base.parent / 'src-tauri/src/schema.sql').read_text())
    db.execute("INSERT INTO library VALUES(?, 'library')", (str(uuid.uuid4()),))
    db.execute("INSERT INTO preferences VALUES(1, '{}')")
    key = image(db)
    ids = [str(uuid.uuid4()), str(uuid.uuid4())]

    def node(kind, *children, **kwargs):
        return dict(type=kind, content=list(children), **kwargs)

    def text(value, *marks):
        return dict(type='text', text=value, marks=list(marks))

    def para(value):
        return node('paragraph', text(value))

    rows = [node('tableRow', node('tableCell', para(str(j))), node('tableCell', para('Dòng %03d' % j)))
            for j in range(96)]
    boxes = [dict(id=str(i), kind='Rectangle', x=24, y=y, w=260, h=64, angle=0, line=2,
                  opacity=1, color='#55458c', fill='#f1eefe', dash='solid', label=label)
             for i, (y, label) in enumerate([(20, 'Điểm đầu'), (540, 'Điểm cuối')])]
    first = [
        node('heading', text('Tiếng Việt có dấu'), attrs={'level': 2}),
        node('paragraph', text('Tài liệu ', dict(type='bold'), dict(type='highlight', attrs={'color': 2})),
             text('Website ', dict(type='link', attrs={'href': 'https://example.org/'})),
             dict(type='noteLink', attrs={'id': ids[1], 'label': 'đến trang sau'})),
        node('taskList', node('taskItem', para('Hoàn tất'), attrs={'checked': True})),
        node('paragraph', dict(type='fileLink', attrs={'id': '', 'label': 'Tài liệu.pdf'})),
        node('paragraph', text('Công thức '), dict(type='mathInline', attrs={'latex': r'x^2 + y^2'})),
        dict(type='mathBlock', attrs={'latex': r'\frac{12345}{6789}'}),
        dict(type='diagram', attrs={'scene': {'version': 1, 'items': boxes}}),
        node('table', node('tableRow', node('tableHeader', para('Mục')),
                           node('tableHeader', para('Diễn giải'))), *rows),
        node('codeBlock', text('longCode_' * 85)),
        node('paragraph', dict(type='noteImage', attrs={'key': key, 'width': 90, 'caption': 'Ảnh nguyên bản'})),
        para('Kết thúc phần một')]
    for i, note in enumerate(ids):
        title = ['Bài kiểm tra', 'Trang cuối'][i]
        db.execute('INSERT INTO notes(id,folder,title,folded,preview,created,updated,pinned) '
                   "VALUES(?,'quicknotes',?,?, '',?,?,?)", (note, title, title, stamp, stamp, not i))
        raw = encode(node('doc', *(first if not i else [para('Nội dung cuối')])))
        level, data = pack(raw, False)
        db.execute('INSERT INTO note_documents VALUES(?,?,?,?)', (note, level, len(raw), data))
    db.execute('INSERT INTO note_assets VALUES(?,?)', (ids[0], key))
    db.commit()
    db.close()


def verify(path, merged=False):
    info = check_output(['pdfinfo', path]).decode()
    text = check_output(['pdftotext', '-layout', path, '-']).decode()
    pages = int(re.search(r'Pages:\s+(\d+)', info)[1])
    print(path.name, pages, 'pages', flush=True)
    assert all(p.strip() for p in text.split('\x0c')[:pages])
    if 'Trang cuối' in path.name:
        assert pages == 1 and 'Nội dung cuối' in text
        return
    assert all(text.count('Dòng %03d' % i) == 1 for i in range(96))
    assert text.count('Diễn giải') > 1
    for label in ['Tiếng Việt có dấu', 'Hoàn tất', 'longCode_', 'Ảnh nguyên bản', 'Kết thúc phần một']:
        assert label in text, label
    assert '12345' in text and '6789' in text and r'\frac' not in text
    for label in ['Tài liệu.pdf', 'Điểm đầu', 'Điểm cuối']:
        assert label in text, label
    assert 'example.org' in check_output(['pdfinfo', '-url', path]).decode()
    if merged:
        assert b'/Dest' in path.read_bytes()
        assert 'Trang cuối' in text.split('\x0c')[pages-1]


def main(binary):
    root = Path.cwd()
    if any(root.iterdir()):
        sys.exit('Use a new empty scratch directory')
    module = root / 'dialog.so'
    flags = shlex.split(check_output(['pkg-config', '--cflags', '--libs', 'webkit2gtk-4.1']).decode())
    run(['gcc', '-DNOTES_TEST_PRINT', '-fPIC', '-shared', base / 'probe.c', '-o', module, *flags], check=True)
    for mode, name in enumerate(['letter', 'merged', 'separate', 'light', 'auto'], 1):
        home = root / name
        home.mkdir(mode=0o700)
        fixture(home)
        env = {k: v for k, v in os.environ.items() if not k.startswith(('XDG_', 'DBUS_'))}
        env.update(HOME=str(home), XDG_RUNTIME_DIR=str(home), TMPDIR=str(home),
                   GDK_BACKEND='x11', LANG='C.UTF-8', LC_ALL='C.UTF-8')
        with (home / 'app.log').open('w') as log:
            output = check_output(['xvfb-run', '-a', 'dbus-run-session', '--', 'env',
                                   'GTK_MODULES=' + str(module), 'NOTES_PROBE=' + str(base / 'print.js'),
                                   'NOTES_CYCLES=' + str(mode), binary],
                                  cwd=home, env=env, stderr=log, timeout=50)
        events = [json.loads(line[6:]) for line in output.splitlines() if line.startswith(b'BENCH ')]
        assert events and events[-1]['event'] == 'done', events
        print(name, flush=True)
        if mode == 3:
            with ZipFile(home / 'printed.zip') as archive:
                assert archive.testzip() is None
                assert sorted(archive.namelist()) == ['Bài kiểm tra.pdf', 'Trang cuối.pdf']
                for filename in archive.namelist():
                    path = home / filename
                    path.write_bytes(archive.read(filename))
                    verify(path)
        else:
            verify(home / 'printed.pdf', merged=mode == 2)


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve(strict=True))
