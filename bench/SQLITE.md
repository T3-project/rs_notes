# Nghiệm thu Notes SQLite trên Arch Linux

Đo bản Release x86_64 có giao diện nhúng. Mã SHA-256 của tệp thực thi là `c9da4d0c36af8bacfb1999a045cd132dfd3e84fe474afe77d0875c341149b0f5`. Dữ liệu nằm trên ext4 của VM. Giao diện chạy bằng Xvfb, WebKitGTK và D-Bus biệt lập. Xem [cách chạy](README.md).

## Kết quả

Mỗi quy mô có ba lượt làm nóng bị loại và 20 lượt mở ứng dụng. P95 lấy mẫu có thứ hạng làm tròn lên của 95% số mẫu. PSS tính cả tiến trình con và phân bổ bộ nhớ chia sẻ theo tỷ lệ. Phần tăng bộ nhớ là hiệu hai giá trị p95 sau một giây rảnh.

| Chỉ số p95 | 1.000 bài | 100.000 bài | Ngưỡng |
| --- | ---: | ---: | --- |
| Khởi động đến khi gõ được | 822,6 ms | 771,0 ms | 1.000 / 1.500 ms |
| Chuyển bài văn bản | 93,0 ms | 89,0 ms | 100 ms |
| Tìm kiếm, lấy p95 cao nhất trong ba từ khóa | 59,0 ms | 98,0 ms | 150 ms |
| Ctrl+S trên 4 KiB | 45,0 ms | 31,0 ms | 100 ms |
| PSS khi rảnh | 364,0 MiB | 369,0 MiB | Tăng tối đa 64 MiB |
| Mở bài dài có ảnh ở cuối | 96,0 ms | 101,0 ms | Đo bổ sung |
| Cuộn tới ảnh 4K và giải mã | 150,0 ms | 130,0 ms | Đo bổ sung |

PSS khi rảnh tăng 5,0 MiB. Hai bộ dữ liệu đều có bài ghim 4 KiB, bài ngắn 256 byte và mỗi 250 bài có một bài dài hơn 65 KiB. Các bài dài dùng chung một ảnh PNG 3840 × 2160, khoảng 7,9 MiB. Chỉ bộ 100.000 mới có 80.000 bài trong kho. Mỗi lượt đo kiểm tra ảnh ở cuối bài chưa được cấp URL khi ở xa vùng hiển thị. Sau khi cuộn đến ảnh, bộ đo đợi trình duyệt giải mã xong. Sau mỗi lượt, Python đọc lại tài liệu đã lưu và kiểm tra số ký tự được thêm.

Các số liệu chỉ đại diện cho VM, văn bản giả lập lặp nhiều và một ảnh dùng chung. Cần đo thêm với thư viện gồm nhiều ảnh khác nhau và nhiều thẻ. Bản cũ `420f44b` đã chạy thử ba lượt ở 1.000 bài trên tmpfs, trung vị khởi động 601,6 ms và Ctrl+S 21 ms. Dữ liệu và ổ đĩa khác nhau, số mẫu cũ không đủ để so sánh p95.

## Kiểm tra chức năng

- 7 ca kiểm thử Rust đã qua, gồm giao dịch, revision, QuickNotes, nén, chỉ mục, trang, thu hồi ảnh, gói trao đổi, khôi phục và liên kết PDF. 29 ca Vitest đã qua, gồm hàng đợi lưu, IME, hoãn ghi khi kéo, Markdown và đường dẫn xuất. Playwright đã qua 95 ca trên kho thử của trình duyệt. Chạy lại nhóm điều hướng sau khi bổ sung 2 ca kéo thả cho kết quả 14/14, tổng cộng 97 ca riêng biệt.
- WebKitGTK đã in Letter ngang, A4 tối gộp hai bài và hai tệp riêng trong ZIP. `pdfinfo`, `pdftotext` và ảnh trang dựng bằng `pdftoppm` được dùng để kiểm tra chữ có dấu, 96 dòng bảng, tiêu đề bảng lặp lại, ảnh kèm chú thích, liên kết và trang mới khi gộp. Bộ thử [pdf.py](pdf.py) với ảnh 4K đã qua cả năm lượt xuất. Kiểm tra ảnh thu nhỏ của 29 trang, gồm cả nền sáng và nền theo ứng dụng, không thấy trang trắng thừa hay ảnh bị cắt.
- Lệnh kiểm tra Linux `t3-verify-linux` đã xác minh bộ cài DEB và RPM phiên bản phát triển 0.3.0. Chưa phát hành.
- Đã kiểm tra kiểu riêng phần gọi WebView2 bằng `cargo check` cho `x86_64-pc-windows-gnu`. Cần build đầy đủ và kiểm tra in trên máy Windows trước khi gộp vào main.

## Phân bố mẫu

Thời gian tính bằng mili giây, riêng các hàng PSS tính bằng MiB. `flush` là Ctrl+S, `auto` là tự lưu, `insert` tính tới hai khung hình sau khi chèn một ký tự. `ready` là lúc có thể gõ. `idle1` đo sau một giây rảnh.

| Group | Metric | n | Min | p50 | p95 | Max |
|---|---|---:|---:|---:|---:|---:|
| 1000 | ready | 20 | 496.1 | 681.8 | 822.6 | 890.2 |
| 1000 | PSS MiB | 20 | 367.8 | 370.7 | 379.2 | 379.7 |
| 1000 | idle1 PSS MiB | 20 | 354.2 | 357.0 | 364.0 | 364.5 |
| 1000 | switch | 80 | 38.0 | 58.5 | 93.0 | 106.0 |
| 1000 | search/dacbiet | 40 | 44.0 | 52.0 | 59.0 | 61.0 |
| 1000 | search/missingxyz | 40 | 35.0 | 46.0 | 49.0 | 50.0 |
| 1000 | search/điện | 40 | 45.0 | 48.0 | 58.0 | 61.0 |
| 1000 | search/clear | 40 | 30.0 | 32.0 | 33.0 | 34.0 |
| 1000 | flush | 20 | 16.0 | 22.5 | 45.0 | 54.0 |
| 1000 | insert | 40 | 30.0 | 38.0 | 46.0 | 50.0 |
| 1000 | auto | 20 | 372.0 | 388.0 | 408.0 | 434.0 |
| 1000 | long | 20 | 63.0 | 87.5 | 96.0 | 96.0 |
| 1000 | image | 20 | 96.0 | 126.0 | 150.0 | 167.0 |
| 100000 | ready | 20 | 663.5 | 701.2 | 771.0 | 812.6 |
| 100000 | PSS MiB | 20 | 374.9 | 378.9 | 380.5 | 381.0 |
| 100000 | idle1 PSS MiB | 20 | 361.2 | 364.1 | 369.0 | 369.3 |
| 100000 | switch | 80 | 48.0 | 63.5 | 89.0 | 105.0 |
| 100000 | search/dacbiet | 40 | 59.0 | 66.5 | 80.0 | 85.0 |
| 100000 | search/missingxyz | 40 | 54.0 | 62.0 | 68.0 | 71.0 |
| 100000 | search/điện | 40 | 96.0 | 97.0 | 98.0 | 115.0 |
| 100000 | search/clear | 40 | 31.0 | 32.0 | 33.0 | 34.0 |
| 100000 | flush | 20 | 14.0 | 24.5 | 31.0 | 34.0 |
| 100000 | insert | 40 | 30.0 | 37.0 | 45.0 | 46.0 |
| 100000 | auto | 20 | 385.0 | 388.5 | 402.0 | 407.0 |
| 100000 | long | 20 | 74.0 | 86.0 | 101.0 | 101.0 |
| 100000 | image | 20 | 97.0 | 119.5 | 130.0 | 138.0 |
