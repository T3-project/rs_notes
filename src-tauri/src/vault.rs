pub(crate) mod assets;
pub(crate) mod backup;
mod journal;
use crate::i18n::t;
// Only roots selected by the native dialog or the Documents shortcut are accepted.
use crate::{
    storage::{self, Workspace, MAX_SNAPSHOT_BYTES},
    write_atomic,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

type Result<T> = std::result::Result<T, String>;
type Files = BTreeMap<String, String>;
const INDEX: &str = "workspace.json";

#[derive(Serialize, Deserialize, Clone)]
pub(crate) struct Document {
    id: String,
    path: Option<String>,
    markdown: String,
    external: bool,
}

#[derive(Serialize, Deserialize)]
struct Index {
    workspace: Workspace,
    documents: Vec<Document>,
}

#[derive(Serialize)]
pub(crate) struct Loaded {
    index: Option<Index>,
    files: Files,
    upgrading: bool,
}

#[derive(Clone, Serialize, Deserialize)]
struct Location {
    root: PathBuf,
}

#[derive(Serialize)]
pub(crate) struct Status {
    active: Option<PathBuf>,
    suggested: PathBuf,
    populated: bool,
    backup: Option<backup::Info>,
}

pub(crate) struct Vault {
    config: PathBuf,
    suggested: PathBuf,
    session: Mutex<Option<Session>>,
    pending: Mutex<Option<Location>>,
}

struct Session {
    journal: PathBuf,
    writable: bool,
    old_metadata: bool,
    root: PathBuf,
    files: Files,
    index: Option<String>,
    tracked: HashSet<String>,
    external: HashSet<String>,
}

fn io(error: std::io::Error) -> String {
    format!(
        "{}: {error}",
        t("Notes folder error", "Lỗi thư mục ghi chú")
    )
}

fn read(path: &Path, limit: usize) -> Result<String> {
    use std::io::Read;
    let info = fs::symlink_metadata(path).map_err(io)?;
    if !info.is_file() || info.len() > limit as u64 {
        return Err(format!(
            "{}: {}",
            t(
                "File is invalid or too large",
                "Tệp không hợp lệ hoặc quá lớn"
            ),
            path.display()
        ));
    }
    let mut text = String::new();
    fs::File::open(path)
        .map_err(io)?
        .take(limit as u64 + 1)
        .read_to_string(&mut text)
        .map_err(io)?;
    if text.len() > limit {
        return Err(t("Size limit exceeded.", "Vượt dung lượng cho phép.").into());
    }
    Ok(text)
}

fn check_dir(path: &Path) -> Result<()> {
    if !fs::symlink_metadata(path).map_err(io)?.is_dir() {
        return Err(format!(
            "{}: {}",
            t("Expected a directory", "Không phải thư mục thật"),
            path.display()
        ));
    }
    Ok(())
}

fn ensure_dir(path: &Path) -> Result<()> {
    if !path.try_exists().map_err(io)? {
        fs::create_dir(path).map_err(io)?;
    }
    check_dir(path)
}

fn internal(path: &Path) -> bool {
    path.components().any(|c| {
        [".notes", ".rs_notes"]
            .iter()
            .any(|name| c.as_os_str().eq_ignore_ascii_case(name))
    })
}

fn populated(path: &Path) -> Result<bool> {
    Ok(path.try_exists().map_err(io)?
        && fs::read_dir(path)
            .map_err(io)?
            .next()
            .transpose()
            .map_err(io)?
            .is_some())
}

fn check_metadata(root: &Path) -> Result<bool> {
    let old = root.join(".rs_notes");
    let new = root.join(".notes");
    let exists = |path: &Path| match fs::symlink_metadata(path) {
        Ok(_) => check_dir(path).map(|_| true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(io(e)),
    };
    let legacy = exists(&old)?;
    if exists(&new)? && legacy {
        return Err(t(
            "Both .notes and .rs_notes exist. Resolve the conflict before opening.",
            "Có cả .notes và .rs_notes. Hãy xử lý xung đột trước khi mở.",
        )
        .into());
    }
    Ok(legacy)
}

fn verify_images(meta: &Path, workspace: &Workspace) -> Result<()> {
    fn visit(node: &serde_json::Value, keys: &mut HashSet<String>) -> Result<()> {
        if node["type"] == "noteImage" {
            keys.insert(
                node["attrs"]["key"]
                    .as_str()
                    .ok_or("Invalid image key")?
                    .to_owned(),
            );
        }
        if let Some(children) = node["content"].as_array() {
            for child in children {
                visit(child, keys)?;
            }
        }
        Ok(())
    }
    let mut keys = HashSet::new();
    for note in &workspace.notes {
        visit(&note.content, &mut keys)?;
    }
    let dir = meta.join("assets");
    if !keys.is_empty() {
        check_dir(&dir)?;
    }
    for key in keys {
        assets::read(&dir, &key)?;
    }
    Ok(())
}

fn scan(
    dir: &Path,
    prefix: &str,
    files: &mut Files,
    remaining: &mut usize,
    depth: usize,
) -> Result<()> {
    if depth > 32 {
        return Err(t(
            "Folders are nested more than 32 levels deep.",
            "Cấu trúc thư mục sâu quá 32 cấp.",
        )
        .into());
    }
    for entry in fs::read_dir(dir).map_err(io)? {
        let entry = entry.map_err(io)?;
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if depth > 0 && matches!(name.to_ascii_lowercase().as_str(), ".notes" | ".rs_notes") {
            return Err(t(
                "Another library is nested inside this folder.",
                "Thư mục này chứa một kho con.",
            )
            .into());
        }
        if name.starts_with('.') {
            continue;
        }
        let kind = entry.file_type().map_err(io)?;
        let relative = format!("{prefix}{name}");
        if kind.is_dir() {
            scan(
                &entry.path(),
                &format!("{relative}/"),
                files,
                remaining,
                depth + 1,
            )?;
        } else if depth > 0 && kind.is_file() && name.to_lowercase().ends_with(".md") {
            if files.len() >= 20_000 {
                return Err(t(
                    "More than 20,000 notes found.",
                    "Vượt giới hạn 20.000 ghi chú.",
                )
                .into());
            }
            let text = read(&entry.path(), *remaining)?;
            *remaining -= text.len();
            files.insert(relative, text);
        }
    }
    Ok(())
}

fn note_path(root: &Path, relative: &str, create: bool) -> Result<PathBuf> {
    if !relative.contains('/')
        || relative.matches('/').count() > 32
        || !relative.to_lowercase().ends_with(".md")
    {
        return Err(t("Expected a Markdown file.", "Cần tệp Markdown.").into());
    }
    let mut path = root.to_owned();
    let mut parts = relative.split('/').peekable();
    while let Some(part) = parts.next() {
        if part.is_empty()
            || part.starts_with('.')
            || part.contains(['\\', ':'])
            || part.ends_with(['.', ' '])
        {
            return Err(format!(
                "{}: {part}",
                t("Invalid file name", "Tên tệp không hợp lệ")
            ));
        }
        path.push(part);
        if parts.peek().is_some() {
            if create {
                ensure_dir(&path)?;
            } else {
                check_dir(&path)?;
            }
        }
    }
    Ok(path)
}

fn create_new(path: &Path, content: &str) -> Result<()> {
    let mut file = tempfile::NamedTempFile::new_in(path.parent().unwrap()).map_err(io)?;
    file.write_all(content.as_bytes()).map_err(io)?;
    file.as_file().sync_all().map_err(io)?;
    file.persist_noclobber(path).map_err(|e| io(e.error))?;
    Ok(())
}

impl Vault {
    pub fn new(data: PathBuf, suggested: PathBuf) -> Self {
        Self {
            config: data.join("vault.json"),
            suggested,
            session: Mutex::new(None),
            pending: Mutex::new(None),
        }
    }

    fn location(&self) -> Result<Option<Location>> {
        if let Some(pending) = self.pending.lock().map_err(|e| e.to_string())?.clone() {
            return Ok(Some(pending));
        }
        if !self.config.try_exists().map_err(io)? {
            return Ok(None);
        }
        serde_json::from_str(&read(&self.config, 65536)?)
            .map(Some)
            .map_err(|e| e.to_string())
    }

    fn choose(&self, root: PathBuf) -> Result<()> {
        let mut session = self.session.lock().map_err(|e| e.to_string())?;
        check_dir(&root)?;
        let root = root.canonicalize().map_err(io)?;
        check_dir(&root)?;
        let app = self.config.parent().unwrap();
        fs::create_dir_all(app).map_err(io)?;
        check_dir(app)?;
        let data = app.canonicalize().map_err(io)?;
        let previous = data.with_file_name("dev.moc.notes");
        if internal(&root)
            || root.starts_with(&data)
            || root.starts_with(previous)
            || data.starts_with(&root)
        {
            return Err(t(
                "Choose a folder outside app data.",
                "Chọn thư mục tách biệt với dữ liệu ứng dụng.",
            )
            .into());
        }
        for ancestor in root.ancestors().skip(1) {
            if ancestor.join(".notes").is_dir() || ancestor.join(".rs_notes").is_dir() {
                return Err(t(
                    "Nested libraries are not supported.",
                    "Không thể đặt kho bên trong kho khác.",
                )
                .into());
            }
        }
        check_metadata(&root)?;
        tempfile::NamedTempFile::new_in(&root).map_err(io)?;
        *self.pending.lock().map_err(|e| e.to_string())? = Some(Location { root });
        *session = None;
        Ok(())
    }

    pub(crate) fn export(&self, path: &Path, content: &str) -> Result<()> {
        // Serialize the destination check and write with autosave. Resolve the
        // parent too, since a folder selected in the dialog can be an alias.
        let session = self.session.lock().map_err(|e| e.to_string())?;
        let parent = path
            .parent()
            .ok_or("Missing export directory")?
            .canonicalize()
            .map_err(io)?;
        let name = path.file_name().ok_or("Missing export filename")?;
        let internal = internal(&parent)
            || name.eq_ignore_ascii_case(".notes")
            || name.eq_ignore_ascii_case(".rs_notes");
        let app = self.config.parent().unwrap().canonicalize().map_err(io)?;
        let app_file =
            parent.starts_with(&app) || parent.starts_with(app.with_file_name("dev.moc.notes"));
        let in_vault = session
            .as_ref()
            .is_some_and(|s| parent.starts_with(&s.root));
        let markdown = path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("md"));
        if internal || app_file || (in_vault && markdown && path.try_exists().map_err(io)?) {
            return Err(t(
                "Choose another file. This file is managed by Notes.",
                "Tệp này do Notes quản lý. Hãy chọn tệp khác.",
            )
            .into());
        }
        if in_vault && markdown {
            create_new(path, content)
        } else {
            write_atomic(path, content)
        }
    }

    #[cfg(test)]
    fn load(&self) -> Result<Loaded> {
        let data = self.preview()?;
        self.confirm("{}")?;
        if data.index.is_none() && data.files.is_empty() {
            let empty = Workspace {
                version: 1,
                folders: vec![],
                notes: vec![],
                tags: vec![],
            };
            self.session
                .lock()
                .unwrap()
                .as_mut()
                .unwrap()
                .save(empty, vec![])?;
        }
        self.finish_open()?;
        Ok(data)
    }

    fn confirm(&self, preferences: &str) -> Result<backup::Info> {
        let mut guard = self.session.lock().map_err(|e| e.to_string())?;
        let session = guard.as_mut().ok_or("No preview")?;
        session.verify_source()?;
        let info = self.protect(session, preferences)?;
        session.verify_source()?;
        let meta = session.root.join(".notes");
        if session.old_metadata {
            // Renaming is atomic. An unopened, verified snapshot identifies
            // the upgrade if we exit before the normal journal commits.
            if meta.try_exists().map_err(io)? {
                return Err("Metadata conflict".into());
            }
            fs::rename(session.root.join(".rs_notes"), &meta).map_err(io)?;
            backup::sync_dir(&session.root)?;
            session.old_metadata = false;
        }
        ensure_dir(&meta)?;
        tempfile::NamedTempFile::new_in(&meta).map_err(io)?;
        session.writable = true;
        Ok(info)
    }

    // A failed reconciliation must leave the previous persistent selection intact.
    fn finish_open(&self) -> Result<()> {
        let guard = self.session.lock().map_err(|e| e.to_string())?;
        let session = guard
            .as_ref()
            .filter(|s| s.writable)
            .ok_or("Unconfirmed workspace")?;
        let mut pending = self.pending.lock().map_err(|e| e.to_string())?;
        let marker = self.snapshot_path(&session.root)?.join("opened");
        let first = !marker.try_exists().map_err(io)?;
        if first || pending.is_some() {
            session.verify_source()?;
        }
        if first {
            let encoded = session.index.as_deref().ok_or("Missing workspace index")?;
            let index: Index = serde_json::from_str(encoded).map_err(|e| e.to_string())?;
            index.workspace.validate()?;
            validate_documents(&index.workspace, &index.documents)?;
            verify_images(&session.root.join(".notes"), &index.workspace)?;
            create_new(&marker, "v2")?;
            backup::sync_dir(marker.parent().unwrap())?;
        }
        if let Some(location) = pending.as_ref() {
            write_atomic(
                &self.config,
                &serde_json::to_string(location).map_err(|e| e.to_string())?,
            )?;
            *pending = None;
        }
        Ok(())
    }

    fn preview(&self) -> Result<Loaded> {
        let mut session = self.session.lock().map_err(|e| e.to_string())?;
        *session = None;
        let location = self
            .location()?
            .ok_or(t("No folder selected.", "Chưa chọn thư mục."))?;
        let root = location.root;
        check_dir(&root)?;
        let old_metadata = check_metadata(&root)?;
        if old_metadata && self.pending.lock().map_err(|e| e.to_string())?.is_none() {
            return Err(t(
                "Open this older library explicitly.",
                "Hãy chủ động mở kho cũ này.",
            )
            .into());
        }
        let meta = root.join(if old_metadata { ".rs_notes" } else { ".notes" });
        if meta.try_exists().map_err(io)? {
            check_dir(&meta)?;
        } else if self.pending.lock().map_err(|e| e.to_string())?.is_none() {
            return Err(t(
                "Missing library metadata.",
                "Thiếu thư mục dữ liệu ghi chú.",
            )
            .into());
        }
        let journal = self.snapshot_path(&root)?.join("pending.json");
        if old_metadata {
            let old_journal = self
                .config
                .parent()
                .unwrap()
                .with_file_name("dev.moc.notes")
                .join("upgrade-0.2.0")
                .join(journal.parent().unwrap().file_name().unwrap())
                .join("pending.json");
            if old_journal.try_exists().map_err(io)? || journal.try_exists().map_err(io)? {
                return Err(t(
                    "Unfinished write. Recover the journal with the previous version first.",
                    "Có giao dịch dở dang. Hãy phục hồi bằng phiên bản cũ rồi nâng cấp.",
                )
                .into());
            }
        } else {
            journal::recover(&root, &journal)?;
        }
        let upgrading = old_metadata || self.resuming_upgrade(&root)?;
        let path = meta.join(INDEX);
        let raw = if path.try_exists().map_err(io)? {
            Some(read(&path, MAX_SNAPSHOT_BYTES * 3)?)
        } else {
            None
        };
        if raw.is_none() && (upgrading || self.requires_index(&root)?) {
            return Err(t(
                "The previous index is missing. Restore a copy.",
                "Thiếu chỉ mục cũ. Hãy khôi phục bản sao.",
            )
            .into());
        }
        let index: Option<Index> = raw
            .as_ref()
            .map(|s| serde_json::from_str(s))
            .transpose()
            .map_err(|e| {
                format!(
                    "{}: {e}",
                    t(
                        "Could not read the index. Your files are intact",
                        "Không đọc được chỉ mục, các tệp vẫn được giữ nguyên"
                    )
                )
            })?;
        if let Some(index) = &index {
            index.workspace.validate_index(upgrading)?;
            if upgrading {
                verify_images(&meta, &index.workspace)?;
            }
            if serde_json::to_vec(&index.workspace)
                .map_err(|e| e.to_string())?
                .len()
                > MAX_SNAPSHOT_BYTES
            {
                return Err(t("Workspace exceeds 64 MiB.", "Thư viện vượt 64 MiB.").into());
            }
            validate_paths(&index.workspace, &index.documents, upgrading)?;
        }
        let mut files = Files::new();
        let mut remaining = MAX_SNAPSHOT_BYTES;
        scan(&root, "", &mut files, &mut remaining, 0)?;
        let documents = index.iter().flat_map(|i| i.documents.iter());
        let tracked = documents
            .clone()
            .filter_map(|doc| doc.path.clone())
            .collect();
        let external = documents
            .filter_map(|doc| {
                let path = doc.path.as_ref()?;
                (doc.external || files.get(path) != Some(&doc.markdown)).then(|| path.clone())
            })
            .collect();
        *session = Some(Session {
            journal,
            writable: false,
            old_metadata,
            tracked,
            external,
            root,
            index: raw,
            files: files.clone(),
        });
        Ok(Loaded {
            index,
            files,
            upgrading,
        })
    }
}

// Validate both directions before trusting an index read from disk. A broken
// mapping must never turn into a rename or deletion during reconciliation.
fn validate_documents(workspace: &Workspace, documents: &[Document]) -> Result<()> {
    validate_paths(workspace, documents, false)
}

fn validate_paths(workspace: &Workspace, documents: &[Document], upgrading: bool) -> Result<()> {
    let mut remaining: BTreeMap<_, _> = workspace.notes.iter().map(|n| (&n.id, n)).collect();
    let mut paths = HashSet::new();
    let mut size = 0;
    for doc in documents {
        let note = remaining.remove(&doc.id).ok_or(t(
            "Invalid note ID in index.",
            "Mã ghi chú trong chỉ mục không hợp lệ.",
        ))?;
        if doc.path.is_none() != note.deleted_at.is_some() {
            return Err(t("Invalid file index.", "Chỉ mục tệp không hợp lệ.").into());
        }
        if let Some(path) = &doc.path {
            let loose = upgrading && note.folder_id == "rs_notes-root";
            if loose == path.contains('/')
                || path.matches('/').count() > 32
                || path.split('/').any(|part| {
                    part.is_empty() || part.starts_with('.') || part.contains(['\\', ':'])
                })
                || !path.to_lowercase().ends_with(".md")
            {
                return Err(t(
                    "Invalid index path.",
                    "Đường dẫn trong chỉ mục không hợp lệ.",
                )
                .into());
            }
            if !paths.insert(path.to_lowercase()) {
                return Err(t("Duplicate file path.", "Trùng đường dẫn.").into());
            }
            size += doc.markdown.len();
        }
    }
    if !remaining.is_empty() || size > MAX_SNAPSHOT_BYTES {
        return Err(t(
            "Files are missing or the library exceeds 64 MiB.",
            "Thiếu tệp hoặc thư viện vượt 64 MiB.",
        )
        .into());
    }
    Ok(())
}

fn sync_parents(root: &Path, file: &Path) -> Result<()> {
    for dir in file.ancestors().skip(1) {
        backup::sync_dir(dir)?;
        if dir == root {
            break;
        }
    }
    Ok(())
}

impl Session {
    fn apply_changes(&mut self, notes: Vec<storage::Note>, documents: Vec<Document>) -> Result<()> {
        let mut data: Index = serde_json::from_str(self.index.as_deref().ok_or("No index")?)
            .map_err(|e| e.to_string())?;
        let count = notes.len();
        if documents.len() != count {
            return Err("Missing or duplicate document".into());
        }
        let mut edits: BTreeMap<_, _> = notes.into_iter().map(|n| (n.id.clone(), n)).collect();
        let mut docs: BTreeMap<_, _> = documents.into_iter().map(|d| (d.id.clone(), d)).collect();
        if edits.len() != count || !edits.keys().eq(docs.keys()) {
            return Err("Invalid change set".into());
        }
        for note in &mut data.workspace.notes {
            if let Some(edit) = edits.remove(&note.id) {
                *note = edit;
            }
        }
        for doc in &mut data.documents {
            if let Some(edit) = docs.remove(&doc.id) {
                *doc = edit;
            }
        }
        if !edits.is_empty() || !docs.is_empty() {
            return Err("Unknown change target".into());
        }
        self.save(data.workspace, data.documents)
    }

    // Resolve the exact directory from the acknowledged index, never a path
    // passed by the webview. Folder names can differ from on-disk names.
    fn removed_directory(&self, id: &str, next: &Workspace) -> Option<String> {
        if id == "rs_notes-root" || next.folders.iter().any(|f| f.id == id) {
            return None;
        }
        let index: Index = serde_json::from_str(self.index.as_ref()?).ok()?;
        let folder = index.workspace.folders.iter().find(|f| f.id == id)?;
        let members: HashSet<_> = index
            .workspace
            .notes
            .iter()
            .filter(|n| n.folder_id == id && n.deleted_at.is_none())
            .map(|n| &n.id)
            .collect();
        let mut dirs = HashSet::new();
        for doc in &index.documents {
            if members.contains(&doc.id) {
                dirs.insert(doc.path.as_deref()?.rsplit_once('/')?.0);
            }
        }
        if dirs.len() > 1 {
            return None;
        }
        let folder_path = dirs.into_iter().next().unwrap_or(&folder.name);
        if next
            .folders
            .iter()
            .any(|f| f.name.to_lowercase() == folder_path.to_lowercase())
        {
            return None;
        }
        Some(folder_path.to_owned())
    }

    fn remove_empty_directory(&self, dir: &str) -> bool {
        if check_dir(&self.root).is_err() || dir.is_empty() || dir.matches('/').count() >= 32 {
            return false;
        }
        let mut path = self.root.clone();
        for part in dir.split('/') {
            if part.is_empty()
                || part.starts_with('.')
                || part.contains(['\\', ':'])
                || part.ends_with(['.', ' '])
            {
                return false;
            }
            path.push(part);
            match fs::symlink_metadata(&path) {
                Ok(info) if info.is_dir() => (),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => return true,
                _ => return false,
            }
        }
        // Atomic empty-only removal protects untracked files and subfolders.
        fs::remove_dir(&path).is_ok() && backup::sync_dir(path.parent().unwrap()).is_ok()
    }

    fn verify_source(&self) -> Result<()> {
        if check_metadata(&self.root)? != self.old_metadata {
            return Err("Metadata changed".into());
        }
        let path = self
            .root
            .join(if self.old_metadata {
                ".rs_notes"
            } else {
                ".notes"
            })
            .join(INDEX);
        let raw = if path.try_exists().map_err(io)? {
            Some(read(&path, MAX_SNAPSHOT_BYTES * 3)?)
        } else {
            None
        };
        let mut files = Files::new();
        let mut remaining = MAX_SNAPSHOT_BYTES;
        scan(&self.root, "", &mut files, &mut remaining, 0)?;
        if raw != self.index || files != self.files {
            return Err(t(
                "The library changed. Retry opening.",
                "Thư viện vừa thay đổi. Hãy mở lại.",
            )
            .into());
        }
        Ok(())
    }

    fn save(&mut self, workspace: Workspace, documents: Vec<Document>) -> Result<()> {
        if !self.writable {
            return Err("Unconfirmed workspace".into());
        }
        workspace.validate()?;
        if serde_json::to_vec(&workspace)
            .map_err(|e| e.to_string())?
            .len()
            > MAX_SNAPSHOT_BYTES
        {
            return Err(t("Data exceeds 64 MiB.", "Dữ liệu vượt 64 MiB.").into());
        }
        let meta = self.root.join(".notes");
        check_dir(&self.root)?;
        check_dir(&meta)?;
        check_metadata(&self.root)?;
        let index_path = meta.join(INDEX);
        validate_documents(&workspace, &documents)?;
        let next: Files = documents
            .iter()
            .filter_map(|doc| {
                doc.path
                    .as_ref()
                    .map(|path| (path.clone(), doc.markdown.clone()))
            })
            .collect();
        let next_external = documents
            .iter()
            .filter(|doc| doc.external)
            .filter_map(|doc| doc.path.clone())
            .collect();
        let encoded = serde_json::to_string(&Index {
            workspace,
            documents,
        })
        .map_err(|e| e.to_string())?;
        if encoded.len() > MAX_SNAPSHOT_BYTES * 3 {
            return Err(t("The index is too large.", "Chỉ mục quá lớn.").into());
        }
        let conflict = |name: &str| {
            format!(
                "{name} {}",
                t(
                    "changed outside the app. Export a copy before reopening the folder.",
                    "đã thay đổi bên ngoài. Xuất bản sao trước khi mở lại thư mục.",
                )
            )
        };
        if index_path.try_exists().map_err(io)? != self.index.is_some()
            || self
                .index
                .as_ref()
                .is_some_and(|old| read(&index_path, MAX_SNAPSHOT_BYTES * 3).as_ref() != Ok(old))
        {
            return Err(conflict(INDEX));
        }
        // A stale autosave after a scan must not resurrect a tracked file.
        for name in next.keys() {
            if self.tracked.contains(name) && !self.files.contains_key(name) {
                return Err(conflict(name));
            }
        }
        // An unrelated Markdown file must be indexed unchanged before the
        // application can move, replace or trash it.
        for (path, old) in &self.files {
            if !self.tracked.contains(path) && next.get(path) != Some(old) {
                return Err(conflict(path));
            }
        }
        // Check the entire change set before touching any live document.
        for (name, old) in &self.files {
            if next.get(name) == Some(old) {
                continue;
            }
            let path = note_path(&self.root, name, false)?;
            if read(&path, MAX_SNAPSHOT_BYTES).as_ref() != Ok(old) {
                return Err(conflict(name));
            }
        }
        // Save external sources before the first edit. The editor supports a
        // subset of Markdown, so serialization can normalize unknown syntax.
        for name in &self.external {
            let Some(old) = self.files.get(name) else {
                continue;
            };
            if next.get(name) == Some(old) {
                continue;
            }
            let originals = meta.join("originals");
            ensure_dir(&originals)?;
            let mut backup = tempfile::Builder::new()
                .prefix("source-")
                .suffix(".md")
                .tempfile_in(&originals)
                .map_err(io)?;
            backup.write_all(old.as_bytes()).map_err(io)?;
            backup.as_file().sync_all().map_err(io)?;
            backup.keep().map_err(|e| io(e.error))?;
            backup::sync_dir(&originals)?;
            backup::sync_dir(&meta)?;
        }
        journal::prepare(self, &next, &encoded)?;
        let result = (|| {
            for (name, text) in &next {
                if self.files.contains_key(name) {
                    continue;
                }
                let path = note_path(&self.root, name, true)?;
                create_new(&path, text)?;
                sync_parents(&self.root, &path)?;
            }
            for (name, old) in &self.files {
                if next.get(name) == Some(old) {
                    continue;
                }
                let path = note_path(&self.root, name, false)?;
                if read(&path, MAX_SNAPSHOT_BYTES).as_ref() != Ok(old) {
                    return Err(conflict(name));
                }
                if let Some(text) = next.get(name) {
                    write_atomic(&path, text)?;
                } else {
                    fs::remove_file(&path).map_err(io)?;
                }
                sync_parents(&self.root, &path)?;
            }
            if let Some(old) = &self.index {
                if read(&index_path, MAX_SNAPSHOT_BYTES * 3).as_ref() != Ok(old) {
                    return Err(conflict(INDEX));
                }
                write_atomic(&index_path, &encoded)
            } else {
                create_new(&index_path, &encoded)
            }
        })();
        if let Err(error) = result {
            journal::recover(&self.root, &self.journal)?;
            return Err(error);
        }
        backup::sync_dir(&meta)?;
        journal::clear(&self.journal)?;
        self.tracked = next.keys().cloned().collect();
        self.external = next_external;
        self.files = next;
        self.index = Some(encoded);
        Ok(())
    }
}

#[tauri::command]
pub(crate) fn read_preferences(vault: State<'_, Vault>) -> Result<Option<String>> {
    let path = vault.config.with_file_name("preferences.json");
    if !path.try_exists().map_err(io)? {
        return Ok(None);
    }
    read(&path, 65536).map(Some)
}

#[tauri::command]
pub(crate) fn save_preferences(vault: State<'_, Vault>, preferences: String) -> Result<()> {
    if preferences.len() > 65536
        || !serde_json::from_str::<serde_json::Value>(&preferences).is_ok_and(|v| v.is_object())
    {
        return Err("Invalid preferences".into());
    }
    write_atomic(
        &vault.config.with_file_name("preferences.json"),
        &preferences,
    )
}

#[tauri::command]
pub(crate) fn vault_status(vault: State<'_, Vault>) -> Result<Status> {
    let active = vault.location()?.map(|l| l.root);
    Ok(Status {
        backup: active
            .as_deref()
            .and_then(|root| vault.snapshot_info(root).ok().flatten()),
        active,
        suggested: vault.suggested.clone(),
        populated: populated(&vault.suggested).unwrap_or(true),
    })
}

#[tauri::command]
pub(crate) async fn choose_vault(
    app: tauri::AppHandle,
    suggested: bool,
    existing: bool,
) -> Result<bool> {
    tauri::async_runtime::spawn_blocking(move || {
        let vault = app.state::<Vault>();
        let root = if suggested {
            fs::create_dir_all(&vault.suggested).map_err(io)?;
            vault.suggested.clone()
        } else {
            let mut dialog = app
                .dialog()
                .file()
                .set_title(t("Choose your notes folder", "Chọn thư mục ghi chú"));
            if let Some(window) = app.get_webview_window("main") {
                dialog = dialog.set_parent(&window);
            }
            let Some(folder) = dialog.blocking_pick_folder() else {
                return Ok(false);
            };
            folder.into_path().map_err(|e| e.to_string())?
        };
        if !existing && populated(&root)? {
            return Err(t("This folder contains data. Open it as an existing library or choose an empty folder.", "Thư mục đã có dữ liệu. Hãy mở kho đã có hoặc chọn thư mục trống.").into());
        }
        vault.choose(root)?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn load_workspace(app: tauri::AppHandle) -> Result<Loaded> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Vault>().preview())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn confirm_workspace(
    app: tauri::AppHandle,
    preferences: String,
) -> Result<backup::Info> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Vault>().confirm(&preferences))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn finish_open(app: tauri::AppHandle) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Vault>().finish_open())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn restore_backup(app: tauri::AppHandle) -> Result<Option<PathBuf>> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = app
            .dialog()
            .file()
            .set_title(t("Restore a copy inside…", "Tạo bản khôi phục trong…"))
            .blocking_pick_folder()
        else {
            return Ok(None);
        };
        let vault = app.state::<Vault>();
        let _guard = vault.session.lock().map_err(|e| e.to_string())?;
        let location = vault.location()?.ok_or("No library")?;
        vault
            .restore_copy(
                &location.root,
                &folder.into_path().map_err(|e| e.to_string())?,
            )
            .map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn external_changes(app: tauri::AppHandle) -> Result<bool> {
    tauri::async_runtime::spawn_blocking(move || {
        let vault = app.state::<Vault>();
        let guard = vault.session.lock().map_err(|e| e.to_string())?;
        Ok(guard
            .as_ref()
            .is_some_and(|s| s.writable && s.verify_source().is_err()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn save_changes(
    app: tauri::AppHandle,
    notes: Vec<storage::Note>,
    documents: Vec<Document>,
) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let vault = app.state::<Vault>();
        let mut guard = vault.session.lock().map_err(|e| e.to_string())?;
        let s = guard.as_mut().ok_or("Missing session")?;
        s.apply_changes(notes, documents)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn save_workspace(
    app: tauri::AppHandle,
    workspace: Workspace,
    documents: Vec<Document>,
    remove_folder_id: Option<String>,
) -> Result<bool> {
    tauri::async_runtime::spawn_blocking(move || {
        let vault = app.state::<Vault>();
        let mut guard = vault.session.lock().map_err(|e| e.to_string())?;
        let session = guard
            .as_mut()
            .ok_or(t("Reopen the notes folder.", "Hãy mở lại thư mục."))?;
        let directory = remove_folder_id
            .as_ref()
            .and_then(|id| session.removed_directory(id, &workspace));
        session.save(workspace, documents)?;
        Ok(remove_folder_id.is_none()
            || directory.is_some_and(|dir| session.remove_empty_directory(&dir)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample() -> Workspace {
        serde_json::from_value(json!({
            "version": 1, "folders":[{"id":"a","name":"Thử"}],
            "notes":[{"id":"1","folderId":"a","title":"Ví dụ","content":{"type":"doc"},
                "plainText":"", "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z",
                "pinned":true, "deletedAt":null}]
        })).unwrap()
    }

    fn doc(path: &str, text: &str) -> Document {
        Document {
            id: "1".into(),
            path: Some(path.into()),
            markdown: text.into(),
            external: false,
        }
    }

    fn vault_at(dir: &Path) -> Vault {
        let vault = Vault::new(dir.join("app"), dir.join("notes"));
        assert!(vault.location().unwrap().is_none());
        fs::create_dir(&vault.suggested).unwrap();
        vault.choose(vault.suggested.clone()).unwrap();
        vault.load().unwrap();
        vault
    }

    #[test]
    fn empty_vault_reopens_without_loose_files_or_built_in_folders() {
        let tmp = tempfile::tempdir().unwrap();
        let vault = vault_at(tmp.path());
        let root = vault.suggested.clone();
        fs::write(root.join("Ngoài.md"), "ngoài").unwrap();
        for _ in 0..3 {
            let reopened = Vault::new(tmp.path().join("app"), root.clone());
            let data = reopened.load().unwrap();
            let w = data.index.unwrap().workspace;
            assert!(w.folders.is_empty() && w.notes.is_empty() && w.tags.is_empty());
            assert!(data.files.is_empty());
            assert!(
                !root.join(".notes/assets").exists() && !root.join(".notes/originals").exists()
            );
            assert_eq!(fs::read_to_string(root.join("Ngoài.md")).unwrap(), "ngoài");
        }
        for path in ["Ngoài.md", ".notes/x.md", ".rs_notes/x.md"] {
            assert!(note_path(&root, path, true).is_err());
        }
    }

    #[cfg(unix)]
    #[test]
    fn read_only_choice_and_metadata_conflict_leave_previous_location_intact() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = tempfile::tempdir().unwrap();
        let vault = vault_at(tmp.path());
        let old = fs::read(&vault.config).unwrap();
        let root = tmp.path().join("second");
        fs::create_dir(&root).unwrap();
        fs::set_permissions(&root, fs::Permissions::from_mode(0o500)).unwrap();
        assert!(vault.choose(root.clone()).is_err());
        fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).unwrap();
        for name in [".notes", ".rs_notes"] {
            fs::create_dir(root.join(name)).unwrap();
            let path = root.join(name).join(INDEX);
            assert!(vault.export(&path, "unwanted").is_err());
            assert!(!path.exists());
        }
        assert!(vault
            .choose(root.clone())
            .unwrap_err()
            .contains(".rs_notes"));
        assert_eq!(fs::read(&vault.config).unwrap(), old);
        assert!(root.join(".notes").exists() && root.join(".rs_notes").exists());
    }

    #[test]
    fn explicit_upgrade_checks_assets_and_resumes_after_metadata_rename() {
        use sha2::{Digest, Sha256};
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("old");
        let meta = root.join(".rs_notes");
        fs::create_dir_all(meta.join("assets")).unwrap();
        fs::create_dir_all(root.join("Thử")).unwrap();
        let bytes = b"\x89PNG\r\n\x1a\nold";
        let key = format!("{}.png", backup::hex(&Sha256::digest(bytes)));
        let mut workspace = sample();
        workspace.tags.push(storage::Tag {
            id: "t".into(),
            name: "Lịch".into(),
            color: 4,
            shade: None,
        });
        workspace.notes[0].tag_ids.push("t".into());
        workspace.notes[0].content = json!({"type":"doc","content":[{"type":"paragraph","content":[
            {"type":"noteLink","attrs":{"id":"2","label":"Đích"}},
            {"type":"noteImage","attrs":{"key":key,"caption":"ảnh","width":50}}]}]});
        let mut trash = workspace.notes[0].clone();
        trash.id = "2".into();
        trash.deleted_at = Some(trash.created_at.clone());
        workspace.notes.push(trash);
        let text = format!("![ảnh](../.rs_notes/assets/{key} \"50%\")");
        let path = "Thử/Kế hoạch.md";
        let index = Index {
            workspace: workspace.clone(),
            documents: vec![
                doc(path, &text),
                Document {
                    id: "2".into(),
                    path: None,
                    markdown: text.clone(),
                    external: false,
                },
            ],
        };
        let raw = serde_json::to_string(&index).unwrap();
        fs::write(meta.join(INDEX), &raw).unwrap();
        fs::write(root.join(path), &text).unwrap();
        fs::write(root.join("loose.md"), &text).unwrap();
        let app = tmp.path().join("Notes");
        let vault = Vault::new(app.clone(), root.clone());
        assert!(vault.location().unwrap().is_none());
        vault.choose(root.clone()).unwrap();
        assert!(vault.preview().is_err());
        assert!(!vault.snapshot_path(&root).unwrap().exists());
        fs::write(meta.join("assets").join(&key), bytes).unwrap();
        let old_journal = tmp
            .path()
            .join("dev.moc.notes/upgrade-0.2.0")
            .join(vault.snapshot_path(&root).unwrap().file_name().unwrap())
            .join("pending.json");
        fs::create_dir_all(old_journal.parent().unwrap()).unwrap();
        fs::write(&old_journal, "unresolved").unwrap();
        assert!(vault.preview().is_err());
        assert_eq!(fs::read_to_string(&old_journal).unwrap(), "unresolved");
        fs::remove_file(old_journal).unwrap();
        assert!(vault.preview().unwrap().upgrading);
        let info = vault.confirm("{}").unwrap();
        assert_eq!(
            fs::read_to_string(info.path.join("payload/vault/.rs_notes/workspace.json")).unwrap(),
            raw
        );
        assert!(!meta.exists() && !vault.config.exists());
        drop(vault);
        let vault = Vault::new(app, root.clone());
        vault.choose(root.clone()).unwrap();
        assert!(vault.preview().unwrap().upgrading);
        vault.confirm("{}").unwrap();
        let mut documents = index.documents;
        for d in &mut documents {
            d.markdown = d.markdown.replace(".rs_notes/", ".notes/");
        }
        vault
            .session
            .lock()
            .unwrap()
            .as_mut()
            .unwrap()
            .save(workspace.clone(), documents)
            .unwrap();
        vault.finish_open().unwrap();
        let data = vault.load().unwrap();
        assert!(!data.upgrading);
        assert_eq!(data.index.unwrap().workspace, workspace);
        assert_eq!(data.files[path], text.replace(".rs_notes/", ".notes/"));
        assert_eq!(fs::read_to_string(root.join("loose.md")).unwrap(), text);
        let copy = vault.restore_copy(&root, tmp.path()).unwrap();
        assert_eq!(
            fs::read_to_string(copy.join("vault/.rs_notes/workspace.json")).unwrap(),
            raw
        );
    }

    #[test]
    fn directory_cleanup_is_scoped_and_empty_only() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        let mut guard = vault.session.lock().unwrap();
        let session = guard.as_mut().unwrap();
        session
            .save(sample(), vec![doc("Thử/a.md", "hello")])
            .unwrap();
        let mut next = sample();
        next.notes.clear();
        next.folders.clear();
        assert!(session.removed_directory("rs_notes-root", &next).is_none());
        let path = session.removed_directory("a", &next).unwrap();
        assert!(!session.remove_empty_directory(&path));
        session.save(next, vec![]).unwrap();
        let hidden = session.root.join("Thử/.keep");
        fs::write(&hidden, "preserve").unwrap();
        assert!(!session.remove_empty_directory(&path));
        assert!(!session.remove_empty_directory(".notes"));
        assert!(!session.remove_empty_directory("../notes"));
        assert!(hidden.exists());
        fs::remove_file(hidden).unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(session.root.join("Thử"), session.root.join("alias"))
                .unwrap();
            assert!(!session.remove_empty_directory("alias"));
        }
        assert!(session.remove_empty_directory(&path));
        assert!(!session.root.join("Thử").exists());
    }

    #[test]
    fn export_preserves_library_and_private_files() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        let note = vault.suggested.join("Note.MD");
        vault.export(&note, "original").unwrap();
        let index = vault.suggested.join(".notes/workspace.json");
        let before = fs::read(&vault.config).unwrap();
        for path in [
            &note,
            &index,
            &vault.config,
            &vault.config.with_file_name("moc-notes.sqlite3"),
        ] {
            assert!(vault.export(path, "overwrite").is_err());
        }
        #[cfg(unix)]
        {
            let alias = dir.path().join("alias");
            std::os::unix::fs::symlink(&vault.suggested, &alias).unwrap();
            assert!(vault.export(&alias.join("Note.MD"), "overwrite").is_err());
        }
        assert_eq!(fs::read_to_string(note).unwrap(), "original");
        assert_eq!(fs::read(&vault.config).unwrap(), before);
        assert!(index.exists());
        let backup = vault.suggested.join("backup.json");
        vault.export(&backup, "{}").unwrap();
        vault.export(&backup, "updated").unwrap();
        assert_eq!(fs::read_to_string(backup).unwrap(), "updated");
    }

    #[test]
    fn inconsistent_index_is_rejected_before_reconciliation() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        let path = vault.suggested.join(".notes/workspace.json");
        let mut workspace = sample();
        let mut other = workspace.notes[0].clone();
        other.id = "2".into();
        workspace.notes.push(other);
        let first = doc("Thử/one.md", "original");
        let mut second = first.clone();
        second.id = "2".into();
        let mut index = Index {
            workspace,
            documents: vec![first, second],
        };
        let rejects = |idx: &Index| {
            let bytes = serde_json::to_vec(idx).unwrap();
            fs::write(&path, &bytes).unwrap();
            assert!(vault.load().is_err());
            assert_eq!(fs::read(&path).unwrap(), bytes);
        };
        rejects(&index);
        index.documents[1].path = None;
        rejects(&index);
        index.documents[1].path = Some("Thử/two.md".into());
        index.documents[1].id = "1".into();
        rejects(&index);
        index.documents.pop();
        rejects(&index);
    }

    #[test]
    fn autosave_does_not_recreate_an_externally_deleted_file() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        let save = |data, docs| {
            vault
                .session
                .lock()
                .unwrap()
                .as_mut()
                .unwrap()
                .save(data, docs)
        };
        let path = vault.suggested.join("Thử/Note.md");
        save(sample(), vec![doc("Thử/Note.md", "original")]).unwrap();
        fs::remove_file(&path).unwrap();

        // Before reload, unrelated saves skip unchanged files and edits conflict.
        save(sample(), vec![doc("Thử/Note.md", "original")]).unwrap();
        assert!(!path.exists());
        assert!(save(sample(), vec![doc("Thử/Note.md", "edited")]).is_err());

        // A stale snapshot must not recreate the missing file after a scan either.
        assert!(vault.load().unwrap().files.is_empty());
        assert!(save(sample(), vec![doc("Thử/Note.md", "original")]).is_err());
        let mut empty = sample();
        empty.notes.clear();
        save(empty.clone(), vec![]).unwrap();
        save(empty, vec![]).unwrap();
        assert!(!path.exists());
        let index = vault.load().unwrap().index.unwrap();
        assert!(index.workspace.notes.is_empty());
        assert!(index.documents.is_empty());
    }

    #[test]
    fn changed_ids_and_external_replacements() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        let mut guard = vault.session.lock().unwrap();
        let s = guard.as_mut().unwrap();
        let file = s.root.join("Thử/a.md");
        s.save(sample(), vec![doc("Thử/a.md", "old")]).unwrap();
        assert!(s.apply_changes(sample().notes, vec![]).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "old");
        s.apply_changes(sample().notes, vec![doc("Thử/a.md", "new")])
            .unwrap();
        s.verify_source().unwrap();
        let tmp = s.root.join("tmp");
        fs::write(&tmp, "outside").unwrap();
        fs::rename(&tmp, &file).unwrap();
        assert!(s.verify_source().is_err());
        assert!(s
            .apply_changes(sample().notes, vec![doc("Thử/a.md", "stale")])
            .is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "outside");
        fs::rename(&file, s.root.join("Thử/b.md")).unwrap();
        assert!(s.verify_source().is_err());
        fs::remove_file(s.root.join("Thử/b.md")).unwrap();
        assert!(s.verify_source().is_err());
    }

    #[test]
    fn move_trash_restore_and_conflict() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        let save = |data: Workspace, file| {
            vault
                .session
                .lock()
                .unwrap()
                .as_mut()
                .unwrap()
                .save(data, vec![file])
        };
        let first = "Thử/Ví dụ.md";
        let second = "Thử/Mới.md";
        save(sample(), doc(first, "xin chào")).unwrap();
        assert_eq!(vault.load().unwrap().files[first], "xin chào");
        save(sample(), doc(second, "xin chào")).unwrap();
        assert!(!vault.suggested.join(first).exists());
        let mut deleted = sample();
        deleted.notes[0].deleted_at = Some(deleted.notes[0].created_at.clone());
        let mut hidden = doc(second, "xin chào");
        hidden.path = None;
        save(deleted, hidden).unwrap();
        assert!(!vault.suggested.join(second).exists());
        save(sample(), doc(first, "xin chào")).unwrap();
        fs::write(vault.suggested.join(first), "external").unwrap();
        assert!(save(sample(), doc(first, "new")).is_err());
        assert_eq!(vault.load().unwrap().files[first], "external");
        save(sample(), doc(first, "normalized")).unwrap();
        let backup = fs::read_dir(vault.suggested.join(".notes/originals"))
            .unwrap()
            .next()
            .unwrap()
            .unwrap();
        assert_eq!(fs::read_to_string(backup.path()).unwrap(), "external");
    }

    #[test]
    fn refuse_traversal_collisions_and_untracked_removals() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_at(dir.path());
        for name in [
            "../escape.md",
            "/tmp/a.md",
            ".notes/secret.md",
            "C:/a.md",
            "folder/../../b.md",
            "a.txt",
        ] {
            assert!(note_path(&vault.suggested, name, true).is_err());
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.path(), vault.suggested.join("link")).unwrap();
            assert!(note_path(&vault.suggested, "link/out.md", true).is_err());
        }
        fs::create_dir(vault.suggested.join("Thử")).unwrap();
        let target = vault.suggested.join("Thử/other.md");
        fs::write(&target, "user text").unwrap();
        let save = |path| {
            vault
                .session
                .lock()
                .unwrap()
                .as_mut()
                .unwrap()
                .save(sample(), vec![doc(path, "different")])
        };
        assert!(save("Thử/other.md").is_err());
        vault.load().unwrap();
        assert!(save("Thử/new.md").is_err());
        assert_eq!(fs::read_to_string(target).unwrap(), "user text");
    }

    #[test]
    fn old_config_and_sqlite_are_never_imported() {
        let dir = tempfile::tempdir().unwrap();
        let previous = dir.path().join("dev.moc.notes");
        fs::create_dir(&previous).unwrap();
        fs::write(previous.join("vault.json"), "old").unwrap();
        fs::write(previous.join("moc-notes.sqlite3"), "legacy").unwrap();
        let vault = vault_at(dir.path());
        assert!(vault.preview().unwrap().files.is_empty());
        assert_eq!(
            fs::read_to_string(previous.join("vault.json")).unwrap(),
            "old"
        );
        assert_eq!(
            fs::read_to_string(previous.join("moc-notes.sqlite3")).unwrap(),
            "legacy"
        );
    }
}
