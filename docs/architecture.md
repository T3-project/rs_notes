# Kiến trúc rs_notes

## Tổng quan

Giao diện React quản lý danh sách ghi chú, lựa chọn thư mục và trạng thái trình soạn thảo. Tiptap giữ tài liệu rich text dạng JSON. Trên desktop, frontend gọi các command Tauri để đọc và lưu workspace bằng Rust trong thư mục do người dùng chọn. Trong trình duyệt, cùng giao diện dùng adapter `localStorage` để xem thử và phát triển.

Mục tiêu là một ứng dụng cá nhân, một tiến trình và một người dùng trên máy. Thiết kế hiện tại chưa phải cơ chế cộng tác hay đồng bộ giữa nhiều thiết bị.

## Mô hình dữ liệu

```ts
type Workspace = {
  version: 1;
  folders: Array<{ id: string; name: string }>;
  notes: Array<{
    id: string;
    folderId: string;
    title: string;
    content: JSONContent;
    plainText: string;
    createdAt: string;
    updatedAt: string;
    pinned: boolean;
    deletedAt: string | null;
  }>;
};
```

`JSONContent` là tài liệu Tiptap, không phải chuỗi HTML tùy ý. `plainText` dùng cho tìm kiếm và phần xem trước. `deletedAt` phân biệt ghi chú đang dùng với ghi chú trong thùng rác, giúp khôi phục mà không phải tái tạo nội dung.

## Lưu trữ desktop

`vault_status` trả vị trí hiện tại và thư mục Documents đề xuất. `choose_vault` lấy đường dẫn từ hộp thoại native hoặc đường dẫn đề xuất. Cấu hình trong `app_data_dir/vault.json` dùng lại identifier `dev.moc.notes`. `load_workspace` đọc chỉ mục và quét tối đa 32 cấp thư mục. Chỉ lần chọn đầu với thư viện rỗng mới đọc `workspace_store` qua kết nối SQLite read-only. Mã khởi tạo và ghi SQLite chỉ biên dịch cho test.

`src/lib/vault.ts` ghép tệp với ID theo đường dẫn tương đối. Nếu nội dung trùng bản Markdown trong chỉ mục, giữ nguyên tài liệu Tiptap. Tệp mới hoặc thay đổi được phân tích bằng `@tiptap/markdown` với schema chung, kiểm tra trước khi hiển thị và giữ nguyên nguồn đến khi sửa nội dung. Đường dẫn con hiển thị thành tên thư mục dạng `A/B`. Tải lại thủ công hoặc mở lại ứng dụng để đọc thay đổi bên ngoài.

Tệp Markdown trên đĩa là nguồn dữ liệu cho ghi chú đang dùng. Khi tệp thiếu, `readVault()` bỏ cả ghi chú và mục tương ứng trong `documents`. Ghi chú đã xóa trong ứng dụng có `deletedAt` và `path: null` nên vẫn được giữ để khôi phục. `planVault()` chỉ lập kế hoạch cho ghi chú trong workspace sau đối soát. Ngay cả khi xóa tệp cuối cùng, thư viện vẫn có chỉ mục rỗng và không nạp lại dữ liệu mẫu. Nếu bản lưu cũ cố tạo lại đường dẫn còn trong chỉ mục nhưng đã mất khi quét, Rust báo xung đột trước khi ghi.

`SaveQueue` tuần tự hóa các snapshot. `save_workspace` chạy ngoài luồng UI, giữ mutex trên phiên thư viện. Rust kiểm tra đường dẫn, trạng thái chỉ mục và các tệp sắp sửa, lưu bản gốc bên ngoài trước lần thay đổi đầu tiên. Tệp mới dùng `persist_noclobber`. Tệp sửa được thay thế qua tệp tạm trong cùng thư mục. Chỉ mục `.rs_notes/workspace.json` được ghi sau cùng. Lần lưu lỗi sẽ thử khôi phục thay đổi. Mất điện giữa các thao tác vẫn có thể để lại thư viện cập nhật một phần. Chi phí IPC và ghi chỉ mục tăng theo toàn workspace, dù chỉ ghi lại các tệp Markdown thay đổi. Single-instance giới hạn ứng dụng ở một tiến trình. Chưa có khóa giữa các trình soạn thảo bên ngoài.

Giới hạn hiện tại là 1.000 thư mục, 20.000 ghi chú và snapshot/bản sao lưu JSON tối đa 64 MiB. JSON xuất ở dạng gọn. Đây là giới hạn kiểm tra dữ liệu, chưa phải cam kết hiệu năng ở kích thước tối đa. Khi nhập, ứng dụng kiểm tra cả workspace hợp nhất để tránh hai bản sao lưu riêng lẻ hợp lệ tạo ra kết quả vượt giới hạn. Adapter trình duyệt còn chịu quota `localStorage`, có thể thấp hơn giới hạn định dạng; lỗi ghi được chuyển lên giao diện.

## Các ranh giới cần giữ khi mở rộng

- **Lưu trữ:** lần đọc lỗi phải hiển thị lỗi. Chỉ tạo dữ liệu khởi đầu khi thư viện trống và không có dữ liệu cũ. Chỉ mục hỏng phải báo lỗi.
- **Tự lưu:** phải tuần tự hóa các lần ghi để một lần lưu chậm không ghi đè trạng thái mới hơn. Thử lại khi gặp lỗi và cho người dùng biết nội dung đã lưu hay chưa.
- **Đóng cửa sổ:** trạng thái mới nhất cần được lưu trước khi thoát bình thường. Mất điện hoặc kết thúc tiến trình đột ngột vẫn có thể mất những phím vừa gõ chưa được ghi.
- **Chuyển ghi chú:** vòng đời editor cần gắn với ID ghi chú; tránh lấy nội dung của ghi chú cũ gán cho ID mới khi người dùng chuyển nhanh.
- **Nhập dữ liệu:** kiểm tra phiên bản, ID, quan hệ thư mục và cấu trúc tài liệu trước khi thay đổi trạng thái hiện tại. Không dựng HTML chưa kiểm tra bằng `dangerouslySetInnerHTML`.
- **Cửa sổ thứ hai/đồng bộ:** một snapshot toàn cục không giải quyết xung đột. Cần revision, giao thức merge hoặc CRDT trước khi có nhiều nơi sửa đồng thời.

Đây là các điều kiện thiết kế để duy trì khi sửa app, không phải lời khẳng định rằng tất cả lỗi môi trường đã được loại trừ.

## Định dạng xuất

Có thể xuất ghi chú thành Markdown, văn bản thuần hoặc một workspace JSON chứa riêng ghi chú đó. Một số kiểu trình bày không có tương đương hoàn toàn trong Markdown, vì vậy không dùng Markdown làm bản sao lưu chuẩn cho toàn bộ ứng dụng. JSON workspace giữ trường dữ liệu, thư mục và trạng thái ghi chú; cần giữ khả năng đọc các phiên bản cũ khi nâng cấp.

## Tauri và Linux

Từ 0.1.2, native decoration bị tắt và nền native trong suốt. `WindowFrame` vẽ nền đặc với radius 8px; nền `html/body/#root` trong suốt để phần ngoài góc lộ ra desktop. Khi phóng to/toàn màn hình, khung chuyển về radius 0. Header gọi `startDragging`, nhấp đúp gọi `toggleMaximize`, các vùng cạnh/góc gọi `startResizeDragging`; các thao tác bắt đầu từ sự kiện chuột để Wayland có input serial. Trạng thái maximize/fullscreen được đọc lại theo sự kiện resize, không theo mỗi phím gõ của editor. Từ 0.1.4, `WindowFrame` cung cấp context cửa sổ, `WindowControls` được đặt đúng một lần trên titlebar chung. `WindowDragRegion` dùng vùng trống trên thanh này để kéo. Chỉ màn hình khởi động/khôi phục có header dự phòng. Hộp thoại bắt đầu dưới hàng công cụ để nút cửa sổ vẫn dùng được; các thao tác nội dung ở header bị vô hiệu tương tác trong khi modal mở. Các nút cửa sổ bị vô hiệu hóa khi chạy trong trình duyệt.

Từ 0.1.5, `window_chrome.rs` cho GTK vẽ bóng CSD trên Wayland. Tao 0.38.0 đã tạo một custom titlebar rỗng khi cấu hình `decorations: false`; helper dùng lại widget đó, đánh dấu `no_show_all`, ẩn nó rồi bật GTK decoration. GTK vì thế có thể vẽ bóng bên ngoài allocation của webview mà không thêm thanh tiêu đề hệ thống. Helper không thay titlebar khi cửa sổ đã realize, không chừa margin HTML và không tự ghi đè shadow extents/input region. Provider CSS chỉ áp vào cửa sổ có class `moc-notes-csd`; node decoration nội bộ kế thừa provider của window.

GTK quản lý geometry, scale factor và vùng input ngoài khung. CSS bỏ shadow/margin/radius khi maximize/fullscreen/tiled. Trạng thái tiled được lưu bằng AtomicBool, command `window_frame_state` đọc snapshot và event `moc:window-state` cập nhật frontend. Frontend nghe event trước khi query; revision cục bộ ngăn query trả chậm ghi đè event mới. Khi tiled, bỏ radius/border HTML và các vùng resize tự vẽ. Backend ngoài Wayland không bật helper bóng; nếu không có custom titlebar sẵn, giữ khung hiện có để tránh tái tạo input context.

Nguồn đối chiếu: [GTK — custom titlebar](https://docs.gtk.org/gtk3/method.Window.set_titlebar.html), [GTK — shadow extents](https://docs.gtk.org/gdk3/method.Window.set_shadow_width.html), [GTK — window drawing/lifecycle](https://github.com/GNOME/gtk/blob/gtk-3-24/gtk/gtkwindow.c), [Tao 0.38 — Wayland titlebar](https://github.com/tauri-apps/tao/blob/tao-v0.38.0/src/platform_impl/linux/window.rs), [Tao 0.38 — transparency drawing](https://github.com/tauri-apps/tao/blob/tao-v0.38.0/src/platform_impl/linux/event_loop.rs), [Firefox — GTK CSD](https://github.com/mozilla-firefox/firefox/blob/main/widget/gtk/nsWindow.cpp).

Bản Linux giữ inline IME preedit bằng `set_enable_preedit(true)` sau khi Wry tạo webview. Từ 0.1.3, `linux_ime_context.c` triển khai API public `WebKitInputMethodContext` với một `GtkIMMulticontext` thuộc sở hữu của adapter. Các signal commit/preedit/surrounding và virtual key/focus/reset/cursor được chuyển tiếp. Adapter tự gắn GdkWindow nếu webview đã realize, theo dõi realize/unrealize bằng liên kết yếu và ngắt các signal GTK khi dispose. Text preedit được trả nguyên bytes; cursor và underline range được tính theo UTF-16 của WebKit. Range có alpha 0 ngăn nhánh tự vẽ underline của WebKit, không đổi mark underline trong tài liệu.

`linux_ime.rs` nối focus-out-event trước handler mặc định. Chỉ khi GTK context thực tế chọn `fcitx`, nó cho Fcitx nhận focus-out sớm: Fcitx commit khi WebKit còn giữ composition, xóa preedit rồi đánh dấu đã mất focus. Handler mặc định sau đó không còn preedit để xác nhận lần nữa. Không làm vậy với module Wayland vì nó có thể xóa preedit trước khi WebKit chốt, gây mất chữ. Khi dùng context gốc qua công tắc chẩn đoán, một GtkIMMulticontext không được focus dò module mặc định cho cùng GdkWindow; không sửa settings toàn phiên.

Không giả lập compositionend/Space, không chèn lại preedit qua JavaScript và không xóa các từ trùng nhau trong tài liệu. Kiểm chứng chuỗi sự kiện GTK/WebKit/Fcitx thật vẫn cần phiên native với bộ gõ của máy đích.

Các command Rust chỉ nên cung cấp thao tác thực sự cần cho ghi chú. Không thêm quyền shell hoặc filesystem rộng chỉ để làm chức năng xuất tệp; dùng hộp thoại chọn nơi lưu và thao tác ghi do backend quản lý.

Capability cho phép các thao tác window cần thiết: minimize, toggle-maximize, start-dragging, start-resize-dragging, cùng `close` và `destroy`: wrapper `onCloseRequested` của Tauri dùng thao tác `destroy` để hoàn tất đóng cửa sổ sau khi callback cho phép. Nút đóng của `WindowFrame` gọi `close()`, không gọi `destroy()`. Frontend chặn yêu cầu đóng, đợi hàng đợi lưu hoàn tất rồi mới đóng; lỗi lưu giữ cửa sổ mở. Đây là đường thoát bình thường; không bảo đảm giữ những thay đổi chưa ghi khi tiến trình bị cưỡng bức dừng.

## Cảm giác soạn thảo từ 0.1.4

`RichEditor` giữ một editor cho mỗi ID ghi chú. Thanh định dạng nằm ngay trên vùng cuộn trong panel soạn thảo. Tìm kiếm ở titlebar có thuộc tính `data-window-no-drag`. Đổi bố cục không gọi `setContent` và không thay selection. Container query chuyển các lệnh phụ vào menu Aa khi panel hẹp.

`SmoothCaret` đọc `coordsAtPos` và vẽ một span ngoài `contenteditable`. Nó chỉ ẩn caret native sau khi đã có vị trí hợp lệ, selection văn bản thu gọn và editor còn focus; ngoài composition, vị trí DOM phải khớp selection của ProseMirror. Mọi class/attribute của hiệu ứng nằm trên scroller hoặc span bên ngoài cây DOM editor để không kích hoạt DOMObserver của ProseMirror. Blur, selection vùng/bảng, chế độ chỉ đọc và reduced motion khôi phục caret native ngay. Từ 0.1.7, composition/key229 không tự tắt hiệu ứng: khi IME đang ghép từ, lớp vẽ đọc collapsed DOM Range trên màn hình, bỏ qua mapping tới PM selection có thể còn cũ; geometry trống/không hợp lệ vẫn dùng caret native. Không dispatch transaction, không gọi focus, không sửa nội dung hoặc ngăn sự kiện input. Observer/listener được dọn khi đổi ghi chú; requestAnimationFrame chỉ được lên lịch khi có sự kiện cần cập nhật vị trí. Từ 0.1.5, duration 150ms và easing dùng chung cho CSS transition/Web Animation; gõ liên tiếp nối từ visual position hiện tại, không trì hoãn input hoặc autosave.

`installSmoothScroll` chia sẻ cho scroller danh sách và tài liệu. Các bước bánh xe lớn chuyển tới mục tiêu trong 150ms; bước mới cộng dồn hoặc đảo hướng. Trackpad delta nhỏ, touch, cuộn ngang, Ctrl/Meta/Shift và scroller con giữ hành vi native. Phím, pointer/touch, scroll native hoặc thay đổi reduced motion hủy animation đang chạy, để không tranh chấp với caret scrollIntoView. Helper không quản lý nội dung hay selection.

## Phạm vi kiểm thử

Xem [báo cáo kiểm thử](../.agent-work/TEST_REPORT.md) và [kết quả nâng cấp rs_notes](../.agent-work/RS_NOTES.md). Kiểm thử Chromium dùng IPC giả lập cho các luồng desktop. Chạy riêng Rust và Tauri để kiểm tra lưu trữ thật.

## Thu phóng và độ rộng các cột từ 0.1.6

`useAppZoom` dùng `getCurrentWebview().setZoom()` trên Tauri, với quyền `core:webview:allow-set-webview-zoom`. `AppZoomController` nối tiếp các lời gọi, gộp các yêu cầu trung gian và chỉ công bố mức áp dụng sau khi IPC thành công. Cờ `ready` giữ sở thích đã lưu trong lúc khởi động còn đang chờ IPC. Lỗi giữ mức thành công trước đó. Phím tắt bắt ở capture nhưng bỏ qua composition, key229 và Alt/AltGr; không thay nội dung, selection hoặc focus.

Bản web preview dùng CSS `zoom` trên phần tử gốc. Native page zoom dùng tọa độ CSS nhất quán, còn CSS zoom thay đổi `getBoundingClientRect()` so với kích thước layout. `SmoothCaret`, popover và separator quy đổi bằng tỷ lệ rect/layout thực tế. CSS frame bù `--app-zoom` để góc ngoài luôn khớp radius8 của GTK. Không transform tổ tiên của editor.

`column-layout.ts` giữ hai độ rộng mong muốn (220px thư mục, 300px danh sách mặc định), tính độ rộng thực tế theo vùng app và chừa 280px cho editor khi đủ chỗ. Thư mục có giới hạn160–360px, danh sách200–520px. Dưới640 CSSpx thì thu gọn thư mục; dưới480px phần tối thiểu của editor giảm dần tới240px. Không ghi lại kích thước bị co tạm vào preferences. `ColumnResizer` dùng pointer capture, quy đổi zoom, hỗ trợ bàn phím và dọn drag khi blur/cancel/resize/unmount.

Preferences `moc-notes.preferences.v1` thêm `zoom` và `columnWidths` bên cạnh `theme`, `accent`, `folders`. Dữ liệu cũ hoặc giá trị không hợp lệ dùng mặc định. Preferences không thuộc thư mục ghi chú. Màu nhấn mặc định là Ocean, thiết lập cũ hợp lệ được ưu tiên.

Titlebar dùng CSS Grid với hai vùng bên bằng nhau để giữ ô tìm kiếm ở giữa. Nút thư mục nằm cạnh minimize. Nút cài đặt neo ở góc dưới bên trái. Khi thu gọn, panel vẫn giữ vị trí cuộn và được đánh dấu `inert`. Hiệu ứng trượt 190 ms thay đổi margin và tắt khi bật reduced motion.

## Ngôn ngữ

`src/lib/i18n.ts` đọc lựa chọn English hoặc Tiếng Việt từ `rs_notes.language`, mặc định English. Chọn ngôn ngữ khi mở thư viện mới hoặc trong Settings. React cập nhật nhãn, ngày tháng và placeholder của Tiptap mà vẫn giữ instance hiện tại. Command `set_language` đặt ngôn ngữ cho tiêu đề hộp thoại và thông báo của Rust trong phiên. Tên tệp có sẵn và nội dung thư viện không được dịch. Ghi chú mẫu dùng ngôn ngữ đang chọn tại thời điểm tạo.


## Focus và hình học bóng từ 0.1.7

GTK tính shadow extents từ các tham số offset/blur/spread trong `window_chrome.css`; đó cũng là đầu vào cho allocation và input region, không chỉ là màu vẽ. Bản 0.1.6 đổi blur/offset ở trạng thái backdrop, làm tổng extents mỗi chiều đổi khoảng 40px. Với focus follows mouse, chuyển focus ở góc có thể làm vùng cửa sổ thay đổi ngay dưới con trỏ. Bản 0.1.7 giữ cùng hình học và thứ tự từng lớp bóng ở cả hai trạng thái, chỉ đổi alpha; `transition: none` chặn transition kế thừa. Không gọi thủ công set_shadow_width hoặc chỉnh input region. Kiểm thử invariant áp dụng cùng phép kiểm tra cho hai trạng thái và thất bại với CSS 0.1.6.

Trong preedit, WebKit phát compositionupdate trước khi hoàn tất thay thế chữ và đặt lại selection. Caret vì vậy đo ở rAF tiếp theo, tránh ẩn/khởi tạo lại hiệu ứng do khoảng selection tạm. Không có dispatch transaction, marker DOM hoặc lệnh setSelection. Khi composition kết thúc, điều kiện DOM/PM đồng bộ thông thường tiếp tục được áp dụng. Kiểm thử CDP tạo composition thật trong Chromium, không chỉ phát sự kiện tổng hợp; các giới hạn native GTK/Fcitx vẫn được nêu riêng.
