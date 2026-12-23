# Kiểm chứng Mộc Notes

Chạy trên Arch Linux x86_64, ngày 24/12/2026. Tất cả ảnh dùng dữ liệu seed trong profile tạm, không mở database người dùng.

| Kiểm tra | Baseline 3ac1ea5 | Sau tích hợp |
|---|---|---|
| npm ci | Đạt | Đạt, 3 package Pleiades 0.1.0 |
| npm run check | Đạt | Đạt |
| npm run test | 34/34 | 34/34 |
| npm run build | Đạt | Đạt |
| npm run test:e2e | 32/33, chạy riêng smooth scroll 3/3 | 36/36 trong 25,8 giây |
| cargo test --manifest-path src-tauri/Cargo.toml --locked | 7/7 | 7/7 |
| npm run tauri -- build --debug --no-bundle | Chưa chạy | Đạt, src-tauri/target/debug/moc-notes |
| Gallery npm ci và npm run build | Đạt | SDK giữ nguyên |

- Vite cảnh báo chunk lớn hơn 500 kB ở cả hai lần. JS gzip 240,51 → 244,82 kB, CSS gzip 7,23 → 10,45 kB. Không thay ngưỡng cảnh báo.
- Playwright ban đầu chưa có browser. Đã dùng Chrome Headless Shell 1255 bản fallback Ubuntu trên Arch. Lỗi cũ tại smooth-scroll.spec.ts nhận 0 thay vì 60 sau đổi reduced motion, tái hiện khi chạy 36 test. Sau khi chờ MediaQueryList.change, test này đạt 10/10 lượt lặp với cùng assertion. Hai file spec thay đổi đạt tsc --ignoreConfig --noEmit --target es2022 --module esnext --moduleResolution bundler --strict --skipLibCheck --types node.
- Browser kiểm tra autosave, chuyển note, tìm kiếm không dấu, pin, di chuyển, trash, restore, backup JSON, Markdown, bảng, checklist, dữ liệu lỗi, IME qua Chromium, Escape, caret, scroll, zoom 150%, drag và keyboard resize, collapse, focus, dialog, menu và lưu theme. Native IPC, lỗi lưu khi đóng, minimize, tiled, maximize và fullscreen trong Playwright dùng mock.
- Đo được 4 nhóm toolbar cao 34 px, header 37 px, control 28 px, gap 6 px, inset 8 px, panel radius 8 px, control radius 6 px. Ở viewport 1920×1080, shell và header không tràn ngang.
- Smoke native chạy binary debug với HOME, XDG và D-Bus riêng trong Mutter 51.2 headless 1440×960, lần lượt GDK_BACKEND=wayland và x11 qua Xwayland. Cả hai mở được và ghi snapshot 4 note, 3 folder vào SQLite tạm. Kiểm tra bằng kết nối read-only. Phiên tách biệt báo thiếu dịch vụ systemd/AT-SPI và mất kết nối khi dừng compositor. Smoke kết thúc tiến trình sau kiểm tra, chưa thử đóng tương tác.

## Ảnh Chromium

| Chế độ | Trước 1260×820 | Gallery Notes 1260×820 | Sau 1260×820 | Cài đặt | 720×480 |
|---|---|---|---|---|---|
| Sáng | [Trước](screenshots/before-light.png) | [Gallery](screenshots/gallery-light.png) | [Sau](screenshots/after-light.png) | [Dialog](screenshots/settings-light.png) | [Nhỏ](screenshots/small-light.png) |
| Tối | [Trước](screenshots/before-dark.png) | [Gallery](screenshots/gallery-dark.png) | [Sau](screenshots/after-dark.png) | [Dialog](screenshots/settings-dark.png) | [Nhỏ](screenshots/small-dark.png) |

[Hai cột](screenshots/two-columns.png) · [Tập trung](screenshots/focus.png) · [Menu](screenshots/menu.png)

So với Gallery, Notes giữ toolbar chỉnh sửa và bộ điều khiển cửa sổ ở vị trí cũ. Nền chọn chuyển sang xám trung tính, màu hổ phách nhấn ghim và focus. Ảnh chụp khác phút nên thời gian seed và chỉ báo lưu có thể khác.

## Còn cần xác minh thủ công trước phát hành

- Gõ Telex/VNI thật bằng Fcitx hoặc IBus, đổi focus khi còn preedit, thử Escape, zoom và đóng rồi mở lại. Kiểm tra không lặp chữ, mất dấu hoặc lệch caret.
- Kiểm tra kéo, snap, maximize, restore và bóng trên Wayland đa màn hình, Xorg thật và Windows. Thử lưu khi đóng và hộp thoại chọn file native ở profile thử nghiệm.
- Chưa build Windows, chưa thử screen reader hoặc đóng gói release. Smoke Linux chỉ xác nhận khởi động và lưu seed.

## Kiểm thử tiếp theo trên rs_notes

Sau bfd08b0, đã chạy lại toàn bộ kiểm thử trên nhánh feat/rs-notes-workspace. Đạt 38 unit, 41 E2E, 10 Rust, build debug Linux và ba phiên thử desktop tách biệt. Xem [báo cáo kèm ảnh, giới hạn và kiểm tra thủ công](RS_NOTES.md).

## Ocean và hai ngôn ngữ sau 6bdb431

- Đạt `npm run check`, kiểm tra TypeScript strict riêng cho tests, `npm run test` 38/38, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml --locked` 10/10 và `npm run tauri -- build --debug --no-bundle`. Vite vẫn báo chunk chính vượt 500 kB.
- Playwright có 41 ca cũ, mở rộng ca khởi động và thêm 4 ca mới. Một lượt đạt 44/45 do kiểm thử đo caret khi còn đang trượt sau phím End. Đã chờ caret khớp tọa độ selection trước khi lấy mốc, giữ nguyên kiểm tra di chuyển và nội dung. Không sửa logic caret. Ca này đạt 8/8 lần chạy lặp.
- Trong các phiên Mutter riêng, WebKitGTK trên Wayland đọc tệp tiếng Việt có sẵn. Hai lần khởi động qua Xwayland lần lượt chọn mặc định English và đổi sang Tiếng Việt bằng bàn phím, mỗi lần tạo đúng bốn tệp mẫu với tên tương ứng. Các phiên thử dùng thư mục tạm. Chưa kiểm tra Windows, Xorg thuần, bộ gõ Fcitx hoặc IBus thật và hộp thoại chọn đường dẫn tùy ý của hệ điều hành.
- Ảnh desktop gồm [cài mới English](ocean/install-en.png), [cài mới Tiếng Việt](ocean/install-vi.png), [thư viện tiếng Anh](ocean/native-en.png) và [thư viện tiếng Việt](ocean/native-vi.png).
- Ảnh Chromium gồm [ba cột](ocean/workspace.png), [Settings](ocean/settings.png) và [focus ở 720 × 480](ocean/focus.png). Ảnh focus minh họa nội dung tiếng Anh được giữ nguyên khi đổi giao diện sang tiếng Việt.
- Lượt cuối `npm run test:e2e` đạt 45/45 trong 34,7 giây. `git diff --check` đạt.

## Chọn nhiều ghi chú

- Đạt TypeScript ứng dụng và tests, 38/38 unit, 49/49 Playwright Chromium, build Tauri Linux debug. Chưa thử thao tác đa chọn trực tiếp trong webview native.
- Bốn ca mới kiểm tra Ctrl, Shift, Ctrl+A theo focus, ghim và bỏ ghim khi danh sách đổi thứ tự, xuất JSON, chuyển thư mục, nhân bản, thùng rác, hoàn tác, khôi phục và xác nhận xóa. Lượt đầu ca nhân bản đếm nhầm trong thư mục hiện tại. Đã chuyển về danh sách tất cả trước khi đối chiếu.
- [Ảnh menu thao tác nhóm tiếng Việt ở 720 × 480](ocean/multi-select.png). IDs chọn chỉ tồn tại trong phiên, mỗi thao tác ghi theo nhóm dùng một lần cập nhật workspace.

## Rà soát trước PR

- Chặn xuất đè Markdown trong thư viện đang mở, chỉ mục, cấu hình và SQLite cũ. Đã kiểm thử cả đường dẫn qua symlink thư mục trên Linux.
- Kiểm tra liên kết giữa ghi chú và tệp khi đọc và ghi chỉ mục. Kiểm thử chỉ mục thiếu tệp, trùng đường dẫn, trùng ID hoặc sai trạng thái thùng rác.
- Tái hiện và sửa lỗi lưu Markdown có YAML thành khối mã sau khi Tiptap tự thêm đoạn trống. Kiểm thử cả lần sửa nội dung tiếp theo.
- npm ci, npm ls, npm run check, TypeScript riêng cho tests, 39/39 Vitest, 49/49 Playwright Chromium, 12/12 Cargo test --locked và Clippy --all-targets với -D warnings đều đạt.
- Build frontend và Tauri debug Linux thành công. Vite cảnh báo chunk chính khoảng 809 kB sau minify. Ba phiên desktop cô lập đọc được tệp tiếng Việt trên Wayland và tạo đúng bốn tệp mẫu mỗi ngôn ngữ trên XWayland.
- Chưa xác minh Windows, Xorg thuần, thao tác đóng cửa sổ trong ba phiên trên hoặc nhập liệu với Fcitx/IBus thật.

## PR #13 — Phân biệt xóa ngoài ứng dụng và Trash

Trước khi sửa, ba kiểm thử Vitest và một kiểm thử Rust tái hiện hành vi sai. Sau khi sửa, 41/41 Vitest, 13/13 Rust, 49/49 Playwright Chromium, TypeScript và Clippy đều đạt. Kiểm thử Rust xóa tệp thật trong thư mục tạm rồi thử lưu trước và sau khi quét. Kiểm thử TypeScript xác nhận chỉ mục bỏ mục đã mất, giữ nguyên Trash và cho phép khôi phục, kể cả khi không còn tệp Markdown trên đĩa.
