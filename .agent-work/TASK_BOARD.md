# Bảng công việc

TODO → READY → IN_PROGRESS → REVIEW → VERIFIED → DONE. BLOCKED ghi kèm nguyên nhân.

| ID | Agent | Ưu tiên | Phụ thuộc | File sở hữu | Tiêu chí | Trạng thái | Xác minh |
|---|---|---|---|---|---|---|---|
| D0 | Codex | P0 | — | .agent-work | Audit và baseline | DONE | Baseline đã ghi ở TEST_REPORT.md |
| D1 | Codex | P0 | D0 | package*.json, vendor/pleiades, src/main.tsx, src/styles.css | Modern Compact, lock tái lập | DONE | npm ci, build và npm ls đạt |
| A1 | Agy | P1 | D1 contract | src/components/editor.css, phần toolbar | Toolbar ≤34px và popover | DONE | Codex kiểm tra diff thay Agy khi command bị chặn. 4 nhóm 34 px, menu đạt |
| C1 | Copilot | P1 | D1 contract | tests/modern-layout.spec.ts, theme | Đổi sáng tối và reload | DONE | Test theme và reload đạt |
| U1 | Codex | P0 | D1 | src/App.tsx, src/styles.css | Control SDK, giữ submit và focus | DONE | Enter, dialog, toolbar và focus đạt |
| L1 | Codex | P0 | U1,A1 | src/styles.css, src/components/{editor,window-frame}.css | Gap 6, inset 8, không lỗi resize | DONE | Đạt geometry và resize, so ảnh 720×480 và 1260×820 |
| Q1 | Codex | P0 | L1,C1 | tests, .agent-work | Test tích hợp, so ảnh và báo cáo | DONE | 36 E2E, 34 unit, 7 Rust, build và smoke Linux đạt |
| M1 | Kiểm thử thủ công | P1 | Q1 | Không sửa file | IME, đa màn hình, Windows, Xorg và đóng tương tác | BLOCKED | Thiếu môi trường đích và tương tác thật, xem TEST_REPORT.md |

## Nâng cấp rs_notes sau bfd08b0

| ID | Agent | Ưu tiên | Phụ thuộc | File sở hữu | Tiêu chí | Trạng thái | Xác minh |
|---|---|---|---|---|---|---|---|
| A2 | Antigravity | P1 | Q1 | src/components/RichEditor.tsx, editor.css | Thanh định dạng trong panel và co gọn | DONE | Codex review, E2E toolbar, ảnh hẹp |
| C2 | GitHub Copilot | P1 | Q1 | src/components/AccentPicker.tsx, accent-picker.css | 8 màu, radio có nhãn | DONE | Codex review, TypeScript, E2E chọn màu và reload |
| V2 | Codex | P0 | Q1 | src/lib/vault*, storage.ts, model.ts, export.ts, package*.json | Đọc Markdown, ánh xạ tên, giữ rich text | DONE | Review và 4 unit vault |
| N2 | Codex | P0 | V2 | src-tauri, workflow Windows | Đổi tên, giữ identifier, ghi an toàn và đọc SQLite cũ | DONE | Review, 10 Rust, build và smoke Linux |
| U2 | Codex | P0 | A2,C2,V2,N2 | App.tsx, styles.css, components sau bàn giao, index.html, seed.ts | Tìm kiếm, menu, đổi màu, chọn thư mục, xuất đa định dạng | DONE | Review, ảnh và E2E |
| Q2 | Codex | P0 | U2 | tests, docs, README, .agent-work | Xác minh tích hợp, ghi giới hạn | DONE | 38 unit, 41 E2E, 10 Rust và 3 smoke Linux |
| M2 | Kiểm thử thủ công | P1 | Q2 | Không sửa file | IME thật, Windows, Xorg thuần và hộp thoại native | BLOCKED | Cần phiên tương tác trên môi trường đích, xem RS_NOTES.md |

## Ocean và hai ngôn ngữ

| ID | Agent | Ưu tiên | Phụ thuộc | File sở hữu | Tiêu chí | Trạng thái | Xác minh |
|---|---|---|---|---|---|---|---|
| A3 | Antigravity | P1 | Q2 | src/seed.ts | Ba thư mục, bốn ghi chú mẫu theo ngôn ngữ | DONE | Codex review, native EN và VI |
| C3 | GitHub Copilot | P1 | Q2 | src/components/RichEditor.tsx, editor-actions.ts | Nhãn song ngữ, giữ logic editor | DONE | Codex review, menu và editor E2E |
| I3 | Codex | P0 | A3,C3 | src/lib, src/components sau bàn giao, src-tauri/src, index.html | Ngôn ngữ phiên và native, ngày, lỗi, nhãn, placeholder | DONE | Review, unit, Rust, E2E, hai phiên cài mới |
| L3 | Codex | P0 | I3 | App.tsx, styles.css, editor.css | Ocean, titlebar, Settings, hiệu ứng trượt | DONE | Review, ảnh, test vị trí và reduced motion |
| Q3 | Codex | P0 | L3 | tests, docs, .agent-work | Xác minh, đối chiếu ảnh desktop và cập nhật tài liệu | DONE | 38 unit, 45 E2E, 10 Rust, 3 phiên desktop |
| L4 | Codex | P1 | Q3 | App.tsx, RichEditor.tsx, editor.css, styles.css, workspace.spec.ts, ảnh workspace | Nút tập trung nằm trong panel kể cả khi trống | DONE | Review ảnh, 9 độ rộng, TypeScript, 45/45 E2E và build debug Linux |
| L5 | Codex | P1 | L4 | App.tsx, use-note-selection.ts, styles.css, multi-select.spec.ts, README | Ctrl chọn nhiều ghi chú và thao tác theo nhóm | DONE | Review, 49 E2E, 38 unit, TypeScript, build debug Linux |
| Q5 | Codex | P0 | L5 | vault.rs, lib.rs, vault.ts, vault.test.ts, README và báo cáo | Bảo vệ tệp, rà soát chỉ mục, giữ Markdown gốc | DONE | Review diff, 39 unit, 49 E2E, 12 Rust, Clippy, build và 3 phiên Linux |
