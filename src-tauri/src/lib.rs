use crate::i18n::t;
mod i18n;
mod storage;
mod vault;

use serde::Deserialize;
use std::{io::Write, path::Path};

use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum ExportKind {
    Markdown,
    Text,
    Json,
}

impl ExportKind {
    fn extension(self) -> &'static str {
        match self {
            Self::Markdown => "md",
            Self::Text => "txt",
            Self::Json => "json",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Markdown => "Markdown",
            Self::Text => t("Plain text", "Văn bản thuần"),
            Self::Json => t("JSON backup", "Bản sao lưu JSON"),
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
        .ok_or_else(|| t("Could not locate the destination folder.", "Không xác định được thư mục xuất tệp.").to_string())?;
    let mut temporary = tempfile::NamedTempFile::new_in(directory)
        .map_err(|error| format!("{}: {error}", t("Could not create file", "Không thể tạo tệp xuất")))?;
    temporary
        .write_all(content.as_bytes())
        .map_err(|error| format!("{}: {error}", t("Could not write file", "Không thể ghi tệp xuất")))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| format!("{}: {error}", t("Could not finish writing file", "Không thể hoàn tất tệp xuất")))?;
    temporary
        .persist(path)
        .map_err(|error| format!("{}: {}", t("Could not save file", "Không thể lưu tệp xuất"), error.error))?;
    Ok(())
}

#[tauri::command]
fn open_web_link(url: String) -> Result<(), String> {
    let target = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(target.scheme(), "http" | "https") || target.host().is_none() {
        return Err("Unsupported URL".into());
    }
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut c = std::process::Command::new("rundll32.exe");
        c.arg("url.dll,FileProtocolHandler");
        c
    };
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");
    let mut child = command.arg(target.as_str()).spawn().map_err(|e| e.to_string())?;
    std::thread::spawn(move || { let _ = child.wait(); });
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
        return Err(t("Export exceeds the 64 MiB limit.", "Tệp xuất vượt giới hạn 64 MiB của bản này.").into());
    }
    if matches!(kind, ExportKind::Json) {
        serde_json::from_str::<serde_json::Value>(&content)
            .map_err(|_| t("The backup is not valid JSON.", "Bản sao lưu không có định dạng JSON hợp lệ.").to_string())?;
    }

    // Blocking native dialogs and disk writes stay off the UI/event-loop thread.
    tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = app
            .dialog()
            .file()
            .set_title(t("Export from Notes", "Xuất từ Notes"))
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
            .map_err(|error| format!("{}: {error}", t("Invalid export path", "Đường dẫn xuất không hợp lệ")))?;
        app.state::<vault::Vault>().export(&path, &content)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|error| format!("{}: {error}", t("Could not export file", "Không thể xuất tệp")))?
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
        .plugin(pleiades_desktop::with_options(pleiades_desktop::Options {
            shared_theme: false,
            persist_window_size: false,
            ..Default::default()
        }))
        .setup(|app| {
            let documents = app.path().document_dir().or_else(|_| app.path().home_dir().map(|home| home.join("Documents")))?;
            app.manage(vault::Vault::new(app.path().data_dir()?.join("Notes"), documents.join("Notes")));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            i18n::set_language,
            vault::vault_status,
            vault::read_preferences,
            vault::save_preferences,
            vault::choose_vault,
            vault::load_workspace,
            vault::confirm_workspace,
            vault::finish_open,
            vault::restore_backup,
            vault::save_workspace,
            vault::save_changes,
            vault::assets::store_image,
            vault::assets::load_image,
            vault::assets::export_image,
            vault::external_changes,
            open_web_link,
            export_document
        ])
        .run(tauri::generate_context!())
        .expect("Notes could not start");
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
