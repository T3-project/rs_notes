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
