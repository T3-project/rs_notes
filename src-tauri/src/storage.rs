use chrono::Utc;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    io::Read,
    path::{Path, PathBuf},
    sync::Mutex,
};
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;
mod groups;
mod progress;
mod planner;
mod query;
pub mod transfer;
mod workspace;
pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
pub struct Library {
    pub path: PathBuf,
    db: Mutex<Option<Connection>>,
}
const QUICK: &str = "quicknotes";
// The original v1 tables stay intact. Existing libraries and restored
// backups gain optional tables before the next catalog query.
const DETAILS: &str = include_str!("catalog.sql");
const MAX_DOC: usize = 64 * 1024 * 1024;
fn uuid() -> String {
    Uuid::new_v4().to_string()
}
fn now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
fn folded(s: &str) -> String {
    s.nfd()
        .filter(|c| !matches!(c, '\u{300}'..='\u{36f}'))
        .flat_map(char::to_lowercase)
        .map(|c| if c == 'đ' { 'd' } else { c })
        .collect()
}
fn key(s: &str) -> String {
    s.trim().nfc().collect::<String>().to_lowercase()
}
fn named(s: &str, folder: bool) -> Result<()> {
    if s.trim().is_empty()
        || s != s.trim()
        || s.chars().any(char::is_control)
        || s.chars().count() > if folder { 120 } else { 64 }
        || (folder && s.contains(['/', '\\']))
    {
        return Err("Invalid name".into());
    }
    Ok(())
}
impl Library {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            db: Mutex::new(None),
        }
    }
    pub fn with<T>(&self, action: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        let mut lock = self.db.lock().map_err(|_| "Library unavailable")?;
        if lock.is_none() {
            std::fs::create_dir_all(self.path.parent().ok_or("No data directory")?)?;
            let new = !self.path.try_exists()?;
            if !new && !self.path.symlink_metadata()?.is_file() {
                return Err("Invalid database".into());
            }
            let db = if new {
                let temp = tempfile::NamedTempFile::new_in(self.path.parent().unwrap())?;
                let c = create(temp.path(), "library")?;
                drop(c);
                temp.persist_noclobber(&self.path)?;
                open(&self.path, false)?
            } else {
                open(&self.path, false)?
            };
            check_header(&db, "library")?;
            if !new && (!workspace::exists(&db)? || !progress::exists(&db)? || !planner::exists(&db)?) {
                let prior = self
                    .path
                    .with_file_name(format!("before-workspace-{}.notesbackup", uuid()));
                transfer::export(&db, &prior, None)?;
            }
            workspace::upgrade(&db)?;
            db.execute(
                "DELETE FROM local_files WHERE id NOT IN(SELECT file FROM file_uses)",
                [],
            )?;
            db.execute_batch("DELETE FROM assets WHERE key IN(SELECT asset FROM unused_assets) AND NOT EXISTS(SELECT 1 FROM note_assets WHERE asset=assets.key) AND NOT EXISTS(SELECT 1 FROM template_assets WHERE asset=assets.key);DELETE FROM unused_assets;")?;
            db.execute_batch(
                "PRAGMA synchronous=FULL; PRAGMA cache_size=-3072; PRAGMA journal_mode=DELETE;",
            )?;
            *lock = Some(db);
        }
        action(lock.as_mut().unwrap())
    }
}
fn open(path: &Path, readonly: bool) -> Result<Connection> {
    let flags = if readonly {
        OpenFlags::SQLITE_OPEN_READ_ONLY
    } else {
        OpenFlags::SQLITE_OPEN_READ_WRITE
    };
    let db = Connection::open_with_flags(path, flags | OpenFlags::SQLITE_OPEN_NOFOLLOW)?;
    db.execute_batch(
        "PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY;",
    )?;
    Ok(db)
}
fn create(path: &Path, kind: &str) -> Result<Connection> {
    let db = Connection::open(path)?;
    db.execute_batch("PRAGMA foreign_keys=ON;")?;
    db.execute_batch(include_str!("schema.sql"))?;
    workspace::upgrade(&db)?;
    db.execute("INSERT INTO library VALUES(?,?)", params![uuid(), kind])?;
    Ok(db)
}
fn check_header(db: &Connection, kind: &str) -> Result<()> {
    if db.query_row("PRAGMA application_id", [], |r| r.get::<_, i64>(0))? != 1313821765
        || db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? != 1
        || db.query_row("SELECT kind FROM library", [], |r| r.get::<_, String>(0))? != kind
        || db.query_row("SELECT name FROM folders WHERE id='quicknotes'", [], |r| {
            r.get::<_, String>(0)
        })? != "QuickNotes"
    {
        return Err("Invalid or unsupported Notes library".into());
    }
    Ok(())
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    id: String,
    folder_id: String,
    title: String,
    created_at: String,
    updated_at: String,
    pinned: bool,
    archived_at: Option<String>,
    #[serde(default)]
    tag_ids: Vec<String>,
    #[serde(default)]
    deadlines: HashMap<String, groups::Deadline>,
    #[serde(default)]
    timers: HashMap<String, Value>,
    #[serde(default)]
    sprints: HashMap<String, i64>,
    #[serde(default)]
    revision: i64,
    #[serde(default)]
    preview: String,
    #[serde(default, skip_serializing_if = "Value::is_null")]
    content: Value,
}
#[derive(Default)]
struct Derived {
    tasks: planner::Tasks,
    text: String,
    assets: HashSet<String>,
    files: HashSet<String>,
    links: HashSet<String>,
}
fn string(v: &Value) -> Result<&str> {
    v.as_str().ok_or_else(|| "Missing string".into())
}
fn check_children(kind: &str, v: &Value) -> Result<()> {
    let children = v
        .get("content")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default();
    let block = |name: &str| {
        matches!(
            name,
            "paragraph"
                | "heading"
                | "blockquote"
                | "bulletList"
                | "orderedList"
                | "taskList"
                | "codeBlock"
                | "horizontalRule"
                | "diagram"
                | "mathBlock"
                | "table"
        )
    };
    if matches!(
        kind,
        "doc"
            | "table"
            | "listItem"
            | "taskItem"
            | "bulletList"
            | "orderedList"
            | "taskList"
            | "blockquote"
            | "tableCell"
            | "tableHeader"
    ) && children.is_empty()
    {
        return Err("Empty container".into());
    }
    for (i, child) in children.iter().enumerate() {
        let name = string(&child["type"])?;
        let valid = match kind {
            "doc" | "blockquote" | "tableCell" | "tableHeader" => block(name),
            "heading" | "paragraph" => {
                matches!(
                    name,
                    "text" | "noteLink" | "fileLink" | "mathInline" | "noteImage" | "hardBreak"
                )
            }
            "codeBlock" => name == "text" && child["marks"].as_array().is_none_or(Vec::is_empty),
            "listItem" | "taskItem" => {
                if i == 0 {
                    name == "paragraph"
                } else {
                    block(name)
                }
            }
            "bulletList" | "orderedList" => name == "listItem",
            "taskList" => name == "taskItem",
            "table" => name == "tableRow",
            "tableRow" => matches!(name, "tableCell" | "tableHeader"),
            _ => false,
        };
        if !valid {
            return Err("Invalid rich-text structure".into());
        }
    }
    if kind == "text" && string(&v["text"])?.is_empty() {
        return Err("Empty text node".into());
    }
    if matches!(kind, "tableHeader" | "tableCell") {
        for attr in ["rowspan", "colspan"] {
            if let Some(span) = v["attrs"].get(attr) {
                if !(1..=10000).contains(&span.as_u64().unwrap_or_default()) {
                    return Err("Invalid table span".into());
                }
            }
        }
    }
    Ok(())
}
fn derive(v: &Value, d: &mut Derived, depth: u8) -> Result<()> {
    if depth > 80 {
        return Err("Document too deep".into());
    }
    let ty = string(&v["type"])?;
    check_children(ty, v)?;
    if ty == "taskItem" {
        d.tasks.visit(v)?;
    }
    let a = &v["attrs"];
    match ty {
        "doc" if depth == 0 => {}
        "paragraph" | "heading" | "blockquote" | "listItem" | "orderedList" | "bulletList"
        | "taskList" | "taskItem" | "table" | "tableRow" | "tableCell" | "tableHeader"
        | "codeBlock" => {}
        "horizontalRule" | "hardBreak" => d.text.push('\n'),
        "text" => d.text.push_str(string(&v["text"])?),
        "noteLink" => {
            let id = string(&a["id"])?;
            if id.is_empty() || id.len() > 128 {
                return Err("Invalid link".into());
            }
            d.links.insert(id.into());
            d.text.push_str(string(&a["label"])?);
        }
        "diagram" => workspace::diagram(a, d)?,
        "mathInline" | "mathBlock" => {
            let latex = string(&a["latex"])?;
            if latex.trim().is_empty()
                || latex.encode_utf16().count() > 4096
                || latex.contains('\0')
            {
                return Err("Invalid formula".into());
            }
            d.text.push_str(latex);
            if ty == "mathBlock" {
                d.text.push('\n');
            }
        }
        "fileLink" => {
            let label = string(&a["label"])?;
            if label.is_empty() || label.contains(['/', '\\']) {
                return Err("Invalid file name".into());
            }
            if let Some(id) = a["id"].as_str().filter(|id| !id.is_empty()) {
                Uuid::parse_str(id)?;
                d.files.insert(id.into());
            }
            d.text.push_str(label);
        }
        "noteImage" => {
            if !(10..=100).contains(&a["width"].as_i64().unwrap_or(0)) {
                return Err("Invalid image width".into());
            }
            d.assets.insert(string(&a["key"])?.into());
            d.text.push_str(string(&a["caption"])?);
        }
        _ => return Err("Unknown document node".into()),
    }
    if let Some(marks) = v.get("marks") {
        for m in marks.as_array().ok_or("Invalid marks")? {
            match string(&m["type"])? {
                "ink" | "highlight" if m["attrs"]["color"].as_u64().unwrap_or(8) < 8 => {}
                "bold" | "strike" | "underline" | "code" | "italic" => {}
                "link"
                    if ["http://", "https://", "mailto:", "tel:", "#"]
                        .iter()
                        .any(|p| {
                            string(&m["attrs"]["href"])
                                .unwrap_or("")
                                .to_ascii_lowercase()
                                .starts_with(p)
                        }) => {}
                _ => return Err("Invalid format or link".into()),
            }
        }
    }
    if let Some(children) = v.get("content") {
        for child in children.as_array().ok_or("Invalid node")? {
            derive(child, d, depth + 1)?
        }
    }
    if matches!(ty, "paragraph" | "heading" | "codeBlock") {
        d.text.push('\n')
    }
    Ok(())
}
fn pack(raw: &[u8], archived: bool) -> Result<(i32, Vec<u8>)> {
    if raw.len() > MAX_DOC {
        return Err("Document exceeds 64 MiB".into());
    }
    if raw.len() >= 512 {
        let level = if archived { 6 } else { 1 };
        let z = zstd::bulk::compress(raw, level)?;
        if if archived {
            z.len() < raw.len()
        } else {
            z.len() * 10 <= raw.len() * 9
        } {
            return Ok((level, z));
        }
    }
    Ok((0, raw.into()))
}
fn document(c: &Connection, id: &str) -> Result<Value> {
    let (codec, size, bytes): (i32, usize, Vec<u8>) = c.query_row(
        "SELECT codec,bytes,body FROM note_documents WHERE note=?",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    if size > MAX_DOC || bytes.len() > MAX_DOC {
        return Err("Invalid size".into());
    }
    let raw = match codec {
        0 => bytes,
        1 | 6 => zstd::bulk::decompress(&bytes, size)?,
        _ => return Err("Unknown compression".into()),
    };
    if raw.len() != size {
        return Err("Invalid note size".into());
    }
    Ok(serde_json::from_slice(&raw)?)
}
fn save(c: &Connection, n: &Note, insert: bool) -> Result<i64> {
    if n.title.chars().count() > 1000 || n.content["type"] != "doc" {
        return Err("Invalid note".into());
    }
    Uuid::parse_str(&n.id)?;
    for t in [&n.created_at, &n.updated_at]
        .into_iter()
        .chain(n.archived_at.iter())
    {
        chrono::DateTime::parse_from_rfc3339(t)?;
    }
    let mut d = Derived::default();
    derive(&n.content, &mut d, 0)?;
    let mut preview = String::new();
    for (count, ch) in d
        .text
        .split_whitespace()
        .flat_map(|s| s.chars().chain(std::iter::once(' ')))
        .enumerate()
    {
        if count == 160 {
            break;
        }
        preview.push(ch)
    }
    if preview.ends_with(' ') {
        preview.pop();
    }
    let raw = serde_json::to_vec(&n.content)?;
    let (codec, encoded) = pack(&raw, n.archived_at.is_some())?;
    let rev = if insert {
        c.execute("INSERT INTO notes(id,folder,title,folded,preview,created,updated,pinned,archived) VALUES(?,?,?,?,?,?,?,?,?)",params![n.id,n.folder_id,n.title,folded(&n.title),preview,n.created_at,n.updated_at,n.pinned,n.archived_at])?;
        for (pos, tag) in n.tag_ids.iter().enumerate() {
            c.execute(
                "INSERT INTO note_tags VALUES(?,?,?)",
                params![n.id, tag, pos],
            )?;
        }
        groups::insert(c, n)?;
        progress::normalize(c, Some(&n.id))?;
        1
    } else {
        if c.execute("UPDATE notes SET title=?,folded=?,preview=?,updated=?,revision=revision+1 WHERE id=? AND revision=? AND archived IS NULL",params![n.title,folded(&n.title),preview,n.updated_at,n.id,n.revision])?!=1 {return Err("Stale, archived or missing note".into())}
        c.execute("DELETE FROM note_links WHERE source=?", [&n.id])?;
        c.execute("DELETE FROM note_assets WHERE note=?", [&n.id])?;
        n.revision + 1
    };
    c.execute(
        "INSERT OR REPLACE INTO note_documents VALUES(?,?,?,?)",
        params![n.id, codec, raw.len(), encoded],
    )?;
    workspace::files(c, &n.id, &d)?;
    d.tasks.write(c, &n.id)?;
    for k in d.assets {
        c.execute("INSERT INTO note_assets VALUES(?,?)", params![n.id, k])?;
    }
    for k in d.links {
        c.execute("INSERT INTO note_links VALUES(?,?)", params![n.id, k])?;
    }
    if n.archived_at.is_none() {
        c.execute(
            "INSERT OR REPLACE INTO note_search(rowid,body) SELECT seq,? FROM notes WHERE id=?",
            params![folded(&d.text), n.id],
        )?;
    }
    Ok(rev)
}
fn image_key(bytes: &[u8]) -> Result<String> {
    let ext = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "png"
    } else if bytes.starts_with(&[255, 216, 255]) {
        "jpg"
    } else if bytes.starts_with(b"GIF89a") || bytes.starts_with(b"GIF87a") {
        "gif"
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        "webp"
    } else {
        return Err("Invalid image".into());
    };
    if bytes.len() > 12 * 1024 * 1024 {
        return Err("Image exceeds 12 MiB".into());
    }
    Ok(format!(
        "{}.{ext}",
        Sha256::digest(bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
    ))
}
pub fn store_image(c: &Connection, bytes: &[u8]) -> Result<String> {
    let k = image_key(bytes)?;
    let size = imagesize::blob_size(bytes)?;
    if size.width.saturating_mul(size.height) > 100_000_000 {
        return Err("Image dimensions too large".into());
    }
    c.execute(
        "INSERT OR IGNORE INTO assets VALUES(?,?,?,?)",
        params![k, size.width, size.height, bytes],
    )?;
    c.execute("INSERT OR IGNORE INTO unused_assets VALUES(?)", [&k])?;
    Ok(k)
}
pub fn image(c: &Connection, key: &str) -> Result<Vec<u8>> {
    let b: Vec<u8> = c.query_row("SELECT data FROM assets WHERE key=?", [key], |r| r.get(0))?;
    if image_key(&b)? != key {
        return Err("Damaged image".into());
    }
    Ok(b)
}
fn set_archive(c: &Connection, id: &str, on: bool) -> Result<()> {
    let raw = serde_json::to_vec(&document(c, id)?)?;
    let (codec, body) = pack(&raw, on)?;
    if c.execute(
        "UPDATE notes SET archived=?,revision=revision+1 WHERE id=? AND (archived IS NULL)=?",
        params![on.then(now), id, on],
    )? == 0
    {
        return Err("Note unavailable".into());
    }
    c.execute(
        "UPDATE note_documents SET codec=?,bytes=?,body=? WHERE note=?",
        params![codec, raw.len(), body, id],
    )?;
    if on {
        c.execute(
            "DELETE FROM note_search WHERE rowid=(SELECT seq FROM notes WHERE id=?)",
            [id],
        )?;
    } else {
        let mut d = Derived::default();
        derive(&serde_json::from_slice(&raw)?, &mut d, 0)?;
        c.execute(
            "INSERT INTO note_search(rowid,body) SELECT seq,? FROM notes WHERE id=?",
            params![folded(&d.text), id],
        )?;
    }
    Ok(())
}
fn validate_description(text: &str) -> Result<()> {
    if text.chars().count() > 500 || text.contains('\0') {
        return Err("Invalid description".into());
    }
    Ok(())
}
fn set_folder_description(c: &Connection, id: &str, description: &str) -> Result<()> {
    validate_description(description)?;
    if description.is_empty() {
        c.execute("DELETE FROM folder_descriptions WHERE folder=?", [id])?;
    } else {
        c.execute(
            "INSERT INTO folder_descriptions VALUES(?,?)
             ON CONFLICT(folder) DO UPDATE SET description=excluded.description",
            params![id, description],
        )?;
    }
    Ok(())
}
fn set_tag_details(c: &Connection, id: &str, group: Option<&str>, description: &str) -> Result<()> {
    if let Some(name) = group {
        named(name, false)?;
    }
    validate_description(description)?;
    if group.is_none() && description.is_empty() {
        c.execute("DELETE FROM tag_details WHERE tag=?", [id])?;
    } else {
        c.execute(
            "INSERT INTO tag_details VALUES(?,?,?)
             ON CONFLICT(tag) DO UPDATE SET group_name=excluded.group_name,description=excluded.description",
            params![id, group.map(|name| name.nfc().collect::<String>()), description],
        )?;
    }
    Ok(())
}
fn catalog(c: &Connection, r: &Value) -> Result<()> {
    let id = string(&r["id"])?;
    match string(&r["op"])? {
        "folder" => {
            let name = string(&r["name"])?;
            named(name, true)?;
            if id == QUICK {
                if name != "QuickNotes" {
                    return Err("Invalid folder".into());
                }
            } else {
                Uuid::parse_str(id)?;
                c.execute("INSERT INTO folders VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key",params![id,name,key(name)])?;
            }
            if let Some(text) = r.get("description") {
                set_folder_description(c, id, string(text)?.trim())?;
            }
        }
        "removeFolder" => {
            let dest = string(&r["target"])?;
            if id == QUICK || id == dest {
                return Err("Invalid folder".into());
            }

            c.execute("UPDATE notes SET folder=CASE WHEN archived IS NULL THEN ? ELSE 'quicknotes' END,moves=moves+1 WHERE folder=?",params![dest,id])?;
            c.execute(
                "UPDATE templates SET folder=?,revision=revision+1 WHERE folder=?",
                params![dest, id],
            )?;
            c.execute("DELETE FROM folders WHERE id=?", [id])?;
        }
        "tag" => {
            Uuid::parse_str(id)?;
            let name = string(&r["name"])?;
            named(name, false)?;
            c.execute("INSERT INTO tags VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key,color=excluded.color,shade=excluded.shade",params![id,name,key(name),r["color"].as_i64(),r["shade"].as_i64()])?;
            if r.get("group").is_some() || r.get("description").is_some() {
                let (previous_group, previous_text): (Option<String>, String) = c
                    .query_row(
                        "SELECT group_name,description FROM tag_details WHERE tag=?",
                        [id],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )
                    .optional()?
                    .unwrap_or_default();
                let group = match r.get("group") {
                    None => previous_group.as_deref(),
                    Some(Value::Null) => None,
                    Some(name) => Some(string(name)?),
                };
                let text = r
                    .get("description")
                    .map(string)
                    .transpose()?
                    .unwrap_or(&previous_text);
                set_tag_details(c, id, group, text.trim())?;
                groups::configure(c, id, group, r.get("policy"))?;
                workspace::validate_tags(c)?;
            }
        }
        "removeTag" => {
            if id.starts_with("builtin:") {
                return Err("Protected tag".into());
            }
            if c.prepare_cached("SELECT 1 FROM note_sessions WHERE tag=? AND ended IS NULL")?
                .exists([id])?
            {
                return Err("Stop the timer first".into());
            }
            c.execute("DELETE FROM tags WHERE id=?", [id])?;
            groups::prune(c)?;
        }
        _ => return Err("Unknown catalog operation".into()),
    }
    Ok(())
}
fn ids(r: &Value) -> Result<Vec<String>> {
    Ok(serde_json::from_value(r["ids"].clone())?)
}
fn batch(c: &Connection, r: &Value) -> Result<Value> {
    let op = string(&r["op"])?;
    let mut moved = vec![];
    if op == "undo" {
        let entries = r["moves"].as_array().ok_or("Missing moves")?;
        let mut count = 0;
        for m in entries {
            count+=c.execute("UPDATE notes SET folder=?1,moves=moves+1 WHERE id=?2 AND moves=?3 AND archived IS NULL AND EXISTS(SELECT 1 FROM folders WHERE id=?1)",params![string(&m["from"])?,string(&m["id"])?,m["token"].as_i64()])?;
        }
        return Ok(json!(count));
    }
    let ids = ids(r)?;
    if op == "duplicate" {
        let mut map = HashMap::new();
        for id in &ids {
            map.insert(id.clone(), uuid());
        }
        for id in &ids {
            let mut n = query::get(c, id)?;
            n.id = map[id].clone();
            n.title = n.title.chars().take(985).collect::<String>()
                + r["suffix"].as_str().unwrap_or(" (copy)");
            n.pinned = false;
            n.created_at = now();
            n.updated_at = n.created_at.clone();
            transfer::relink(&mut n.content, &mut map, false);
            save(c, &n, true)?;
        }
        return Ok(json!(ids.first().map(|id| &map[id])));
    }
    for id in ids {
        match op {
            "archive" | "unarchive" => set_archive(c, &id, op == "archive")?,
            "move" => {
                let to = string(&r["target"])?;
                let (from, token): (String, i64) = c.query_row(
                    "SELECT folder,moves+1 FROM notes WHERE id=? AND archived IS NULL",
                    [&id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )?;
                if from != to {
                    c.execute(
                        "UPDATE notes SET folder=?,moves=? WHERE id=?",
                        params![to, token, id],
                    )?;
                    moved.push(json!({"id":id,"from":from,"token":token}));
                }
            }
            "pin" => {
                c.execute(
                    "UPDATE notes SET pinned=? WHERE id=? AND archived IS NULL",
                    params![r["value"].as_bool(), id],
                )?;
            }
            "advance" | "resetSprints" => progress::advance(c, &id, r)?,
            "timer" => progress::timer(c, &id, r)?,
            "assign" | "tag" => groups::assign(c, &id, r)?,
            "delete" => {
                let mut stmt = c.prepare_cached("SELECT asset FROM note_assets WHERE note=?")?;
                let keys = stmt
                    .query_map([&id], |row| row.get::<_, String>(0))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                c.execute("DELETE FROM notes WHERE id=?", [id])?;
                for key in keys {
                    c.execute("DELETE FROM assets WHERE key=?1 AND NOT EXISTS(SELECT 1 FROM note_assets WHERE asset=?1) AND NOT EXISTS(SELECT 1 FROM template_assets WHERE asset=?1)",[key])?;
                }
            }
            _ => return Err("Unknown operation".into()),
        }
    }
    Ok(json!(moved))
}
pub fn command(c: &mut Connection, r: Value) -> Result<Value> {
    let op = string(&r["op"])?;
    match op {
        "history" => return progress::history(c, &r),
        "templates" => return workspace::templates(c),
        "templateContent" => {
            let id = string(&r["id"])?;
            if !c
                .prepare_cached("SELECT 1 FROM templates WHERE id=? AND revision=?")?
                .exists(params![id, r["revision"].as_i64()])?
            {
                return Err("Template has changed".into());
            }
            return workspace::content(c, id);
        }
        "overview" => return planner::overview(c, &r),
        "info" => return query::info(c, r["archive"] == true),
        "selection" => {
            let keys = serde_json::to_string(&r["ids"])?;
            let pinned:i64=c.query_row("SELECT count(*) FROM notes WHERE pinned=1 AND id IN(SELECT value FROM json_each(?))",[&keys],|r|r.get(0))?;
            let mut stmt=c.prepare("SELECT tag,count(*) FROM note_tags WHERE note IN (SELECT value FROM json_each(?)) GROUP BY tag")?;
            let mut tags = HashMap::new();
            for row in stmt.query_map([keys], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })? {
                let (id, n) = row?;
                tags.insert(id, n);
            }
            return Ok(json!({"pinned":pinned,"tags":tags}));
        }
        "titles" => {
            let mut values = serde_json::Map::new();
            let mut stmt = c.prepare_cached("SELECT title FROM notes WHERE id=?")?;
            for id in ids(&r)? {
                let title: String = stmt.query_row([&id], |row| row.get(0))?;
                values.insert(id, json!(title));
            }
            return Ok(Value::Object(values));
        }
        "quick" => return query::quick(c, &r),
        "excerpt" => return query::excerpt(c, &r),
        "page" => return query::page(c, &r),
        "get" => {
            let id = string(&r["id"])?;
            if r["optional"] == true && !c.prepare_cached("SELECT 1 FROM notes WHERE id=?")?.exists([id])? {
                return Ok(Value::Null);
            }
            let n = query::get(c, id)?;
            let mut stmt = c.prepare(
                "SELECT key,width,height FROM assets JOIN note_assets ON asset=key WHERE note=?",
            )?;
            let mut dimensions = HashMap::new();
            for result in stmt.query_map([&n.id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    [row.get::<_, u32>(1)?, row.get::<_, u32>(2)?],
                ))
            })? {
                let (k, v) = result?;
                dimensions.insert(k, v);
            }
            return Ok(json!({"note":n,"dimensions":dimensions}));
        }
        "prefs" => {
            return Ok(c
                .query_row("SELECT value FROM preferences", [], |r| {
                    r.get::<_, String>(0)
                })
                .optional()?
                .map(|s| serde_json::from_str(&s))
                .transpose()?
                .unwrap_or(Value::Null))
        }
        "affected" => {
            let ids = serde_json::to_string(&r["ids"])?;
            let count:i64=c.query_row("SELECT count(*) FROM note_links WHERE target IN(SELECT value FROM json_each(?1)) AND source NOT IN(SELECT value FROM json_each(?1))",[ids],|r|r.get(0))?;
            return Ok(json!(count));
        }
        "stats" => {
            let (total,free):(u64,u64)=c.query_row("SELECT page_count*page_size,freelist_count*page_size FROM pragma_page_count,pragma_freelist_count,pragma_page_size",[],|r|Ok((r.get(0)?,r.get(1)?)))?;
            let (docs,images,search):(i64,i64,i64)=c.query_row("SELECT coalesce((SELECT sum(length(body)) FROM note_documents),0),coalesce((SELECT sum(length(data)) FROM assets),0),coalesce((SELECT sum(length(block)) FROM note_search_data),0)+coalesce((SELECT sum(length(c0)) FROM note_search_content),0)",[],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
            return Ok(
                json!({"total":total,"free":free,"docs":docs,"images":images,"search":search}),
            );
        }
        "rebuild" => {
            let tx = c.transaction()?;
            tx.execute("DELETE FROM note_search", [])?;
            {
                let mut s = tx.prepare("SELECT seq,id FROM notes WHERE archived IS NULL")?;
                let mut cursor = s.query([])?;
                while let Some(row) = cursor.next()? {
                    let mut d = Derived::default();
                    let id: String = row.get(1)?;
                    derive(&document(&tx, &id)?, &mut d, 0)?;
                    d.tasks.write(&tx, &id)?;
                    tx.execute(
                        "INSERT INTO note_search(rowid,body) VALUES(?,?)",
                        params![row.get::<_, i64>(0)?, folded(&d.text)],
                    )?;
                }
            }
            tx.commit()?;
            return Ok(Value::Null);
        }
        "optimize" => {
            c.execute_batch("INSERT INTO note_search(note_search) VALUES('optimize');PRAGMA incremental_vacuum;PRAGMA optimize;")?;
            return Ok(Value::Null);
        }
        "idle" => {
            c.execute_batch("PRAGMA incremental_vacuum(64)")?;
            return Ok(Value::Null);
        }
        _ => (),
    }
    let tx = c.transaction()?;
    let result = match op {
        // Install the catalog and guide together. A stale window or a name
        // collision must never overwrite an existing folder, tag or note.
        "starter" => {
            let items = r["items"].as_array().ok_or("Missing starter catalog")?;
            let existing = groups::members(&tx)?;
            for item in items {
                let id = string(&item["id"])?;
                let lookup = match string(&item["op"])? {
                    "folder" if id == QUICK => {
                        if !tx
                            .prepare_cached("SELECT 1 FROM folder_descriptions WHERE folder=?")?
                            .exists([id])?
                        {
                            catalog(&tx, item)?;
                        }
                        continue;
                    }
                    "folder" => "SELECT 1 FROM folders WHERE id=?",
                    "tag" => {
                        if existing.contains_key(&key(string(&item["group"])?)) {
                            return Err("Starter group already exists".into());
                        }
                        "SELECT 1 FROM tags WHERE id=?"
                    }
                    _ => return Err("Invalid starter item".into()),
                };
                if tx.prepare_cached(lookup)?.exists([id])? {
                    return Err("Starter item already exists".into());
                }
                catalog(&tx, item)?;
            }
            let guide: Note = serde_json::from_value(r["note"].clone())?;
            save(&tx, &guide, true)?;
            Value::Null
        }
        "toTemplate" | "toNote" => workspace::convert(&tx, &r, op == "toTemplate")?,
        "saveTemplate" => workspace::save_template(&tx, &r["item"])?,
        "deleteTemplate" => {
            if tx.execute(
                "DELETE FROM templates WHERE id=? AND revision=?",
                params![string(&r["id"])?, r["revision"].as_i64()],
            )? != 1
            {
                return Err("Template changed".into());
            }
            Value::Null
        }
        "preferences" => {
            let value = serde_json::to_string(&r["value"])?;
            if !r["value"].is_object() || value.len() > 65536 {
                return Err("Invalid preferences".into());
            }
            tx.execute("INSERT OR REPLACE INTO preferences VALUES(1,?)", [value])?;
            Value::Null
        }
        "save" | "create" => json!(save(
            &tx,
            &serde_json::from_value(r["note"].clone())?,
            op == "create"
        )?),
        "import" => {
            let notes: Vec<Note> = serde_json::from_value(r["notes"].clone())?;
            for n in notes {
                save(&tx, &n, true)?;
            }
            Value::Null
        }
        "folder" | "removeFolder" | "tag" | "removeTag" => {
            catalog(&tx, &r)?;
            if matches!(op, "tag" | "removeTag") {
                progress::repair(&tx)?;
            }
            if op == "tag" && r["ids"].is_array() {
                batch(&tx, &r)?;
            }
            Value::Null
        }
        _ => batch(&tx, &r)?,
    };
    tx.commit()?;
    Ok(result)
}

#[cfg(test)]
mod tests;
