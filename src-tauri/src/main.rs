#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Configure JavaScriptCore before GTK, WebKit or Tauri start threads.
    // Keep the hardware compositor and baseline JIT for responsive input.
    #[cfg(target_os = "linux")]
    {
        let mut defaults = Vec::new();
        if std::env::var_os("NOTES_JS_PROFILE").as_deref() != Some(std::ffi::OsStr::new("system")) {
            for (key, value) in [("JSC_forceMiniVMMode", "true"), ("JSC_useDFGJIT", "false")] {
                if std::env::var_os(key).is_none() {
                    std::env::set_var(key, value);
                    defaults.push(key);
                }
            }
        }
        rs_notes_lib::run_with_defaults(defaults);
    }
    #[cfg(not(target_os = "linux"))]
    rs_notes_lib::run()
}
