mod storage;

use serde::Deserialize;
use std::{io::Write, path::Path};
use storage::{Database, Workspace};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn load_workspace(database: State<'_, Database>) -> Result<Option<Workspace>, String> {
    let database = database.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        database.with_connection(|connection| storage::load(connection))
    })
    .await
    .map_err(|error| format!("Không thể đọc dữ liệu: {error}"))?
}

#[tauri::command]
async fn save_workspace(
    database: State<'_, Database>,
    workspace: Workspace,
) -> Result<(), String> {
    let database = database.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        database.with_connection(|connection| storage::save(connection, &workspace))
    })
    .await
    .map_err(|error| format!("Không thể lưu dữ liệu: {error}"))?
}

#[tauri::command]
fn data_location(database: State<'_, Database>) -> String {
    database.path.to_string_lossy().into_owned()
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum ExportKind {
    Markdown,
    Json,
}

impl ExportKind {
    fn extension(self) -> &'static str {
        match self {
            Self::Markdown => "md",
            Self::Json => "json",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Markdown => "Markdown",
            Self::Json => "Bản sao lưu JSON",
        }
    }
}

fn suggested_filename(name: &str, kind: ExportKind) -> String {
    let basename = Path::new(name)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("ghi-chu");
    let sanitized: String = basename
        .chars()
        .filter(|character| !character.is_control() && !"/\\:*?\"<>|".contains(*character))
        .take(100)
        .collect();
    let stem = sanitized.trim().trim_matches('.');
    format!("{}.{}", if stem.is_empty() { "ghi-chu" } else { stem }, kind.extension())
}

fn write_atomic(path: &Path, content: &str) -> Result<(), String> {
    let directory = path
        .parent()
        .ok_or_else(|| "Không xác định được thư mục xuất tệp.".to_string())?;
    let mut temporary = tempfile::NamedTempFile::new_in(directory)
        .map_err(|error| format!("Không thể tạo tệp xuất: {error}"))?;
    temporary
        .write_all(content.as_bytes())
        .map_err(|error| format!("Không thể ghi tệp xuất: {error}"))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| format!("Không thể hoàn tất tệp xuất: {error}"))?;
    temporary
        .persist(path)
        .map_err(|error| format!("Không thể lưu tệp xuất: {}", error.error))?;
    Ok(())
}

/// Wry disables inline IME preedit on Linux as an old cursor-positioning
/// workaround. A notes editor needs composition feedback at the insertion point.
/// Apply the override to this webview, on the main thread, after Wry creates it.
/// MOC_NOTES_INLINE_PREEDIT=0 retains Wry's fallback for affected systems.
#[cfg(target_os = "linux")]
fn configure_linux_preedit(app: &tauri::App) -> tauri::Result<()> {
    use webkit2gtk::{InputMethodContextExt, WebViewExt};

    let enabled = std::env::var("MOC_NOTES_INLINE_PREEDIT").as_deref() != Ok("0");
    if let Some(window) = app.get_webview_window("main") {
        window.with_webview(move |webview| {
            if let Some(context) = webview.inner().input_method_context() {
                context.set_enable_preedit(enabled);
            } else {
                eprintln!("Mộc Notes: WebKitGTK did not expose an input method context.");
            }
        })?;
    }
    Ok(())
}

#[tauri::command]
async fn export_document(
    app: tauri::AppHandle,
    suggested_name: String,
    content: String,
    kind: ExportKind,
) -> Result<Option<String>, String> {
    if content.len() > storage::MAX_SNAPSHOT_BYTES {
        return Err("Tệp xuất vượt giới hạn 64 MiB của bản này.".into());
    }
    if matches!(kind, ExportKind::Json) {
        serde_json::from_str::<serde_json::Value>(&content)
            .map_err(|_| "Bản sao lưu không có định dạng JSON hợp lệ.".to_string())?;
    }

    // Blocking native dialogs and disk writes stay off the UI/event-loop thread.
    tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = app
            .dialog()
            .file()
            .set_title("Xuất từ Mộc Notes")
            .set_file_name(suggested_filename(&suggested_name, kind))
            .add_filter(kind.label(), &[kind.extension()]);
        if let Some(window) = app.get_webview_window("main") {
            dialog = dialog.set_parent(&window);
        }
        let Some(file) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path = file
            .into_path()
            .map_err(|error| format!("Đường dẫn xuất không hợp lệ: {error}"))?;
        write_atomic(&path, &content)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|error| format!("Không thể xuất tệp: {error}"))?
}

pub fn run() {
    tauri::Builder::default()
        // Register first: a second process cannot overwrite an older snapshot.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let path = app.path().app_data_dir()?.join("moc-notes.sqlite3");
            // Open lazily so a database error reaches the recovery UI instead of
            // terminating the process before the frontend can explain it.
            app.manage(Database::new(path));
            #[cfg(target_os = "linux")]
            configure_linux_preedit(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_workspace,
            save_workspace,
            data_location,
            export_document
        ])
        .run(tauri::generate_context!())
        .expect("Mộc Notes could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_names_are_plain_basenames_with_the_expected_extension() {
        assert_eq!(suggested_filename("../../private.txt", ExportKind::Markdown), "private.md");
        assert_eq!(suggested_filename("Xin chào", ExportKind::Json), "Xin chào.json");
        assert_eq!(suggested_filename("...", ExportKind::Markdown), "ghi-chu.md");
    }

    #[test]
    fn export_atomically_replaces_the_chosen_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("note.md");
        std::fs::write(&path, "old").unwrap();
        write_atomic(&path, "# Mộc\nNội dung mới").unwrap();
        assert_eq!(std::fs::read_to_string(path).unwrap(), "# Mộc\nNội dung mới");
    }
}
