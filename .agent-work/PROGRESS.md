# Nhật ký 24/12/2026

- D0 bắt đầu từ main sạch, tách branch, clone SDK, chạy baseline và dựng Gallery. Chromium được tải sau khi được phép. Ghi nhận một test reduced motion không ổn định.
- D1 chốt contract token. Chủ dự án xác nhận quyền SDK nên tích hợp package frontend trực tiếp. Đã kiểm tra npm ci không cần đường dẫn ngoài repo.
- A1 và C1 chạy song song, mỗi CLI nhận đúng file task. Agy sửa xong CSS rồi bị chặn quyền command. Codex lưu diff, kiểm tra git diff --check và tích hợp thủ công. Copilot thêm một test theme. Đã đối chiếu patch trước khi dọn hai worktree tạm.
- U1 và L1 thay control, theme, CSS và typography. Kiểm tra form submit, disabled, aria-current, aria-pressed, kích thước click và focus. Lần tích hợp đầu đạt 34/34 E2E. Thêm test hình học đạt 35/35. So ảnh thấy tên và số lượng cùng bị cắt khi danh sách hẹp, đã chuyển phần đếm sang dạng số ở bề rộng tiêu đề ≤230 px. Thêm test Enter khi tạo thư mục ở 720×480.
- Q1 phát hiện lại lỗi baseline smooth scroll. Đã đồng bộ test với sự kiện media trước wheel. Kiểm tra TypeScript riêng hai file E2E phát hiện WheelEventInit mang kiểu Window không truyền qua Playwright được, đã loại view và relatedTarget khỏi kiểu đầu vào helper. Không sửa smooth-scroll.ts. Kết quả ở TEST_REPORT.md.
