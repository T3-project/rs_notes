PRAGMA auto_vacuum=INCREMENTAL;
PRAGMA application_id=1313821765;
PRAGMA user_version=1;
CREATE TABLE library(id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('library','transfer')));
CREATE TABLE preferences(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL CHECK(json_valid(value)));
CREATE TABLE folders(id TEXT PRIMARY KEY,name TEXT NOT NULL,name_key TEXT UNIQUE NOT NULL);
INSERT INTO folders VALUES('quicknotes','QuickNotes','quicknotes');
CREATE TRIGGER prevent_rename BEFORE UPDATE ON folders WHEN old.id='quicknotes' BEGIN SELECT raise(ABORT,'QuickNotes'); END;
CREATE TRIGGER prevent_delete BEFORE DELETE ON folders WHEN old.id='quicknotes' BEGIN SELECT raise(ABORT,'QuickNotes'); END;
CREATE TABLE tags(id TEXT PRIMARY KEY,name TEXT NOT NULL,name_key TEXT UNIQUE NOT NULL,color INTEGER NOT NULL CHECK(color BETWEEN 0 AND 7),shade INTEGER CHECK(shade BETWEEN 8 AND 23));
CREATE TABLE notes(
  seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,
  folder TEXT NOT NULL REFERENCES folders(id),title TEXT NOT NULL,folded TEXT NOT NULL, preview TEXT NOT NULL,
  created TEXT NOT NULL,updated TEXT NOT NULL,pinned INTEGER NOT NULL CHECK(pinned IN(0,1)),
  archived TEXT,revision INTEGER NOT NULL DEFAULT 1, moves INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX by_folder ON notes(folder,archived,pinned DESC,created DESC,id DESC);
CREATE INDEX by_created ON notes(archived,pinned DESC,created DESC,id DESC);
CREATE INDEX by_updated ON notes(archived,pinned DESC,updated DESC,id DESC);
CREATE INDEX by_title ON notes(archived,pinned DESC,folded,id);
CREATE INDEX by_archive ON notes(archived DESC,id DESC) WHERE archived IS NOT NULL;
CREATE TABLE note_documents(note TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE, codec INTEGER NOT NULL CHECK(codec IN(0,1,6)), bytes INTEGER NOT NULL, body BLOB NOT NULL);
CREATE TABLE note_links(source TEXT REFERENCES notes(id) ON DELETE CASCADE, target TEXT NOT NULL,PRIMARY KEY(source,target)) WITHOUT ROWID;
CREATE INDEX backlinks ON note_links(target);
CREATE TABLE note_tags(note TEXT REFERENCES notes(id) ON DELETE CASCADE, tag TEXT REFERENCES tags(id) ON DELETE CASCADE, position INTEGER NOT NULL,PRIMARY KEY(note,tag)) WITHOUT ROWID;
CREATE INDEX tagged ON note_tags(tag);
CREATE TABLE assets(key TEXT PRIMARY KEY,width INTEGER NOT NULL,height INTEGER NOT NULL, data BLOB NOT NULL);
CREATE TABLE note_assets(note TEXT REFERENCES notes(id) ON DELETE CASCADE,asset TEXT REFERENCES assets(key),PRIMARY KEY(note,asset)) WITHOUT ROWID;
CREATE INDEX used_by ON note_assets(asset);
CREATE VIRTUAL TABLE note_search USING fts5(body,tokenize='trigram',detail=none,columnsize=0);
CREATE TRIGGER remove_index AFTER DELETE ON notes WHEN old.archived IS NULL BEGIN DELETE FROM note_search WHERE rowid=old.seq; END;

-- Track detached images without scanning all BLOBs on startup. The current
-- editor may still need them for Undo until the next launch.
CREATE TABLE unused_assets(asset TEXT PRIMARY KEY REFERENCES assets(key) ON DELETE CASCADE) WITHOUT ROWID;
CREATE TRIGGER detached AFTER DELETE ON note_assets BEGIN INSERT OR IGNORE INTO unused_assets VALUES(old.asset); END;
CREATE TRIGGER attached AFTER INSERT ON note_assets BEGIN DELETE FROM unused_assets WHERE asset=new.asset; END;
