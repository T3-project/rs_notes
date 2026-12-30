mod i18n;
mod output;
mod print;
mod storage;
use serde_json::Value;
use storage::Library;
use tauri::{
    ipc::{InvokeBody, Request, Response},
    AppHandle, Manager,
};
async fn worker<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&mut rusqlite::Connection) -> storage::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Library>().with(work).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn library(app: AppHandle, request: Value) -> Result<Value, String> {
    worker(app, move |c| storage::command(c, request)).await
}
#[tauri::command]
async fn store_image(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Missing image".into());
    };
    let bytes = bytes.clone();
    worker(app, move |c| storage::store_image(c, &bytes)).await
}
#[tauri::command]
async fn load_image(app: AppHandle, key: String) -> Result<Response, String> {
    worker(app, move |c| storage::image(c, &key).map(Response::new)).await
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
    let mut child = command
        .arg(target.as_str())
        .spawn()
        .map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // Register first: a second process cannot open the same library concurrently.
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
            app.manage(Library::new(
                app.path().data_dir()?.join("Notes/library.sqlite3"),
            ));
            app.manage(output::Jobs::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            i18n::set_language,
            open_web_link,
            library,
            store_image,
            load_image,
            output::exchange
        ])
        .run(tauri::generate_context!())
        .expect("Notes could not start");
}
