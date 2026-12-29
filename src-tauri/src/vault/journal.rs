use super::*;
use sha2::{Digest, Sha256};

#[derive(Serialize, Deserialize)]
struct Change {
    name: String,
    before: Option<String>,
    after: Option<Vec<u8>>,
}
#[derive(Serialize, Deserialize)]
struct Pending {
    before: Option<Vec<u8>>,
    after: Vec<u8>,
    changes: Vec<Change>,
}

fn hash(s: &str) -> Vec<u8> {
    Sha256::digest(s.as_bytes()).to_vec()
}

pub(super) fn prepare(s: &Session, next: &Files, index: &str) -> Result<()> {
    let mut changes = Vec::new();
    for (name, old) in &s.files {
        if next.get(name) != Some(old) {
            changes.push(Change {
                name: name.clone(),
                before: Some(old.clone()),
                after: next.get(name).map(|value| hash(value)),
            });
        }
    }
    for (name, new) in next {
        if !s.files.contains_key(name) {
            let path = note_path(&s.root, name, true)?;
            if path.try_exists().map_err(io)? {
                return Err(format!("File exists: {name}"));
            }
            changes.push(Change {
                name: name.clone(),
                before: None,
                after: Some(hash(new)),
            });
        }
    }
    let pending = Pending {
        before: s.index.as_ref().map(|value| hash(value)),
        after: hash(index),
        changes,
    };
    let raw = serde_json::to_string(&pending).map_err(|e| e.to_string())?;
    if raw.len() > MAX_SNAPSHOT_BYTES * 8 {
        return Err("Transaction too large".into());
    }
    create_new(&s.journal, &raw)?;
    backup::sync_dir(s.journal.parent().unwrap())
}

pub(super) fn clear(path: &Path) -> Result<()> {
    fs::remove_file(path).map_err(io)?;
    backup::sync_dir(path.parent().unwrap())
}

pub(super) fn recover(root: &Path, path: &Path) -> Result<()> {
    if !path.try_exists().map_err(io)? {
        return Ok(());
    }
    check_dir(path.parent().unwrap())?;
    let pending: Pending =
        serde_json::from_str(&read(path, MAX_SNAPSHOT_BYTES * 8)?).map_err(|e| e.to_string())?;
    let index = root.join(".notes").join(INDEX);
    let actual = if index.try_exists().map_err(io)? {
        Some(hash(&read(&index, MAX_SNAPSHOT_BYTES * 3)?))
    } else {
        None
    };
    if actual.as_ref() == Some(&pending.after) {
        return clear(path);
    }
    let conflict = t(
        "Recovery conflict. Keep the journal and export external changes.",
        "Xung đột phục hồi. Giữ nhật ký và sao chép các tệp sửa bên ngoài.",
    );
    if actual != pending.before {
        return Err(conflict.into());
    }
    for change in pending.changes {
        let file = note_path(root, &change.name, false)?;
        let now = if file.try_exists().map_err(io)? {
            Some(read(&file, MAX_SNAPSHOT_BYTES)?)
        } else {
            None
        };
        if now != change.before {
            if now.as_ref().map(|value| hash(value)) != change.after {
                return Err(format!("{conflict} {}", change.name));
            }
            match (change.before, now) {
                (Some(old), Some(_)) => write_atomic(&file, &old)?,
                (Some(old), None) => create_new(&file, &old)?,
                (None, Some(_)) => fs::remove_file(&file).map_err(io)?,
                _ => {}
            }
        }
        backup::sync_dir(file.parent().unwrap())?;
    }
    clear(path)
}

#[test]
fn interrupted_batch_resumes_without_overwriting_external_edits() {
    let d = tempfile::tempdir().unwrap();
    let root = d.path();
    fs::create_dir(root.join(".notes")).unwrap();
    let journal = root.join("pending");
    fs::create_dir(root.join("A")).unwrap();
    let a = root.join("A/a.md");
    let b = root.join("A/b.md");
    let pending = Pending {
        before: None,
        after: hash("commit"),
        changes: vec![
            Change {
                name: "A/a.md".into(),
                before: Some("old".into()),
                after: None,
            },
            Change {
                name: "A/b.md".into(),
                before: None,
                after: Some(hash("new")),
            },
        ],
    };
    let raw = serde_json::to_string(&pending).unwrap();
    create_new(&journal, &raw).unwrap();
    fs::write(&b, "outside").unwrap();
    assert!(recover(root, &journal).is_err());
    assert_eq!(fs::read_to_string(&a).unwrap(), "old");
    assert_eq!(fs::read_to_string(&b).unwrap(), "outside");
    fs::write(&b, "new").unwrap();
    recover(root, &journal).unwrap();
    recover(root, &journal).unwrap();
    assert!(!b.exists());
    create_new(&journal, &raw).unwrap();
    fs::write(&b, "new").unwrap();
    fs::write(root.join(".notes/workspace.json"), "commit").unwrap();
    recover(root, &journal).unwrap();
    assert!(b.exists() && !journal.exists());
}
