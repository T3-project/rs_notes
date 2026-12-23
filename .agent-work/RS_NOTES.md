# Nâng cấp rs_notes

Nhánh `feat/rs-notes-workspace` bắt đầu ở `bfd08b0`, sau lần chuyển sang Pleiades Modern. Yêu cầu tiếp theo của chủ dự án thay đổi vị trí thanh công cụ, tìm kiếm và cách lưu trên desktop. Các báo cáo Mộc Notes trước mốc này ghi lại phiên bản cũ.

## Trải nghiệm

- Tìm kiếm trên titlebar mở rộng theo chiều ngang tới 640 px. Thanh định dạng ở đầu panel soạn thảo. Khi hẹp, mở Aa và nút ba chấm để dùng các lệnh phụ.
- Nhấp phải trên thanh điều hướng, thư mục, danh sách, ghi chú hoặc editor để thao tác theo ngữ cảnh. Có nút ba chấm cho thư mục, danh sách, ghi chú và chỉnh sửa. Menu hỗ trợ bàn phím. Ô nhập giữ menu hệ thống. Nếu webview chặn đọc clipboard, dùng Ctrl+V.
- Tám màu nhấn cho Modern Light/Dark. Hổ phách dùng mặc định SDK. Lựa chọn được lưu cùng các tùy chọn cũ.
- Ctrl+Shift+E mở lựa chọn Markdown, TXT hoặc JSON cho từng ghi chú. Bản sao lưu toàn thư viện vẫn ở Cài đặt.
- Đổi tên ứng dụng, binary, package và artifact Windows thành rs_notes. Giữ identifier `dev.moc.notes`, khóa preferences, biến chẩn đoán và đường dẫn SQLite cũ.

## Thư viện Markdown

Chọn thư mục khi mở desktop lần đầu. Chọn thư mục trống ngay lần đầu để sao chép dữ liệu cũ. Đọc [hướng dẫn sử dụng](../README.md#dữ-liệu-và-sao-lưu) và [kiến trúc](../docs/architecture.md#lưu-trữ-desktop) trước khi thử với dữ liệu quan trọng.

Tệp Markdown có thể mở bằng ứng dụng khác. Đọc lại từ Cài đặt khi thay đổi bên ngoài. Ứng dụng đối chiếu theo đường dẫn, chưa theo dõi trực tiếp hay hợp nhất sửa đổi đồng thời. Chỉ mục ẩn giữ tài liệu Tiptap, trạng thái và nguồn Markdown. SQLite cũ chỉ phục vụ sao chép. Bản web vẫn dùng localStorage. Không đổi schema của ghi chú. Bộ phân tích Markdown được khóa ở `@tiptap/markdown@3.35.2`.

## Kết quả 24/12/2026

| Kiểm tra | Kết quả |
|---|---|
| npm ci --no-audit --no-fund | Đạt |
| npm run check | Đạt |
| npm run test | 38/38, gồm 4 test vault |
| npm run build | Đạt. Vite còn cảnh báo chunk chính khoảng 797 kB trước gzip |
| npm run test:e2e | 41/41 Chromium. Phần IPC cửa sổ và chọn thư mục dùng mock |
| tsc strict riêng tests/app.spec.ts và tests/window-frame.spec.ts | Đạt |
| cargo test --manifest-path src-tauri/Cargo.toml --locked | 10/10, gồm 3 test vault |
| npm run tauri -- build --debug --no-bundle | Đạt, src-tauri/target/debug/rs_notes |
| git diff --check | Đạt |

Trong lúc bổ sung test lưu liên tiếp, phát hiện bộ phân tích để lại thuộc tính tùy chọn mang giá trị undefined trên text node trong khối code. Đã chuẩn hóa qua JSON trước khi kiểm tra schema. Test xác minh dấu bao khối code và khoảng trắng của tệp nguyên văn sau hai lần sửa.

### Kiểm tra Tauri thật

Dùng Mutter headless, mỗi lần có HOME, XDG và D-Bus riêng, không mở dữ liệu cá nhân.

- Wayland mở thư mục cấu hình sẵn có một tệp tiếng Việt và checklist. Chỉ mục tạo ra chứa đúng nội dung.
- Xwayland khởi động với profile trống. Chọn mặc định bằng bàn phím, đọc được cấu hình và bốn tệp Markdown mẫu.
- Xwayland với SQLite v1 mẫu có bốn ghi chú gồm một ghi chú đã xóa. Chọn thư mục mặc định tạo ba tệp, trong đó có `Ghi chú/Từ cơ sở cũ.md`. Đã kiểm tra ghim, deletedAt và đối chiếu byte của SQLite trước và sau.

Có cảnh báo dịch vụ AT-SPI và RealtimeKit trong phiên tách biệt, cùng thông báo mất kết nối khi dừng compositor. Các lần thử kết thúc tiến trình sau kiểm tra lưu.

### Ảnh đối chiếu

| Giao diện | Trước | Sau | Màu tím | 720 × 480 |
|---|---|---|---|---|
| Sáng | [Modern](screenshots/after-light.png) | [rs_notes](rs_notes/workspace-light.png) | [Cài đặt](rs_notes/settings-light.png) | [Hẹp](rs_notes/small-light.png) |
| Tối | [Modern](screenshots/after-dark.png) | [rs_notes](rs_notes/workspace-dark.png) | [Cài đặt](rs_notes/settings-dark.png) | [Hẹp](rs_notes/small-dark.png) |

Ảnh trước và sau dùng Chromium 1260 × 820. Ảnh Tauri trên Xwayland gồm [lần đầu](rs_notes/first-launch.png) và [sau khi chọn thư mục](rs_notes/native.png).

### Giới hạn và kiểm tra thủ công

- Chưa chạy Windows, Xorg thuần, Fcitx/IBus thực, đa màn hình, thao tác đóng tương tác và chọn vị trí tùy ý qua hộp thoại hệ thống. Cần kiểm tra thêm các luồng này trước phát hành.
- Chưa hỗ trợ toàn bộ cú pháp riêng hoặc plugin Obsidian. Sao lưu cả thư mục ẩn để giữ nguyên dữ liệu. Từng tệp được ghi qua tệp tạm, mất điện giữa các lần ghi vẫn có thể để lại thay đổi một phần. Thử trước trên bản sao khi mở thư viện lớn hoặc có ứng dụng khác cùng sửa.
- Chưa đóng gói installer, phát hành hay push.
