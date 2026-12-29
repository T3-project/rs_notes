use crate::i18n::t;
#[cfg(test)]
use rusqlite::{Connection, OptionalExtension};
#[cfg(test)]
use rusqlite::{params, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
#[cfg(test)]
use std::path::Path;
#[cfg(test)]
use std::{fs, path::PathBuf, sync::{Arc, Mutex}, time::Duration};

#[cfg(test)]
const SCHEMA_VERSION: i32 = 1;
const MAX_FOLDERS: usize = 1_000;
const MAX_NOTES: usize = 20_000;
pub(crate) const MAX_SNAPSHOT_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Folder {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Note {
    pub id: String,
    pub folder_id: String,
    pub title: String,
    pub content: Value,
    pub plain_text: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tag_ids: Vec<String>,
    pub pinned: bool,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Tag {
    pub id: String,
    pub name: String,
    pub color: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shade: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Workspace {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<Tag>,
    pub version: u32,
    pub folders: Vec<Folder>,
    pub notes: Vec<Note>,
}

impl Workspace {
    pub fn validate(&self) -> Result<(), String> {
        self.validate_index(false)
    }

    pub fn validate_index(&self, legacy: bool) -> Result<(), String> {
        if self.version != 1 {
            return Err(t("Unsupported data version. Please update the app.", "Phiên bản dữ liệu chưa được hỗ trợ. Hãy cập nhật ứng dụng.").into());
        }
        if self.folders.len() > MAX_FOLDERS || self.notes.len() > MAX_NOTES {
            return Err(t("Too many notes or folders.", "Số lượng ghi chú hoặc thư mục vượt giới hạn bản này.").into());
        }

        let mut folders = HashSet::new();
        let mut paths = HashSet::new();
        for folder in &self.folders {
            validate_id(&folder.id)?;
            if !folders.insert(folder.id.as_str()) {
                return Err(t("Duplicate folder ID.", "Dữ liệu có mã thư mục bị trùng.").into());
            }
            let root = folder.id == "rs_notes-root";
            if (root && !legacy) || !valid_folder(&folder.name) || (!root && !paths.insert(folder_key(&folder.name))) {
                return Err(t("Invalid folder name.", "Tên thư mục không hợp lệ.").into());
            }
        }

        let mut tags = HashSet::new();
        for tag in &self.tags {
            validate_id(&tag.id)?;
            if !tags.insert(&tag.id) || tag.color >= 8 || tag.shade.is_some_and(|n| !(8..24).contains(&n)) || tag.name.trim().is_empty() || tag.name.chars().count() > 64 {
                return Err(t("Invalid tag.", "Thẻ không hợp lệ.").into());
            }
        }
        let mut notes = HashSet::new();
        for note in &self.notes {
            validate_id(&note.id)?;
            if note.tag_ids.iter().collect::<HashSet<_>>().len() != note.tag_ids.len() || note.tag_ids.iter().any(|id| !tags.contains(id)) {
                return Err(t("Missing tag.", "Thẻ bị thiếu.").into());
            }
            if !notes.insert(note.id.as_str()) {
                return Err(t("Duplicate note ID.", "Dữ liệu có mã ghi chú bị trùng.").into());
            }
            if !folders.contains(note.folder_id.as_str()) {
                return Err(t("A note references a missing folder.", "Ghi chú tham chiếu đến thư mục không tồn tại.").into());
            }
            if note.title.chars().count() > 1_000 || note.plain_text.len() > MAX_SNAPSHOT_BYTES {
                return Err(t("A note exceeds the size limit.", "Một ghi chú vượt giới hạn dung lượng.").into());
            }
            if !note.content.is_object()
                || note.content.get("type").and_then(Value::as_str) != Some("doc")
                || note.content.get("content").is_some_and(|value| !value.is_array())
            {
                return Err(t("Invalid note format.", "Nội dung ghi chú không có định dạng hợp lệ.").into());
            }
            for timestamp in [&note.created_at, &note.updated_at] {
                validate_timestamp(timestamp)?;
            }
            if let Some(timestamp) = &note.deleted_at {
                validate_timestamp(timestamp)?;
            }
        }
        Ok(())
    }
}

fn folder_key(name: &str) -> String {
    use unicode_normalization::UnicodeNormalization;
    name.split('/').map(|p| p.nfc().take(60).collect::<String>()
        .trim_end().trim_end_matches('.').to_lowercase()).collect::<Vec<_>>().join("/")
}

fn valid_folder(name: &str) -> bool {
    name.encode_utf16().count() <= 120 && name.split('/').count() <= 32 &&
    name.split('/').all(|part| {
        let base = part.split('.').next().unwrap_or("").to_ascii_lowercase();
        !part.is_empty() && part.trim() == part && !part.starts_with('.') &&
        !part.ends_with('.') && !part.chars().any(|c| c.is_control() || r#"<>:"\|?*"#.contains(c))
        && !matches!(base.as_str(),"con"|"prn"|"aux"|"nul")
        && !(matches!(base.get(..3),Some("com"|"lpt")) && base.len()==4 && (b'1'..=b'9').contains(&base.as_bytes()[3]))
    })
}

fn validate_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 128 || id.chars().any(char::is_control) {
        return Err(t("Invalid ID.", "Mã dữ liệu không hợp lệ.").into());
    }
    Ok(())
}

fn validate_timestamp(timestamp: &str) -> Result<(), String> {
    // The frontend writes ISO 8601 strings from Date.toISOString(). The length
    // bound also keeps damaged/imported metadata from growing without limit.
    if timestamp.is_empty() || timestamp.len() > 64 || !timestamp.contains('T') {
        return Err(t("Invalid note date.", "Ngày của ghi chú không hợp lệ.").into());
    }
    Ok(())
}

// Only tests create legacy databases. The application never writes to SQLite.
#[cfg(test)]
#[derive(Clone)]
pub(crate) struct Database {
    pub path: PathBuf,
    connection: Arc<Mutex<Option<Connection>>>,
}

#[cfg(test)]
impl Database {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            connection: Arc::new(Mutex::new(None)),
        }
    }

    pub fn with_connection<T>(
        &self,
        action: impl FnOnce(&mut Connection) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut guard = self
            .connection
            .lock()
            .map_err(|_| "Không thể truy cập dữ liệu. Hãy khởi động lại ứng dụng.".to_string())?;
        if guard.is_none() {
            *guard = Some(open_database(&self.path)?);
        }
        action(guard.as_mut().expect("database initialized above"))
    }
}

#[cfg(test)]
fn open_database(path: &Path) -> Result<Connection, String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Không xác định được thư mục dữ liệu.".to_string())?;
    fs::create_dir_all(parent).map_err(|error| format!("Không thể tạo thư mục dữ liệu: {error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(parent, fs::Permissions::from_mode(0o700))
            .map_err(|error| format!("Không thể bảo vệ thư mục dữ liệu: {error}"))?;
    }
    let mut connection =
        Connection::open(path).map_err(|error| format!("Không thể mở dữ liệu: {error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))
            .map_err(|error| format!("Không thể bảo vệ tệp dữ liệu: {error}"))?;
    }
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| error.to_string())?;
    connection
        .execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;")
        .map_err(|error| format!("Không thể khởi tạo dữ liệu: {error}"))?;
    initialize_schema(&mut connection)?;
    Ok(connection)
}

#[cfg(test)]
fn initialize_schema(connection: &mut Connection) -> Result<(), String> {
    let version: i32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if version != 0 && version != SCHEMA_VERSION {
        return Err("Cơ sở dữ liệu thuộc phiên bản ứng dụng mới hơn. Dữ liệu được giữ nguyên.".into());
    }
    if version == 0 {
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|error| error.to_string())?;
        transaction
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS workspace_store (
                    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
                    snapshot_json TEXT NOT NULL,
                    previous_json TEXT,
                    revision INTEGER NOT NULL DEFAULT 1,
                    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                );",
            )
            .map_err(|error| error.to_string())?;
        transaction
            .pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
pub(crate) fn load(connection: &Connection) -> Result<Option<Workspace>, String> {
    let payload: Option<String> = connection
        .query_row(
            "SELECT snapshot_json FROM workspace_store WHERE singleton = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("{}: {error}", t("Could not read data", "Không thể đọc dữ liệu")))?;

    payload
        .map(|payload| {
            if payload.len() > MAX_SNAPSHOT_BYTES {
                return Err(t("The library exceeds the 64 MiB size limit.", "Tệp dữ liệu vượt giới hạn 64 MiB của bản này.").into());
            }
            let workspace: Workspace = serde_json::from_str(&payload).map_err(|error| {
                format!("{}: {error}", t("Could not read the library. Both snapshots are intact", "Dữ liệu không đọc được; bản hiện tại và bản trước được giữ nguyên"))
            })?;
            workspace.validate()?;
            Ok(workspace)
        })
        .transpose()
}

#[cfg(test)]
pub(crate) fn save(connection: &mut Connection, workspace: &Workspace) -> Result<(), String> {
    workspace.validate()?;
    let payload = serde_json::to_string(workspace).map_err(|error| error.to_string())?;
    if payload.len() > MAX_SNAPSHOT_BYTES {
        return Err("Dữ liệu vượt giới hạn 64 MiB của bản này. Bản đã lưu vẫn được giữ nguyên.".into());
    }

    // A corrupted current snapshot must never be silently replaced by a fresh
    // workspace. The UI surfaces the error and lets the user back up the file.
    load(connection)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Không thể bắt đầu lưu: {error}"))?;
    transaction
        .execute(
            "INSERT INTO workspace_store (singleton, snapshot_json, previous_json, revision)
                VALUES (1, ?1, NULL, 1)
             ON CONFLICT(singleton) DO UPDATE SET
                previous_json = workspace_store.snapshot_json,
                snapshot_json = excluded.snapshot_json,
                revision = workspace_store.revision + 1,
                saved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
            params![payload],
        )
        .map_err(|error| format!("Không thể lưu ghi chú: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Không thể hoàn tất lưu ghi chú: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample() -> Workspace {
        Workspace {
            version: 1, tags: vec![],
            folders: vec![Folder { id: "inbox".into(), name: "Ghi chú".into() }],
            notes: vec![Note {
                id: "note-1".into(), folder_id: "inbox".into(), title: "Xin chào".into(),
                content: json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Nội dung"}]}]}),
                plain_text: "Nội dung".into(), created_at: "2026-12-08T00:00:00.000Z".into(),
                updated_at: "2026-12-08T00:00:00.000Z".into(), tag_ids: vec![], pinned: false, deleted_at: None,
            }],
        }
    }

    #[test]
    fn folders_and_trash_require_safe_unique_paths() {
        let mut data=sample();
        for name in ["",".Notes","x/.rs_notes","../x","x//y","A:B","CON","trailing."] {
            data.folders[0].name=name.into();
            assert!(data.validate().is_err(),"{name}");
        }
        data.folders[0].name="Má".into();
        data.folders.push(Folder{id:"b".into(),name:"MA\u{301}".into()});
        assert!(data.validate().is_err());
        data.folders.clear();
        data.notes[0].deleted_at=Some(data.notes[0].created_at.clone());
        assert!(data.validate().is_err());
        data.notes.clear();
        data.validate().unwrap();
    }

    #[test]
    fn tags_round_trip_and_require_existing_references() {
        let mut data = sample();
        data.notes[0].tag_ids.push("done".into());
        assert!(data.validate().is_err());
        data.tags.push(Tag { id: "done".into(), name: "Xong".into(), color: 3, shade: None });
        data.validate().unwrap();
        let json = serde_json::to_string(&data).unwrap();
        assert!(json.contains("tagIds"));
        assert_eq!(serde_json::from_str::<Workspace>(&json).unwrap(), data);
        data.tags[0].shade = Some(23);
        assert!(data.validate().is_ok());
        let encoded = serde_json::to_string(&data).unwrap();
        assert_eq!(serde_json::from_str::<Workspace>(&encoded).unwrap(), data);
        data.tags[0].shade = Some(24);
        assert!(data.validate().is_err());
        data.tags[0].shade = None;
        data.tags[0].color = 8;
        assert!(data.validate().is_err());
    }

    fn memory_connection() -> Connection {
        let mut connection = Connection::open_in_memory().unwrap();
        initialize_schema(&mut connection).unwrap();
        connection
    }

    #[test]
    fn empty_database_is_distinct_from_corrupt_database() {
        let mut connection = memory_connection();
        assert_eq!(load(&connection).unwrap(), None);
        save(&mut connection, &sample()).unwrap();
        connection.execute("UPDATE workspace_store SET snapshot_json = '{broken'", []).unwrap();
        assert!(load(&connection).is_err());
        assert!(save(&mut connection, &sample()).is_err());
        let payload: String = connection.query_row("SELECT snapshot_json FROM workspace_store", [], |row| row.get(0)).unwrap();
        assert_eq!(payload, "{broken");
    }

    #[test]
    fn save_round_trips_and_retains_previous_snapshot() {
        let mut connection = memory_connection();
        let first = sample();
        save(&mut connection, &first).unwrap();
        let mut second = first.clone();
        second.notes[0].title = "Đã chỉnh sửa".into();
        second.notes[0].deleted_at = Some("2026-12-08T01:00:00.000Z".into());
        save(&mut connection, &second).unwrap();
        assert_eq!(load(&connection).unwrap(), Some(second));
        let previous: String = connection.query_row("SELECT previous_json FROM workspace_store", [], |row| row.get(0)).unwrap();
        assert_eq!(serde_json::from_str::<Workspace>(&previous).unwrap(), first);
    }

    #[test]
    fn rejected_snapshot_cannot_overwrite_good_data() {
        let mut connection = memory_connection();
        let original = sample();
        save(&mut connection, &original).unwrap();
        let mut invalid = original.clone();
        invalid.notes[0].folder_id = "missing".into();
        assert!(save(&mut connection, &invalid).is_err());
        invalid = original.clone();
        invalid.notes.push(invalid.notes[0].clone());
        assert!(save(&mut connection, &invalid).is_err());
        assert_eq!(load(&connection).unwrap(), Some(original));
    }

    #[test]
    fn future_schema_is_not_modified() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection.pragma_update(None, "user_version", 99).unwrap();
        assert!(initialize_schema(&mut connection).is_err());
        let version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0)).unwrap();
        assert_eq!(version, 99);
    }

    #[test]
    fn file_database_survives_reopening() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("moc-notes.sqlite3");
        let workspace = sample();
        {
            let database = Database::new(path.clone());
            database.with_connection(|connection| save(connection, &workspace)).unwrap();
        }
        let reopened = Database::new(path);
        assert_eq!(reopened.with_connection(|connection| load(connection)).unwrap(), Some(workspace));
    }
}
