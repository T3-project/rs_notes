# Nhật ký 24/12/2026

- D0 bắt đầu từ main sạch, tách branch, clone SDK, chạy baseline và dựng Gallery. Chromium được tải sau khi được phép. Ghi nhận một test reduced motion không ổn định.
- D1 chốt contract token. Chủ dự án xác nhận quyền SDK nên tích hợp package frontend trực tiếp. Đã kiểm tra npm ci không cần đường dẫn ngoài repo.
- A1 và C1 chạy song song, mỗi CLI nhận đúng file task. Agy sửa xong CSS rồi bị chặn quyền command. Codex lưu diff, kiểm tra git diff --check và tích hợp thủ công. Copilot thêm một test theme. Đã đối chiếu patch trước khi dọn hai worktree tạm.
- U1 và L1 thay control, theme, CSS và typography. Kiểm tra form submit, disabled, aria-current, aria-pressed, kích thước click và focus. Lần tích hợp đầu đạt 34/34 E2E. Thêm test hình học đạt 35/35. So ảnh thấy tên và số lượng cùng bị cắt khi danh sách hẹp, đã chuyển phần đếm sang dạng số ở bề rộng tiêu đề ≤230 px. Thêm test Enter khi tạo thư mục ở 720×480.
- Q1 phát hiện lại lỗi baseline smooth scroll. Đã đồng bộ test với sự kiện media trước wheel. Kiểm tra TypeScript riêng hai file E2E phát hiện WheelEventInit mang kiểu Window không truyền qua Playwright được, đã loại view và relatedTarget khỏi kiểu đầu vào helper. Không sửa smooth-scroll.ts. Kết quả ở TEST_REPORT.md.

## Nâng cấp rs_notes

- Tách nhánh từ bfd08b0. A2 và C2 chạy CLI một lượt mỗi bên, worktree riêng. Codex review, tiếp nhận file, nối vào App, hoàn thiện CSS và menu editor. Đã dọn hai worktree tạm.
- V2 và N2 đổi adapter desktop sang thư viện Markdown, giữ đường đọc SQLite cũ. U2 tích hợp màn hình chọn thư mục, lưu, đổi thư viện, xử lý lỗi và xuất từng ghi chú.
- Q2 kiểm tra Chromium, Rust, WebKitGTK thật và SQLite mẫu tách biệt. Xem [kết quả](RS_NOTES.md).

## Ocean và hai ngôn ngữ

- Tách A3 cho Antigravity và C3 cho GitHub Copilot ở hai worktree từ 6bdb431, một lần gọi mỗi CLI. Đã review, tích hợp và dọn hai worktree sau khi so diff.
- Codex nối ngôn ngữ cho màn hình khởi động, cài đặt, editor, menu và Rust. Đổi titlebar, vị trí nút, màu mặc định và chuyển động. Rà ảnh hẹp, tách khoảng bấm Settings khỏi nội dung editor trong focus mode.
- Bổ sung kiểm tra tự động cho thiết lập mặc định, lưu lựa chọn, đổi ngôn ngữ tại chỗ, chuyển động, reduced motion và vị trí. Đã chạy desktop tách biệt với cả English và Tiếng Việt.
