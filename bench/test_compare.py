from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from compare import snapshot, differences


class CompareTest(unittest.TestCase):
    def test_changed_document_and_missing_folder(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'library.sqlite3'
            db = sqlite3.connect(path)
            schema = Path(__file__).resolve().parents[1] / 'src-tauri/src/schema.sql'
            db.executescript(schema.read_text())
            db.execute("INSERT INTO folders VALUES('extra','Test','test')")
            db.execute("INSERT INTO notes(id,folder,title,folded,preview,created,updated,pinned) "
                       "VALUES('a','quicknotes','','','','t','t',0)")
            db.execute("INSERT INTO note_documents VALUES('a',0,2,x'7b7d')")
            db.commit()
            original = snapshot(path)
            self.assertFalse(differences(original, snapshot(path)))
            db.execute("UPDATE note_documents SET body=x'7b20',bytes=2")
            db.execute("DELETE FROM folders WHERE id='extra'")
            db.commit()
            db.close()
            self.assertCountEqual(differences(original, snapshot(path)),
                                  ["('note_documents', 'a')", "('folders', 'extra')"])


if __name__ == '__main__':
    unittest.main()
