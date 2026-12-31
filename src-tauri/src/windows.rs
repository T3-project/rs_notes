use crate::storage::{Library, Result};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{mpsc, Mutex};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WebviewWindowBuilder};
use uuid::Uuid;

#[derive(Default)]
pub struct Windows {
    owners: Mutex<HashMap<String, String>>,
    opening: Mutex<HashSet<String>>,
    coordinator: Mutex<Option<Coordinator>>,
    settings_host: Mutex<String>,
}
struct Coordinator {
    token: String,
    owner: String,
    response: mpsc::Sender<(String, bool)>,
}
pub fn labels() -> Vec<String> {
    let mut labels = vec!["main".into(), "settings".into(), "note-*".into()];
    // Exact labels also work on the pinned 0.3 SDK, before the SDK updater runs.
    labels.extend((1..=256).map(|i| format!("note-{i}")));
    labels
}
fn show(w: &WebviewWindow) {
    let _ = w.unminimize();
    let _ = w.set_focus();
}
pub fn focus_any(app: &AppHandle) {
    if let Some(w) = app
        .webview_windows()
        .values()
        .find(|w| w.label() != "settings")
    {
        show(w)
    }
}
impl Windows {
    pub fn check(&self, label: &str, r: &Value) -> Result<()> {
        let owners = self.owners.lock().unwrap();
        let owned_elsewhere = |id: &str| owners.get(id).is_some_and(|s| s != label);
        match r["op"].as_str() {
            Some("save") if owned_elsewhere(r["note"]["id"].as_str().unwrap_or("")) => {
                return Err("Note open in another window".into())
            }
            Some("saveTemplate") if owned_elsewhere(r["item"]["id"].as_str().unwrap_or("")) => {
                return Err("Template open in another window".into())
            }
            Some("deleteTemplate") if owned_elsewhere(r["id"].as_str().unwrap_or("")) => {
                return Err("Template open in another window".into())
            }
            Some("archive" | "delete" | "unarchive" | "toTemplate" | "toNote")
                if r["ids"].as_array().is_some_and(|ids| {
                    ids.iter()
                        .any(|v| owned_elsewhere(v.as_str().unwrap_or("")))
                }) =>
            {
                return Err("Close the note in the other window first".into())
            }
            _ => {}
        }
        Ok(())
    }
    pub fn release(&self, app: &AppHandle, label: &str) {
        self.owners.lock().unwrap().retain(|_, v| v != label);
        self.opening.lock().unwrap().remove(label);
        self.resume(app, label, false);
        if label != "settings"
            && !app
                .webview_windows()
                .keys()
                .any(|k| k != label && k != "settings")
        {
            if let Some(w) = app.get_webview_window("settings") {
                let _ = w.close();
            }
        }
    }
    fn resume(&self, app: &AppHandle, label: &str, reset: bool) {
        let mut slot = self.coordinator.lock().unwrap();
        if slot.as_ref().is_some_and(|c| c.owner == label) {
            if let Some(c) = slot.take() {
                if reset {
                    self.owners.lock().unwrap().clear();
                }
                let payload = json!({"token":c.token,"reset":reset});
                // The initiating window shows the recovery path before it reloads.
                for other in app.webview_windows().keys().filter(|key| *key != label) {
                    let _ = app.emit_to(other.as_str(), "notes:resume", &payload);
                }
            }
        }
    }
    fn prepare(&self, app: &AppHandle, label: &str) -> Result<()> {
        let (tx, rx) = mpsc::channel();
        let token = Uuid::new_v4().to_string();
        {
            let mut slot = self.coordinator.lock().unwrap();
            if slot.is_some() {
                return Err("Another operation is running".into());
            }
            *slot = Some(Coordinator {
                token: token.clone(),
                owner: label.to_owned(),
                response: tx,
            });
        }
        let mut others = app.webview_windows();
        others.remove(label);
        let result = (|| -> Result<()> {
            for w in others.values() {
                app.emit_to(w.label(), "notes:prepare", &token)?;
            }
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(12);
            while !others.is_empty() {
                let (id, ok) =
                    rx.recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))?;
                if !ok {
                    return Err("Save pending edits in the other windows first".into());
                }
                others.remove(&id);
            }
            Ok(())
        })();
        if result.is_err() {
            self.resume(app, label, false)
        }
        result
    }
}
pub fn broadcast(app: &AppHandle, source: &str, op: &str, value: &Value) {
    for w in app
        .webview_windows()
        .values()
        .filter(|w| w.label() != source)
    {
        let _ = app.emit_to(w.label(), "notes:change", json!({"op":op,"value":value}));
    }
}
fn handle(w: WebviewWindow, r: Value) -> Result<Value> {
    let app = w.app_handle();
    let state = app.state::<Windows>();
    let label = w.label();
    let op = r["op"].as_str().ok_or("Missing window command")?;
    let id = r["id"].as_str().unwrap_or("");
    match op {
        "ready" => {
            state.opening.lock().unwrap().remove(label);
        }
        "claim" => {
            let mut owners = state.owners.lock().unwrap();
            if let Some(owner) = owners.get(id).filter(|s| *s != label) {
                let other = app.get_webview_window(owner);
                drop(owners);
                if r["focus"] == true {
                    if let Some(win) = other {
                        show(&win)
                    }
                }
                return Ok(json!(false));
            }
            owners.retain(|_, s| s != label);
            if !id.is_empty() {
                owners.insert(id.into(), label.into());
            }
            return Ok(json!(true));
        }
        "focusExisting" => {
            let owner = state.owners.lock().unwrap().get(id).cloned();
            if let Some(other) = owner
                .filter(|v| v != label)
                .and_then(|v| app.get_webview_window(&v))
            {
                show(&other);
                return Ok(json!(true));
            }
            return Ok(json!(false));
        }
        "focusSettings" => {
            if let Some(win) = app.get_webview_window("settings") {
                show(&win);
                return Ok(json!(true));
            }
            return Ok(json!(false));
        }
        "attach" => {
            let host = state.settings_host.lock().unwrap().clone();
            let windows = app.webview_windows();
            let parent = windows
                .get(&host)
                .or_else(|| windows.values().find(|p| p.label() != "settings"))
                .ok_or("No notes window")?;
            app.emit_to(parent.label(), "notes:attach", r["section"].clone())?;
            show(parent);
            w.close()?;
        }
        "new" | "settings" => {
            if state.coordinator.lock().unwrap().is_some() {
                return Err("Library busy".into());
            }
            let settings = op == "settings";
            if settings {
                if let Some(win) = app.get_webview_window("settings") {
                    show(&win);
                    return Ok(Value::Null);
                }
                *state.settings_host.lock().unwrap() = label.into();
            }
            let mut cfg = app.config().app.windows[0].clone();
            let mut url = tauri::Url::parse("https://local.invalid/index.html")?;
            if settings {
                cfg.title = "Settings · Notes".into();
                cfg.width = 830.;
                cfg.height = 620.;
                url.query_pairs_mut()
                    .append_pair("settings", r["section"].as_str().unwrap_or("general"));
            } else if !id.is_empty() {
                let view = app.state::<Library>().with(|db| {
                    db.query_row(
                        "SELECT CASE WHEN archived IS NULL THEN 'all' ELSE 'archive' END FROM notes WHERE id=?1 UNION ALL SELECT 'templates' FROM templates WHERE id=?1",
                        [id],|row|row.get::<_,String>(0)
                    ).map_err(Into::into)
                })?;
                url.query_pairs_mut()
                    .append_pair("note", id)
                    .append_pair("view", &view);
            } else {
                url.query_pairs_mut().append_pair("blank", "1");
                if let Some(folder) = r["folder"].as_str() {
                    url.query_pairs_mut().append_pair("folder", folder);
                }
            }
            let name = {
                let mut pending = state.opening.lock().unwrap();
                let name = if settings {
                    "settings".to_owned()
                } else {
                    (1..=256)
                        .map(|i| format!("note-{i}"))
                        .find(|k| !pending.contains(k) && app.get_webview_window(k).is_none())
                        .ok_or("Too many windows")?
                };
                if !id.is_empty() {
                    let mut owners = state.owners.lock().unwrap();
                    if let Some(owner) = owners.get(id) {
                        let existing = app.get_webview_window(owner);
                        drop(owners);
                        drop(pending);
                        if let Some(other) = existing {
                            show(&other)
                        }
                        return Ok(Value::Null);
                    }
                    owners.insert(id.into(), name.clone());
                }
                if !pending.insert(name.clone()) {
                    return Ok(Value::Null);
                }
                name
            };
            cfg.label = name.clone();
            cfg.url = tauri::WebviewUrl::App(
                format!("index.html?{}", url.query().unwrap_or_default()).into(),
            );
            let built =
                WebviewWindowBuilder::from_config(app, &cfg).and_then(|builder| builder.build());
            match built {
                Ok(win) => {
                    #[cfg(target_os = "linux")]
                    crate::configure_document(win.clone())?;
                    show(&win);
                }
                Err(e) => {
                    state.release(app, &name);
                    return Err(e.into());
                }
            }
        }
        "prepare" => state.prepare(app, label)?,
        "ack" => {
            if let Some(c) = state
                .coordinator
                .lock()
                .unwrap()
                .as_ref()
                .filter(|c| r["token"] == c.token)
            {
                let _ = c.response.send((label.into(), r["ok"] == true));
            }
        }
        "resume" => state.resume(app, label, r["reset"] == true),
        "quit" => {
            if !state
                .coordinator
                .lock()
                .unwrap()
                .as_ref()
                .is_some_and(|c| c.owner == label)
            {
                return Err("Prepare before quitting".into());
            }
            for other in app
                .webview_windows()
                .values()
                .filter(|x| x.label() != label)
            {
                other.close()?;
            }
            w.close()?;
        }
        _ => return Err("Unknown window command".into()),
    }
    Ok(Value::Null)
}
#[tauri::command]
pub async fn window_task(
    window: WebviewWindow,
    request: Value,
) -> std::result::Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || handle(window, request).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}
