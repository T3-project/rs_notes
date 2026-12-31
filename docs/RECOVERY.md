# Sao lưu và khôi phục Notes

## Khi nâng cấp

Lần đầu mở thư viện SQLite cũ chưa có bảng mẫu, Notes tự lưu `before-workspace-<UUID>.notesbackup` cạnh `library.sqlite3` trước khi nâng cấp. Hãy dành đủ chỗ cho một bản sao đầy đủ. Nếu sao lưu thất bại, ứng dụng dừng nâng cấp.

Khi mở thư viện hoặc khôi phục bản sao lưu có từ trước khi hỗ trợ loại nhóm thẻ, Notes coi mọi thẻ cũ là **Static**. Thứ tự, màu, mô tả và các thẻ cùng nhóm trên một ghi chú được giữ lại. Bản sao lưu mới giữ cả loại nhóm, thứ tự trạng thái, hạn và liên kết hoàn thành. Dùng phiên bản Notes có hỗ trợ các loại nhóm này để đọc tệp mới.

## Chuyển nguyên thư viện

1. Đợi trạng thái **Đã lưu**. Trong **Cài đặt → Thư viện**, chọn **Sao lưu** và một tên tệp mới có đuôi `.notesbackup`.
2. Chép tệp này đến máy đích. Thư viện chứa nội dung, sơ đồ, mẫu, ảnh gốc, thư mục, thẻ, liên kết, trạng thái kho và thiết lập. Liên kết tệp trên máy giữ đường dẫn riêng tư. Chép riêng các tệp gốc và dùng **Chọn lại tệp…** nếu chuyển sang máy có đường dẫn khác. Tệp chưa được mã hóa. Hãy giữ bản sao ở nơi riêng tư.
3. Khi mở ứng dụng lần đầu, chọn **Khôi phục bản sao lưu**. Nếu đã mở thư viện, vào **Cài đặt → Khôi phục**. Đọc xác nhận thay thế rồi chọn tệp.
4. Notes kiểm tra loại tệp, phiên bản, tính toàn vẹn SQLite, khóa ngoại, tài liệu và ảnh. Trước khi thay dữ liệu, Notes tạo `before-restore-<UUID>.notesbackup` cạnh thư viện hiện tại. Nếu tạo bản dự phòng thất bại thì dừng khôi phục.
5. Sau khi khôi phục, kiểm tra thư mục, thẻ, bài có ảnh, liên kết và Kho lưu trữ. Dùng lại bản dự phòng nếu cần quay về trạng thái trước đó.

Trên Linux, thư viện nằm tại `$XDG_DATA_HOME/Notes/library.sqlite3` hoặc `~/.local/share/Notes/library.sqlite3`. Đảm bảo có đủ dung lượng cho bản sao và tệp làm việc. Nếu không mở được thư viện, giữ nguyên tệp và nhật ký SQLite đi kèm. Không thử ghi đè bằng một tệp trống.

Khi làm việc với nhiều cửa sổ, hãy lưu hoặc hủy mẫu đang soạn và kết thúc sửa nhãn sơ đồ trước khi sao lưu hoặc khôi phục. Notes đợi các cửa sổ lưu xong rồi mới tiếp tục.

## Nhập thêm ghi chú

- Chọn **Xuất** trên ghi chú hoặc nhóm đã chọn, hoặc **Xuất thư mục** trên menu thư mục. Chọn **Notes (.notes)**. Tệp giữ tài liệu rich text, sơ đồ có thể sửa, ảnh, thẻ, thời điểm, ghim, liên kết ghi chú và trạng thái lưu trữ. Tệp chia sẻ chỉ giữ tên của tệp liên kết. Đường dẫn cục bộ, tệp gốc và mẫu riêng của thư mục được loại khỏi gói. Tên thư mục và thẻ trùng sẽ dùng danh mục sẵn có ở nơi nhập.
- Gói `.notes` giữ hạn của các ghi chú đã chọn. Với nhóm Dynamic có trạng thái được gắn hoặc được liên kết với hạn, gói mang theo cả các trạng thái còn lại, gồm tên, màu và mô tả. Khi nhập, loại và thứ tự nhóm sẵn có ở máy đích được ưu tiên. Nếu có xung đột khiến một ghi chú nhận hai trạng thái cùng nhóm hoặc mất liên kết hạn, quá trình nhập sẽ dừng và hoàn tác.
- Trong **Cài đặt → Nhập .md / .notes**, chọn gói cần nhập. Mỗi bài có ID mới. Liên kết giữa các bài cùng gói được ánh xạ lại. Để tránh trỏ nhầm sang một bài có sẵn, liên kết ra ngoài gói không tự kết nối lại.
- Nhập Markdown tạo ghi chú mới trong thư mục đang mở hoặc QuickNotes. Ảnh cục bộ được hỗ trợ qua đường dẫn `assets/tên-tệp`. Ảnh mạng không được tự tải. Có thể xuất Markdown, TXT hoặc PDF để chia sẻ. ZIP chỉ dùng đóng gói đầu ra.

## Xóa và lưu trữ

Xóa vĩnh viễn yêu cầu xác nhận và không có nút hoàn tác. Liên kết từ ghi chú khác có thể mất đích. Nếu vẫn có thể cần đọc lại, chọn **Lưu trữ**. Trong kho, tìm theo tiêu đề, lọc theo thư mục hoặc thẻ. Chọn **Lấy ra khỏi kho** để chỉnh sửa.

Bản thiết kế SQLite không tự mở hoặc chuyển đổi kho Markdown, JSON hay bản sao lưu của kiến trúc trước. Giữ riêng dữ liệu cũ nếu còn cần. Chỉ nhập những tệp Markdown muốn tạo thành ghi chú mới.
