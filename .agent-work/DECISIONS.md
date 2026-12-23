# Quyết định

1. Chủ dự án sở hữu cả rs_notes và pleiadesUIKit, đã cho phép tích hợp và phân phối SDK trong rs_notes. Dùng ba tarball chính thức từ cùng commit. npm ci kiểm tra SHA-512 theo lockfile, không phụ thuộc repo ngang cấp hoặc registry riêng. Không phát hành SDK riêng.
2. Chỉ đổi presentation. Dùng mode cũ thay cho system để tránh đổi theme khi khởi động. Không ghi file cấu hình chung hoặc đổi key.
3. Giữ logic native, layout, data và editor. Giữ thứ tự và vị trí điều khiển cửa sổ của Notes. Bỏ màu vàng đặc của note đang chọn để khớp nền pressed của Gallery, giữ amber cho ghim, focus và thao tác chính.
4. Hai worker làm việc ở detached worktree riêng. Codex tiếp quản lệnh kiểm tra bị chặn của Agy, không bật chế độ bỏ qua quyền và không gọi lại agent.

## Thay đổi sau bfd08b0

Chủ dự án chọn thư mục tệp theo kiểu Obsidian. Desktop tự lưu Markdown, giữ chỉ mục ẩn để tránh mất rich text, ghim và thùng rác. SQLite cũ chỉ đọc. Giữ identifier, khóa preferences và adapter IME. Chi tiết trong [RS_NOTES.md](RS_NOTES.md).

## Bố cục và ngôn ngữ sau 6bdb431

- Dùng Ocean khi thiếu tùy chọn hợp lệ. Cấu hình cũ không phân biệt Amber được chọn thủ công hay được ghi tự động nên giữ mọi giá trị Amber đã lưu.
- Ngôn ngữ mặc định English, lưu theo máy ở `rs_notes.language`. Màn hình chọn thư mục có sẵn cả hai lựa chọn. Chỉ tạo nội dung mẫu theo ngôn ngữ hiện tại khi thư viện chưa có dữ liệu.
- Dùng chung titlebar trên toàn chiều ngang, giữ ô tìm kiếm ở giữa khi co cột và giữ nút Settings ở góc dưới trái. Chuyển động trượt có thời lượng 190 ms, tắt theo thiết lập giảm chuyển động. Giữ nguyên Tiptap và mô hình lưu.

## Quy tắc xóa dữ liệu đã xác nhận cho PR #13

- Người dùng quản lý trực tiếp tệp Markdown trên đĩa. Xóa ngoài ứng dụng là hard delete. Khi đối soát, loại bỏ cả ghi chú và metadata tương ứng khỏi chỉ mục. Không đưa vào Trash, tự khôi phục hay tạo lại tệp qua autosave.
- Xóa trong ứng dụng là soft delete. Giữ nội dung và metadata trong Trash cho đến khi người dùng khôi phục hoặc xóa vĩnh viễn. Đọc lại thư mục giữ nguyên các mục đã có trong Trash.
- Giữ atomic write, phát hiện xung đột và rollback hiện tại. Không bổ sung transaction journal, WAL hoặc framework phục hồi sau sự cố trong giai đoạn này.
