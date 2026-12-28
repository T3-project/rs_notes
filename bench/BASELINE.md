# rs_notes 0.1.7+8 — Mốc đối chứng cho 0.2.0

Ngày 26/12/2026, bản Arch rs-notes-0.1.7.8-1-x86_64.pkg.tar.zst từ 9b157121a6695d6e83435d263df7a38dd5db4d70. SHA-256 gói ee70b62b8aa6daa940c6d0b89aa51e60864187d50f74e3313a5446b181158f33. SHA-256 binary e6c38423e5a0afd35e80cdb1639f949bce9e00d8ab82fe9c9d8cc0b5f19379df.

Máy ảo Arch Linux, kernel 7.3.11-arch1-2, 4 vCPU i5-13420H, RAM 5909 MiB, ext4, WebKitGTK 2.54.6, Xvfb 1440×900×24. Xvfb báo thiếu DRI3, portal FUSE không khả dụng. Không dùng hộp thoại hệ thống khi đo. Xem [cách chạy và định nghĩa](README.md). Thời gian tính theo ms, bộ nhớ theo MiB.

## Nhận xét

- Khi mở ấm 1.000 ghi chú, p95 là 1.414 ms, vượt mục tiêu 1 giây. Với 10.000 ghi chú, p95 là 10.059 ms.
- Trên 10.000 ghi chú, tìm một kết quả có p95 227 ms, tìm tất cả từ danh sách trống là 4.706 ms. Đo riêng chi phí dựng hàng và xử lý truy vấn trước khi chọn công nghệ tìm kiếm. Thứ tự truy vấn cố định nên không quy mọi khác biệt cho số kết quả.
- Khi giữ danh sách ổn định, cùng ghi chú ban đầu 4 KiB, p95 từ Ctrl+S tới trạng thái đã lưu tăng từ 127 lên 1.503 ms ở 1.000 và 10.000 ghi chú. Nếu giữ mục tiêu giảm 30%, mốc B tương ứng tối đa 1.052 ms với cùng giao thức. Tự lưu có thể đã bắt đầu khi gửi Ctrl+S. Không trừ cơ học 350 ms để suy ra thời gian ghi đĩa.
- PSS sau 5/60 giây rảnh trong một lần quan sát mỗi bộ lần lượt là 453/442 MiB với 1.000 và 1.269/1.030 MiB với 10.000. Không suy diễn rò rỉ bộ nhớ từ mốc vừa mở.
- Hai mẫu tự lưu rich sau tìm kiếm ngắn hơn 350 ms. Chưa rõ nguyên nhân. Chỉ dùng đợt ổn định để đối chiếu lưu, trong đó 20 mẫu tự lưu rich có trung vị 435 ms.
- Đợt A gồm 105 lượt chính thức, mỗi lượt 4 truy vấn. Đợt S chạy lại toàn bộ sau khi VM bị ngắt, gồm 440 thao tác lưu trong 15 phiên. Không ghép dữ liệu của lần chạy dở. Chỉ so sánh trong từng giao thức. Đối chiếu A và B xen kẽ khi có bản B.
- Chưa đo khởi động nguội, chi phí riêng của đầu dò, FPS, độ trễ bàn phím/IME trên GNOME, CPU, số byte IPC, thời gian từng bước lưu, chuyển hàng loạt và phục hồi sự cố. Kiểm tra ký tự sau lưu không thay thế kiểm thử toàn vẹn và phục hồi trong PR 02–03.

## A — Mở, tìm, chèn và lưu sau truy vấn

| Group | Metric | n | Min | p50 | p95 | Max |
|---|---|---:|---:|---:|---:|---:|
| 10000 | ready | 30 | 8747.2 | 9361.2 | 10059.0 | 10244.8 |
| 10000 | PSS MiB | 30 | 1399.8 | 1541.5 | 1555.4 | 1555.6 |
| 10000 | search/dacbiet | 30 | 194.0 | 211.0 | 227.0 | 229.0 |
| 10000 | search/missingxyz | 30 | 87.0 | 94.0 | 104.0 | 109.0 |
| 10000 | search/điện | 30 | 4416.0 | 4498.0 | 4706.0 | 4841.0 |
| 10000 | search/clear | 30 | 1800.0 | 1876.5 | 2020.0 | 2154.0 |
| 10000 | flush | 15 | 1086.0 | 1159.0 | — | 1239.0 |
| 10000 | insert | 30 | 994.0 | 1050.0 | 1174.0 | 1227.0 |
| 10000 | auto | 15 | 2168.0 | 2217.0 | — | 2497.0 |
| 1000 | ready | 30 | 1254.6 | 1327.8 | 1414.1 | 1416.0 |
| 1000 | PSS MiB | 30 | 476.1 | 482.0 | 489.4 | 489.5 |
| 1000 | search/dacbiet | 30 | 28.0 | 41.5 | 49.0 | 51.0 |
| 1000 | search/missingxyz | 30 | 64.0 | 71.5 | 81.0 | 82.0 |
| 1000 | search/điện | 30 | 434.0 | 468.0 | 507.0 | 509.0 |
| 1000 | search/clear | 30 | 137.0 | 153.5 | 173.0 | 176.0 |
| 1000 | flush | 15 | 105.0 | 117.0 | — | 132.0 |
| 1000 | insert | 30 | 124.0 | 133.0 | 146.0 | 149.0 |
| 1000 | auto | 15 | 465.0 | 475.0 | — | 490.0 |
| 100 | ready | 30 | 537.4 | 578.7 | 751.7 | 775.2 |
| 100 | PSS MiB | 30 | 363.7 | 368.9 | 376.2 | 376.4 |
| 100 | search/dacbiet | 30 | 16.0 | 26.0 | 38.0 | 40.0 |
| 100 | search/missingxyz | 30 | 64.0 | 65.0 | 97.0 | 97.0 |
| 100 | search/điện | 30 | 103.0 | 113.0 | 173.0 | 198.0 |
| 100 | search/clear | 30 | 28.0 | 34.5 | 50.0 | 59.0 |
| 100 | flush | 15 | 18.0 | 23.0 | — | 30.0 |
| 100 | insert | 30 | 58.0 | 62.0 | 83.0 | 91.0 |
| 100 | auto | 15 | 396.0 | 401.0 | — | 419.0 |
| rich | ready | 5 | 576.6 | 675.1 | — | 698.6 |
| rich | PSS MiB | 5 | 416.2 | 420.7 | — | 432.4 |
| rich | search/dacbiet | 5 | 30.0 | 39.0 | — | 44.0 |
| rich | search/missingxyz | 5 | 82.0 | 84.0 | — | 99.0 |
| rich | search/điện | 5 | 133.0 | 135.0 | — | 182.0 |
| rich | search/clear | 5 | 33.0 | 53.0 | — | 60.0 |
| rich | flush | 3 | 39.0 | 54.0 | — | 86.0 |
| rich | insert | 5 | 75.0 | 80.0 | — | 90.0 |
| rich | auto | 2 | 123.0 | 130.0 | — | 137.0 |
| heavy | ready | 5 | 7580.2 | 7676.4 | — | 7900.9 |
| heavy | PSS MiB | 5 | 1162.1 | 1199.5 | — | 1220.4 |
| heavy | search/dacbiet | 5 | 111.0 | 113.0 | — | 126.0 |
| heavy | search/missingxyz | 5 | 121.0 | 126.0 | — | 141.0 |
| heavy | search/điện | 5 | 5124.0 | 5249.0 | — | 5373.0 |
| heavy | search/clear | 5 | 465.0 | 480.0 | — | 525.0 |
| heavy | flush | 3 | 381.0 | 393.0 | — | 426.0 |
| heavy | insert | 5 | 900.0 | 915.0 | — | 948.0 |
| heavy | auto | 2 | 1312.0 | 1370.5 | — | 1429.0 |
| 20000 | ready | 5 | 19570.4 | 20522.5 | — | 23799.9 |
| 20000 | PSS MiB | 5 | 2307.1 | 2315.6 | — | 2316.5 |
| 20000 | search/dacbiet | 5 | 386.0 | 399.0 | — | 476.0 |
| 20000 | search/missingxyz | 5 | 120.0 | 126.0 | — | 172.0 |
| 20000 | search/điện | 5 | 10096.0 | 11692.0 | — | 12142.0 |
| 20000 | search/clear | 5 | 4666.0 | 5365.0 | — | 5474.0 |
| 20000 | flush | 3 | 2275.0 | 2293.0 | — | 2693.0 |
| 20000 | insert | 5 | 2224.0 | 2495.0 | — | 2659.0 |
| 20000 | auto | 2 | 5094.0 | 5255.5 | — | 5417.0 |

## S — Lưu khi danh sách ổn định

| Group | Metric | n | Min | p50 | p95 | Max |
|---|---|---:|---:|---:|---:|---:|
| rich | ready | 5 | 556.0 | 574.9 | — | 578.5 |
| rich | PSS MiB | 5 | 421.5 | 423.0 | — | 429.6 |
| rich | flush | 20 | 55.0 | 63.0 | 74.0 | 76.0 |
| rich | auto | 20 | 426.0 | 435.0 | 441.0 | 443.0 |
| 1000 | ready | 5 | 1165.5 | 1306.7 | — | 1390.6 |
| 1000 | PSS MiB | 5 | 471.8 | 482.7 | — | 500.4 |
| 1000 | flush | 100 | 84.0 | 97.0 | 127.0 | 163.0 |
| 1000 | auto | 100 | 452.0 | 464.0 | 493.0 | 519.0 |
| 10000 | ready | 5 | 9277.5 | 9813.3 | — | 10946.4 |
| 10000 | PSS MiB | 5 | 1430.5 | 1520.7 | — | 1557.0 |
| 10000 | flush | 100 | 965.0 | 1318.5 | 1503.0 | 1677.0 |
| 10000 | auto | 100 | 1921.0 | 2646.5 | 2993.0 | 3203.0 |
