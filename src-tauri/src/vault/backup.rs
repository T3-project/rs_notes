//! Immutable, version-scoped snapshot outside the selected folder.
//! Never reconstruct paths from manifest entries. Walk only real files.
use super::*;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};

const MANIFEST: &str = "manifest.json";
const VERSION: &str = "upgrade-0.2.0";
#[derive(Serialize, Deserialize, PartialEq, Debug)]
struct Entry {
    size: u64,
    sha256: String,
}
type Inventory = BTreeMap<PathBuf, Option<Entry>>;

#[derive(Serialize, Deserialize)]
struct Manifest {
    root: PathBuf,
    entries: Inventory,
}

#[derive(Serialize)]
pub(crate) struct Info {
    pub path: PathBuf,
    pub bytes: u64,
}

pub(super) fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut text = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        write!(text, "{b:02x}").unwrap();
    }
    text
}

fn mismatch() -> String {
    t(
        "Backup verification failed. No files were replaced.",
        "Xác minh bản sao thất bại. Không ghi đè tệp nào.",
    )
    .into()
}

fn walk(
    root: &Path,
    relative: &Path,
    target: Option<&Path>,
    entries: &mut Inventory,
) -> Result<()> {
    if relative.components().count() > 128 {
        return Err(mismatch());
    }
    let dir = root.join(relative);
    check_dir(&dir)?;
    for item in fs::read_dir(dir).map_err(io)? {
        let item = item.map_err(io)?;
        let name = relative.join(item.file_name());
        let kind = item.file_type().map_err(io)?;
        if kind.is_dir() {
            if let Some(out) = target {
                fs::create_dir(out.join(&name)).map_err(io)?;
            }
            entries.insert(name.clone(), None);
            walk(root, &name, target, entries)?;
        } else if kind.is_file() {
            let mut input = fs::File::open(item.path()).map_err(io)?;
            let mut digest = Sha256::new();
            let mut output = target
                .map(|out| fs::File::create_new(out.join(&name)))
                .transpose()
                .map_err(io)?;
            let mut size = 0u64;
            let mut buffer = vec![0u8; 64 * 1024];
            loop {
                let n = input.read(&mut buffer).map_err(io)?;
                if n == 0 {
                    break;
                }
                digest.update(&buffer[..n]);
                size += n as u64;
                if let Some(file) = &mut output {
                    file.write_all(&buffer[..n]).map_err(io)?;
                }
            }
            if let Some(file) = output {
                file.sync_all().map_err(io)?;
            }
            entries.insert(
                name,
                Some(Entry {
                    size,
                    sha256: hex(&digest.finalize()),
                }),
            );
        } else {
            return Err(format!(
                "{}: {}",
                t(
                    "Cannot back up a link or special file",
                    "Không thể sao lưu liên kết hoặc tệp đặc biệt"
                ),
                item.path().display()
            ));
        }
    }
    Ok(())
}

fn inventory(root: &Path, target: Option<&Path>) -> Result<Inventory> {
    let mut entries = Inventory::new();
    walk(root, Path::new(""), target, &mut entries)?;
    Ok(entries)
}

pub(super) fn sync_dir(dir: &Path) -> Result<()> {
    #[cfg(unix)]
    fs::File::open(dir).and_then(|f| f.sync_all()).map_err(io)?;
    #[cfg(not(unix))]
    let _ = dir;
    Ok(())
}

impl Vault {
    pub(super) fn snapshot_path(&self, root: &Path) -> Result<PathBuf> {
        let key = serde_json::to_vec(root).map_err(|e| e.to_string())?;
        Ok(self
            .config
            .parent()
            .unwrap()
            .join(VERSION)
            .join(hex(&Sha256::digest(key))))
    }

    fn manifest(&self, root: &Path) -> Result<Manifest> {
        let path = self.snapshot_path(root)?;
        check_dir(path.parent().unwrap())?;
        check_dir(&path)?;
        let manifest: Manifest =
            serde_json::from_str(&read(&path.join(MANIFEST), MAX_SNAPSHOT_BYTES)?)
                .map_err(|_| mismatch())?;
        if manifest.root != root
            || manifest.entries.get(Path::new("vault")) != Some(&None)
            || !matches!(
                manifest.entries.get(Path::new("preferences.json")),
                Some(Some(_))
            )
        {
            return Err(mismatch());
        }
        Ok(manifest)
    }

    pub(super) fn snapshot_info(&self, root: &Path) -> Result<Option<Info>> {
        let path = self.snapshot_path(root)?;
        if !path.try_exists().map_err(io)? {
            return Ok(None);
        }
        let manifest = self.manifest(root)?;
        Ok(Some(Info {
            path,
            bytes: manifest
                .entries
                .values()
                .flatten()
                .try_fold(0u64, |n, e| n.checked_add(e.size))
                .ok_or_else(mismatch)?,
        }))
    }

    pub(super) fn requires_index(&self, root: &Path) -> Result<bool> {
        let path = self.snapshot_path(root)?;
        if !path.try_exists().map_err(io)? {
            return Ok(false);
        }
        if path.join("opened").try_exists().map_err(io)? {
            return Ok(true);
        }
        Ok(self
            .manifest(root)?
            .entries
            .contains_key(Path::new("vault/.rs_notes/workspace.json")))
    }

    pub(super) fn protect(&self, session: &Session, preferences: &str) -> Result<Info> {
        let root = &session.root;
        let app = self.config.parent().unwrap();
        fs::create_dir_all(app).map_err(io)?;
        let app = app.canonicalize().map_err(io)?;
        if root.starts_with(&app) || app.starts_with(root) {
            return Err(t(
                "Choose a folder separate from app data.",
                "Hãy chọn thư mục tách biệt với dữ liệu ứng dụng.",
            )
            .into());
        }
        if let Some(info) = self.snapshot_info(root)? {
            check_dir(&info.path.join("payload/vault"))?;
            return Ok(info);
        }
        let path = self.snapshot_path(root)?;
        let parent = path.parent().unwrap();
        ensure_dir(parent)?;
        let stage = tempfile::Builder::new()
            .prefix(".pending-")
            .tempdir_in(parent)
            .map_err(io)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(stage.path(), fs::Permissions::from_mode(0o700)).map_err(io)?;
        }
        let payload = stage.path().join("payload");
        let copy = payload.join("vault");
        fs::create_dir_all(&copy).map_err(io)?;
        let source = inventory(root, Some(&copy))?;
        if source != inventory(&copy, None)? {
            return Err(mismatch());
        }
        if self.config.try_exists().map_err(io)? {
            create_new(&payload.join("vault.json"), &read(&self.config, 65536)?)?;
        }
        if self.legacy.try_exists().map_err(io)? {
            if !fs::symlink_metadata(&self.legacy).map_err(io)?.is_file() {
                return Err(mismatch());
            }
            let db = rusqlite::Connection::open_with_flags(
                &self.legacy,
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            )
            .map_err(|e| e.to_string())?;
            let dest = payload.join("moc-notes.sqlite3");
            db.backup(rusqlite::MAIN_DB, &dest, None)
                .map_err(|e| e.to_string())?;
            fs::File::open(&dest).map_err(io)?.sync_all().map_err(io)?;
            if let Some(expected) = &session.legacy {
                create_new(
                    &payload.join("legacy-v1.json"),
                    &serde_json::to_string(expected).map_err(|e| e.to_string())?,
                )?;
                if storage::load_legacy(&dest)?.as_ref() != Some(expected) {
                    return Err(mismatch());
                }
            }
        }
        create_new(&payload.join("preferences.json"), preferences)?;
        if read(&payload.join("preferences.json"), MAX_SNAPSHOT_BYTES)? != preferences {
            return Err(mismatch());
        }
        if self.config.try_exists().map_err(io)?
            && read(&payload.join("vault.json"), 65536)? != read(&self.config, 65536)?
        {
            return Err(mismatch());
        }
        let manifest = Manifest {
            root: root.clone(),
            entries: inventory(&payload, None)?,
        };
        let encoded = serde_json::to_string(&manifest).map_err(|e| e.to_string())?;
        if encoded.len() > MAX_SNAPSHOT_BYTES {
            return Err(mismatch());
        }
        create_new(&stage.path().join(MANIFEST), &encoded)?;
        if read(&stage.path().join(MANIFEST), MAX_SNAPSHOT_BYTES)? != encoded
            || source != inventory(root, None)?
        {
            return Err(mismatch());
        }
        session.verify_source()?;
        for (name, entry) in manifest.entries.iter().rev() {
            if entry.is_none() {
                sync_dir(&payload.join(name))?;
            }
        }
        sync_dir(&payload)?;
        sync_dir(stage.path())?;
        fs::rename(stage.path(), &path).map_err(io)?;
        sync_dir(parent)?;
        self.snapshot_info(root)?.ok_or_else(mismatch)
    }

    pub(super) fn restore_copy(&self, root: &Path, parent: &Path) -> Result<PathBuf> {
        let parent = parent.canonicalize().map_err(io)?;
        if parent.starts_with(root)
            || parent.starts_with(self.config.parent().unwrap().canonicalize().map_err(io)?)
        {
            return Err(t(
                "Choose a destination outside the library and app data.",
                "Chọn nơi lưu ngoài thư viện và dữ liệu ứng dụng.",
            )
            .into());
        }
        let manifest = self.manifest(root)?;
        let payload = self.snapshot_path(root)?.join("payload");
        let stage = tempfile::Builder::new()
            .prefix("rs_notes-restored-")
            .tempdir_in(parent)
            .map_err(io)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(stage.path(), fs::Permissions::from_mode(0o700)).map_err(io)?;
        }
        if inventory(&payload, Some(stage.path()))? != manifest.entries
            || inventory(stage.path(), None)? != manifest.entries
        {
            return Err(mismatch());
        }
        Ok(stage.keep())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn setup(dir: &Path) -> (Vault, PathBuf) {
        let root = dir.join("notes");
        fs::create_dir_all(root.join(".rs_notes/originals")).unwrap();
        fs::create_dir_all(root.join("empty")).unwrap();
        fs::write(root.join(".rs_notes/originals/a.md"), "raw\r\n").unwrap();
        fs::write(root.join("Đây.md"), "điện\r\n").unwrap();
        fs::write(root.join(".attachment"), [0, 255]).unwrap();
        let timestamp = "2026-01-01T00:00:00Z";
        let mut note = json!({"id":"a","folderId":"f","title":"Đây","content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"điện","marks":[{"type":"underline"}]}]}]},"plainText":"điện","createdAt":timestamp,"updatedAt":timestamp,"pinned":true,"deletedAt":null});
        let live = note.clone();
        note["deletedAt"] = json!(timestamp);
        note["id"] = json!("b");
        let index = json!({"workspace":{"version":1,"folders":[{"name":"Notes","id":"f"},{"name":"Empty","id":"g"}],"notes":[live,note]},"documents":[{"id":"a","path":"Đây.md","markdown":"điện\r\n","external":true},{"id":"b","path":null,"markdown":"trash","external":false}]});
        fs::write(root.join(".rs_notes/workspace.json"), index.to_string()).unwrap();
        let app = dir.join("app");
        fs::create_dir(&app).unwrap();
        let vault = Vault::new(app, root.clone());
        fs::write(
            &vault.config,
            json!({"root":root,"migrate":false}).to_string(),
        )
        .unwrap();
        (vault, root)
    }

    #[test]
    fn upgrade_twice_restore_twice_and_refuse_corruption() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        let before = inventory(&root, None).unwrap();
        let old_config = fs::read(&vault.config).unwrap();
        vault.preview().unwrap();
        let info = vault.confirm(r#"{"language":"vi"}"#).unwrap();
        assert_eq!(inventory(&root, None).unwrap(), before);
        vault.finish_open().unwrap();
        let original = inventory(&info.path, None).unwrap();
        assert_eq!(
            fs::read(info.path.join("payload/vault.json")).unwrap(),
            old_config
        );
        fs::write(root.join("Đây.md"), "later").unwrap();
        vault.load().unwrap();
        assert_eq!(inventory(&info.path, None).unwrap(), original);
        let out = temp.path().join("restore");
        fs::create_dir(&out).unwrap();
        assert!(vault.restore_copy(&root, &root).is_err());
        for _ in 0..2 {
            let restored = vault.restore_copy(&root, &out).unwrap();
            assert_eq!(inventory(&restored.join("vault"), None).unwrap(), before);
            assert_eq!(
                fs::read_to_string(restored.join("preferences.json")).unwrap(),
                r#"{"language":"vi"}"#
            );
        }
        fs::remove_file(root.join(".rs_notes/workspace.json")).unwrap();
        assert!(vault.preview().is_err());
        assert!(vault.session.lock().unwrap().is_none());
        vault.restore_copy(&root, &out).unwrap();
        let copied = info.path.join("payload/vault/Đây.md");
        assert!(vault.export(&copied, "overwrite").is_err());
        fs::write(copied, "tamper").unwrap();
        assert!(vault.restore_copy(&root, &out).is_err());
        assert_eq!(fs::read_dir(&out).unwrap().count(), 3);
        assert_eq!(fs::read_to_string(root.join("Đây.md")).unwrap(), "later");
        assert_eq!(fs::read(&vault.config).unwrap(), old_config);
    }

    #[test]
    fn failed_snapshot_or_stale_preview_never_switches_or_enables_save() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        let previous = fs::read(&vault.config).unwrap();
        let second = temp.path().join("second");
        fs::create_dir(&second).unwrap();
        vault.choose(second.clone()).unwrap();
        vault.preview().unwrap();
        let blocked = vault.config.parent().unwrap().join(VERSION);
        fs::write(&blocked, "blocked").unwrap();
        assert!(vault.confirm("{}").is_err());
        fs::remove_file(blocked).unwrap();
        fs::write(second.join("late.md"), "external").unwrap();
        assert!(vault.confirm("{}").is_err());
        assert!(!vault.session.lock().unwrap().as_ref().unwrap().writable);
        assert_eq!(fs::read(&vault.config).unwrap(), previous);
        assert!(!second.join(".rs_notes").exists());
        assert!(vault.snapshot_info(&second).unwrap().is_none());
        vault.load().unwrap();
        assert_eq!(vault.location().unwrap().unwrap().root, second);
        assert_eq!(
            fs::read(
                vault
                    .snapshot_path(&second)
                    .unwrap()
                    .join("payload/vault.json")
            )
            .unwrap(),
            previous
        );
        assert!(root.join("Đây.md").exists());
    }

    #[test]
    fn failed_readback_keeps_previous_selection() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, _) = setup(temp.path());
        let before = fs::read(&vault.config).unwrap();
        let second = temp.path().join("second");
        fs::create_dir(&second).unwrap();
        vault.choose(second.clone()).unwrap();
        vault.preview().unwrap();
        vault.confirm("{}").unwrap();
        fs::write(second.join("late.md"), "outside").unwrap();
        assert!(vault.finish_open().is_err());
        assert_eq!(fs::read(&vault.config).unwrap(), before);
        assert!(!vault
            .snapshot_path(&second)
            .unwrap()
            .join("opened")
            .exists());
    }

    #[test]
    fn malformed_or_future_index_is_not_replaced() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        let index = root.join(".rs_notes/workspace.json");
        let raw = fs::read_to_string(&index).unwrap();
        for bad in [
            "{".into(),
            raw.replace("\"version\":1", "\"version\":2"),
            raw.replace("Đây.md", "../outside.md"),
        ] {
            fs::write(&index, &bad).unwrap();
            assert!(vault.preview().is_err());
            assert_eq!(fs::read_to_string(&index).unwrap(), bad);
            assert!(vault.snapshot_info(&root).unwrap().is_none());
        }
    }

    #[cfg(unix)]
    #[test]
    fn no_links_or_overlapping_folders() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        std::os::unix::fs::symlink(&vault.config, root.join(".link")).unwrap();
        assert!(vault.load().is_err());
        assert!(vault.snapshot_info(&root).unwrap().is_none());
        vault.choose(temp.path().to_path_buf()).unwrap();
        assert!(vault.load().is_err());
    }

    #[test]
    fn legacy_snapshot_is_standalone_and_original_unchanged() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        let workspace = vault.preview().unwrap().index.unwrap().workspace;
        fs::remove_file(&vault.config).unwrap();
        let db = storage::Database::new(vault.legacy.clone());
        db.with_connection(|c| storage::save(c, &workspace))
            .unwrap();
        drop(db);
        let bytes = fs::read(&vault.legacy).unwrap();
        let empty = temp.path().join("empty");
        fs::create_dir(&empty).unwrap();
        vault.choose(empty.clone()).unwrap();
        assert_eq!(vault.load().unwrap().legacy.as_ref(), Some(&workspace));
        let copy = vault.restore_copy(&empty, temp.path()).unwrap();
        assert_eq!(
            storage::load_legacy(&copy.join("moc-notes.sqlite3"))
                .unwrap()
                .unwrap(),
            workspace
        );
        assert_eq!(
            serde_json::from_slice::<Workspace>(&fs::read(copy.join("legacy-v1.json")).unwrap())
                .unwrap(),
            workspace
        );
        assert_eq!(fs::read(&vault.legacy).unwrap(), bytes);
        vault.choose(root).unwrap();
        assert!(vault.load().unwrap().legacy.is_none());
    }
    #[test]
    fn v1_limits_are_inclusive_without_truncation() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        let mut workspace = vault.preview().unwrap().index.unwrap().workspace;
        let template = workspace.notes[0].clone();
        for i in 2..=20_000 {
            let mut note = template.clone();
            note.id = i.to_string();
            workspace.notes.push(note);
        }
        assert!(workspace.validate().is_err());
        workspace.notes.pop();
        workspace.validate().unwrap();
        let folder = workspace.folders[0].clone();
        for i in 2..=1_000 {
            let mut item = folder.clone();
            item.id = i.to_string();
            workspace.folders.push(item);
        }
        assert!(workspace.validate().is_err());
        workspace.folders.pop();
        workspace.validate().unwrap();
        drop(workspace);

        // Sparse file: check the exact byte boundary without filling the test disk.
        let path = root.join("limit.md");
        let file = fs::File::create_new(&path).unwrap();
        file.set_len(MAX_SNAPSHOT_BYTES as u64).unwrap();
        assert_eq!(
            read(&path, MAX_SNAPSHOT_BYTES).unwrap().len(),
            MAX_SNAPSHOT_BYTES
        );
        file.set_len(MAX_SNAPSHOT_BYTES as u64 + 1).unwrap();
        assert!(read(&path, MAX_SNAPSHOT_BYTES).is_err());
        assert!(vault.preview().is_err());
        assert_eq!(
            file.metadata().unwrap().len(),
            MAX_SNAPSHOT_BYTES as u64 + 1
        );
        assert!(vault.snapshot_info(&root).unwrap().is_none());
    }
    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires a private 1 MiB tmpfs at TMPDIR"]
    fn full_disk_leaves_no_partial_snapshot() {
        let temp = tempfile::tempdir().unwrap();
        let (vault, root) = setup(temp.path());
        let file = fs::File::create_new(root.join(".extra")).unwrap();
        file.set_len(2 * 1024 * 1024).unwrap();
        let original = inventory(&root, None).unwrap();
        let config = fs::read(&vault.config).unwrap();
        vault.preview().unwrap();
        let error = vault.confirm("{}").err().expect("expected ENOSPC");
        assert!(error.contains("os error 28"), "{error}");
        assert_eq!(inventory(&root, None).unwrap(), original);
        assert_eq!(fs::read(&vault.config).unwrap(), config);
        assert!(!vault.session.lock().unwrap().as_ref().unwrap().writable);
        assert_eq!(
            fs::read_dir(vault.config.parent().unwrap().join(VERSION))
                .unwrap()
                .count(),
            0
        );
    }
}
