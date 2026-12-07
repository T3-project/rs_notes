# Mộc Notes

## Bản sửa 0.1.1 — nhập tiếng Việt trên Linux

Bật lại **inline preedit** trong WebKitGTK của Mộc: chữ đang ghép bằng Fcitx5 Unikey được phép hiện tại con trỏ trong ô nhập. Wry tắt khả năng này trên Linux để tránh một lỗi định vị IME cũ; khi tắt, phần đang soạn có thể nằm trong popup của Fcitx và chỉ vào tài liệu khi được chốt bằng Space/Enter/dấu câu.

Thay đổi chỉ áp dụng cho webview của Mộc, không sửa cấu hình Fcitx, GNOME hay biến môi trường toàn phiên. Space/Enter vẫn chốt từ theo cách hoạt động của bộ gõ. Ghi chú tiếp tục dùng cùng identifier `dev.moc.notes` và cùng định dạng SQLite phiên bản 1.

**Cập nhật trong thư mục mã nguồn đang dùng:** đóng hẳn cửa sổ Mộc cũ trước, kiểm tra và áp dụng bản vá đi kèm từ thư mục gốc dự án. Thay đường dẫn dưới đây bằng vị trí tải bản vá:

```bash
git apply --check /duong-dan/moc-notes-v0.1.1.patch
git apply /duong-dan/moc-notes-v0.1.1.patch
npm run tauri dev
```

Nếu đã chỉnh sửa mã nguồn khiến bước kiểm tra báo xung đột, dùng bộ mã nguồn 0.1.1 ở một thư mục riêng, chạy `npm ci` rồi `npm run tauri dev`. Không xoá thư mục dữ liệu ứng dụng. Nếu muốn cập nhật executable đã build trước đó, build lại bằng `npm run tauri build -- --no-bundle`.

Ứng dụng có chế độ một tiến trình: nếu bản cũ còn chạy, mở bản mới có thể chỉ đưa cửa sổ cũ lên trước. Vì vậy cần thoát bản cũ hoàn toàn khi kiểm tra thay đổi native này; tải lại trang frontend chưa đủ.

**Kiểm tra trên máy đích:** gõ `tiếng Việt` trong tiêu đề, nội dung và ô tên thư mục, sửa dấu bằng Backspace rồi Space/Enter; xác nhận chữ hiện tại con trỏ và chỉ được chốt một lần. Bản vá còn bảo vệ hộp thoại khỏi việc đóng khi Escape đang được IME dùng để huỷ phần đang soạn.

Nếu việc bật inline preedit làm bộ gõ trên máy cụ thể hoạt động kém hơn, có thể giữ hành vi Wry cũ cho riêng một lần chạy:

```bash
MOC_NOTES_INLINE_PREEDIT=0 npm run tauri dev
```

Bản sửa native đã được đối chiếu API chính thức nhưng chưa được chạy với Fcitx5 trong môi trường chuẩn bị mã nguồn. Tauri được giới hạn ở nhánh `~2.13.0`, cùng Rust binding `webkit2gtk 3`, để các kiểu native trong `with_webview` khớp nhau. Số phiên bản Rust binding này khác với tên gói hệ thống Arch `webkit2gtk-4.1` đã cài.

Nguồn: [Wry ghi rõ việc tắt preedit](https://v2.tauri.app/release/wry/v0.29.0/), [mã nguồn Wry hiện tại](https://docs.rs/wry/latest/src/wry/webkitgtk/mod.rs.html), [API Tauri with_webview](https://docs.rs/tauri/2.13.0/tauri/webview/struct.Webview.html#method.with_webview), [API WebKitGTK set_enable_preedit](https://www.webkitgtk.org/reference/webkit2gtk/stable/method.InputMethodContext.set_enable_preedit.html).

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

Khung cửa sổ native được giữ lại để hoạt động cùng GNOME. Các hiệu ứng và màu sắc bên trong cửa sổ được vẽ bằng CSS. Bản đầu chưa có vẽ tay, OCR, đính kèm tệp, cộng tác hay AI.

### Thao tác nhanh

| Phím tắt trong ứng dụng desktop | Thao tác |
| --- | --- |
| `Ctrl+N` | Tạo ghi chú |
| `Ctrl+Shift+F` | Tìm ghi chú |
| `Ctrl+S` | Lưu ngay |
| `Ctrl+Shift+E` | Xuất ghi chú đang mở thành Markdown |
| `Ctrl+\` | Hiện/ẩn thanh thư mục |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | Đậm / nghiêng / gạch chân trong nội dung |
| `Esc` | Đóng menu hoặc thoát chế độ tập trung |

Thanh trạng thái cho biết ghi chú đang lưu hay đã lưu. Khi ghi lỗi, ứng dụng hiện nút **Thử lưu lại** và **Xuất bản sao** để giữ nội dung đang có trong bộ nhớ. Ghi chú đã đưa vào thùng rác được mở ở chế độ chỉ đọc; có thể khôi phục hoặc chọn xóa vĩnh viễn trong menu của ghi chú.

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

Cấu hình giữ cửa sổ không trong suốt và native decoration. Hãy chạy trực tiếp trong phiên GNOME đang sử dụng; không cần đặt biến ép backend đồ họa trong lệnh chạy thông thường.

**Mã nguồn này chưa được xác nhận bằng một phiên chạy native trên Arch + GNOME 51.** Kiểm thử giao diện trong trình duyệt không xác nhận được toàn bộ hành vi WebKitGTK, input method hay window manager. Sau khi chạy trên máy thật, nên thử nhập tiếng Việt bằng bộ gõ đang dùng, chuyển nhanh giữa vài ghi chú, đóng rồi mở lại ứng dụng và xuất một bản sao lưu.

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

Bộ kiểm thử trình duyệt đã chạy thành công **7/7** trường hợp; bộ kiểm thử frontend **22/22** trường hợp. Các kết quả này kiểm chứng luồng giao diện và logic frontend. Test Rust và bản build native vẫn chưa chạy được trong môi trường chuẩn bị mã nguồn; cần xác nhận trên máy Arch/GNOME 51 đích.

Dependency JavaScript được cố định trong `package-lock.json`. Chưa có `Cargo.lock` do chưa chạy Cargo; lần build native đầu tiên sẽ giải quyết phiên bản dependency Rust và tạo tệp này. Hãy giữ nó cùng mã nguồn sau khi build thành công để các lần build sau dùng cùng phiên bản.

| Phần | Vai trò |
| --- | --- |
| `src/` | Giao diện, trạng thái ghi chú và adapter lưu trữ |
| `src/components/RichEditor.tsx` | Trình soạn thảo Tiptap và thanh định dạng |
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
