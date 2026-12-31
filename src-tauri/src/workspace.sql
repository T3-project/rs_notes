CREATE TABLE IF NOT EXISTS templates(
 id TEXT PRIMARY KEY, folder TEXT NOT NULL REFERENCES folders(id),
 name TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL CHECK(json_valid(body)),
 revision INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS templates_by_folder ON templates(folder,name);
CREATE TABLE IF NOT EXISTS template_assets(
 template TEXT REFERENCES templates(id) ON DELETE CASCADE,
 asset TEXT REFERENCES assets(key), PRIMARY KEY(template,asset)
) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS detached_template AFTER DELETE ON template_assets BEGIN
 INSERT OR IGNORE INTO unused_assets VALUES(old.asset);
END;
CREATE TABLE IF NOT EXISTS local_files(id TEXT PRIMARY KEY, path TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS file_uses(
 owner TEXT NOT NULL, file TEXT NOT NULL REFERENCES local_files(id) ON DELETE CASCADE,
 PRIMARY KEY(owner,file)
) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS remove_note_files AFTER DELETE ON notes BEGIN DELETE FROM file_uses WHERE owner=old.id; END;
CREATE TRIGGER IF NOT EXISTS remove_template_files AFTER DELETE ON templates BEGIN DELETE FROM file_uses WHERE owner=old.id; END;
