//! Let GTK own the outer CSD shadow and its native geometry on Wayland.
//!
//! A CSS shadow inside a full-size webview is clipped. Adding HTML padding
//! instead gives Mutter the wrong frame extents and can catch pointer focus in
//! the transparent gutter. GTK already implements shadow allocation, input
//! regions, scale handling and resize borders; keep those outside the webview.

use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use tauri::{Manager, State};

#[derive(Clone, Default)]
pub(crate) struct FrameStateStore {
    tiled: Arc<AtomicBool>,
}

#[derive(Clone, Copy, Serialize)]
pub(crate) struct FrameState {
    tiled: bool,
}

#[tauri::command]
pub(crate) fn window_frame_state(state: State<'_, FrameStateStore>) -> FrameState {
    FrameState {
        tiled: state.tiled.load(Ordering::Acquire),
    }
}

pub fn configure(app: &tauri::App) -> tauri::Result<()> {
    let state = FrameStateStore::default();
    app.manage(state.clone());

    #[cfg(target_os = "linux")]
    configure_linux(app, state)?;

    Ok(())
}

#[cfg(target_os = "linux")]
fn configure_linux(app: &tauri::App, state: FrameStateStore) -> tauri::Result<()> {
    use gtk::{glib::Propagation, prelude::*};
    use tauri::Emitter;

    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let gtk_window = window.gtk_window()?;

    if let Some(surface) = gtk_window.window() {
        state.tiled.store(is_tiled(surface.state()), Ordering::Release);
    }
    let event_window = window.clone();
    gtk_window.connect_window_state_event(move |_widget, event| {
        let tiled = is_tiled(event.new_window_state());
        if state.tiled.swap(tiled, Ordering::AcqRel) != tiled {
            let _ = event_window.emit("moc:window-state", FrameState { tiled });
        }
        // GTK and Tao must still process all state changes normally.
        Propagation::Proceed
    });

    // Tao 0.38 (used by Tauri 2.13) already installs an empty EventBox titlebar
    // for undecorated Wayland windows. Reuse it: installing a titlebar where
    // none exists can unrealize/recreate a live window and its input context.
    // Other backends keep their existing frame until explicitly supported.
    if gtk_window.display().type_().name() != "GdkWaylandDisplay" {
        return Ok(());
    }
    let Some(titlebar) = gtk_window.titlebar() else {
        eprintln!("Mộc Notes: no existing GTK client titlebar; keeping the current window frame.");
        return Ok(());
    };

    let provider = gtk::CssProvider::new();
    if let Err(error) = provider.load_from_data(include_bytes!("window_chrome.css")) {
        eprintln!("Mộc Notes: could not configure window shadow: {error}");
        return Ok(());
    }
    let context = gtk_window.style_context();
    context.add_class("moc-notes-csd");
    // `decoration` is an internal CSS node parented to GtkWindow, not a child
    // GtkWidget. Its provider lookup inherits this context's cascade, so a
    // per-window provider reaches it without changing any other GTK window.
    context.add_provider(&provider, gtk::STYLE_PROVIDER_PRIORITY_APPLICATION + 1);

    // Keep the custom titlebar present (which suppresses server decorations)
    // but give it no visible space. All controls remain in the application's
    // shared toolbar. set_decorated(true) activates GTK's shadow, not a system
    // titlebar, because this window is already client-decorated.
    titlebar.set_no_show_all(true);
    titlebar.hide();
    gtk_window.set_decorated(true);

    Ok(())
}

#[cfg(target_os = "linux")]
fn is_tiled(state: gtk::gdk::WindowState) -> bool {
    use gtk::gdk::WindowState;
    state.intersects(
        WindowState::TILED
            | WindowState::TOP_TILED
            | WindowState::RIGHT_TILED
            | WindowState::BOTTOM_TILED
            | WindowState::LEFT_TILED,
    )
}
