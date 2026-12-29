# Notes

Ứng dụng ghi chú cá nhân dùng Tauri 2, React, TypeScript và Tiptap. Bản desktop tự lưu mỗi ghi chú thành tệp Markdown trong thư mục bạn chọn. Có thể làm việc ngoại tuyến. Giao diện Pleiades hỗ trợ chế độ sáng, tối và chín màu nhấn.

**Lần đầu mở sau khi cập nhật**, chọn ngôn ngữ, giao diện và nơi lưu. Kho mới hoàn toàn trống. Để dùng lại kho cũ, chọn **Mở kho đã có…**. Đọc [hướng dẫn nâng cấp và khôi phục](docs/RECOVERY.md) trước khi mở.

![Giao diện Notes](.agent-work/ocean/workspace.png)

Khi ứng dụng báo tệp đã đổi bên ngoài, hãy xuất bản nháp nếu cần rồi tải lại.

## Tải và cập nhật trên x86_64

Tải bộ cài Windows NSIS, DEB hoặc RPM từ [GitHub Releases](https://github.com/T3-project/rs_notes/releases). Chọn tag phiên bản cho stable hoặc prerelease `rolling` cho bản từ `main`. Đối chiếu `SHA256SUMS` trước khi cài.

Trên Arch, làm theo [hướng dẫn kiểm tra khóa và thêm kho Pacman](docs/ARCH_INSTALL.md) một lần. Sau đó `sudo pacman -Syu` cập nhật ứng dụng cùng hệ thống.

Nếu vẫn sử dụng `[rs-notes]`, hãy [chuyển sang kho chung [t3]](https://github.com/T3-project/packages/blob/main/docs/MIGRATION.md) để tiếp tục nhận bản cập nhật.

Xem [quy trình CI và nền tảng đã kiểm thử](docs/CI_CD.md), [phát hành và ký gói](docs/RELEASE.md) và [build Windows](docs/WINDOWS_BUILD.md). Các bước build bên dưới dành cho người phát triển.

## Ngôn ngữ và giao diện

Notes đề xuất ngôn ngữ và chế độ sáng tối của hệ thống cùng màu nhấn Pleiades. Bạn có thể chọn Tiếng Việt hoặc English, xem trước màu và quay lại các bước trước. Nếu đóng cửa sổ trước khi mở kho thành công, lần sau Notes vẫn hiện trình thiết lập. Đổi ngôn ngữ, màu nhấn hay giao diện trong Cài đặt mà vẫn giữ nguyên nội dung.

Notes dùng Pleiades với các cột bo góc, tách nhau 8 px và có bóng nhẹ. Thiết lập Modern cũ được chuyển tự động, giữ màu nhấn, sáng/tối, thu phóng, thứ tự và độ rộng cột. Chọn sáng/tối trong **Cài đặt → Giao diện**. Biểu tượng chữ N gấp giấy dùng cho ứng dụng và bộ cài.

Ô tìm kiếm nằm giữa thanh tiêu đề. Nút thư mục bên trái đóng hoặc mở cột thư mục. Dưới 960 px, nút này mở trình đơn thư mục và thẻ. Dưới 720 px, dùng nút danh sách để chuyển giữa danh sách và trang viết. Khi chỉ hiện trang viết, nút cài đặt nằm trên thanh tiêu đề. Hiệu ứng trượt khi đóng mở cột tự tắt nếu hệ thống bật giảm chuyển động.

## Lịch sử bản vá 0.1.7 — ổn định góc cửa sổ và caret khi gõ tiếng Việt

Bản vá này áp dụng lên **0.1.6**.

- **Chớp/cắt hụt ở góc khi đổi focus:** giữ cùng độ lệch, độ nhòe, độ lan và thứ tự các lớp bóng GTK ở trạng thái active/backdrop. Chỉ độ đậm thay đổi. Tắt transition kế thừa từ theme trên decoration để việc focus theo chuột không thay đổi hình học khung.
- Trong 0.1.6, hai trạng thái bóng có kích thước khác nhau. GTK dùng kích thước đó để tính vùng allocation/input của cửa sổ; tổng phần ngoài theo mỗi chiều khác khoảng 40px, phù hợp với đoạn video mép phải/dưới bị cắt rồi bật lại. Bản mới giữ hình học vùng bóng cố định. Góc 8px, bóng và resize native vẫn hoạt động theo thiết kế cũ.
- **Caret trượt ngay trong preedit tiếng Việt:** lúc bộ gõ còn ghép dấu, đọc vị trí caret từ DOM Selection/Range hiện có trên màn hình. Không dùng vị trí ProseMirror có thể còn đi sau preedit. Các bước cập nhật chữ/dấu nối từ vị trí đang hiển thị với hiệu ứng 150ms.
- Đợi animation frame sau compositionupdate để đọc vị trí đã được trình duyệt cập nhật; không đặt lại hiệu ứng ở mỗi phím. Khi chốt từ, tiếp tục theo selection của editor.
- Mất focus, chọn vùng, bật reduced motion, chế độ chỉ đọc hoặc không lấy được hình học hợp lệ vẫn trả lại caret native. Lớp hiệu ứng chỉ đọc vị trí và vẽ span ngoài editor; không sửa nội dung, selection, focus, preedit hoặc chuỗi commit của bộ gõ.
- Adapter Fcitx chống lặp chữ, zoom, kéo cột và lưu ghi chú giữ từ bản trước.

Khi kiểm tra trên máy đích: di chuột qua lại cạnh/góc với focus follows mouse; gõ một từ tiếng Việt chưa nhấn Space, thêm/bỏ dấu rồi di chuột sang cửa sổ khác. Quan sát khung có giữ nguyên kích thước, caret có trượt trong lúc ghép dấu và chữ có được chốt một lần.

Nguồn đối chiếu: [GTK Adwaita — giữ shadow extents khi đổi backdrop](https://github.com/GNOME/gtk/blob/gtk-3-24/gtk/theme/Adwaita/_common.scss#L4552-L4579), [GtkWindow — tính vùng bóng](https://github.com/GNOME/gtk/blob/gtk-3-24/gtk/gtkwindow.c#L6863-L6917), [WebKit Editor — composition và selection](https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/refs/heads/main/Source/WebCore/editing/Editor.cpp).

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

Người dùng đã xác nhận 0.1.3 biên dịch và chạy tốt trên máy Arch/GNOME/Fcitx5 của mình. Bản 0.1.7 giữ nguyên mã adapter native: inline preedit, underline trong suốt và thứ tự focus-out riêng cho module `fcitx`. Các module GTK khác giữ thứ tự mặc định. Không ép focus, không giả lập phím Space và không dò/xóa từ trùng trong tài liệu.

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

## Tính năng

- Tạo và sửa ghi chú, tự lưu, ghim, tìm kiếm theo tiêu đề và nội dung.
- Phân loại bằng thư mục, chuyển ghi chú giữa các thư mục.
- Soạn thảo trực tiếp với tiêu đề, chữ đậm/nghiêng/gạch dưới, danh sách, checklist, trích dẫn, khối mã và bảng.
- Thùng rác và khôi phục ghi chú.
- Xuất từng ghi chú ra Markdown, TXT hoặc JSON. Sao lưu và nhập cả thư viện bằng JSON.
- Giao diện sáng/tối và bố cục có thể thu gọn để tập trung viết.

Tìm kiếm trên thanh tiêu đề. Thanh định dạng nằm trong panel soạn thảo. Bấm nút **…** hoặc nhấp phải vào thư mục, ghi chú hoặc vùng soạn thảo để mở các thao tác tương ứng. Trong menu, dùng các phím mũi tên để di chuyển và Esc để đóng. Các ô nhập giữ menu hệ thống.

### Chọn nhiều ghi chú

Nhấp một ghi chú rồi giữ **Ctrl** (hoặc **⌘**) và nhấp từng ghi chú khác để thêm hoặc bỏ khỏi nhóm. **Shift + nhấp** chọn một dải từ ghi chú đang mở. Khi danh sách có focus, **Ctrl+A** chọn tất cả kết quả đang hiển thị. Trong editor, Ctrl+A vẫn chọn văn bản. Nhấn **Esc** hoặc nút **×** bên cạnh số lượng để trở về ghi chú đang mở.

Nhấp phải vào một ghi chú đã chọn hoặc bấm nút đếm ở đầu danh sách để ghim, bỏ ghim, chuyển thư mục, nhân bản, xuất hoặc đưa cả nhóm vào thùng rác. Nhấp phải vào ghi chú ngoài nhóm sẽ chuyển menu sang riêng ghi chú đó. Trong thùng rác có thể khôi phục hoặc xác nhận xóa vĩnh viễn cả nhóm.

**Ctrl+Shift+E** xuất nhóm thành một tệp Markdown, TXT hoặc JSON. Chọn JSON nếu cần nhập lại thành các ghi chú riêng.

### Thao tác nhanh

| Phím tắt trong ứng dụng desktop | Thao tác |
| --- | --- |
| `Ctrl+N` | Tạo ghi chú |
| `Ctrl+P` | Tìm nhanh trong danh sách đang xem |
| `Ctrl+Shift+P` | Chọn phạm vi, thẻ, thời gian và nội dung tìm kiếm |
| `Alt+←` / `Alt+→` | Trở lại / đi tới sau khi mở liên kết |
| `Ctrl+S` | Lưu ngay |
| `Ctrl+Shift+E` | Chọn định dạng xuất ghi chú hoặc nhóm đang chọn |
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

Giải nén bộ mã nguồn, mở terminal trong thư mục `rs_notes`:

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
./src-tauri/target/release/rs_notes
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

Chế độ trình duyệt lưu dữ liệu riêng bằng `localStorage`. Bản desktop lưu trong thư mục trên máy. Hai chế độ **không tự chia sẻ dữ liệu**. Có thể chuyển ghi chú qua chức năng sao lưu/nhập JSON. Dữ liệu trình duyệt có thể mất nếu xóa site data; dùng bản desktop cho ghi chú hằng ngày.

Dung lượng của bản web còn phụ thuộc quota `localStorage` của trình duyệt. Giới hạn 64 MiB của định dạng dữ liệu không có nghĩa trình duyệt sẽ lưu được từng ấy dữ liệu; khi hết quota, giao diện báo lỗi và cho phép xuất bản sao.

## Dữ liệu và sao lưu

### Chọn thư mục

Notes đề xuất `Notes` bên trong thư mục Documents của hệ điều hành. Nếu nơi đó có dữ liệu, hãy xác nhận mở kho đó hoặc chọn thư mục trống khác. Trong **Cài đặt → Mở thư mục khác…**, bạn có thể đổi kho và giữ tuỳ chọn giao diện. Trên Linux, `vault.json`, `preferences.json` và `backups/` nằm dưới `$XDG_DATA_HOME/Notes/`, mặc định `~/.local/share/Notes/`. WebView vẫn có thể dùng vùng riêng theo identifier `dev.moc.notes`.

Notes giữ nguyên cấu hình và bản sao cũ, không tự mở `Documents/rs_notes` hay nhập SQLite. Để nhập dữ liệu SQLite, hãy xuất JSON bằng ứng dụng cũ rồi nhập bản sao trong Cài đặt. Ghi chú nhập có ID mới. Với bản sao có ghi chú ở gốc, bạn chọn hoặc tạo một thư mục để chứa chúng.

### Làm việc với các tệp

- Notes chỉ quản lý tệp Markdown trong thư mục con. Các tệp `.md` ngay cấp ngoài cùng được giữ nguyên trên đĩa và không xuất hiện trong danh sách.
- Mỗi ghi chú đang dùng có một tệp `.md` UTF-8. Tên tệp dựa trên tiêu đề, có thể rút gọn, thay ký tự cấm và thêm số để tránh trùng. Thư mục con được tạo khi lưu ghi chú đầu tiên. Đổi tên hoặc chuyển ghi chú sẽ cập nhật đường dẫn. Khi chuyển ghi chú, thư mục cũ có thể vẫn còn trên đĩa.
- Khi mở thư viện hoặc chọn **Đọc lại tệp Markdown**, ứng dụng đọc các tệp được thêm và sửa bên ngoài. Nếu tệp biến mất và có tệp mới với nội dung giống hệt, chọn đường dẫn mới để giữ mã ghi chú, liên kết, thẻ, ghim và ngày tạo. Có thể huỷ mở để kiểm tra lại. Chọn coi là tệp mới sẽ bỏ thông tin của tệp cũ. Khi vừa đổi tên vừa sửa nội dung, ứng dụng không thể nhận diện bằng cách này. Nên chuyển và đổi tên trong ứng dụng. Thư mục và tệp bắt đầu bằng dấu chấm cùng liên kết tượng trưng được bỏ qua.
- **Xóa trong Notes** sẽ chuyển ghi chú vào thùng rác. Bạn có thể khôi phục ghi chú kể cả sau khi đọc lại thư mục.
- **Xóa tệp Markdown bên ngoài Notes** sẽ xóa hẳn ghi chú và thông tin của nó khỏi chỉ mục khi đọc lại thư mục. Ghi chú này không vào thùng rác và tự động lưu sẽ không tạo lại tệp. Các ghi chú có sẵn trong thùng rác vẫn được giữ.
- Tránh sửa cùng một ghi chú bằng hai ứng dụng cùng lúc. Nếu phát hiện xung đột khi lưu, chọn **Giải quyết lỗi lưu…** để xuất bản sao JSON trước khi mở lại. Chưa có đồng bộ trực tiếp hoặc tự hợp nhất thay đổi.
- Khi xuất bản sao, hãy chọn tên tệp mới hoặc thư mục khác. Ứng dụng chặn ghi đè tệp Markdown trong thư viện đang mở, tệp nội bộ trong `.notes/` và `.rs_notes/`, cấu hình thư viện và cơ sở dữ liệu cũ.
- Hỗ trợ Markdown thông dụng. YAML đầu tệp, HTML ngoài các định dạng được hỗ trợ và ảnh ngoài kho mở dưới dạng văn bản nguyên bản. Các cú pháp riêng và plugin của Obsidian chưa được hỗ trợ. Khi bạn chỉnh sửa, một số định dạng có thể được chuẩn hóa. Bản gốc của tệp ngoài được lưu trong `.notes/originals/` trước lần ghi thay đổi đầu tiên, kể cả di chuyển hoặc đưa vào thùng rác.

### Xoá thư mục

Nhấn **…** cạnh thư mục hoặc nhấp chuột phải rồi chọn **Xoá thư mục**. Ở cửa sổ hẹp, mở thư mục rồi dùng **…** trên đầu danh sách ghi chú.

- Mặc định, ứng dụng chuyển các ghi chú đang dùng sang thư mục đích bạn chọn. Bạn cũng có thể chọn **Chuyển vào thùng rác** và chỉ định nơi khôi phục.
- Ghi chú đã ở Thùng rác giữ ngày xoá. Khi xoá thư mục cuối, hãy đặt tên thư mục thay thế nếu còn ghi chú cần chuyển hoặc khôi phục. Notes lưu cả hai thay đổi trong một giao dịch. Nếu thư mục cuối và Thùng rác đều trống, bạn có thể xoá để trở về kho trống.
- **Xoá vĩnh viễn** sẽ gỡ các ghi chú đang dùng trực tiếp trong thư mục và các tệp Markdown tương ứng. Kiểm tra số ghi chú và liên kết bị ảnh hưởng trước khi xác nhận. Ghi chú đã ở thùng rác vẫn có thể khôi phục. Thao tác này không có nút hoàn tác.
- Khi xoá vĩnh viễn hoặc xoá thư mục không còn ghi chú đang dùng, Notes chỉ gỡ thư mục vật lý nếu rỗng. Thư mục con, tệp lạ, ảnh dùng chung, bản gốc và bản sao lưu được giữ lại. Notes báo riêng nếu đã lưu dữ liệu nhưng chưa gỡ được thư mục trên đĩa.

### Viết và tìm ghi chú

Tiêu đề là trường riêng dùng để đặt tên tệp Markdown. Nhấn Enter sau khi gõ tiêu đề để chuyển xuống nội dung. Chọn một ghi chú trong danh sách rồi nhấn F2 để đổi tên.

Trong **Cài đặt → Bố cục các cột**, chọn một trong bốn hình xem trước. Cũng có thể nhấp chuột phải vào khoảng trống trong danh sách và chọn **Bố cục các cột**. Ở độ rộng 1360 px, bố cục tự động dành 200 px cho thư mục và 320 px cho danh sách. Phần còn lại dành cho trang viết, với dòng chữ rộng tối đa 688 px. Kéo vạch giữa hai cột để đặt độ rộng riêng. Nhấp đúp vào vạch để trả cột đó về chế độ tự động. Cửa sổ ghi nhớ bố cục và độ rộng đã chọn, kể cả khi thu nhỏ rồi mở rộng lại.

Bấm **Tạo thư mục đầu tiên** để tạo thư mục trống. Nếu nhấn **Ctrl+N** khi chưa có thư mục, bạn có thể đặt tên để tạo cả thư mục và ghi chú đầu tiên, hoặc huỷ để giữ kho trống. Khi đã có thư mục, hãy mở thư mục đích trước khi tạo ghi chú. Trong Thùng rác, chức năng này bị vô hiệu hoá. Ghi chú tạo từ liên kết nằm cùng thư mục với ghi chú nguồn.

Trong thư mục, nút **Ghi chú mới** và Ctrl+N đưa con trỏ về tiêu đề nếu ghi chú đang mở còn trống. Ghi chú chỉ có ảnh, bảng hoặc đường phân cách vẫn được tính là có nội dung.

Mỗi ô ghi chú hiển thị tên, thời điểm tạo theo giờ địa phương (`HH:mm dd/mm/yy`) và thẻ. Nhấn `+N` để xem các thẻ còn lại. Mặc định danh sách xếp theo ngày tạo, ưu tiên ghi chú đã ghim. Có thể đổi sang ngày chỉnh sửa hoặc tiêu đề. Thùng rác dùng ngày xoá. Với tệp Markdown chưa từng được lập chỉ mục, ngày tạo là ngày Notes đọc tệp lần đầu.

Nhấn **Ctrl+Shift+P** để tìm trong một thư mục hoặc toàn bộ kho, giới hạn theo tiêu đề, nội dung, thẻ, trạng thái ghim, ngày tạo hoặc ngày chỉnh sửa. Hai đầu khoảng ngày đều được tính. Muốn tìm cả trong thùng rác, bật **Bao gồm Thùng rác**. Chọn nhiều chỉ tác động đến những ghi chú đang hiển thị cùng trạng thái xoá với ghi chú đang mở.

Nhấn **Ctrl+P** để tìm trong danh sách hiện tại. Khi gõ, ứng dụng giữ nguyên trang đang viết. Dùng ↑ và ↓ để chọn gợi ý, Enter để mở hoặc Esc để đóng. Chọn **Xem tất cả kết quả** khi muốn lọc danh sách.

- Chọn một thẻ trong cột thư mục để lọc toàn kho. Nhấn thêm thẻ để chỉ giữ ghi chú có đủ các thẻ đã chọn, nhấn lại để bỏ chọn. Thẻ đang lọc có nền sáng. Nhấn **Bỏ lọc** để trở về toàn bộ danh sách. Ghi chú mới trong bộ lọc được gắn các thẻ đang chọn. Có 24 màu thẻ, độc lập với màu chữ và màu nền. Bản cũ có thể hiển thị màu gần nhất và bỏ màu mở rộng khi ghi lại. **Chưa phân loại** luôn hiển thị ghi chú chưa có thẻ. Chọn nhiều ghi chú bằng Ctrl hoặc Shift rồi nhấp chuột phải và chọn **Gắn thẻ**. Chọn lại một thẻ đã đánh dấu để gỡ khỏi cả nhóm.
- Trỏ vào một ghi chú trong danh sách và nhấn biểu tượng thẻ kèm dấu + để gắn hoặc tạo thẻ ngay tại đó. Nhấn tên thẻ trong danh sách hoặc dưới tiêu đề rồi chọn thẻ thay thế. Nhấp chuột phải để xem ghi chú cùng thẻ, gỡ thẻ, đổi tên hoặc đổi màu. Nút **+N** mở các thẻ còn lại. Đổi tên và xóa thẻ áp dụng cho cả kho. Gỡ hoặc thay thẻ chỉ áp dụng cho ghi chú đó.
- Bôi đen văn bản để chọn màu chữ hoặc màu nền. Nhấp chuột phải để mở lệnh phù hợp với văn bản, liên kết, ảnh hoặc bảng. Dùng → và ← để vào và ra khỏi menu con.
- Gõ `[[` rồi nhập một phần tên hoặc đường dẫn, ví dụ `Du lịch / Lịch trình`. Dùng **Xem thêm** để tìm các đích khác. Dòng tạo ghi chú mới hiển thị riêng. Khi mở liên kết, Notes chuyển đến thư mục hiện tại của đích và cuộn đến ghi chú. Dùng **Alt+←** hoặc **Alt+→** để quay lại hoặc đi tới. Nhấp vào liên kết để mở đích, rồi mở **Được liên kết từ** để quay về. Liên kết dùng mã ghi chú nên vẫn mở được sau khi đổi tên hoặc di chuyển trong ứng dụng. Nhãn hiển thị giữ tên lúc chèn. Trỏ vào liên kết để xem đường dẫn mới. Khi nhân bản một nhóm, liên kết giữa các ghi chú trong nhóm được chuyển sang bản sao. Khi nhập JSON, liên kết đến ghi chú ngoài gói được đánh dấu chưa có đích để tránh mở nhầm.
- Dán ảnh, kéo ảnh vào nội dung hoặc dùng **Chèn → Hình ảnh**. Hỗ trợ PNG, JPEG, GIF và WebP tối đa 12 MiB mỗi ảnh. Nhấp để xem lớn, nhấp chuột phải để thêm chú thích, đổi kích thước, sao chép, lưu hoặc gỡ ảnh.
- Ảnh dùng chung nằm trong `.notes/assets/`. Gỡ ảnh khỏi ghi chú vẫn giữ tệp để các bản sao và thao tác hoàn tác sử dụng. Bản Markdown xuất riêng nhúng ảnh dưới dạng dữ liệu, khả năng hiển thị tùy trình đọc. JSON mang theo các ảnh được tham chiếu và có giới hạn tổng 64 MiB. Với kho lớn hơn, hãy sao chép cả thư mục.

### Sao lưu và khôi phục

Đóng ứng dụng rồi sao chép **cả thư mục, gồm thư mục ẩn `.notes/`**. Chỉ mục `.notes/workspace.json` chứa tài liệu Tiptap, bản Markdown tương ứng, thẻ, ghim, thùng rác và thông tin thư mục. Khi đưa ghi chú vào thùng rác, tệp Markdown được gỡ khỏi thư mục làm việc. Khôi phục sẽ tạo lại tệp. Bản sao trong `originals/` có thể còn sau khi xóa vĩnh viễn ghi chú.

Cũng có thể xuất bản sao lưu JSON trong Cài đặt. JSON giữ mô hình ghi chú của ứng dụng. Để giữ nguyên từng byte tệp ngoài và các bản gốc, hãy sao chép toàn bộ thư mục. Markdown, chỉ mục và bản sao lưu đều **chưa mã hóa**.

## Lưu ý riêng cho Wayland / GNOME 51

Cấu hình 0.1.2 tắt native decoration, bật nền native trong suốt và cắt mặt ứng dụng theo góc 8px. Kéo/resize/thu nhỏ dùng API Tauri và compositor. Hãy chạy trực tiếp trong phiên GNOME đang sử dụng; không cần đặt biến ép backend đồ họa trong lệnh chạy thông thường.

**Người dùng đã chạy thành công bản native 0.1.3; bản mới 0.1.7 được kiểm tra frontend, CSS GTK và IPC giả lập trong môi trường chuẩn bị bản cập nhật.** Kiểm thử trình duyệt không xác nhận được toàn bộ hành vi WebKitGTK, input method hay window manager. Sau khi chạy trên máy thật, kiểm tra góc trong suốt, kéo cửa sổ, resize, nhấp đúp để phóng to/khôi phục, thu nhỏ rồi mở lại từ GNOME, và đóng khi vừa sửa một ghi chú. Kiểm tra thêm nhập tiếng Việt bằng bộ gõ đang dùng.

Nếu gặp lỗi khởi động, chạy từ terminal để lấy thông báo cụ thể:

```bash
RUST_BACKTRACE=1 npm run tauri dev
```

Trong bản phát triển, `Ctrl+Shift+I` mở Web Inspector [7]. Khi báo lỗi, gửi đoạn lỗi terminal, phiên bản WebKitGTK và thao tác gây lỗi. Các biến môi trường xử lý lỗi đồ họa chỉ nên áp dụng sau khi biết lỗi cụ thể; tài liệu Tauri có hướng dẫn chẩn đoán riêng [8].

## Kiểm tra và cấu trúc mã nguồn

```bash
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

Lệnh build frontend kiểm tra TypeScript và tạo asset sản xuất. Lệnh Cargo cần Rust và các thư viện hệ thống ở trên.

Để chạy kiểm thử giao diện tự động bằng Chromium, cài trình duyệt cho Playwright rồi chạy:

```bash
npx playwright install chromium
npm run test:e2e
```

Kết quả và phạm vi kiểm thử có trong [báo cáo kiểm thử](.agent-work/TEST_REPORT.md). Kiểm thử composition của Chromium qua CDP cần được bổ sung bằng kiểm tra bộ gõ thật trên WebKitGTK.

Dependency được cố định trong `package-lock.json` và `src-tauri/Cargo.lock`.

| Phần | Vai trò |
| --- | --- |
| `src/` | Giao diện, trạng thái ghi chú và adapter lưu trữ |
| `src/components/RichEditor.tsx` | Trình soạn thảo Tiptap và thanh định dạng |
| `src/components/WindowFrame.tsx` | Thanh tiêu đề, nút cửa sổ, vùng kéo/resize và trạng thái phóng to |
| `src/lib/export.ts` | Chuyển tài liệu sang Markdown |
| `src/lib/vault.ts` | Đọc Markdown, đối chiếu chỉ mục và lập đường dẫn |
| `src-tauri/src/vault.rs` | Chọn thư mục, kiểm tra xung đột và ghi tệp |
| `src-tauri/src/storage.rs` | Kiểm tra kho, thư mục và tham chiếu ghi chú |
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
