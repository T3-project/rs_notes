"""Linux desktop round trip. Run in a new empty work directory with probe.so."""
from pathlib import Path
import json
import shutil
import sys

from compare import snapshot, differences
from run import fixture, launch, encode

old, candidate = [Path(arg).resolve(strict=True) for arg in sys.argv[1:]]
home = Path.cwd() / 'roundtrip'
home.mkdir(mode=0o700)
(home / 'run').mkdir(mode=0o700)
app = home / '.local/share/dev.moc.notes'
app.mkdir(parents=True)
root = home / 'Documents/Notes'
raw, count = fixture(root, '100', '.rs_notes')
index = root / '.rs_notes/workspace.json'
index.write_bytes(raw)
(root / '.rs_notes/originals').mkdir()
(root / '.rs_notes/originals/external.md').write_bytes('điện\r\n'.encode())
(root / 'empty').mkdir()
(root / '.hidden').write_bytes(bytes(range(256)))
config = app / 'vault.json'
config.write_bytes(encode(dict(root=str(root), migrate=False)))
before = snapshot(root)
binary = Path.cwd() / 'rs_notes'


def open_app(executable, edits=0):
    binary.symlink_to(executable)
    try:
        launch(home, edits, '100', 0, count)
    finally:
        binary.unlink()


open_app(old)
assert not differences(before, snapshot(root))
open_app(candidate)
app_new = home / '.local/share/Notes'
index = root / '.notes/workspace.json'
assert Path(json.loads((app_new / 'vault.json').read_bytes())['root']) == root
open_app(candidate)
after = snapshot(root)
assert json.loads(index.read_bytes()) == json.loads(raw)
expected = {str(k).replace('.rs_notes/', '.notes/'): v for k,v in before.items()}
expected['.notes/workspace.json'] = after['.notes/workspace.json']
assert expected == {str(k):v for k,v in after.items()}
backup, = (app_new / 'backups').iterdir()
assert not differences(before, snapshot(backup / 'payload/vault'))
safe = snapshot(backup)
for i in range(1, 4):
    open_app(candidate, 1)
    note = json.loads(index.read_bytes())['workspace']['notes'][0]
    assert note['plainText'].count('x') == i
    assert (root / 'Notes/Note00000.md').read_bytes().count(b'x') == i
    assert set(differences(after, snapshot(root))) == {
        'Notes/Note00000.md', '.notes/workspace.json',
        "('notes', 'Note00000')", "('documents', 'Note00000')"}
    assert not differences(safe, snapshot(backup))

# An exported snapshot can be opened offline by the previous release.
restored = home / 'recovered'
shutil.copytree(backup / 'payload/vault', restored)
config.write_bytes(encode(dict(root=str(restored), migrate=False)))
open_app(old)
assert not differences(before, snapshot(restored))
print('v1 round trip passed')
