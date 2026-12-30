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
    let data = worker(app, move |c| storage::image(c, &key)).await?;
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    if data.len() >= 1024 * 1024 {
        after_large_image();
    }
    Ok(Response::new(data))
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
    #[cfg(target_os = "linux")]
    if let Some(defaults) = APP_DEFAULTS.get() {
        for key in defaults {
            command.env_remove(key);
        }
    }
    let mut child = command
        .arg(target.as_str())
        .spawn()
        .map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(target_os = "linux")]
static APP_DEFAULTS: std::sync::OnceLock<Vec<&'static str>> = std::sync::OnceLock::new();

#[cfg(target_os = "linux")]
pub fn run_with_defaults(defaults: Vec<&'static str>) {
    // Do not pass Notes-specific JavaScriptCore tuning to external browsers.
    let _ = APP_DEFAULTS.set(defaults);
    run()
}

// A burst of original images can leave large free arenas on IPC worker
// threads. Trim once after the burst, never on the UI or database thread.
#[cfg(all(target_os = "linux", target_env = "gnu"))]
fn after_large_image() {
    use std::sync::atomic::{AtomicU64, Ordering};
    static LAST: AtomicU64 = AtomicU64::new(0);
    let ticket = LAST.fetch_add(1, Ordering::Relaxed).wrapping_add(1);
    gtk::glib::timeout_add_seconds_once(2, move || {
        if LAST.load(Ordering::Relaxed) == ticket {
            tauri::async_runtime::spawn_blocking(|| {
                // SAFETY: glibc's thread-safe trim accepts zero padding and
                // releases only unused heap pages. It takes no user pointers.
                unsafe { libc::malloc_trim(0) };
            });
        }
    });
}

#[cfg(target_os = "linux")]
fn configure_document(window: tauri::WebviewWindow) -> tauri::Result<()> {
    use webkit2gtk::{CacheModel, SettingsExt, WebContextExt, WebViewExt};
    window.with_webview(|wv| {
        let view = wv.inner();
        // Notes stays on one local page. Assets and editor state have their
        // own lifetimes, independent of WebKit navigation history.
        if let Some(context) = view.context() {
            context.set_cache_model(CacheModel::DocumentViewer);
        }
        if let Some(settings) = WebViewExt::settings(&view) {
            settings.set_enable_page_cache(false);
            settings.set_enable_webgl(false);
            settings.set_enable_webaudio(false);
            settings.set_enable_media(false);
        }
    })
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
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                configure_document(window)?;
            }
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
