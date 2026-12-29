# Sao lưu và khôi phục Notes

## Mở kho cũ lần đầu

1. Đóng ứng dụng cũ. Giữ một bản sao riêng của **cả thư mục**, kể cả `.rs_notes`. Nếu còn `pending.json` của bản cũ, dùng bản đó để xử lý giao dịch dở dang trước khi tiếp tục.
2. Trong trình thiết lập, chọn **Mở kho đã có…** và chọn thư mục chứa `.rs_notes`. Nếu `.notes` cũng hiện diện, Notes dừng lại. Giữ cả hai và kiểm tra các bản sao riêng trước khi quyết định dùng kho nào. Không gộp hai chỉ mục.
3. Notes kiểm tra chỉ mục, liên kết tệp, ảnh và dữ liệu ghi chú. Tệp `.md` nằm trực tiếp ở gốc vẫn nguyên vẹn trên đĩa nhưng không được quản lý. Nếu Thùng rác cũ còn trỏ về gốc, hãy chọn hoặc tạo thư mục để khôi phục. Nếu thiếu tệp đã ghi trong chỉ mục, khôi phục tệp trước khi nâng cấp.
4. Chừa đủ chỗ cho cả cây thư mục. Notes sao chép và đối chiếu kích thước cùng SHA-256, đổi `.rs_notes` thành `.notes`, cập nhật đường dẫn ảnh và đọc lại dữ liệu. Notes chỉ ghi nhận kho đang dùng sau khi xác minh. Kho đã chuyển cần phiên bản mới để chỉnh sửa.
5. Kiểm tra thẻ, ghim, ngày tạo, liên kết, ảnh và Thùng rác. Khi có lỗi, giữ nguyên kho cùng bản sao. Nếu quá trình bị ngắt sau khi đổi tên, mở lại đúng đường dẫn. Notes dùng bản sao đã xác minh và nhật ký để tiếp tục.

## Bản sao tự động

Bản sao đầu tiên tại mỗi đường dẫn nằm dưới `$XDG_DATA_HOME/Notes/backups/` (mặc định `~/.local/share/Notes/backups/`). Bản sao này độc lập với `dev.moc.notes/upgrade-0.2.0/`. Dữ liệu lưu dạng rõ. Bản sao của kho trống cũng trống và không cập nhật theo từng lần chỉnh sửa. Hãy sao lưu định kỳ sang ổ khác.

- `manifest.json` ghi nguồn, thư mục, kích thước và SHA-256 từng tệp trong `payload/`. SHA-256 phát hiện sai lệch so với danh sách đã lưu. Không dùng bản sao không rõ nguồn gốc.
- `payload/vault/` chứa cây thư mục gốc, gồm cả `.rs_notes/workspace.json` nếu có. Giữ tệp này để bảo toàn ID, thư mục, ngày giờ, ghim, định dạng và thùng rác.
- `payload/preferences.json` giữ giá trị cài đặt và ngôn ngữ. `vault.json` trong bản sao là cấu hình **trước** khi chọn kho, có thể trỏ tới kho khác. Ứng dụng không tự áp dụng lại hai tệp này.

## Lấy lại phiên bản cũ

1. Nếu đang có thay đổi chưa lưu, xuất JSON để giữ phần mới nhất. Khi có thể, đóng ứng dụng và giữ riêng bản sao nguyên trạng của kho hiện tại. Không chép đè lên kho duy nhất.
2. Trong Cài đặt hoặc màn hình lỗi mở kho, mở **Bản sao trước nâng cấp → Khôi phục bản sao…**. Chọn thư mục cha bên ngoài kho và dữ liệu ứng dụng. Ứng dụng đọc lại bản sao, kiểm tra nội dung đã khôi phục và trả đường dẫn `Notes-restored-…`. Không chuyển kho tự động.
3. Chọn **Mở thư mục khác…** và trỏ vào thư mục con **vault** trong kết quả. Không chọn thư mục chứa các tệp cấu hình. Đối chiếu ghi chú ghim, thư mục, thùng rác và nội dung. Nhập JSON tạo ID mới.
4. Chép riêng phần chỉnh sửa phát sinh sau thời điểm sao lưu. Giữ cả hai bản cho tới khi đối chiếu xong. Khi cần quay về bản cũ, chỉ mở bản khôi phục chứa `.rs_notes` bằng ứng dụng cũ. Không chỉnh sửa trực tiếp bản sao lưu.
5. Nếu thiếu tệp, sai SHA-256 hoặc cấu hình không đọc được, giữ nguyên nguồn và bản sao để kiểm tra. Không xóa chỉ mục để ép ứng dụng mở. Khi hết chỗ, giải phóng dung lượng ngoài kho và thử lại.

## Khi ứng dụng bị ngắt giữa lần lưu

Mở lại bằng phiên bản đang dùng với cùng tài khoản và đường dẫn trước khi dùng bản cũ. Giữ nguyên cả kho và thư mục sao lưu chứa `pending.json`. Ứng dụng đối chiếu chỉ mục và thử hoàn tác giao dịch dở trước khi quét. Các phím chưa kịp lưu có thể mất.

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
