# Kiến trúc Notes

Bản desktop dành cho một người dùng, một cửa sổ và một thư viện ngoại tuyến. Pleiades Balanced phụ trách khung cửa sổ, bảng màu và thu phóng. Tiptap quản lý phiên soạn thảo, kể cả IME và SmoothCaret. Rust phụ trách đọc ghi, kiểm tra tài liệu, giao dịch và in. Identifier vẫn là `dev.moc.notes`.

## Thư viện

`src-tauri/src/schema.sql` là lược đồ v1. Tauri dùng thư mục dữ liệu của hệ điều hành và nối `Notes/library.sqlite3`. Trên Linux, đường dẫn mặc định là `~/.local/share/Notes/library.sqlite3`. Biến `XDG_DATA_HOME` được tôn trọng. Không có quy trình tự động chuyển dữ liệu kho cũ.

- `library` phân biệt thư viện và gói trao đổi. SQLite lưu application ID và user version. `preferences` giữ thiết lập ngôn ngữ, hiển thị, bố cục và in.
- `notes` chứa UUID, tiêu đề, thời điểm, trạng thái, bản xem trước tối đa 160 ký tự, revision nội dung và bộ đếm di chuyển. `note_documents` giữ độ dài gốc, codec và BLOB của Tiptap JSON. Tài liệu dưới 512 byte giữ dạng thô. Từ 512 byte, mức 1 chỉ được dùng khi tiết kiệm ít nhất 10%. Mức 6 áp dụng cho tài liệu trong kho nếu nhỏ hơn bản gốc.
- `folders` lưu thứ tự tạo. Hai trigger bảo vệ QuickNotes. `tags` và `note_tags` biểu diễn quan hệ nhiều–nhiều và thứ tự thẻ trên bài.
- `note_links` lập chỉ mục cả chiều đi và chiều đến. Xóa đích vẫn giữ nhãn liên kết trong bài nguồn. Mở liên kết hỏng sẽ báo lỗi.
- `assets` giữ byte gốc, kích thước và khóa SHA-256 kèm đuôi ảnh. `note_assets` ghi nhận mỗi ảnh dùng trong bài. `unused_assets` ghi lại ảnh đã tách để còn dùng được khi hoàn tác trong phiên. Lần mở sau dọn các ứng viên không còn được dùng. Xóa hẳn ghi chú kiểm tra ngay các ảnh của bài đó.
- `note_search` dùng FTS5 trigram với `detail=none` và `columnsize=0`. Từ khóa, tiêu đề và văn bản chỉ mục được chuẩn hóa chữ thường, bỏ dấu tiếng Việt, đổi đ thành d. Tìm đoạn con từ ba ký tự dùng GLOB có escape. Truy vấn ngắn dùng instr. Chỉ mục cất cả bản văn đã chuẩn hóa để xác minh kết quả. Chỉ ghi chú đang hoạt động có hàng trong FTS. Lệnh `rebuild` dựng lại chỉ mục trong một giao dịch.

Kết nối SQLite nằm trong `Library` với khóa tuần tự. IPC truy vấn và ghi chạy trên luồng công việc của Tauri. Bật khóa ngoại, synchronous FULL và rollback journal. SQLite có thể tạo tệp nhật ký tạm trong giao dịch. Chỉ sao lưu bằng chức năng của Notes. Không sao chép tệp đang ghi. Lúc rảnh sau các thao tác giải phóng dung lượng, ứng dụng thu hồi từng phần. Người dùng có thể tối ưu chỉ mục và trang trống trong Cài đặt.

## Đường đi của dữ liệu

1. Đọc cấu hình trước khi gắn giao diện. Tải danh mục và trang đầu. Sau đó đọc tài liệu đang mở, kích thước ảnh và trang liên kết ngược. Bản xem thử trên trình duyệt có adapter riêng và dữ liệu thử riêng.
2. `use-library.ts` giữ tối đa năm trang, mỗi trang 100 dòng. Truy vấn nối trang dùng khóa sắp xếp của dòng cuối. Khi nhảy xa, truy vấn dùng vị trí. Giao diện chỉ dựng hàng trong vùng nhìn thấy cùng vùng đệm. Đổi bộ lọc sẽ bỏ kết quả truy vấn cũ. Chỉ tải danh sách ID đầy đủ khi cần thao tác hàng loạt.
3. `RichEditor` gửi hàm đọc ảnh chụp bất biến của tài liệu. `SaveQueue` gom chỉnh sửa theo ID. Lưu sau 350 ms hoặc sau tối đa 5 giây gõ liên tục. Phiên IME và thao tác kéo hoãn ghi. Cập nhật nội dung cần khớp revision và bài phải đang hoạt động. Nếu ghi lỗi, giữ bản nháp trong bộ nhớ và chặn đóng cửa sổ bình thường. Buộc dừng tiến trình vẫn có thể mất phần chưa ghi.
4. Cập nhật nội dung và chỉ mục chung giao dịch. Thay đổi thư mục, ghim hay phân loại chỉ tác động metadata. Khi đưa vào kho, mã hóa lại và gỡ khỏi FTS. Khi lấy ra, dựng lại hàng FTS. Xóa thư mục chuyển bài trong kho về QuickNotes.
5. `use-note-drag.ts` dùng Pointer Events và pointer capture, bắt đầu sau 6 px. Nhận diện đích và tự cuộn tại chỗ. Khi thả, cùng một lệnh `move` xử lý cả menu và kéo. Giao dịch trả ID, nguồn và số lần di chuyển sau ghi. Trong 8 giây, `undo` chỉ trả lại các bài chưa chuyển tiếp và còn thư mục nguồn.

## Trao đổi và in

Xem [sao lưu và khôi phục](RECOVERY.md). Mọi đường dẫn nhập hoặc xuất native do hộp thoại hệ thống chọn. Các tệp xuất được dựng trong thư mục tạm. Tên tệp không được chứa thành phần đường dẫn. Ảnh cho Markdown và TXT nằm trong `assets/`. Đường dẫn ảnh từ Markdown chỉ được đọc trong thư mục assets liền kề, loại bỏ liên kết tượng trưng. HTML lạ và ảnh chưa hỗ trợ được giữ dạng văn bản.

`print.ts` dựng vùng in riêng từ Tiptap JSON, giải mã ảnh và đợi font sẵn sàng. Lề 18 mm, giấy A4 hoặc Letter, có hướng ngang. Bộ chia trang lặp hàng tiêu đề của bảng dài. Hàng hay mục danh sách cao hơn cả trang có thể bị từ chối. Bản xem trước nhiều ghi chú hiển thị bài đầu tiên. Từng bài được in riêng trong WebView đang mở. WebKitGTK dùng PrintOperation, WebView2 dùng PrintToPdf. Trình duyệt dùng hộp thoại in.

`print.rs` kiểm tra số trang thực, ánh xạ lại ID đối tượng PDF, ghi luồng ảnh và phông chữ lần lượt, giữ bảng vị trí, liên kết và từ điển trang tới cuối. Mỗi bài bắt đầu ở trang mới. Liên kết web và liên kết nội bộ có đích trong tài liệu được tạo lại từ tọa độ vùng in. Hủy giữa hai bài sẽ dọn thư mục tạm. Phần đang in có thể phải đợi trình điều khiển hoàn tất.

## Kiểm thử

Chạy các bước trong [Quality](../.github/workflows/ci.yml). Đo bằng [bộ đo Release](../bench/README.md) trên VM, dùng hồ sơ biệt lập. Trước khi phát hành cần kiểm tra PDF trực tiếp trên cả Linux và Windows, gồm chữ tiếng Việt, bảng dài, ảnh, liên kết, màu nền, trang ngang, số trang và ZIP.
