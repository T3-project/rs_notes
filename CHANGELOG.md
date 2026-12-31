# Thay đổi

## 0.4.0

- Giữ bốn cột ở cửa sổ rộng. Thu gọn cột thư mục theo chiều ngang hoặc đóng mở danh sách theo chiều dọc. Cả hai hiệu ứng đều tôn trọng tùy chọn giảm chuyển động.
- Xem kết quả tìm kiếm và chỉnh bộ lọc trong cột danh sách. Dùng Ctrl+F để tìm trong bài, Ctrl+Shift+F để tìm nội dung toàn thư viện, Ctrl+P để mở nhanh và Ctrl+Shift+P để mở bảng lệnh.
- Định dạng văn bản từ thanh công cụ. Gõ `/` ở đầu đoạn hoặc `[[` để xem gợi ý tại con trỏ. Thanh trạng thái hiển thị tình trạng lưu, số từ và số ký tự.
- Tìm thẻ theo tên hoặc nhóm, đặt hạn và chuyển trạng thái ngay trong bộ chọn. Thẻ trong danh sách ghi chú mặc định nằm trên một dòng và có thể tách dòng theo loại.
- Tạo thư mục tại chỗ, chuyển nhiều ghi chú và hoàn tác lưu trữ trong 8 giây. Thư viện mới có sẵn hướng dẫn, thư mục và thẻ mẫu. Thư viện hiện có chỉ thêm mẫu khi người dùng chọn.
- Mở ghi chú ở nhiều cửa sổ, dùng mẫu theo thư mục, liên kết tệp trên máy, chèn công thức và vẽ sơ đồ ngay trong bài.

## Rolling sau 0.3.0+17

- Hợp nhất giao diện Pleiades, thay biểu tượng bằng chữ N gấp giấy, rút gọn thanh tiêu đề và ô ghi chú.
- Chọn nhiều thẻ theo phép giao, hỗ trợ 24 màu. Tìm nhanh với Ctrl+P và tìm nâng cao với Ctrl+Shift+P.
- Mở liên kết theo thư mục hiện tại, xem đường dẫn và quay lại bằng Alt+←. Giữ liên kết trong nhóm bản sao.
- Xoá vĩnh viễn thư mục có xác nhận và giữ thùng rác cũ. Kiểm tra kết quả lưu trước khi báo thành công.
- Giữ khác biệt dấu tiếng Việt khi nhập, xác nhận di chuyển tệp Markdown ngoài ứng dụng và bảo vệ dữ liệu khi nhập lỗi.

## 0.3.0

- Tiêu đề dùng cùng trình soạn thảo với nội dung để hỗ trợ gõ tiếng Việt. Kết quả tìm kiếm mở trong danh sách thả xuống, giữ nguyên bố cục khi gõ.
- Thêm màu chữ, tô sáng, chèn ảnh, liên kết giữa ghi chú và danh sách liên kết ngược. Bản sao JSON mang theo ảnh.
- Tạo, đổi tên, đổi màu và xóa thẻ. Gắn hoặc gỡ thẻ ngay trên thẻ ghi chú hoặc cho nhiều ghi chú cùng lúc.
- Chọn một trong bốn thứ tự cho thư mục, danh sách ghi chú và trình soạn thảo. Các nút và thanh kéo đổi kích thước đi theo bố cục. Cập nhật menu chuột phải.

## 0.2.0

- Sao lưu trước nâng cấp, kiểm tra SHA-256 và khôi phục vào thư mục riêng. Giữ Markdown và chỉ mục v1.
- Ghi nhật ký trước khi thay tệp, phục hồi khi mở lại và cảnh báo khi phát hiện chỉnh sửa từ bên ngoài.
- Gửi các ghi chú đã đổi khi lưu nội dung, dùng lại văn bản tìm kiếm và chỉ dựng phần danh sách gần vùng nhìn thấy.
- Thêm SmoothCaret cho tiêu đề, trả về con trỏ hệ thống khi ghép chữ hoặc giảm chuyển động. Giữ bản sửa nhận diện cửa sổ GNOME từ rolling 0.1.7+10.

## 0.1.5

- Wayland: bật phần decoration/shadow CSD của GTK trên custom titlebar ẩn do Tao đã tạo; giữ các nút trong frontend và không tái tạo WebKit/input context. GTK sở hữu shadow extents/input region/DPI; không thêm gutter HTML.
- Bóng hai lớp, nhẹ hơn khi mất focus; bỏ bóng, margin và radius ở trạng thái maximize/fullscreen/tiled, kể cả các cạnh tiled riêng lẻ.
- Thêm command chỉ đọc `window_frame_state` và sự kiện `moc:window-state` để frontend giữ đúng góc/vùng resize khi xếp cửa sổ. Đăng ký listener trước khi đọc trạng thái; kết quả query cũ không được ghi đè event mới.
- Header 52px, nút đóng/thu nhỏ ở inset trái 8px. Vùng viết có khung bo nhẹ và nền chrome trung tính theo hướng Modern UI.
- Caret từ 90ms thành 150ms; CSS và Web Animation dùng chung duration/easing. Chữ nhập ngay, con trỏ trượt đuổi theo sau và giữ các fallback IME/selection/blur.
- Mã IME Rust/C/header và adapter lưu trữ giữ nguyên. Không thêm dependency.

Xác minh: build frontend, 22/22 unit tests và 25/25 Playwright đạt; parser GTK3 thật chấp nhận CSS bóng. Chưa build native Rust hoặc quan sát bóng trực tiếp trên Mutter trong môi trường chuẩn bị patch.

## 0.1.4

- Thay titlebar riêng bằng các thanh công cụ cùng hàng. Nút đóng/thu nhỏ hình tròn đi theo cột đầu tiên đang hiển thị; giữ vùng kéo, nhấp đúp maximize, resize tám hướng và radius 8px.
- Đưa toolbar Tiptap vào header bằng portal, không khởi tạo lại editor khi thu gọn cột. Menu Aa giữ các lệnh định dạng khi không đủ chiều rộng.
- Chỉnh tỷ lệ cột, màu sáng/tối, độ tương phản và nhịp chữ; giảm khoảng trống phía trên tài liệu, chuyển thông tin lưu xuống chân trang.
- Thêm caret hiển thị chuyển động mượt cho selection văn bản thu gọn. Tự nhường caret native khi composition, key229, mất focus, chọn vùng/bảng, chỉ đọc và giảm chuyển động; không sửa nội dung, selection hay vòng đời bộ gõ.
- Thêm cuộn mượt bánh xe cho danh sách/nội dung, giữ cử chỉ chính xác và các thao tác native; dừng animation khi người dùng gõ, kéo thanh cuộn hoặc caret tự cuộn vào vùng nhìn thấy.
- Chữ nội dung mặc định 550, bold700; tôn trọng prefers-reduced-motion.
- Giữ nguyên mã native IME và lưu trữ của 0.1.3. Người dùng đã xác nhận 0.1.3 build và hoạt động tốt trên máy đích.
- Ghi cách đối chiếu ký tự phản hồi terminal lọt ra prompt Fish bằng phiên tạm `fish --features=no-query-term`; không sửa cấu hình shell toàn cục.

Xác minh 0.1.4: build TypeScript/Vite đạt, 22/22 kiểm thử logic và 22/22 Playwright đạt. Kiểm tra bố cục sáng/tối và cửa sổ hẹp; các trường hợp composition là sự kiện giả lập trong Chromium. Native WebKitGTK/Mutter của bản UI mới cần chạy trên máy đích.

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
