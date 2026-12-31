-- Absence of a policy means Static, including every pre-upgrade group.
CREATE TABLE IF NOT EXISTS tag_groups(
  group_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('dynamic','temporal')),
  cycle INTEGER NOT NULL CHECK(cycle IN (0,1) AND (kind='dynamic' OR cycle=0))
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS group_members(
  tag TEXT PRIMARY KEY REFERENCES tags(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL REFERENCES tag_groups(group_key) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK(position>=0),
  UNIQUE(group_key,position)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS note_deadlines(
  note TEXT NOT NULL,
  tag TEXT NOT NULL,
  due_at INTEGER NOT NULL CHECK(due_at BETWEEN -62135596800000 AND 253402300799999),
  mode TEXT NOT NULL CHECK(mode IN ('deadline','countdown')),
  finish_tag TEXT REFERENCES tags(id) ON DELETE SET NULL,
  completed_at INTEGER CHECK(completed_at BETWEEN -62135596800000 AND 253402300799999),
  PRIMARY KEY(note,tag),
  FOREIGN KEY(note,tag) REFERENCES note_tags(note,tag) ON DELETE CASCADE
) WITHOUT ROWID;
