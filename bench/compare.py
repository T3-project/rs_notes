"""Compare logical SQLite data, independently of row layout and FTS pages."""
from hashlib import sha256
from pathlib import Path
import sqlite3
import sys


def snapshot(path):
    result = {}
    con = sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True)
    try:
        con.execute('PRAGMA trusted_schema=OFF')
        con.execute('BEGIN')
        if con.execute('PRAGMA integrity_check(1)').fetchone()[0] != 'ok':
            raise ValueError('SQLite integrity check failed')
        if con.execute('PRAGMA foreign_key_check').fetchone():
            raise ValueError('Invalid foreign keys')
        for table, width in [('library', 1), ('notes', 2), ('note_documents', 1),
                             ('folders', 1), ('tags', 1), ('note_tags', 2),
                             ('note_links', 2), ('note_assets', 2), ('assets', 1),
                             ('preferences', 1)]:
            for row in con.execute('SELECT * FROM ' + table):
                key = (table, *row[:width])
                if key in result:
                    raise ValueError('Duplicate key')
                values = [sha256(x).hexdigest() if isinstance(x, bytes) else x for x in row]
                result[key] = sha256(repr(values).encode()).hexdigest()
    finally:
        con.close()
    return result


def differences(left, right):
    return sorted(str(k) for k in left.keys() | right.keys() if left.get(k) != right.get(k))


if __name__ == '__main__':
    a, b = map(Path, sys.argv[1:])
    changes = differences(snapshot(a), snapshot(b))
    print(*changes, sep='\n')
    sys.exit(bool(changes))
