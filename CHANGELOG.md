# Thay đổi

## 0.1.3

- Linux: thêm adapter dùng API public `WebKitInputMethodContext` và `GtkIMMulticontext`; gắn GdkWindow kể cả khi webview đã realize, chuyển tiếp vòng đời bộ gõ và giải phóng các signal/context khi bỏ adapter.
- Ẩn riêng underline preedit bằng một range native alpha 0; giữ text, commit, ký tự kết hợp, vị trí con trỏ UTF-16 và định dạng underline của ghi chú.
- Với module GTK `fcitx`, gọi focus-out trước handler mặc định WebKit. Fcitx chốt rồi xóa preedit khi WebKit còn giữ composition, tránh đường xác nhận lại cùng một từ khi focus on hover đổi cửa sổ.
- Không đảo thứ tự của module Wayland hoặc module GTK khác; không sửa dữ liệu bằng heuristic tìm từ trùng.
- Thêm các công tắc chẩn đoán riêng tiến trình cho underline và focus-out; giữ các thay đổi cửa sổ của 0.1.2.
- Bản phát hành này cung cấp patch áp trên 0.1.2. Build frontend đạt. Fixture C gọi trực tiếp logic adapter với GLib thật và GTK/WebKit giả lập đạt 8 trường hợp preedit, UTF-16, underline trong suốt, sao chép surrounding và không phát commit giả. Chưa biên dịch với header native hoặc xác nhận executable Tauri/Fcitx trực tiếp trong môi trường chuẩn bị bản vá.

## 0.1.2

- Tắt native decoration; thêm thanh tiêu đề riêng theo theme với nút đóng và thu nhỏ bên trái.
- Dùng API cửa sổ Tauri cho kéo, phóng to/khôi phục bằng nhấp đúp và resize tám cạnh/góc.
- Bo khung 8px ở trạng thái thường; góc native trong suốt. Khi phóng to/toàn màn hình, bỏ radius và vùng resize.
- Nút đóng dùng `close()` để đi qua luồng flush trước khi thoát. Các điều khiển vẫn có khi khởi động hoặc khi không đọc được dữ liệu; lỗi API được hiện ra.
- Bản trình duyệt vô hiệu hóa nút cửa sổ; hộp thoại và thông báo nằm trong vùng nội dung, không che các điều khiển cửa sổ.
- Giữ inline preedit của 0.1.1. Làm rõ dấu gạch chân tạm biến mất khi chốt từ là composition feedback; bản này không ẩn dấu đó và không sửa mark gạch chân trong tài liệu.
- Giữ identifier, cơ sở dữ liệu và định dạng sao lưu.

Xác minh: build frontend đạt, 22/22 kiểm thử logic và 12/12 Playwright đạt. Xác minh native: chưa biên dịch hoặc chạy trực tiếp trên Mutter/Wayland ở môi trường chuẩn bị bản cập nhật. Kiểm thử IPC giả lập kiểm tra logic gọi API và đóng/lưu, không xác nhận hành vi compositor hoặc bộ gõ Fcitx thật.

## 0.1.1

- Linux: bật inline IME preedit sau khi Wry tạo webview, để cho phép Fcitx5 Unikey hiển thị chữ đang ghép tại vị trí nhập.
- Thêm `MOC_NOTES_INLINE_PREEDIT=0` để dùng lại hành vi Wry cũ cho riêng tiến trình khi cần chẩn đoán.
- Giới hạn Tauri ở nhánh 2.13 và thêm Linux binding `webkit2gtk 3`, theo manifest của Tauri 2.13 và khuyến cáo khi dùng `with_webview`.
- Hộp thoại không chặn Escape/Tab trong lúc IME đang composition; kiểm tra cả `isComposing` và keyCode 229 của các đường nhập cũ.
- Giữ identifier ứng dụng, cấu trúc SQLite và các ghi chú hiện có.

Xác minh: kiểm thử keyboard guard mô phỏng đạt. Việc bật inline preedit cần được xác nhận trên Fcitx5/WebKitGTK thật; kiểm thử Chromium không mô phỏng được tích hợp native này.

## 0.1.0

Bản đầu: ghi chú có định dạng, thư mục, tìm kiếm, ghim, thùng rác, SQLite, Markdown và bản sao lưu JSON.
