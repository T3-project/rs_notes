import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from compare import snapshot, differences


class CompareTest(unittest.TestCase):
    def test_unexpected_changes(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            index = root / '.rs_notes/workspace.json'
            index.parent.mkdir()
            note = root / 'a.md'
            note.write_text('điện')
            notes = [dict(id='a', pinned=True), dict(id='b', deletedAt='2026-01-01')]
            data = dict(workspace=dict(notes=notes, folders=[]), documents=[])
            index.write_text(json.dumps(data))
            original = snapshot(root)
            self.assertFalse(differences(original, snapshot(root)))
            note.write_text('điên')
            notes[0]['pinned'] = False
            notes.pop()
            index.write_text(json.dumps(data))
            self.assertCountEqual(differences(original, snapshot(root)),
                                  ['a.md', '.rs_notes/workspace.json', "('notes', 'a')", "('notes', 'b')"])


if __name__ == '__main__':
    unittest.main()
