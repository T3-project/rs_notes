# Thay đổi

## 0.1.1

- Linux: bật inline IME preedit sau khi Wry tạo webview, để cho phép Fcitx5 Unikey hiển thị chữ đang ghép tại vị trí nhập.
- Thêm `MOC_NOTES_INLINE_PREEDIT=0` để dùng lại hành vi Wry cũ cho riêng tiến trình khi cần chẩn đoán.
- Giới hạn Tauri ở nhánh 2.13 và thêm Linux binding `webkit2gtk 3`, theo manifest của Tauri 2.13 và khuyến cáo khi dùng `with_webview`.
- Hộp thoại không chặn Escape/Tab trong lúc IME đang composition; kiểm tra cả `isComposing` và keyCode 229 của các đường nhập cũ.
- Giữ identifier ứng dụng, cấu trúc SQLite và các ghi chú hiện có.

Xác minh: kiểm thử keyboard guard mô phỏng đạt. Việc bật inline preedit cần được xác nhận trên Fcitx5/WebKitGTK thật; kiểm thử Chromium không mô phỏng được tích hợp native này.

## 0.1.0

Bản đầu: ghi chú có định dạng, thư mục, tìm kiếm, ghim, thùng rác, SQLite, Markdown và bản sao lưu JSON.
