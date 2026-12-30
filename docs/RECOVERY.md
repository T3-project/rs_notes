# Sao lưu và khôi phục Notes

## Chuyển nguyên thư viện

1. Đợi trạng thái **Đã lưu**. Trong **Cài đặt → Thư viện**, chọn **Sao lưu** và một tên tệp mới có đuôi `.notesbackup`.
2. Chép tệp này đến máy đích. Thư viện chứa nội dung, ảnh gốc, thư mục, thẻ, liên kết, trạng thái kho và thiết lập. Tệp chưa được mã hóa. Hãy giữ bản sao ở nơi riêng tư.
3. Khi mở ứng dụng lần đầu, chọn **Khôi phục bản sao lưu**. Nếu đã mở thư viện, vào **Cài đặt → Khôi phục**. Đọc xác nhận thay thế rồi chọn tệp.
4. Notes kiểm tra loại tệp, phiên bản, tính toàn vẹn SQLite, khóa ngoại, tài liệu và ảnh. Trước khi thay dữ liệu, Notes tạo `before-restore-<UUID>.notesbackup` cạnh thư viện hiện tại. Nếu tạo bản dự phòng thất bại thì dừng khôi phục.
5. Sau khi khôi phục, kiểm tra thư mục, thẻ, bài có ảnh, liên kết và Kho lưu trữ. Dùng lại bản dự phòng nếu cần quay về trạng thái trước đó.

Trên Linux, thư viện nằm tại `$XDG_DATA_HOME/Notes/library.sqlite3` hoặc `~/.local/share/Notes/library.sqlite3`. Đảm bảo có đủ dung lượng cho bản sao và tệp làm việc. Nếu không mở được thư viện, giữ nguyên tệp và nhật ký SQLite đi kèm. Không thử ghi đè bằng một tệp trống.

## Nhập thêm ghi chú

- Chọn **Xuất** trên ghi chú hoặc nhóm đã chọn, hoặc **Xuất thư mục** trên menu thư mục. Chọn **Notes (.notes)**. Tệp giữ tài liệu rich text, ảnh, thẻ, thời điểm, ghim, liên kết và trạng thái lưu trữ. Tên thư mục và thẻ trùng sẽ dùng danh mục sẵn có ở nơi nhập.
- Trong **Cài đặt → Nhập .md / .notes**, chọn gói cần nhập. Mỗi bài có ID mới. Liên kết giữa các bài cùng gói được ánh xạ lại. Để tránh trỏ nhầm sang một bài có sẵn, liên kết ra ngoài gói không tự kết nối lại.
- Nhập Markdown tạo ghi chú mới trong thư mục đang mở hoặc QuickNotes. Ảnh cục bộ được hỗ trợ qua đường dẫn `assets/tên-tệp`. Ảnh mạng không được tự tải. Có thể xuất Markdown, TXT hoặc PDF để chia sẻ. ZIP chỉ dùng đóng gói đầu ra.

## Xóa và lưu trữ

Xóa vĩnh viễn yêu cầu xác nhận và không có nút hoàn tác. Liên kết từ ghi chú khác có thể mất đích. Nếu vẫn có thể cần đọc lại, chọn **Lưu trữ**. Trong kho, tìm theo tiêu đề, lọc theo thư mục hoặc thẻ. Chọn **Lấy ra khỏi kho** để chỉnh sửa.

Bản thiết kế SQLite không tự mở hoặc chuyển đổi kho Markdown, JSON hay bản sao lưu của kiến trúc trước. Giữ riêng dữ liệu cũ nếu còn cần. Chỉ nhập những tệp Markdown muốn tạo thành ghi chú mới.
