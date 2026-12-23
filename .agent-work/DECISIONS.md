# Quyết định

1. Dùng ba tarball chính thức từ cùng commit sau khi chủ dự án cấp quyền. npm ci kiểm tra SHA-512 theo lockfile, không phụ thuộc repo ngang cấp hoặc registry riêng. Không phát hành SDK.
2. Chỉ đổi presentation. Dùng mode cũ thay cho system để tránh đổi theme khi khởi động. Không ghi file cấu hình chung hoặc đổi key.
3. Giữ logic native, layout, data và editor. Giữ thứ tự và vị trí điều khiển cửa sổ của Notes. Bỏ màu vàng đặc của note đang chọn để khớp nền pressed của Gallery, giữ amber cho ghim, focus và thao tác chính.
4. Hai worker làm việc ở detached worktree riêng. Codex tiếp quản lệnh kiểm tra bị chặn của Agy, không bật chế độ bỏ qua quyền và không gọi lại agent.

## Thay đổi sau bfd08b0

Chủ dự án chọn thư mục tệp theo kiểu Obsidian. Desktop tự lưu Markdown, giữ chỉ mục ẩn để tránh mất rich text, ghim và thùng rác. SQLite cũ chỉ đọc. Giữ identifier, khóa preferences và adapter IME. Chi tiết trong [RS_NOTES.md](RS_NOTES.md).
