// One main window owns the language of all native dialogs and storage errors.
use std::sync::atomic::{AtomicBool, Ordering};

static VIETNAMESE: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub(crate) fn set_language(language: &str) {
    VIETNAMESE.store(language == "vi", Ordering::Relaxed);
}

pub(crate) fn t(en: &'static str, vi: &'static str) -> &'static str {
    if VIETNAMESE.load(Ordering::Relaxed) {
        vi
    } else {
        en
    }
}
