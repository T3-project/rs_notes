# rs_notes desktop benchmark

Đo bản Release đã đóng gói, giữ nguyên mã ứng dụng. Chỉ dùng trên VM Linux thử nghiệm với GTK 3, WebKitGTK 4.1, gcc, pkg-config, Python 3, dbus-run-session, Xvfb và xauth. Không dùng thư viện cá nhân. Module GTK chỉ dành cho tiến trình thử riêng. Các script gửi dữ liệu giả lập vào editor và dừng cả nhóm tiến trình sau khi nhận kết quả.

## Chạy lại

Từ gốc repo, đặt BIN trỏ tới binary rs_notes đã kiểm tra SHA-256. Dùng Bash. Chọn thư mục dữ liệu trống trên cùng loại ổ như lần đối chiếu. Đặt thư mục tạm trên hệ thống cho phép chạy chương trình. Không dùng chung đường dẫn cho hai lần chạy.

```bash
set -euo pipefail
umask 077
src=$PWD/bench
work=$(mktemp -d /tmp/codex.XXXXXXXX)
export NOTES_DATA=$(mktemp -d "$HOME/notes-bench.XXXXXXXX")
cp "$BIN" "$work/rs_notes"
cd "$work"
sha256sum rs_notes
gcc -pipe -shared -fPIC -O2 "$src/probe.c" -o probe.so $(pkg-config --cflags --libs webkit2gtk-4.1)
TMPDIR="$work" python -B "$src/test_compare.py"
for args in '30 1 10000' '30 1 1000' '30 1 100' '5 1 rich' '5 1 heavy' '5 1 20000'; do
  env HOME="$work" TMPDIR="$work" xvfb-run -a -s '-screen 0 1440x900x24' \
    dbus-run-session -- python -B "$src/run.py" $args 2>>A.log | grep '^{' >> A.jsonl
done
python -B "$src/summary.py" < A.jsonl
```

Lưu JSONL, thông số máy, hash gói và kết quả tổng hợp. Dọn hai thư mục vừa tạo khi đã đối chiếu xong. Đổi A thành B khi thử bản nâng cấp. Đối chiếu theo cùng bộ mẫu, mã băm, truy vấn và điều kiện đo. Chạy lại cả A xen kẽ B khi chốt kết luận cải thiện. Mỗi tệp JSONL chỉ chứa một đợt cho từng bộ mẫu.

## Đọc số liệu

- Mỗi bộ có hồ sơ riêng và 3 lượt khởi động làm nóng mang số âm. Cùng hồ sơ được dùng lại trong bộ. Trước mỗi lượt khôi phục chỉ mục và ghi chú đích 4 KiB. Dữ liệu được xác định bằng công thức, không dùng số ngẫu nhiên. SHA-256 của chỉ mục bao gồm cả nội dung Markdown của từng tệp. Các bộ thường dùng 256 byte nội dung cho mỗi ghi chú còn lại. Bộ heavy dùng 27.000 byte. Bộ rich giữ 20 cặp checklist và bảng trong mỗi tài liệu Tiptap.
- ready tính từ trước khi tạo tiến trình tới lúc Python nhận tín hiệu editor có focus sau hai requestAnimationFrame. PSS là tổng bộ nhớ phân bổ theo tỷ lệ chia sẻ của cây tiến trình ngay lúc nhận tín hiệu. Có thể trùng thời điểm bắt đầu tìm kiếm. Đây là mở ấm tiến trình mới, không phải phép đo khởi động nguội hay PSS khi rảnh.
- search đo từ thay giá trị input và gửi sự kiện đến sau hai requestAnimationFrame, kiểm tra số thẻ kết quả. Thứ tự cố định từ danh sách đầy đủ tới một kết quả, không kết quả, tất cả, rồi xóa truy vấn. Bao gồm thay đổi danh sách và editor. Khi danh sách được ảo hóa phải thay bộ đếm thẻ bằng số kết quả logic và chạy lại mốc A.
- insert dùng execCommand chèn một ký tự vào nội dung và đợi hai requestAnimationFrame. Các khoảng này là đại diện cho độ trễ giao diện, không đo bàn phím vật lý, IME hoặc thời điểm pixel hiển thị. Không suy ra FPS từ các khoảng này.
- flush đo từ khi gửi Ctrl+S sau insert đến khi thấy trạng thái saved. Tự lưu có thể đã bắt đầu nếu giao diện bận. auto đo từ đầu insert tới saved khi không gửi Ctrl+S. Không diễn giải các số này là thời gian fsync hoặc mức bảo đảm sau mất điện. Xác minh ký tự đã ghi trong Markdown và plainText sau khi dừng ứng dụng. Không tính giao dịch đang chờ là đã lưu.
- summary.py tính trung vị và p95 theo hạng gần nhất cho n ≥ 20. Xem bản ghi lỗi và số mẫu trước khi sử dụng. Mọi thời gian tính bằng ms. Mỗi lượt có thể bao gồm nhiều truy vấn tương quan với nhau.
- compare.py THU_MUC_A THU_MUC_B so sánh hai kho đã đóng theo byte, danh sách tệp, thư mục và trường dữ liệu theo ID. Mã thoát 1 khi có khác biệt, kể cả khi chỉ thay cách trình bày JSON. Công cụ chỉ đọc, không phục hồi hoặc thay đổi tệp.

## Lưu khi danh sách ổn định

Dùng lại môi trường trên với một NOTES_DATA mới và trống. Không ghép mẫu ở chế độ này với A.jsonl. Gửi Ctrl+S ngay khi quan sát được trạng thái saving ở các lượt lưu ngay. Số liệu vẫn bao gồm thời gian chờ giao diện phản hồi. Đợt này loại bỏ bước tìm kiếm và xen kẽ hai chế độ lưu trong cùng phiên. Mỗi lần chèn tăng độ dài tài liệu thêm một ký tự. Lượt chính thức đầu của bộ 40 chu kỳ có thêm PSS khi rảnh sau 5 và 60 giây.

```bash
export STEADY=1
export NOTES_DATA=$(mktemp -d "$HOME/notes-steady.XXXXXXXX")
for args in '5 8 rich' '5 40 1000' '5 40 10000'; do
  env HOME="$work" TMPDIR="$work" xvfb-run -a -s '-screen 0 1440x900x24' \
    dbus-run-session -- python -B "$src/run.py" $args 2>>S.log | grep '^{' >> S.jsonl
done
python -B "$src/summary.py" < S.jsonl
```
