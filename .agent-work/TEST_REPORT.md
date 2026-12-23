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
