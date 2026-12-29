use super::*;
use sha2::{Digest, Sha256};
use tauri::ipc::{InvokeBody, Request, Response};

const MAX_IMAGE: usize = 12 * 1024 * 1024;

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
        return Err("Unsupported image".into());
    };
    if bytes.len() > MAX_IMAGE {
        return Err("Image exceeds 12 MiB".into());
    }
    Ok(format!("{}.{ext}", backup::hex(&Sha256::digest(bytes))))
}

pub(super) fn read(dir: &Path, key: &str) -> Result<Vec<u8>> {
    let (hash, ext) = key.split_once('.').ok_or("Invalid image name")?;
    if hash.len() != 64
        || !hash.bytes().all(|b| b.is_ascii_hexdigit())
        || !matches!(ext, "png" | "jpg" | "webp" | "gif")
    {
        return Err("Invalid image name".into());
    }
    let path = dir.join(key);
    let meta = fs::symlink_metadata(&path).map_err(io)?;
    if !meta.is_file() || meta.len() > MAX_IMAGE as u64 {
        return Err("Invalid image file".into());
    }
    let bytes = fs::read(path).map_err(io)?;
    if image_key(&bytes)? != key {
        return Err("Image changed on disk".into());
    }
    Ok(bytes)
}

fn store(dir: &Path, bytes: &[u8]) -> Result<String> {
    let key = image_key(bytes)?;
    let path = dir.join(&key);
    if path.try_exists().map_err(io)? {
        read(dir, &key)?;
    } else {
        let mut file = tempfile::NamedTempFile::new_in(dir).map_err(io)?;
        file.write_all(bytes).map_err(io)?;
        file.as_file().sync_all().map_err(io)?;
        file.persist_noclobber(path).map_err(|e| io(e.error))?;
    }
    Ok(key)
}

fn with_assets<T>(
    vault: &Vault,
    create: bool,
    action: impl FnOnce(&Path) -> Result<T>,
) -> Result<T> {
    let guard = vault.session.lock().map_err(|e| e.to_string())?;
    let session = guard
        .as_ref()
        .filter(|s| s.writable)
        .ok_or("No active vault")?;
    check_dir(&session.root)?;
    let meta = session.root.join(".notes");
    check_dir(&meta)?;
    let dir = meta.join("assets");
    if create {
        ensure_dir(&dir)?;
    } else {
        check_dir(&dir)?;
    }
    action(&dir)
}

#[tauri::command]
pub(crate) async fn store_image(app: tauri::AppHandle, request: Request<'_>) -> Result<String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected image".into());
    };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        with_assets(&app.state::<Vault>(), true, |dir| store(dir, &bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn load_image(app: tauri::AppHandle, key: String) -> Result<Response> {
    tauri::async_runtime::spawn_blocking(move || {
        with_assets(&app.state::<Vault>(), false, |dir| read(dir, &key)).map(Response::new)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn export_image(app: tauri::AppHandle, key: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = with_assets(&app.state::<Vault>(), false, |dir| read(dir, &key))?;
        let ext = key.split_once('.').ok_or("Invalid image")?.1;
        let Some(dest) = app
            .dialog()
            .file()
            .set_file_name(format!("image.{ext}"))
            .add_filter("Image", &[ext])
            .blocking_save_file()
        else {
            return Ok(());
        };
        let path = dest.into_path().map_err(|e| e.to_string())?;
        let parent = path
            .parent()
            .ok_or("Missing directory")?
            .canonicalize()
            .map_err(io)?;
        if internal(&parent) || path.extension().and_then(|x| x.to_str()) != Some(ext) {
            return Err("Choose an image file outside library metadata".into());
        }
        let mut file = tempfile::NamedTempFile::new_in(parent).map_err(io)?;
        file.write_all(&bytes).map_err(io)?;
        file.as_file().sync_all().map_err(io)?;
        file.persist_noclobber(path).map_err(|e| io(e.error))?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[test]
fn image_round_trip_rejects_paths_and_changed_files() {
    let dir = tempfile::tempdir().unwrap();
    let dir = dir.path();
    let bytes = b"\x89PNG\r\n\x1a\ntest";
    let key = store(dir, bytes).unwrap();
    assert_eq!(store(dir, bytes).unwrap(), key);
    assert_eq!(read(dir, &key).unwrap(), bytes);
    assert!(read(dir, "../a.png").is_err());
    assert!(store(dir, b"<svg/>").is_err());
    fs::write(dir.join(&key), b"other").unwrap();
    assert!(read(dir, &key).is_err());
}
