# Đối chiếu mã nguồn

## Mốc khởi đầu

- /home/lehsdev/Projects/rs_notes, main sạch tại 3ac1ea5ea543b33b02691e4595b6959782f663ed, origin lehs-dev/rs_notes. Chuyển sang feat/pleiades-modern-migration trước khi sửa.
- Clone Git vào ../pleiadesUIKit, main tại 23af0db26c10fff71e452553564965a285c25590. README, AGENTS và ARCHITECTURE mô tả npm workspace, Gallery và template consumer. LICENSE yêu cầu quyền phân phối lại. Chủ dự án đã xác nhận cho phép tích hợp. Bản sao LICENSE và nguồn gốc ở vendor/pleiades.
- Arch Linux x86_64, Wayland, WebKitGTK 2.54.5, Node 26.15.1, npm 11.21.3, rustc và cargo 1.100.1, Tauri CLI/API/crate 2.13.0. Không có cargo-tauri toàn cục. Playwright ban đầu thiếu browser. Sau khi được phép, Playwright tải Chromium Headless Shell 1255 và FFmpeg vào cache.
- Kiểm tra executable, phiên bản và help. Codex CLI 0.180.0 có exec, login status báo đăng nhập ChatGPT. Agy 1.6.3 và Copilot CLI 1.0.129 thực thi được tác vụ thật bằng -p. Không đọc token. Copilot dùng trust tạm và allow-tool giới hạn. Agy dùng accept-edits, không cấp quyền command bổ sung.

## Khác biệt quan trọng

- README và docs/architecture.md Notes khớp với storage.ts, lib.rs và storage.rs về hai backend. SQLite ở app_data_dir()/moc-notes.sqlite3, identifier dev.moc.notes. Browser giữ moc-notes.workspace.v1. Không chuyển schema, seed, model, export, backup hoặc SaveQueue vào SDK.
- App.tsx giữ theme, zoom và độ rộng mong muốn trong moc-notes.preferences.v1. fitColumnWidths tách kích thước thật khỏi preference. ColumnResizer và useAppZoom xử lý zoom khác nhau giữa browser và native. RichEditor dùng portal cho toolbar, SmoothCaret theo dõi selection và composition. WindowFrame cùng Rust/C xử lý frame, đóng, GTK chrome và IME.
- SOURCE_AUDIT ghi rõ nguồn các bản sửa focus-out, shadow, composition và flush. MIGRATION là đề xuất chưa chạy trên Notes. Template có ACL cho close-ready/response và theme snapshot mà Notes không đăng ký. Plugin Rust có lifecycle, module linux_ime và window_chrome riêng. Không lắp song song.
- MODERN_UI, TYPOGRAPHY, tokens.json và styles.css xác nhận Modern là palette riêng. settings.ts mặc định comfortable, modernThemeDefaults chọn modern và compact. Gallery dùng provider, Notes preview dùng các panel và textarea mẫu. Ảnh trong docs không đi kèm checkout nên đã dựng Gallery tại chỗ.
- VERIFICATION và WINDOW_PERFORMANCE chỉ mô tả môi trường của SDK, chưa đủ kết luận cho Notes trên Windows hoặc đa màn hình. Tránh thêm observer, polling hoặc IPC vào đường gõ.
