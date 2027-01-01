CREATE TABLE IF NOT EXISTS cycle_options(
 group_key TEXT PRIMARY KEY,
 restart TEXT REFERENCES tags(id) ON DELETE SET NULL,
 count_sprints INTEGER NOT NULL CHECK(count_sprints IN(0,1))
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS note_sprints(
 note TEXT REFERENCES notes(id) ON DELETE CASCADE,
 group_key TEXT NOT NULL,
 rounds INTEGER NOT NULL CHECK(rounds>=0),
 PRIMARY KEY(note,group_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS note_sessions(
 note TEXT NOT NULL,
 tag TEXT NOT NULL,
 started INTEGER NOT NULL,
 ended INTEGER CHECK(ended>=started),
 current INTEGER NOT NULL CHECK(current IN(0,1) AND (ended IS NOT NULL OR current=1)),
 markers TEXT NOT NULL CHECK(json_valid(markers) AND json_type(markers)='array'),
 PRIMARY KEY(note,tag,started),
 FOREIGN KEY(note,tag) REFERENCES note_tags(note,tag) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS one_current ON note_sessions(note,tag) WHERE current=1;
