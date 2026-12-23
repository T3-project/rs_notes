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
