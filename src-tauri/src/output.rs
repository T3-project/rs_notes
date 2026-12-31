use crate::{
    i18n::t,
    storage::{self, transfer, Library, Result},
};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tempfile::{NamedTempFile, TempDir};
use uuid::Uuid;
#[derive(Default)]
pub struct Jobs(Mutex<Option<Job>>);
impl Jobs {
    pub fn release(&self, label: &str) {
        if let Ok(mut slot) = self.0.lock() {
            if slot.as_ref().is_some_and(|job| job.owner == label) {
                slot.take();
            }
        }
    }
}
struct Job {
    owner: String,
    dir: TempDir,
    dest: PathBuf,
    ext: String,
    zip: bool,
    grouped: bool,
    names: Vec<String>,
    assets: HashSet<String>,
    parts: Vec<(PathBuf, Value)>,
}
fn name(s: &str, ext: &str) -> Result<String> {
    if s.is_empty()
        || s.starts_with('.')
        || s.chars()
            .any(|c| c.is_control() || "/\\:*?\"<>|".contains(c))
        || !s.ends_with(&format!(".{ext}"))
    {
        return Err("Invalid filename".into());
    }
    Ok(s.into())
}
fn choose(app: &AppHandle, suggested: &str, ext: &str) -> Result<Option<PathBuf>> {
    let x = app
        .dialog()
        .file()
        .add_filter(ext, &[ext])
        .set_file_name(suggested)
        .blocking_save_file();
    let Some(file) = x else { return Ok(None) };
    let mut p = file.into_path()?;
    if !p.extension().is_some_and(|x| x.eq_ignore_ascii_case(ext)) {
        p.set_extension(ext);
    }
    if p.try_exists()? {
        return Err(t("Choose a new filename", "Hãy chọn tên tệp chưa tồn tại").into());
    }
    Ok(Some(p))
}
fn deliver(src: &Path, dst: &Path) -> Result<()> {
    let mut tmp = NamedTempFile::new_in(dst.parent().ok_or("Invalid path")?)?;
    std::io::copy(&mut File::open(src)?, &mut tmp)?;
    tmp.as_file().sync_all()?;
    tmp.persist_noclobber(dst)?;
    Ok(())
}
impl Job {
    fn finish(mut self, r: &Value) -> Result<Value> {
        if !self.parts.is_empty() {
            let n = name(r["name"].as_str().unwrap_or("Notes.pdf"), "pdf")?;
            crate::print::merge(&self.parts, &self.dir.path().join(&n))?;
            self.names.push(n);
        }
        if self.names.is_empty() {
            return Err("No documents".into());
        }
        self.names.extend(self.assets);
        if self.zip {
            let mut tmp = NamedTempFile::new_in(self.dest.parent().ok_or("Invalid path")?)?;
            let mut z = zip::ZipWriter::new(tmp.as_file_mut());
            for filename in self.names {
                z.start_file(&filename, zip::write::SimpleFileOptions::default())?;
                std::io::copy(&mut File::open(self.dir.path().join(filename))?, &mut z)?;
            }
            z.finish()?;
            tmp.as_file().sync_all()?;
            tmp.persist_noclobber(&self.dest)?;
        } else if self.grouped {
            fs::create_dir(&self.dest)?;
            for filename in self.names {
                let dst = self.dest.join(&filename);
                if let Some(parent) = dst.parent() {
                    fs::create_dir_all(parent)?
                }
                deliver(&self.dir.path().join(&filename), &dst)?;
            }
        } else {
            let parent = self.dest.parent().ok_or("Invalid destination")?;
            for filename in &self.names[1..] {
                let folder = parent.join("assets");
                if folder.try_exists()? {
                    if !folder.symlink_metadata()?.is_dir() {
                        return Err("Invalid assets path".into());
                    }
                } else {
                    fs::create_dir(&folder)?;
                }
                let dst = parent.join(filename);
                let src = self.dir.path().join(filename);
                if dst.try_exists()? {
                    if !dst.symlink_metadata()?.is_file() || fs::read(&src)? != fs::read(&dst)? {
                        return Err("Image conflict".into());
                    }
                } else {
                    deliver(&src, &dst)?
                }
            }
            deliver(&self.dir.path().join(&self.names[0]), &self.dest)?;
        }
        Ok(json!(self.dest))
    }
}
fn pick(app: &AppHandle, db: &Library, restore: bool) -> Result<Value> {
    let filter = if restore {
        vec!["notesbackup"]
    } else {
        vec!["notes", "md"]
    };
    let dialog = app.dialog().file().add_filter("Notes", &filter);
    if restore {
        let Some(p) = dialog.blocking_pick_file() else {
            return Ok(Value::Null);
        };
        let path = p.into_path()?;
        let prev = db
            .path
            .with_file_name(format!("before-restore-{}.notesbackup", Uuid::new_v4()));
        return db.with(|c| transfer::receive(c, &path, Some(&prev)));
    }
    let Some(files) = dialog.blocking_pick_files() else {
        return Ok(Value::Null);
    };
    let mut md = vec![];
    let mut received = 0;
    for f in files {
        let p = f.into_path()?;
        if p.extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("notes"))
        {
            received += db
                .with(|c| transfer::receive(c, &p, None))?
                .as_u64()
                .unwrap_or_default();
        } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("md")) {
            let mut data = transfer::markdown(&p)?;
            let assets = p.with_file_name("assets");
            let mut images = serde_json::Map::new();
            if assets.symlink_metadata().is_ok_and(|m| m.is_dir()) {
                for chunk in data["text"]
                    .as_str()
                    .unwrap_or("")
                    .split("](assets/")
                    .skip(1)
                {
                    let Some((k, _)) = chunk.split_once(')') else {
                        continue;
                    };
                    let k = k.split(' ').next().unwrap_or("");
                    if k.len() > 200
                        || k.contains(['/', '\\', ':'])
                        || k.starts_with('.')
                        || images.contains_key(k)
                    {
                        continue;
                    }
                    let file = assets.join(k);
                    if !file
                        .symlink_metadata()
                        .is_ok_and(|m| m.is_file() && m.len() <= 12 * 1024 * 1024)
                    {
                        continue;
                    }
                    let mut bytes = vec![];
                    File::open(file)?
                        .take(12 * 1024 * 1024 + 1)
                        .read_to_end(&mut bytes)?;
                    if let Ok(key) = db.with(|c| storage::store_image(c, &bytes)) {
                        images.insert(k.into(), json!(key));
                    }
                }
            }
            data["images"] = Value::Object(images);
            md.push(data);
        } else {
            return Err("Unsupported file".into());
        }
    }
    Ok(json!({"md":md,"received":received}))
}
fn local_file(app: &AppHandle, db: &Library, r: &Value) -> Result<Value> {
    let action = r["action"].as_str().ok_or("Missing action")?;
    if action == "pick" {
        let Some(selection) = app.dialog().file().blocking_pick_file() else {
            return Ok(Value::Null);
        };
        let path = selection.into_path()?.canonicalize()?;
        if !path.is_file() {
            return Err("Select a file".into());
        }
        let label = path
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("Invalid file name")?;
        let id = Uuid::new_v4().to_string();
        db.with(|c| {
            c.execute(
                "INSERT INTO local_files VALUES(?,?)",
                rusqlite::params![id, path.to_str().ok_or("Invalid path")?],
            )?;
            Ok(())
        })?;
        return Ok(json!({"id":id,"label":label}));
    }
    let id = r["id"].as_str().ok_or("Missing file reference")?;
    let raw: String = db
        .with(|c| {
            Ok(
                c.query_row("SELECT path FROM local_files WHERE id=?", [id], |row| {
                    row.get(0)
                })?,
            )
        })
        .map_err(|_| t("Choose the file again", "Hãy chọn lại tệp"))?;
    if action == "path" {
        return Ok(json!(raw));
    }
    let path = Path::new(&raw);
    if !path.is_absolute() || path.file_name().and_then(|s| s.to_str()) != r["label"].as_str() {
        return Err("Invalid file reference".into());
    }
    let dest = match action {
        "folder" => path.parent().ok_or("Missing folder")?,
        "open" => {
            if !path.is_file() {
                return Err(t(
                    "File moved or missing. Choose it again.",
                    "Tệp đã di chuyển hoặc bị xóa. Hãy chọn lại tệp.",
                )
                .into());
            }
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if matches!(
                ext.as_str(),
                "exe"
                    | "com"
                    | "bat"
                    | "cmd"
                    | "lnk"
                    | "url"
                    | "ps1"
                    | "msi"
                    | "vbs"
                    | "desktop"
                    | "sh"
                    | "appimage"
                    | "scr"
                    | "hta"
            ) {
                return Err(t(
                    "Use Show in folder for executable files",
                    "Dùng Mở thư mục chứa cho tệp thực thi",
                )
                .into());
            }
            path
        }
        _ => return Err("Invalid file command".into()),
    };
    let url = tauri::Url::from_file_path(dest).map_err(|_| "Invalid local path")?;
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut cmd = std::process::Command::new("rundll32.exe");
        cmd.arg("url.dll,FileProtocolHandler");
        cmd
    };
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");
    #[cfg(target_os = "linux")]
    if let Some(defaults) = crate::APP_DEFAULTS.get() {
        for key in defaults {
            command.env_remove(key);
        }
    }
    let mut child = command.arg(url.as_str()).spawn()?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(Value::Null)
}
fn dispatch(window: WebviewWindow, r: Value) -> Result<Value> {
    let app = window.app_handle();
    let db = app.state::<Library>();
    let op = r["op"].as_str().ok_or("Missing operation")?;
    match op {
        "localFile" => return local_file(app, &db, &r),
        "backup" | "transfer" => {
            let ids = if op == "transfer" {
                Some(serde_json::from_value::<Vec<String>>(r["ids"].clone())?)
            } else {
                None
            };
            let ext = if ids.is_some() {
                "notes"
            } else {
                "notesbackup"
            };
            let Some(p) = choose(
                app,
                &format!(
                    "Notes-{}.{ext}",
                    chrono::Local::now().format("%Y%m%d-%H%M%S")
                ),
                ext,
            )?
            else {
                return Ok(Value::Null);
            };
            db.with(|c| transfer::export(c, &p, ids.as_deref()))?;
            return Ok(json!(p));
        }
        "pick" | "restore" => {
            let result = pick(app, &db, op == "restore")?;
            if op == "pick" && !result.is_null() {
                crate::windows::broadcast(app, window.label(), "import", &Value::Null);
            }
            return Ok(result);
        }
        "image" => {
            let k = r["key"].as_str().ok_or("Missing image")?;
            let bytes = db.with(|c| storage::image(c, k))?;
            let Some(p) = choose(app, k, k.split('.').next_back().ok_or("Invalid filename")?)?
            else {
                return Ok(Value::Null);
            };
            let mut file = NamedTempFile::new_in(p.parent().ok_or("Invalid folder")?)?;
            file.write_all(&bytes)?;
            file.persist_noclobber(&p)?;
            return Ok(json!(p));
        }
        _ => {}
    }
    let jobs = app.state::<Jobs>();
    let mut slot = jobs.0.lock().map_err(|_| "Job unavailable")?;
    if slot.as_ref().is_some_and(|job| job.owner != window.label()) {
        return Err("Export in progress".into());
    }
    if op == "begin" {
        let zip = r["zip"] == true;
        let grouped = r["grouped"] == true;
        let ext = r["ext"].as_str().ok_or("Missing format")?;
        if !matches!(ext, "md" | "txt" | "pdf") {
            return Err("Invalid format".into());
        }
        let p = if !zip && grouped {
            let Some(f) = app.dialog().file().blocking_pick_folder() else {
                return Ok(Value::Null);
            };
            f.into_path()?.join(format!(
                "Notes-{}",
                chrono::Local::now().format("%Y%m%d-%H%M%S")
            ))
        } else {
            let n = name(r["name"].as_str().ok_or("Missing filename")?, ext)?;
            let Some(f) = choose(
                app,
                if zip { "Notes.zip" } else { &n },
                if zip { "zip" } else { ext },
            )?
            else {
                return Ok(Value::Null);
            };
            f
        };
        *slot = Some(Job {
            owner: window.label().into(),
            dir: tempfile::tempdir()?,
            dest: p,
            ext: ext.into(),
            zip,
            grouped,
            names: vec![],
            assets: HashSet::new(),
            parts: vec![],
        });
        return Ok(json!(true));
    }
    if op == "cancel" {
        slot.take();
        return Ok(Value::Null);
    }
    if op == "finish" {
        return slot.take().ok_or("No export")?.finish(&r);
    }
    let job = slot.as_mut().ok_or("No export")?;
    let n = name(r["name"].as_str().ok_or("Missing filename")?, &job.ext)?;
    let path = job.dir.path().join(&n);
    if path.try_exists()? {
        return Err("Duplicate filename".into());
    }
    if job.ext == "pdf" {
        let tmp = job.dir.path().join(format!(".{}.pdf", Uuid::new_v4()));
        crate::print::render(window.clone(), tmp.clone(), r.clone())?;
        job.parts.push((tmp, r.clone()));
        if r["merge"] == true {
            return Ok(Value::Null);
        }
        crate::print::merge(&job.parts, &path)?;
        for (part, _) in job.parts.drain(..) {
            fs::remove_file(part)?
        }
    } else {
        fs::write(&path, r["text"].as_str().ok_or("Missing text")?)?;
        for k in r["assets"].as_array().into_iter().flatten() {
            let key = k.as_str().ok_or("Missing asset")?;
            let rel = format!("assets/{key}");
            if job.assets.insert(rel.clone()) {
                let bytes = db.with(|c| storage::image(c, key))?;
                fs::create_dir_all(job.dir.path().join("assets"))?;
                fs::write(job.dir.path().join(rel), bytes)?;
            }
        }
    }
    job.names.push(n);
    Ok(Value::Null)
}
#[tauri::command]
pub async fn exchange(window: WebviewWindow, request: Value) -> std::result::Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        dispatch(window, request).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
