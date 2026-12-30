# Đo Notes trên Linux

Dùng binary Release đã nhúng giao diện. Bộ đo không mở hồ sơ cá nhân. Mỗi quy mô có một HOME mới và thư viện SQLite giả lập. Cần Python 3.14 có `compression.zstd`, SQLite có FTS5, gcc, GTK 3, WebKitGTK 4.1, Xvfb, xauth, dbus-run-session và pkg-config.

Xem [kết quả trên VM Arch Linux](SQLITE.md).

## Cách chạy

Tại thư mục gốc của repo, đặt biến `BIN` trỏ tới tệp thực thi Release. Dùng Bash và chọn nơi đặt `NOTES_DATA` trên loại ổ đĩa cần đo. Không dùng chung thư mục dữ liệu giữa các lần chạy.

```bash
set -euo pipefail
umask 077
src="$PWD/bench"
work=$(mktemp -d /tmp/codex.XXXXXXXX)
export NOTES_DATA=$(mktemp -d "$HOME/notes-bench.XXXXXXXX")
cp "$BIN" "$work/rs_notes"
cd "$work"
sha256sum rs_notes
gcc -pipe -shared -fPIC -O2 "$src/probe.c" -o probe.so $(pkg-config --cflags --libs webkit2gtk-4.1)
HOME="$work" TMPDIR="$work" XDG_RUNTIME_DIR="$work" xvfb-run -a dbus-run-session -- python3 -B "$src/run.py" 20 2 1000 100000 > results.jsonl
python3 -B "$src/summary.py" < results.jsonl
```

Sau khi giữ lại kết quả, dọn hai thư mục do lần chạy này tạo.

## Ý nghĩa phép đo

- Mỗi nhóm có ba lượt làm nóng bị loại và 20 lần mở tiến trình. Tính từ khi gọi tiến trình tới khi có nội dung, có thể nhập và qua hai khung hình. Mức nhớ PSS cộng cả các tiến trình con, đo sau một giây rảnh.
- Với 100.000 bài, có 20.000 bài đang dùng và 80.000 bài lưu trữ. Bài ghim đầu có 4 KiB văn bản, các bài thông thường có 256 byte văn bản. Mỗi 250 bài có một bài dài hơn 65 KiB với ảnh 4K ở cuối. Các bài dài dùng lại cùng một ảnh. Dữ liệu lặp dễ nén.
- Mỗi lần chạy có hai chu kỳ. Mỗi chu kỳ chuyển sang bài thứ hai rồi quay lại, nhập ba loại truy vấn, xóa từ khóa và gõ một ký tự. Tìm kiếm gồm thời gian chờ gõ và hiển thị kết quả. Đo Ctrl+S xen kẽ với tự lưu. Sau mỗi lần chạy, đọc lại BLOB và kiểm tra số ký tự đã ghi.
- `summary.py` chỉ báo p95 từ 20 mẫu hoàn chỉnh. Có thể đặt `STEADY=1` để chỉ đo mở và gõ. Dùng `python3 -B bench/roundtrip.py bản.notesbackup library.sqlite3` để so sánh các bản ghi sau khôi phục, khi hai tệp đều đã đóng.
- Các tệp A.jsonl, S.jsonl và BASELINE.md là số liệu lịch sử từ kiến trúc trước. Bộ đo hiện tại không dùng kho Markdown.

## Kiểm tra PDF native trên Linux

Cần thêm Poppler với `pdftotext`, `pdfinfo` và `pdftoppm`. Dùng đường dẫn tuyệt đối cho `BIN`. Từ gốc repo chạy trong thư mục tạm riêng. Bộ thử tự tạo năm hồ sơ và tự chọn tên đầu ra trong hộp thoại GTK của từng tiến trình thử.

```bash
src="$PWD/bench"
work=$(mktemp -d /tmp/codex.XXXXXXXX)
(cd "$work" && python3 -B "$src/pdf.py" "$BIN")
pdftoppm -scale-to 960 -png "$work/merged/printed.pdf" "$work/page"
```

Kiểm tra hình ảnh từng trang, nhất là màu nền, bảng qua trang và tỷ lệ ảnh. Giữ các kết quả cần dùng rồi dọn thư mục tạm. Bộ thử dừng khi thiếu chữ, sai số dòng, mất liên kết, có trang trống hoặc tệp nén lỗi.

## So sánh bộ nhớ, cuộn và gõ

Dùng hai binary Release có tên `rs_notes` ở hai thư mục khác nhau. Đặt `OLD` và `NEW` thành đường dẫn tuyệt đối. Chạy từ gốc repo. Để so sánh cấu hình mặc định, kiểm tra môi trường không ghi đè `JSC_*`, `NOTES_JS_PROFILE`, `WEBKIT_*` hoặc `STEADY`. Dùng cùng một máy và tránh biên dịch hoặc chạy nhiều bản Notes đồng thời. Đọc [kết quả và phạm vi đo](MEMORY.md).

```bash
set -euo pipefail
umask 077
src="$PWD/bench"
work=$(mktemp -d /tmp/codex.XXXXXXXX)
export NOTES_DATA=$(mktemp -d "$HOME/notes-memory.XXXXXXXX")
cd "$work"
gcc -pipe -shared -fPIC -O2 "$src/probe.c" -o probe.so $(pkg-config --cflags --libs webkit2gtk-4.1)
HOME="$work" TMPDIR="$work" XDG_RUNTIME_DIR="$work" xvfb-run -a dbus-run-session -- python3 -B "$src/memory.py" "$OLD" "$NEW" 3 5 > interactions.jsonl
python3 -B "$src/memory.py" report < interactions.jsonl
export NOTES_DATA="$NOTES_DATA/images"
mkdir "$NOTES_DATA"
HOME="$work" TMPDIR="$work" XDG_RUNTIME_DIR="$work" xvfb-run -a dbus-run-session -- python3 -B "$src/repeated.py" "$OLD" "$NEW" 2 > images.jsonl
```

- `memory.py` đảo thứ tự giữa hai bản qua mỗi vòng. Tham số cuối là 5 hoặc 60 giây nghỉ sau khi đóng ảnh. Chọn 60 để đo thêm lúc nghỉ 5 và 60 giây trước khi bắt đầu cuộn và thử gõ liên tục 120 ký tự trong bài dài sau lần nghỉ cuối. Mỗi vòng cuộn danh sách xuống rồi lên trong 240 khung hình, gõ 60 ký tự, chờ tự lưu rồi mở bài có ảnh 4K và trở về bài đầu ba lần. Khoảng giữa hai lần gọi `requestAnimationFrame` là chỉ số của vòng lặp giao diện. Gõ trong bài thử dùng `execCommand` trên tài liệu đang mở. Cần kiểm tra trực tiếp trên màn hình thật để đánh giá độ trễ hiển thị.
- `run.py` đọc PSS từ `/proc/<pid>/smaps_rollup` và thời gian CPU từ `/proc/<pid>/stat` cho cây tiến trình. PSS tính phần bộ nhớ chung theo tỷ lệ. Kết quả thay đổi nếu có chương trình khác đang dùng chung thư viện. CPU tính theo thời gian chạy tích lũy của các tiến trình còn tồn tại tại lúc lấy mẫu. Không tính trình quản lý cửa sổ.
- `repeated.py` tạo sáu vị trí hiển thị cho một ảnh 4K trong cùng một bài. Kiểm tra `count`, `urls` của sự kiện `ready` và `memoryKiB` của `idle1`, `idle5` trong kết quả. Mỗi lần chạy cần một thư mục dữ liệu mới.
- Có thể thử Wayland trong phiên biệt lập trên máy có Mutter. Từ thư mục làm việc trên, chọn một thư mục dữ liệu mới rồi chạy lệnh dưới đây. Sau khi giữ kết quả, dọn các thư mục riêng của lần đo.

```bash
export NOTES_DATA=$(mktemp -d "$HOME/notes-wayland.XXXXXXXX")
HOME="$work" TMPDIR="$work" XDG_RUNTIME_DIR="$work" NOTES_BACKEND=wayland dbus-run-session -- mutter --headless --no-x11 --wayland --virtual-monitor 1600x1000@60 -- python3 -B "$src/memory.py" "$OLD" "$NEW" 2 5 > wayland.jsonl
python3 -B "$src/memory.py" report < wayland.jsonl
```

- Để đo xen kẽ khởi động và các thao tác như bảng p95, dùng một thư mục dữ liệu trống khác. Thay lệnh `run.py` trong phần đầu bằng `python3 -B "$src/run.py" --pair "$OLD" "$NEW" 20 2 100000` bên trong cùng phiên Xvfb và D-Bus. Tổng hợp bằng `summary.py` như trên.
