# Khôi phục dữ liệu khi nâng cấp rs_notes

## Nâng lên 0.3.0

Đóng ứng dụng và sao chép toàn bộ kho, kể cả thư mục ẩn .rs_notes chứa chỉ mục và ảnh, sang một nơi riêng trước khi nâng cấp. Nếu đã có bản sao tự động từ 0.2.0 cho đường dẫn này, ứng dụng giữ lại bản đó và không chụp lại trạng thái hiện tại. Khi cần quay lại phiên bản cũ, hãy mở bản sao trước nâng cấp để tránh mất thẻ hoặc định dạng mới.

## Lần mở đầu tiên

Trên desktop, trước khi tự lưu hoặc đổi cấu hình sang kho đã chọn, ứng dụng kiểm tra dữ liệu v1 và tạo một bản sao cho mỗi đường dẫn kho trong đợt 0.2.0. Hãy đóng các trình sửa khác và để đủ dung lượng cho **toàn bộ cây thư mục**, gồm cả tệp ẩn và tệp đính kèm. Chỉ chọn thư mục dành riêng cho ghi chú. Ứng dụng dừng khi gặp liên kết tượng trưng, tệp đặc biệt, lỗi đọc hoặc thiếu chỗ.

Trong **Cài đặt → Ghi chú của bạn → Bản sao trước nâng cấp**, xem đường dẫn và dung lượng nội dung. Bản sao nằm trong thư mục dữ liệu ứng dụng, dưới `upgrade-0.2.0/<mã đường dẫn>/`. Trên Linux với XDG mặc định, thư mục cha là `~/.local/share/dev.moc.notes/`. Dữ liệu lưu dạng rõ, không mã hóa. Hãy lưu thêm bản độc lập ở ổ khác. Nếu thư mục trống lúc chọn, bản sao cũng có thể trống. Bản sao chỉ chụp trạng thái đầu tiên của đường dẫn, không theo dõi các sửa đổi về sau, kể cả khi thay thế cả kho tại cùng đường dẫn.

- `manifest.json` ghi nguồn, thư mục, kích thước và SHA-256 từng tệp trong `payload/`. SHA-256 phát hiện sai lệch so với danh sách đã lưu. Không dùng bản sao không rõ nguồn gốc.
- `payload/vault/` chứa cây thư mục gốc, gồm cả `.rs_notes/workspace.json` nếu có. Giữ tệp này để bảo toàn ID, thư mục, ngày giờ, ghim, định dạng và thùng rác.
- `payload/preferences.json` giữ giá trị cài đặt và ngôn ngữ. `vault.json` trong bản sao là cấu hình **trước** khi chọn kho, có thể trỏ tới kho khác. Ứng dụng không tự áp dụng lại hai tệp này.
- Nếu có cơ sở dữ liệu Mộc, `moc-notes.sqlite3` là bản sao nhất quán qua SQLite. Với lần nhập Mộc đầu tiên vào kho trống, `legacy-v1.json` lưu dữ liệu trước chuyển đổi.

## Lấy lại phiên bản cũ

1. Nếu đang có thay đổi chưa lưu, xuất JSON để giữ phần mới nhất. Khi có thể, đóng ứng dụng và giữ riêng bản sao nguyên trạng của kho hiện tại. Không chép đè lên kho duy nhất.
2. Trong Cài đặt hoặc màn hình lỗi mở kho, mở **Bản sao trước nâng cấp → Khôi phục bản sao…**. Chọn thư mục cha bên ngoài kho và dữ liệu ứng dụng. Ứng dụng đọc lại bản sao, kiểm tra nội dung đã khôi phục và trả đường dẫn `rs_notes-restored-…`. Không chuyển kho tự động.
3. Chọn **Mở thư mục khác…** và trỏ vào thư mục con **vault** trong kết quả. Không chọn thư mục chứa các tệp cấu hình. Đối chiếu ghi chú ghim, thư mục, thùng rác và nội dung. Nếu ban đầu chỉ có Mộc, có thể nhập `legacy-v1.json` để thêm bản sao, giữ nguyên SQLite gốc. Nhập JSON tạo ID mới.
4. Chép riêng phần chỉnh sửa phát sinh sau thời điểm sao lưu. Giữ cả hai bản cho tới khi đối chiếu xong. Khi cần quay về 0.1.7, chỉ mở bản sao v1 đã đóng sạch. Không mở trực tiếp thư mục trong `upgrade-0.2.0` để chỉnh sửa.
5. Nếu thiếu tệp, sai SHA-256 hoặc cấu hình không đọc được, giữ nguyên nguồn và bản sao để kiểm tra. Không xóa chỉ mục để ép ứng dụng mở. Khi hết chỗ, giải phóng dung lượng ngoài kho và thử lại.

## Khi ứng dụng bị ngắt giữa lần lưu

Mở lại bằng 0.2.0 với cùng tài khoản và đường dẫn trước khi dùng bản cũ. Giữ nguyên cả kho và thư mục sao lưu chứa `pending.json`. Ứng dụng đối chiếu chỉ mục và thử hoàn tác giao dịch dở trước khi quét. Các phím chưa kịp lưu có thể mất.

Nếu báo xung đột, đóng các trình sửa, sao chép cả hai thư mục ra nơi khác và giữ riêng tệp sửa ngoài. Không xóa nhật ký hoặc chép đè kho đang dùng. Khôi phục bản sao trước nâng cấp vào thư mục mới, so sánh từng ghi chú rồi chuyển riêng các thay đổi mới hơn. Bản cũ không đọc nhật ký này.

## Kiểm chứng trên VM Linux

Chạy các lệnh kiểm tra trong Quality. Để thử đầy đĩa, dùng một thư mục tạm riêng mới và binary test thư viện Rust do `cargo test --locked --no-run` tạo. Đặt TMPDIR đến đúng thư mục đó và chạy riêng ca bị bỏ qua mặc định.

```bash
bwrap --ro-bind / / --size 1048576 --tmpfs "$TMPDIR" -- "$TEST_BIN" --ignored full_disk_leaves_no_partial_snapshot
```

Để thử qua lại với bản cũ, biên dịch probe.so theo [hướng dẫn benchmark](../bench/README.md) trong một thư mục trống. Đặt BENCH là đường dẫn tuyệt đối đến thư mục bench, OLD và NEW là hai binary đã kiểm tra. Thư mục làm việc cần có probe.so và chưa có rs_notes. Chỉ chạy trong VM thử.

```bash
env HOME="$PWD" TMPDIR="$PWD" xvfb-run -a -s '-screen 0 1440x900x24' \
  dbus-run-session -- python -B "$BENCH/roundtrip.py" "$OLD" "$NEW"
```

Bài thử tạo kho giả lập 100 ghi chú, mở bằng bản cũ và bản mới hai lần, sửa luân phiên, so sánh từng ID và byte tệp. Bản cũ cũng phải mở được bản sao ban đầu. Bài này dừng tiến trình sau khi đã nhận trạng thái lưu, không mô phỏng mất điện giữa giao dịch.
