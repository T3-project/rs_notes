"""Compare six visible copies of the same 4K image, using fresh databases."""
import os
from pathlib import Path
import sqlite3
import sys

from run import base, emit, encode, fixture, launch, pack, scratch


def compare(old, new, repeats):
    root = Path(os.environ.get('NOTES_DATA', scratch))
    binaries = {'before': old.resolve(strict=True), 'after': new.resolve(strict=True)}
    for label in binaries:
        home = root / label
        home.mkdir(mode=0o700)
        (home / 'run').mkdir(mode=0o700)
        folder = home / '.local/share/Notes'
        folder.mkdir(parents=True)
        path, _ = fixture(folder, '1000')
        with sqlite3.connect(path) as db:
            note = db.execute('SELECT id FROM notes WHERE pinned').fetchone()[0]
            asset = db.execute('SELECT key FROM assets').fetchone()[0]
            image = dict(type='noteImage', attrs=dict(key=asset, width=15, caption=''))
            raw = encode(dict(type='doc', content=[dict(type='paragraph', content=[image]*6)]))
            level, data = pack(raw, False)
            db.execute('UPDATE note_documents SET codec=?,bytes=?,body=? WHERE note=?',
                       (level, len(raw), data, note))
            db.execute('INSERT INTO note_assets VALUES(?,?)', (note, asset))
        db.close()
    for trial in range(repeats):
        for label in (list(binaries) if trial % 2 == 0 else list(reversed(binaries))):
            launch(root / label, 1, label, trial, 1000, binary=binaries[label], probe=base / 'repeated.js')
        emit(size='1000', event='verified', trial=trial)


if __name__ == '__main__':
    compare(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]))
