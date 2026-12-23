# Pleiades 0.1.0

Ba tarball từ [pleiadesUIKit](https://github.com/Pleiades-project/pleiadesUIKit/tree/23af0db26c10fff71e452553564965a285c25590), commit 23af0db26c10fff71e452553564965a285c25590. Chủ dự án xác nhận quyền tích hợp vào Mộc Notes. Giữ nguyên LICENSE của SDK, package ghi UNLICENSED. Quyền này không cấp giấy phép công cộng cho bên thứ ba.

Để tái tạo, checkout đúng commit SDK, chạy `npm ci && npm run pack:sdk`, lấy ba file design, theme và ui trong artifacts. Khi nâng cấp, cập nhật đồng thời ba đường dẫn file trong package.json, tạo lại lockfile và kiểm tra integrity cùng `npm ci`. Build Notes bình thường chỉ cần checkout Notes.
