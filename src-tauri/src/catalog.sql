CREATE TABLE IF NOT EXISTS folder_descriptions(
  folder TEXT PRIMARY KEY REFERENCES folders(id) ON DELETE CASCADE,
  description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 500)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS tag_details(
  tag TEXT PRIMARY KEY REFERENCES tags(id) ON DELETE CASCADE,
  group_name TEXT CHECK(length(group_name) BETWEEN 1 AND 64),
  description TEXT NOT NULL CHECK(length(description) <= 500)
) WITHOUT ROWID;
