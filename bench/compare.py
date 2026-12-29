"""Independently compare two offline v1 vaults, including files outside the index."""
from pathlib import Path
from hashlib import sha256
import json
import sys


def snapshot(root):
    result = {}
    index = root / '.notes/workspace.json'
    if not index.exists():
        index = root / '.rs_notes/workspace.json'
    for path in sorted(root.rglob('*')):
        key = path.relative_to(root).as_posix()
        if path.is_symlink():
            raise ValueError(f'Unexpected link {key}')
        if path.is_file():
            result[key] = sha256(path.read_bytes()).hexdigest()
        elif path.is_dir():
            result[key + '/'] = None
        else:
            raise ValueError(key)
    if index.exists():
        data = json.loads(index.read_bytes())
        for kind, records in [('folders', data['workspace']['folders']),
                              ('notes', data['workspace']['notes']),
                              ('documents', data['documents'])]:
            for record in records:
                key = (kind, record['id'])
                if key in result:
                    raise ValueError(f'Duplicate {key}')
                result[key] = sha256(json.dumps(record, sort_keys=True).encode()).hexdigest()
    return result


def differences(left, right):
    return sorted(str(k) for k in left.keys() | right.keys()
                  if k not in left or k not in right or left[k] != right[k])


if __name__ == '__main__':
    a, b = map(Path, sys.argv[1:])
    if not a.is_dir() or not b.is_dir():
        sys.exit('Expected two directories')
    changes = differences(snapshot(a), snapshot(b))
    for item in changes:
        print(item)
    sys.exit(bool(changes))
