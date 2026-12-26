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
root = home / 'library'
raw, count = fixture(root, '100')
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
open_app(candidate)
open_app(candidate)
assert not differences(before, snapshot(root))
backup, = (app / 'upgrade-0.2.0').iterdir()
assert not differences(before, snapshot(backup / 'payload/vault'))
safe = snapshot(backup)
for i, exe in enumerate((candidate, old, candidate), 1):
    open_app(exe, 1)
    note = json.loads(index.read_bytes())['workspace']['notes'][0]
    assert note['plainText'].count('x') == i
    assert (root / 'Notes/Note00000.md').read_bytes().count(b'x') == i
    assert set(differences(before, snapshot(root))) == {
        'Notes/Note00000.md', '.rs_notes/workspace.json',
        "('notes', 'Note00000')", "('documents', 'Note00000')"}
    assert not differences(safe, snapshot(backup))

# An exported snapshot can be opened offline by the previous release.
restored = home / 'recovered'
shutil.copytree(backup / 'payload/vault', restored)
config.write_bytes(encode(dict(root=str(restored), migrate=False)))
open_app(old)
assert not differences(before, snapshot(restored))
print('v1 round trip passed')
