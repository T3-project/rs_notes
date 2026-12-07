# Mộc Notes

## Bản 0.1.6 — ba cột Modern UI, thu phóng và kéo chỉnh bố cục

Bản vá này áp dụng lên **0.1.5**.

- Cả ba cột dùng cùng kiểu panel bo 10px, viền mảnh và khoảng cách 8px trên nền khung trung tính. Bỏ phần tên ứng dụng trong sidebar và toàn bộ dải thông tin phía dưới. Cài đặt, đổi giao diện và sao lưu nằm ở nút điều chỉnh trên đầu cột đầu tiên; trạng thái lưu còn một biểu tượng nhỏ trên header của editor.
- Thẻ ghi chú giảm từ tối thiểu 100px xuống khoảng **76px** ở mức 100%, còn khoảng **57px** khi xem một thư mục riêng. Ở thư mục riêng, bỏ dòng biểu tượng/tên thư mục; Tất cả, Đã ghim và Thùng rác vẫn giữ dòng đó. Ký hiệu ghim nằm cạnh tiêu đề.
- **Ctrl + −**, **Ctrl + +** (hoặc **Ctrl + =**) và **Ctrl + 0** thu nhỏ, phóng to và đặt lại 100%. Các mức: 75%, 80%, 90%, 100%, 110%, 125%, 150%. Có nút điều chỉnh trong Cài đặt; mức đã áp dụng được nhớ khi mở lại app.
- Trên desktop, zoom dùng API webview của Tauri, không dùng transform để phóng editor. Yêu cầu native được nối tiếp để thao tác nhanh không bị kết quả cũ ghi đè. Khi đổi zoom thất bại, app giữ mức đã áp dụng và hiện thông báo. Phím tắt bỏ qua composition/key229/AltGr.
- Kéo đường chia giữa thư mục–danh sách hoặc danh sách–editor để chỉnh chiều rộng. Nhấp đúp đường chia để đặt lại cột đó; dùng Tab rồi phím trái/phải để chỉnh bằng bàn phím, Shift để bước lớn hơn, Home/End để tới giới hạn. Độ rộng được lưu riêng với dữ liệu ghi chú.
- Khi không gian hẹp, cột tự co và tạm thu gọn thư mục; nút **Chọn thư mục** vẫn cho chuyển thư mục. Kéo cửa sổ rộng lại hoặc giảm zoom sẽ khôi phục độ rộng đã chọn. Việc co tạm thời không ghi đè sở thích.
- Menu, hộp thoại và smooth caret tính lại tọa độ khi zoom hoặc kéo cột. Giữ hiệu ứng caret 150ms, font weight 550, cuộn mượt, bóng GTK và adapter Fcitx đang hoạt động. Không thêm dependency hay đổi cấu trúc cơ sở dữ liệu.

### Áp dụng patch

Thoát hẳn app đang chạy, mở terminal trong thư mục gốc dự án:

```bash
git apply --check /duong-dan/moc-notes-v0.1.6.patch
git apply /duong-dan/moc-notes-v0.1.6.patch
npm run tauri dev
```

Thay đường dẫn bằng nơi tải tệp. Nếu bước kiểm tra báo xung đột, không áp ép patch. Không cần cài lại dependency nếu 0.1.5 đã chạy được. **Khởi động lại Tauri để nạp quyền zoom mới; chỉ reload Vite chưa cập nhật quyền native.** Nếu dùng executable độc lập, build lại bằng `npm run tauri build -- --no-bundle`.

Khung ngoài vẫn bo 8px ở cửa sổ nổi; zoom nội dung bù lại bán kính HTML để khớp khung GTK. Bóng GTK, vùng kéo và resize cửa sổ được giữ từ 0.1.5. Bản xem trong trình duyệt dùng CSS zoom để kiểm tra giao diện, không thể hiện bóng bên ngoài webview.

Nguồn API: [Tauri — Webview.setZoom](https://v2.tauri.app/reference/javascript/api/namespacewebview/#setzoom). Các mức zoom, bố cục và phím tắt bên trên là lựa chọn của ứng dụng.

### Dòng ký tự lạ khi quay lại Fish

Các đoạn `]11;rgb:…`, `[19;1R` và `[?1;2c` là phản hồi terminal về màu nền, vị trí con trỏ và khả năng thiết bị. Chúng không có dạng lỗi Rust. Fish có tính năng `query-term` để gửi truy vấn và đọc phản hồi; việc phản hồi lọt ra prompt là hướng chẩn đoán phù hợp với log đã báo, nhưng riêng log chưa xác định được toàn bộ chuỗi sự kiện giữa shell, terminal và tiến trình dev.

Để đối chiếu trong một phiên tạm, chạy từ Fish:

```fish
fish --features=no-query-term
npm run tauri dev
```

Sau khi đóng app, xem prompt còn ký tự lạ không. Gõ `exit` để trở về phiên Fish trước. Cách thử này không sửa cấu hình Fish toàn cục; chỉ tắt các truy vấn cho phiên con, nên một số khả năng terminal mà Fish tự phát hiện có thể không bật trong phiên đó.

Nguồn: [Fish — feature flags và query-term](https://fishshell.com/docs/current/language.html#future-feature-flags), [Fish — tùy chọn --features](https://fishshell.com/docs/current/cmds/fish.html), [XTerm — control sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html).

### Phần bộ gõ được giữ từ 0.1.3

Người dùng đã xác nhận 0.1.3 biên dịch và chạy tốt trên máy Arch/GNOME/Fcitx5 của mình. Bản 0.1.6 giữ nguyên mã adapter native: inline preedit, underline trong suốt và thứ tự focus-out riêng cho module `fcitx`. Các module GTK khác giữ thứ tự mặc định. Không ép focus, không giả lập phím Space và không dò/xóa từ trùng trong tài liệu.

### Công tắc chẩn đoán, chỉ cho tiến trình này

```bash
# Dùng cách vẽ preedit mặc định của WebKit để đối chiếu:
MOC_NOTES_PREEDIT_UNDERLINE=1 npm run tauri dev

# Đối chiếu thứ tự focus-out cũ:
MOC_NOTES_FCITX_FOCUS_FIX=0 npm run tauri dev

# Dùng lại hành vi popup/preedit cũ của Wry:
MOC_NOTES_INLINE_PREEDIT=0 npm run tauri dev
```

Không cần thay đổi biến môi trường toàn phiên hoặc cài đặt focus của GNOME. Các công tắc trên dùng khi chẩn đoán, không phải lệnh khởi động thông thường.

Nguồn kỹ thuật: [GTK — focus-out-event](https://docs.gtk.org/gtk3/signal.Widget.focus-out-event.html), [WebKit — InputMethodFilter](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/glib/InputMethodFilter.cpp), [WebKit — xác nhận composition](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/WebProcess/WebPage/glib/WebPageGLib.cpp), [Fcitx GTK3 — commit/reset/focus-out](https://github.com/fcitx/fcitx5-gtk/blob/master/gtk3/fcitximcontext.cpp), [WebKitGTK — InputMethodContext](https://webkitgtk.org/reference/webkit2gtk/stable/class.InputMethodContext.html).

---

Ứng dụng ghi chú cá nhân lấy cảm hứng từ bố cục Apple Notes: danh sách bên trái, vùng viết rộng, nền tối và điểm nhấn vàng. Mục tiêu đầu tiên là **Arch Linux · Wayland · Mutter · GNOME 51**.

Mộc dùng **Tauri 2 + React + TypeScript + Tiptap**, lưu ghi chú trên máy bằng **SQLite**. Đây là ứng dụng độc lập; chưa có đồng bộ iCloud, tài khoản hay dịch vụ đám mây.

## Có gì trong bản đầu

- Tạo và sửa ghi chú, tự lưu, ghim, tìm kiếm theo tiêu đề và nội dung.
- Phân loại bằng thư mục, chuyển ghi chú giữa các thư mục.
- Soạn thảo trực tiếp với tiêu đề, chữ đậm/nghiêng/gạch dưới, danh sách, checklist, trích dẫn, khối mã và bảng.
- Thùng rác và khôi phục ghi chú.
- Xuất Markdown; sao lưu và nhập dữ liệu JSON.
- Giao diện sáng/tối và bố cục có thể thu gọn để tập trung viết.

Từ 0.1.2, khung cửa sổ do Mộc vẽ bằng CSS; các nút và vùng kéo/resize gọi API cửa sổ Tauri. Từ 0.1.4, các điều khiển này nằm trong cùng hàng công cụ với giao diện ứng dụng. Bản đầu chưa có vẽ tay, OCR, đính kèm tệp, cộng tác hay AI.

### Thao tác nhanh

| Phím tắt trong ứng dụng desktop | Thao tác |
| --- | --- |
| `Ctrl+N` | Tạo ghi chú |
| `Ctrl+Shift+F` | Tìm ghi chú |
| `Ctrl+S` | Lưu ngay |
| `Ctrl+Shift+E` | Xuất ghi chú đang mở thành Markdown |
| `Ctrl+\` | Hiện/ẩn thanh thư mục |
| `Ctrl+-` / `Ctrl++` hoặc `Ctrl+=` | Thu nhỏ / phóng to toàn bộ giao diện |
| `Ctrl+0` | Đặt lại mức thu phóng 100% |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | Đậm / nghiêng / gạch chân trong nội dung |
| `Esc` | Đóng menu hoặc thoát chế độ tập trung |

Biểu tượng lưu trên header của editor cho biết ghi chú đang lưu hay đã lưu; rê chuột lên biểu tượng để xem trạng thái. Khi ghi lỗi, ứng dụng hiện nút **Thử lưu lại** và **Xuất bản sao** để giữ nội dung đang có trong bộ nhớ. Ghi chú đã đưa vào thùng rác được mở ở chế độ chỉ đọc; có thể khôi phục hoặc chọn xóa vĩnh viễn trong menu của ghi chú.

## Chạy trên Arch Linux

### 1. Chuẩn bị dependency hệ thống

Cài các gói Tauri yêu cầu cho Arch, đồng thời cập nhật hệ thống bằng một lần chạy `pacman` [1]:

```bash
sudo pacman -Syu --needed \
  webkit2gtk-4.1 base-devel curl wget file openssl \
  appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
```

Cần Node.js **22.12 trở lên**; Node.js 24 là lựa chọn phù hợp cho bộ mã nguồn này. Nếu máy chưa có Node/npm:

```bash
sudo pacman -S --needed nodejs npm
```

Nếu đã quản lý Node bằng công cụ khác, giữ cách cài hiện tại và kiểm tra phiên bản thay vì cài thêm bản của `pacman`. Yêu cầu phiên bản Node xuất phát từ Vite [2].

Nếu máy chưa có Rust/Cargo, có thể cài `rustup` từ kho Arch [3]:

```bash
sudo pacman -S --needed rustup
rustup default stable
```

Nếu `rustc` và `cargo` đã chạy được, dùng toolchain hiện có. Kiểm tra trước khi tiếp tục:

```bash
node --version
npm --version
rustc --version
cargo --version
pkg-config --modversion webkit2gtk-4.1
```

### 2. Cài dependency của dự án

Giải nén bộ mã nguồn, mở terminal trong thư mục `moc-notes`:

```bash
npm ci
```

Lần đầu cài dependency và build Rust cần kết nối mạng. Sau khi build, các chức năng ghi chú hoạt động offline.

### 3. Chạy ứng dụng desktop

```bash
npm run tauri dev
```

Lệnh này khởi động Vite và cửa sổ Tauri. Lần đầu Rust phải biên dịch dependency nên sẽ lâu hơn những lần sau. Không cần chạy thêm một Vite server riêng.

### 4. Build bản chạy độc lập trên máy này

```bash
npm run tauri build -- --no-bundle
./src-tauri/target/release/moc-notes
```

Tauri tự gọi bước build frontend qua cấu hình của dự án. `--no-bundle` tạo executable để chạy trên máy hiện tại [4]. Bản này vẫn sử dụng các thư viện Linux đã cài ở bước 1.

Nếu muốn tạo AppImage:

```bash
npm run tauri build -- --bundles appimage
```

Tệp kết quả nằm trong `src-tauri/target/release/bundle/appimage/`. Cấp quyền thực thi cho đúng tệp `.AppImage` vừa tạo rồi chạy nó. AppImage build trên Arch có thể yêu cầu phiên bản `glibc` mới; nếu sau này phát hành cho nhiều distro, nên build trên hệ thống nền cũ nhất định hỗ trợ [5].

## Xem và phát triển giao diện trong trình duyệt

```bash
npm run dev:web
```

Mở địa chỉ Vite in trong terminal, mặc định `http://localhost:1420`.

Chế độ trình duyệt lưu dữ liệu riêng bằng `localStorage`; bản desktop lưu bằng SQLite. Hai chế độ **không tự chia sẻ dữ liệu**. Có thể chuyển ghi chú qua chức năng sao lưu/nhập JSON. Dữ liệu trình duyệt có thể mất nếu xóa site data; dùng bản desktop cho ghi chú hằng ngày.

Dung lượng của bản web còn phụ thuộc quota `localStorage` của trình duyệt. Giới hạn 64 MiB của định dạng dữ liệu không có nghĩa trình duyệt sẽ lưu được từng ấy dữ liệu; khi hết quota, giao diện báo lỗi và cho phép xuất bản sao.

## Dữ liệu và sao lưu

Trên Linux, vị trí mặc định của cơ sở dữ liệu là:

```text
~/.local/share/dev.moc.notes/moc-notes.sqlite3
```

Nếu đã đặt `XDG_DATA_HOME`, thư mục gốc thay đổi tương ứng. Tauri ghép thư mục dữ liệu của người dùng với identifier của ứng dụng [6].

Nội dung được lưu dưới dạng tài liệu Tiptap JSON để giữ cấu trúc rich text, kèm văn bản thuần phục vụ tìm kiếm. Markdown là định dạng xuất để đọc và chuyển sang công cụ khác; dùng bản sao lưu JSON để giữ dữ liệu của Mộc đầy đủ hơn.

Nhập JSON tạo thêm các bản sao ghi chú với ID mới; thư mục trùng tên được dùng lại. Nhập cùng một tệp nhiều lần sẽ tạo thêm bản sao. Bản sao lưu có cả các ghi chú đang nằm trong thùng rác.

Bản đầu nhận snapshot/bản sao lưu JSON tối đa **64 MiB**, tối đa **20.000 ghi chú** và **1.000 thư mục** trong workspace sau khi nhập. JSON được xuất ở dạng gọn để tránh tăng dung lượng chỉ do khoảng trắng. Các mức này là giới hạn kiểm tra dữ liệu, chưa phải cam kết hiệu năng ở bộ ghi chú tối đa.

SQLite của bản đầu **chưa mã hóa**. Người có quyền đọc tệp dữ liệu của tài khoản Linux có thể đọc ghi chú. Bản sao lưu JSON và Markdown cũng là tệp văn bản có thể đọc được.

Để sao chép cơ sở dữ liệu thủ công, đóng ứng dụng hoàn toàn trước. Không chỉ chép riêng tệp `.sqlite3` khi ứng dụng còn chạy: SQLite có thể còn dữ liệu mới trong tệp WAL bên cạnh. Chức năng xuất JSON trong ứng dụng thuận tiện hơn cho việc chuyển dữ liệu giữa các máy.

## Lưu ý riêng cho Wayland / GNOME 51

Cấu hình 0.1.2 tắt native decoration, bật nền native trong suốt và cắt mặt ứng dụng theo góc 8px. Kéo/resize/thu nhỏ dùng API Tauri và compositor. Hãy chạy trực tiếp trong phiên GNOME đang sử dụng; không cần đặt biến ép backend đồ họa trong lệnh chạy thông thường.

**Người dùng đã chạy thành công bản native 0.1.3; bản mới 0.1.6 được kiểm tra frontend, CSS GTK và IPC giả lập trong môi trường chuẩn bị bản cập nhật.** Kiểm thử trình duyệt không xác nhận được toàn bộ hành vi WebKitGTK, input method hay window manager. Sau khi chạy trên máy thật, kiểm tra góc trong suốt, kéo cửa sổ, resize, nhấp đúp để phóng to/khôi phục, thu nhỏ rồi mở lại từ GNOME, và đóng khi vừa sửa một ghi chú. Kiểm tra thêm nhập tiếng Việt bằng bộ gõ đang dùng.

Nếu gặp lỗi khởi động, chạy từ terminal để lấy thông báo cụ thể:

```bash
RUST_BACKTRACE=1 npm run tauri dev
```

Trong bản phát triển, `Ctrl+Shift+I` mở Web Inspector [7]. Khi báo lỗi, gửi đoạn lỗi terminal, phiên bản WebKitGTK và thao tác gây lỗi. Các biến môi trường xử lý lỗi đồ họa chỉ nên áp dụng sau khi biết lỗi cụ thể; tài liệu Tauri có hướng dẫn chẩn đoán riêng [8].

## Kiểm tra và cấu trúc mã nguồn

```bash
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

Lệnh build frontend kiểm tra TypeScript và tạo asset sản xuất. Lệnh Cargo cần Rust và các thư viện hệ thống ở trên. Môi trường chuẩn bị bộ mã nguồn không có Rust/Cargo nên không dùng kết quả frontend để suy ra native đã biên dịch thành công.

Để chạy kiểm thử giao diện tự động bằng Chromium, cài trình duyệt cho Playwright rồi chạy:

```bash
npx playwright install chromium
npm run test:e2e
```

Build TypeScript/Vite đạt; **33/33 kiểm thử logic** và **31/31 kiểm thử Playwright** đạt. Phạm vi gồm logic dữ liệu/lưu, thu phóng, giới hạn độ rộng, các luồng ghi chú, bảo vệ khi đóng, caret, cuộn và menu trong cửa sổ nhỏ. Các ca mới kiểm tra kéo cột và nhớ bố cục, zoom khi đang nhập mà editor vẫn giữ nguyên, tọa độ caret ở nhiều mức zoom, menu/hộp thoại ở 720 × 480 với zoom 150%, và phản hồi IPC zoom chậm/lỗi. Đây là kiểm chứng frontend và IPC giả lập, không mô phỏng Fcitx hoặc compositor GNOME. Môi trường chuẩn bị bản vá chưa có Cargo/GTK development headers để build Rust và chạy trực tiếp trên Mutter.

Dependency JavaScript được cố định trong `package-lock.json`. Patch không thay `Cargo.lock` đã được tạo trên máy của bạn. Hãy giữ tệp đó cùng dự án sau khi build thành công để các lần build sau dùng cùng phiên bản dependency Rust.

| Phần | Vai trò |
| --- | --- |
| `src/` | Giao diện, trạng thái ghi chú và adapter lưu trữ |
| `src/components/RichEditor.tsx` | Trình soạn thảo Tiptap và thanh định dạng |
| `src/components/WindowFrame.tsx` | Thanh tiêu đề, nút cửa sổ, vùng kéo/resize và trạng thái phóng to |
| `src/lib/export.ts` | Chuyển tài liệu sang Markdown |
| `src-tauri/src/` | Lệnh Rust, SQLite và thao tác native |
| `src-tauri/tauri.conf.json` | Cửa sổ, build, CSP và bundle |
| `src-tauri/capabilities/` | Quyền API native của cửa sổ |

Xem [ghi chú kiến trúc](docs/architecture.md) trước khi mở rộng đồng bộ, nhiều cửa sổ hoặc đính kèm.

## Tài liệu tham khảo

1. [Tauri 2 — Prerequisites, Arch Linux](https://v2.tauri.app/start/prerequisites/#linux).
2. [Vite — Getting Started, yêu cầu Node.js](https://vite.dev/guide/).
3. [Arch Linux — gói rustup](https://archlinux.org/packages/extra/x86_64/rustup/).
4. [Tauri 2 — Distribute](https://v2.tauri.app/distribute/) và [CLI reference](https://v2.tauri.app/reference/cli/).
5. [Tauri 2 — AppImage, giới hạn tương thích](https://v2.tauri.app/distribute/appimage/).
6. [Tauri 2 — Path API, appDataDir](https://v2.tauri.app/reference/javascript/api/namespacepath/#appdatadir).
7. [Tauri 2 — Debug](https://v2.tauri.app/develop/debug/).
8. [Tauri 2 — Linux Graphics Issues](https://v2.tauri.app/develop/debug/linux-graphics/).
