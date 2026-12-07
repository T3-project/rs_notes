fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("linux") {
        println!("cargo:rerun-if-changed=src/linux_ime_context.c");
        println!("cargo:rerun-if-changed=src/linux_ime_context.h");
        let webkit = pkg_config::Config::new()
            .atleast_version("2.40")
            .cargo_metadata(false)
            .probe("webkit2gtk-4.1")
            .expect("Mộc Notes needs the WebKitGTK 4.1 development headers (Arch: webkit2gtk-4.1).");
        cc::Build::new()
            .file("src/linux_ime_context.c")
            .includes(&webkit.include_paths)
            .flag_if_supported("-std=c11")
            .warnings(true)
            .compile("moc_notes_linux_ime");
        // Emit native libraries after our static adapter's link directive.
        pkg_config::Config::new()
            .atleast_version("2.40")
            .probe("webkit2gtk-4.1")
            .expect("WebKitGTK 4.1 linker configuration is unavailable.");
    }
    tauri_build::build();
}
