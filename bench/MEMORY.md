# RAM và độ mượt của Notes trên Arch Linux

Đối chiếu bản SQLite ở `483814d` với bản tối ưu. Cả hai dùng Tauri, WebKitGTK, React, Tiptap và Pleiades Balanced. Mỗi lần chỉ chạy một ứng dụng. Xem [cách đo](README.md) và [số liệu lịch sử](SQLITE.md).

## Điều kiện đo

- VM Arch Linux x86_64, 4 vCPU, 5,8 GiB RAM, ext4, WebKitGTK 2.54.6. Dùng bản Release nhúng giao diện. Phiên X11 dùng Xvfb. Phiên Wayland dùng Mutter với màn hình ảo 1600 × 1000, 60 Hz.
- Mẫu chính gồm 20.000 ghi chú hoạt động và 80.000 ghi chú lưu trữ. Bài đầu có 4 KiB chữ. Mỗi 250 bài có một bài dài hơn 65 KiB kèm PNG 3840 × 2160 ở cuối. Văn bản lặp dễ nén. Ảnh được dùng chung.
- PSS tính phần RAM vật lý của mỗi tiến trình sau khi chia các trang dùng chung theo tỷ lệ. Cộng PSS của cả cây tiến trình Notes. So sánh trong cùng một phiên để hạn chế ảnh hưởng của chương trình khác đang dùng chung thư viện. Cộng RSS trực tiếp sẽ đếm trùng các trang dùng chung.
- Mốc 369,0 MiB trước đây là p95 sau khi mở trình soạn thảo một giây. Đo lại cả bản cũ để có mốc đối chứng. Mỗi quy mô loại ba lần làm nóng rồi lấy 20 lượt. Tại 100.000 bài, đảo thứ tự hai bản sau mỗi cặp. Mỗi lần mở chạy hai chu kỳ và đọc lại tài liệu đã lưu. P95 lấy mẫu tại thứ hạng làm tròn lên của 95% số mẫu.
- Mã SHA-256 của bản trước là `c9da4d0c36af8bacfb1999a045cd132dfd3e84fe474afe77d0875c341149b0f5`. Bản sau là `d49cae9f4725c619afe638a335886180fcb15c7d1abba823e5c205a2ff97417b`.

## Số đo X11

| Chỉ số p95 | 100.000 trước | 100.000 sau | 1.000 sau | Mục tiêu |
|---|---:|---:|---:|---:|
| RAM sau một giây (MiB) | 369,6 | 346,1 | 342,2 | Tăng ≤ 64 MiB khi tăng quy mô |
| Khởi động tới khi gõ được (ms) | 617,8 | 594,3 | 629,4 | 1.500 / 1.000 |
| Chuyển bài chữ (ms) | 70 | 62 | 61 | 100 |
| Tìm kiếm, p95 cao nhất trong ba truy vấn (ms) | 96 | 82 | 62 | 150 |
| Ctrl+S với 4 KiB (ms) | 25 | 28 | 30 | 100 |
| Chèn ký tự tới hai khung hình tiếp theo (ms) | 35 | 37 | 38 | |
| Tự lưu (ms) | 389 | 388 | 389 | |
| Mở bài dài (ms) | 71 | 75 | 82 | |
| Cuộn tới ảnh 4K và giải mã (ms) | 110 | 110 | 109 | |

Khi tăng từ 1.000 lên 100.000 bài, PSS p95 tăng 3,9 MiB. Ở 100.000 bài, bản mới dùng ít RAM hơn trong cả 20 cặp. Chênh lệch từng cặp từ 16,7 đến 31,2 MiB, trung vị 23,4 MiB. P95 giảm 23,5 MiB (6,4%).

Các ngưỡng thời gian đều đạt. Một số thao tác có p95 tăng nhẹ, gồm Ctrl+S, chèn ký tự và mở bài dài. Trung vị khởi động là 571,1 và 573,6 ms, chuyển bài là 50 và 51,5 ms. Chênh lệch giữa các lần đo có thể lớn hơn mức này. Mỗi bản có 20 mẫu khởi động, 80 lần chuyển, 40 mẫu mỗi từ khóa và 20 lần Ctrl+S.

## RAM nằm ở đâu

Trung vị sau một giây nghỉ ở 100.000 bài, đơn vị MiB. Giá trị mỗi cột được tính riêng nên tổng các trung vị có thể chênh lệch nhẹ.

| Tiến trình | PSS trước | PSS sau | Bộ nhớ ẩn danh trước → sau | Ánh xạ tệp trước → sau | Bộ nhớ chia sẻ trước → sau |
|---|---:|---:|---:|---:|---:|
| WebKitWebProcess, JavaScript và dựng trang | 211,1 | 193,8 | 96,2 → 84,1 | 110,9 → 105,7 | 3,9 → 3,9 |
| rs_notes, gồm Rust, GTK, đồ họa và SQLite | 121,7 | 115,7 | 54,9 → 51,6 | 60,9 → 58,3 | 5,9 → 5,9 |
| WebKitNetworkProcess, tài nguyên WebKit | 34,1 | 34,1 | 22,7 → 22,7 | 11,4 → 11,4 | 0 → 0 |
| Cả cây tiến trình | 367,4 | 343,6 | 174,5 → 158,4 | 183,1 → 175,3 | 9,9 → 9,9 |

Bộ nhớ ẩn danh gồm heap, ngăn xếp và các vùng cấp phát không dựa trên tệp. Cột cuối là phần PSS của các vùng shmem. Tiến trình tài nguyên WebKit cũng xử lý dữ liệu cục bộ như Blob. Sự hiện diện của nó không cho biết có lưu lượng ra ngoài.

Trong một lượt độc lập ở bản cũ, tổng PSS 365,3 MiB gồm khoảng 175,6 MiB ánh xạ từ tệp. Cộng theo tên thư viện từ `/proc/<pid>/smaps` cho thấy khoảng 63,7 MiB của WebKitGTK, 29,1 MiB của JavaScriptCore, 32,9 MiB của Gallium, 24,3 MiB của LLVM và 17,7 MiB dữ liệu ICU. Đây là các phần đã nằm trong PSS. Trang sạch ánh xạ từ tệp có thể được hệ điều hành thu hồi và đọc lại khi cần.

Một chương trình đối chứng trên Xvfb mở cửa sổ GTK trống dùng khoảng 65 MiB. Khi đặt trong đó một WebView chỉ hiện chữ Notes, tổng tăng lên khoảng 254 MiB dù chưa có React, Tiptap, Tauri hay SQLite. Mỗi phép đo đối chứng chỉ chạy một lần. Con số này minh họa chi phí khởi tạo thư viện và dựng hình. Từng máy có thể khác đáng kể.

## Khi cuộn, gõ và xem ảnh

Mỗi lượt cuộn 240 khung, nhập 60 ký tự vào bài ghim, chờ tự lưu rồi mở bài dài, cuộn đến ảnh, chờ giải mã và quay lại bài đầu ba lần. Mỗi bản chạy hai lượt riêng trên X11 và hai lượt trên Wayland, không có ba lần làm nóng như phép đo khởi động. Bảng báo trung vị PSS theo MiB. Khi xem ảnh có sáu mẫu mỗi bản trên từng nền tảng, đo sau khi giải mã. Mức cao nhất giữa các lần lấy mẫu có thể lớn hơn.

| Thời điểm | X11 trước | X11 sau | Wayland trước | Wayland sau |
|---|---:|---:|---:|---:|
| Nghỉ một giây sau mở | 386,9 | 356,4 | 358,7 | 327,5 |
| Sau cuộn và gõ | 424,3 | 374,4 | 382,4 | 348,0 |
| Đang xem ảnh 4K | 596,3 | 451,0 | 539,4 | 421,2 |
| Đóng bài có ảnh một giây | 480,9 | 394,5 | 412,6 | 372,7 |
| Đóng bài có ảnh năm giây | 455,7 | 376,1 | 411,7 | 363,2 |

| Chỉ số | X11 trước | X11 sau | Wayland trước | Wayland sau |
|---|---:|---:|---:|---:|
| Cuộn, p95 giữa hai khung (ms) | 18 | 18 | 18 | 18 |
| Gõ, trung vị giữa hai khung (ms) | 17 | 17 | 17 | 18 |
| Gõ, p95 giữa hai khung (ms) | 21 | 29 | 32 | 34 |
| Khung gõ trên 33,4 ms | 1/120 | 2/120 | 1/120 | 8/120 |
| CPU khi cuộn, gõ và chờ tự lưu, trung vị (ms) | 4.650 | 3.525 | 4.710 | 4.050 |

Các khung được lấy từ `requestAnimationFrame`, gõ bằng `execCommand` mỗi khung hình. Bản mới dùng ít CPU hơn trong chuỗi thao tác, nhưng khoảng chờ giữa các khung khi gõ cực nhanh tăng, nhất là các khung chậm trên Wayland. Xvfb báo thiếu DRI3. Cần đo trên máy có màn hình và GPU thực để kết luận về độ trễ từ phím tới màn hình.

Với sáu vị trí hiển thị cùng ảnh 4K rộng 15% trong một bài, số URL giảm từ sáu xuống một trong cả hai lượt X11. Sau năm giây, trung vị PSS giảm từ 672,9 xuống 590,5 MiB. WebKit vẫn có thể giữ nhiều vùng ảnh đã giải mã. Mỗi vùng 3840 × 2160 ở 4 byte mỗi điểm ảnh có thể tốn khoảng 31,6 MiB. Ứng dụng vẫn giữ nguyên tệp gốc.

Ở lần thử Wayland khác, chương trình nhập từng ký tự cách nhau khoảng 100 ms, hai lượt 50 ký tự trên mỗi bản. Đo từ khi gọi lệnh nhập đến callback khung hình tiếp theo, trung vị 12 → 13 ms và p95 18 → 17 ms. Đến khung thứ hai, trung vị 26 → 28 ms và p95 34 → 32 ms. Bài thử này mô phỏng nhịp nhập thông thường, không dùng bộ gõ IME thật.

## Sau một phút nghỉ

Một lượt X11 riêng mỗi bản, mở tiến trình mới không làm nóng. PSS đặt cạnh nhau theo từng thời điểm để tránh nhầm với p95 ở trên. Số liệu một lượt nhạy với việc nạp thư viện hệ thống. Chẳng hạn khi mở được một phút, các trang ánh xạ từ tệp chiếm 204,7 MiB và 197,0 MiB. Trong bộ 20 lượt ấm, trung vị phần này chỉ là 183,1 MiB và 175,3 MiB.

| Chỉ số | Trước | Sau |
|---|---:|---:|
| RAM sau khi mở một giây (MiB) | 408,0 | 371,8 |
| RAM sau khi mở 60 giây (MiB) | 393,2 | 368,9 |
| CPU từ giây 1 đến 60 khi con trỏ nháy (giây) | 9,83 | 1,03 |
| RAM sau khi đóng ảnh 60 giây (MiB) | 435,4 | 375,4 |
| Gõ 120 ký tự trong bài hơn 65 KiB, p95 giữa hai khung (ms) | 18 | 18 |

Khi con trỏ còn trong bài, lượng CPU giảm khoảng 89,5%, từ 16,7% xuống 1,7% một lõi trong khoảng đo. Trong phép thử riêng trên cùng một trang, hiệu ứng CSS nháy vô hạn tốn 640 và 670 ms CPU trong hai khoảng 3,5 giây. Đổi độ hiện mỗi 500 ms tốn 70 ms trong khoảng cùng độ dài. SmoothCaret giữ chuyển động khi nhập và hủy bộ hẹn giờ khi không cần vẽ con trỏ.

## Quyết định kỹ thuật

- [Cấu hình và vòng đời dữ liệu](../docs/architecture.md#bộ-nhớ-giao-diện) mô tả giới hạn bộ đệm SQLite, chế độ WebKitGTK, cấu hình JavaScriptCore, hàng đợi đọc ảnh và thu hồi vùng nhớ trống. Không sửa lược đồ hay giảm chất lượng ảnh. Các số liệu đo toàn bộ gói thay đổi. Chưa tách riêng mức đóng góp chính xác của từng thay đổi.
- Đã loại một bản thử ép tắt trình dựng DMA-BUF. Trên X11, PSS trung vị lúc mới mở giảm từ 367,9 xuống 308,8 MiB nhưng p95 khi cuộn tăng từ 18 lên 35 ms, khi gõ tăng từ 34 lên 70 ms. CPU cho cùng chuỗi thao tác tăng từ 5,1 lên 10,3 giây. Bản được giữ cho phép WebKit chọn cách dựng hình mặc định và duy trì JIT cơ bản.
- Tùy chọn JavaScriptCore là chi tiết triển khai của WebKitGTK. Nên đo lại sau khi cập nhật WebKit, đặc biệt với tài liệu dài, nhiều ảnh khác nhau và nhiều thẻ. Để đối chiếu, khởi động bằng `NOTES_JS_PROFILE=system rs_notes`. Các thiết lập JavaScriptCore và thu hồi bộ nhớ glibc chỉ áp dụng trên Linux. Chưa đo trên Windows.

## Kiểm tra chức năng

- 7 kiểm thử Rust, 32 kiểm thử Vitest và 99 kiểm thử Playwright đều đạt. TypeScript, `cargo fmt --check` và Clippy với `-D warnings` đều đạt. Đã thử thêm trường hợp Ctrl+N ngay lúc trang trống hiện ra và kiểm tra con trỏ nháy, ngừng nháy khi mất tiêu điểm và theo kịp lúc nhập.
- WebKitGTK xuất năm trường hợp PDF, tổng 29 trang. Các kiểm tra tự động xác nhận văn bản tiếng Việt, bảng dài, tiêu đề bảng, liên kết, không có trang trắng và nội dung gói ZIP. Bộ cài DEB và RPM qua `t3-verify-linux`. Chưa phát hành. Tệp thực thi trích từ mỗi gói khớp từng byte với bản đo ngoài ba byte mà Tauri thay từ `UNK` thành `DEB` hoặc `RPM` để nhận biết loại gói.
