# Kế hoạch chuyển Mộc Notes 0.1.7

0. Chụp trạng thái Git, kiểm tra CLI, cài dependency theo lock, đo baseline, chụp Gallery và Notes với dữ liệu mẫu.
1. Đối chiếu source với hướng dẫn SDK, xác nhận quyền, chốt ranh giới JS/native. Giao A1 và C1 ở hai detached worktree, mỗi agent một lần.
2. Đóng gói design/theme/ui 0.1.0, lưu tarball và integrity. Gắn Modern Compact, ánh xạ token và giữ preference.
3. Dùng control SDK cho nút và form. Tích hợp A1, đồng bộ sidebar, list, editor, menu, dialog và settings.
4. Giữ thuật toán fit cột. Kiểm tra gap, inset, toolbar, focus, resize và zoom ở nhiều viewport.
5. Đối chiếu plugin với ACL và đường đóng hiện tại, chỉ sửa CSS chrome.
6. Review diff theo ownership, tích hợp C1, kiểm tra submit, keyboard, dọn CSS cũ.
7. Chạy npm ci, check, unit, build, Playwright, Rust locked, Tauri debug và so ảnh. Phân biệt mock với desktop thật.
8. Ghi kết quả, giới hạn và commit cục bộ. Không push. Có thể quay lại giao diện cũ bằng revert các commit migration theo thứ tự ngược rồi npm ci, không chạm dữ liệu.
