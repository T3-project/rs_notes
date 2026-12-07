# Kiến trúc Mộc Notes

## Các lựa chọn của bản đầu

Giao diện React quản lý danh sách ghi chú, lựa chọn thư mục và trạng thái trình soạn thảo. Tiptap giữ tài liệu rich text dạng JSON. Trên desktop, frontend gọi các command Tauri để đọc và lưu workspace bằng Rust/SQLite. Trong trình duyệt, cùng giao diện dùng adapter `localStorage` để xem thử và phát triển.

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

SQLite lưu toàn bộ workspace trong một giao dịch. Cách này giữ logic của MVP đơn giản, nhưng số byte ghi lại tăng theo kích thước toàn bộ bộ ghi chú. Khi dữ liệu lớn lên, nên chuyển sang bảng `notes`, `folders`, cập nhật từng ghi chú và chỉ mục tìm kiếm; phải có migration từ `version: 1` trước khi đổi định dạng.

Backend dùng một hàng trong bảng `workspace_store`, lưu snapshot hiện tại, snapshot ngay trước đó, revision và thời điểm ghi. SQLite chạy WAL với `synchronous = FULL`; mutex tuần tự hóa thao tác cơ sở dữ liệu. Plugin single-instance giới hạn ứng dụng ở một tiến trình để tránh hai cửa sổ giữ hai snapshot khác nhau. Snapshot trước đó chỉ là dữ liệu phục vụ khả năng phục hồi, chưa có giao diện lịch sử phiên bản và không thay thế bản sao lưu độc lập.

Giới hạn bản đầu: tối đa 1.000 thư mục, 20.000 ghi chú và snapshot/bản sao lưu JSON tối đa 64 MiB. JSON xuất ở dạng gọn. Đây là giới hạn kiểm tra dữ liệu, chưa phải cam kết hiệu năng ở kích thước tối đa. Khi nhập, ứng dụng kiểm tra cả workspace hợp nhất để tránh hai bản sao lưu riêng lẻ hợp lệ tạo ra kết quả vượt giới hạn. Adapter trình duyệt còn chịu quota `localStorage`, có thể thấp hơn giới hạn định dạng; lỗi ghi được chuyển lên giao diện.

## Các ranh giới cần giữ khi mở rộng

- **Lưu trữ:** lần đọc lỗi phải hiển thị lỗi. Chỉ tạo dữ liệu khởi đầu khi cơ sở dữ liệu chưa có workspace; không coi JSON hỏng là cơ sở dữ liệu rỗng.
- **Tự lưu:** phải tuần tự hóa các lần ghi để một lần lưu chậm không ghi đè trạng thái mới hơn. Thử lại khi gặp lỗi và cho người dùng biết nội dung đã lưu hay chưa.
- **Đóng cửa sổ:** trạng thái mới nhất cần được lưu trước khi thoát bình thường. Mất điện hoặc kết thúc tiến trình đột ngột vẫn có thể mất những phím vừa gõ chưa được ghi.
- **Chuyển ghi chú:** vòng đời editor cần gắn với ID ghi chú; tránh lấy nội dung của ghi chú cũ gán cho ID mới khi người dùng chuyển nhanh.
- **Nhập dữ liệu:** kiểm tra phiên bản, ID, quan hệ thư mục và cấu trúc tài liệu trước khi thay đổi trạng thái hiện tại. Không dựng HTML chưa kiểm tra bằng `dangerouslySetInnerHTML`.
- **Cửa sổ thứ hai/đồng bộ:** một snapshot toàn cục không giải quyết xung đột. Cần revision, giao thức merge hoặc CRDT trước khi có nhiều nơi sửa đồng thời.

Đây là các điều kiện thiết kế để duy trì khi sửa app, không phải lời khẳng định rằng tất cả lỗi môi trường đã được loại trừ.

## Định dạng xuất

Markdown phục vụ tính di động và khả năng đọc bên ngoài Mộc. Một số kiểu trình bày không có tương đương hoàn toàn trong Markdown, vì vậy không dùng Markdown làm bản sao lưu chuẩn cho toàn bộ ứng dụng. JSON workspace giữ trường dữ liệu, thư mục và trạng thái ghi chú; cần giữ khả năng đọc các phiên bản cũ khi nâng cấp.

## Tauri và Linux

Từ 0.1.2, native decoration bị tắt và nền native trong suốt. `WindowFrame` vẽ nền đặc với radius 8px; nền `html/body/#root` trong suốt để phần ngoài góc lộ ra desktop. Khi phóng to/toàn màn hình, khung chuyển về radius 0. Header gọi `startDragging`, nhấp đúp gọi `toggleMaximize`, các vùng cạnh/góc gọi `startResizeDragging`; các thao tác bắt đầu từ sự kiện chuột để Wayland có input serial. Trạng thái maximize/fullscreen được đọc lại theo sự kiện resize, không theo mỗi phím gõ của editor. Từ 0.1.4, `WindowFrame` cung cấp context cửa sổ, `WindowControls` được đặt đúng một lần trong header của cột đầu tiên đang hiển thị, còn `WindowDragRegion` dùng phần không tương tác của các header để kéo. Chỉ màn hình khởi động/khôi phục có header dự phòng. Hộp thoại bắt đầu dưới hàng công cụ để nút cửa sổ vẫn dùng được; các thao tác nội dung ở header bị vô hiệu tương tác trong khi modal mở. Các nút cửa sổ bị vô hiệu hóa khi chạy trong trình duyệt.

Từ 0.1.5, `window_chrome.rs` cho GTK vẽ bóng CSD trên Wayland. Tao 0.38.0 đã tạo một custom titlebar rỗng khi cấu hình `decorations: false`; helper dùng lại widget đó, đánh dấu `no_show_all`, ẩn nó rồi bật GTK decoration. GTK vì thế có thể vẽ bóng bên ngoài allocation của webview mà không thêm thanh tiêu đề hệ thống. Helper không thay titlebar khi cửa sổ đã realize, không chừa margin HTML và không tự ghi đè shadow extents/input region. Provider CSS chỉ áp vào cửa sổ có class `moc-notes-csd`; node decoration nội bộ kế thừa provider của window.

GTK quản lý geometry, scale factor và vùng input ngoài khung. CSS bỏ shadow/margin/radius khi maximize/fullscreen/tiled. Trạng thái tiled được lưu bằng AtomicBool, command `window_frame_state` đọc snapshot và event `moc:window-state` cập nhật frontend. Frontend nghe event trước khi query; revision cục bộ ngăn query trả chậm ghi đè event mới. Khi tiled, bỏ radius/border HTML và các vùng resize tự vẽ. Backend ngoài Wayland không bật helper bóng; nếu không có custom titlebar sẵn, giữ khung hiện có để tránh tái tạo input context.

Nguồn đối chiếu: [GTK — custom titlebar](https://docs.gtk.org/gtk3/method.Window.set_titlebar.html), [GTK — shadow extents](https://docs.gtk.org/gdk3/method.Window.set_shadow_width.html), [GTK — window drawing/lifecycle](https://github.com/GNOME/gtk/blob/gtk-3-24/gtk/gtkwindow.c), [Tao 0.38 — Wayland titlebar](https://github.com/tauri-apps/tao/blob/tao-v0.38.0/src/platform_impl/linux/window.rs), [Tao 0.38 — transparency drawing](https://github.com/tauri-apps/tao/blob/tao-v0.38.0/src/platform_impl/linux/event_loop.rs), [Firefox — GTK CSD](https://github.com/mozilla-firefox/firefox/blob/main/widget/gtk/nsWindow.cpp).

Bản Linux giữ inline IME preedit bằng `set_enable_preedit(true)` sau khi Wry tạo webview. Từ 0.1.3, `linux_ime_context.c` triển khai API public `WebKitInputMethodContext` với một `GtkIMMulticontext` thuộc sở hữu của adapter. Các signal commit/preedit/surrounding và virtual key/focus/reset/cursor được chuyển tiếp. Adapter tự gắn GdkWindow nếu webview đã realize, theo dõi realize/unrealize bằng liên kết yếu và ngắt các signal GTK khi dispose. Text preedit được trả nguyên bytes; cursor và underline range được tính theo UTF-16 của WebKit. Range có alpha 0 ngăn nhánh tự vẽ underline của WebKit, không đổi mark underline trong tài liệu.

`linux_ime.rs` nối focus-out-event trước handler mặc định. Chỉ khi GTK context thực tế chọn `fcitx`, nó cho Fcitx nhận focus-out sớm: Fcitx commit khi WebKit còn giữ composition, xóa preedit rồi đánh dấu đã mất focus. Handler mặc định sau đó không còn preedit để xác nhận lần nữa. Không làm vậy với module Wayland vì nó có thể xóa preedit trước khi WebKit chốt, gây mất chữ. Khi dùng context gốc qua công tắc chẩn đoán, một GtkIMMulticontext không được focus dò module mặc định cho cùng GdkWindow; không sửa settings toàn phiên.

Không giả lập compositionend/Space, không chèn lại preedit qua JavaScript và không xóa các từ trùng nhau trong tài liệu. Kiểm chứng chuỗi sự kiện GTK/WebKit/Fcitx thật vẫn cần phiên native với bộ gõ của máy đích.

Các command Rust chỉ nên cung cấp thao tác thực sự cần cho ghi chú. Không thêm quyền shell hoặc filesystem rộng chỉ để làm chức năng xuất tệp; dùng hộp thoại chọn nơi lưu và thao tác ghi do backend quản lý.

Capability cho phép các thao tác window cần thiết: minimize, toggle-maximize, start-dragging, start-resize-dragging, cùng `close` và `destroy`: wrapper `onCloseRequested` của Tauri dùng thao tác `destroy` để hoàn tất đóng cửa sổ sau khi callback cho phép. Nút đóng của `WindowFrame` gọi `close()`, không gọi `destroy()`. Frontend chặn yêu cầu đóng, đợi hàng đợi lưu hoàn tất rồi mới đóng; lỗi lưu giữ cửa sổ mở. Đây là đường thoát bình thường; không bảo đảm giữ những thay đổi chưa ghi khi tiến trình bị cưỡng bức dừng.

## Cảm giác soạn thảo từ 0.1.4

`RichEditor` giữ một editor cho mỗi ID ghi chú. Toolbar dùng React portal để hiển thị trong header ứng dụng; đổi bố cục không gọi `setContent` và không thay selection. Container query chuyển các lệnh phụ vào menu Aa khi header hẹp.

`SmoothCaret` đọc `coordsAtPos` và vẽ một span ngoài `contenteditable`. Nó chỉ ẩn caret native sau khi đã có vị trí hợp lệ, selection văn bản thu gọn và editor còn focus; ngoài composition, vị trí DOM phải khớp selection của ProseMirror. Mọi class/attribute của hiệu ứng nằm trên scroller hoặc span bên ngoài cây DOM editor để không kích hoạt DOMObserver của ProseMirror. Blur, selection vùng/bảng, chế độ chỉ đọc và reduced motion khôi phục caret native ngay. Từ 0.1.7, composition/key229 không tự tắt hiệu ứng: khi IME đang ghép từ, lớp vẽ đọc collapsed DOM Range trên màn hình, bỏ qua mapping tới PM selection có thể còn cũ; geometry trống/không hợp lệ vẫn dùng caret native. Không dispatch transaction, không gọi focus, không sửa nội dung hoặc ngăn sự kiện input. Observer/listener được dọn khi đổi ghi chú; requestAnimationFrame chỉ được lên lịch khi có sự kiện cần cập nhật vị trí. Từ 0.1.5, duration 150ms và easing dùng chung cho CSS transition/Web Animation; gõ liên tiếp nối từ visual position hiện tại, không trì hoãn input hoặc autosave.

`installSmoothScroll` chia sẻ cho scroller danh sách và tài liệu. Các bước bánh xe lớn chuyển tới mục tiêu trong 150ms; bước mới cộng dồn hoặc đảo hướng. Trackpad delta nhỏ, touch, cuộn ngang, Ctrl/Meta/Shift và scroller con giữ hành vi native. Phím, pointer/touch, scroll native hoặc thay đổi reduced motion hủy animation đang chạy, để không tranh chấp với caret scrollIntoView. Helper không quản lý nội dung hay selection.

## Phạm vi kiểm thử

Build TypeScript/Vite đạt. Đã chạy 34 kiểm thử logic và 33 kiểm thử Playwright: 8 kiểm tra luồng ứng dụng/IME keyboard guard, 10 kiểm tra cửa sổ/zoom qua IPC giả lập, 7 kiểm tra caret, 3 kiểm tra cuộn, 1 kiểm tra menu ở cửa sổ 720 × 480 và 4 kiểm tra giao diện/zoom/kéo cột mới. Các test cửa sổ xác nhận luồng đóng đợi cả lần ghi đang chạy và chỉnh sửa mới nhất, không đóng khi lưu lỗi, vị trí các nút theo cột và focus của hộp thoại sau thao tác cửa sổ. Caret được đối chiếu với geometry của native selection, tính chính xác của nội dung, chuyển động trong composition và fallback blur/reduced motion. Có thể lặp lại bằng `npx playwright install chromium`, sau đó `npm run test:e2e`.

Người dùng đã biên dịch và xác nhận bản native 0.1.3 chạy tốt trên máy đích. Mã adapter native đó giữ nguyên trong 0.1.7. CSS bóng mới đã được parser của GTK 3.24.49 thật chấp nhận. Môi trường chuẩn bị bản vá chưa có Cargo/GTK development headers để build lại Tauri hoặc kiểm tra UI mới trực tiếp trên Mutter; kết quả Chromium và IPC giả lập không thay thế WebKitGTK/Fcitx thật.

## Hướng phát triển hợp lý

Sau khi xác nhận bản native chạy ổn trên máy đích, ưu tiên migration cơ sở dữ liệu và quy trình sao lưu trước. Đính kèm có thể lưu thành file riêng, tham chiếu bằng ID trong tài liệu. Đồng bộ nên là một lớp riêng với mô hình xung đột rõ ràng; cấu trúc folder đồng bộ bằng dịch vụ bên ngoài không tự làm cho SQLite đang mở trở thành dữ liệu cộng tác an toàn.

Giao diện từ 0.1.5 lấy cảm hứng từ khung panel, viền mảnh và nền chrome của [VS Code Modern UI](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/modernUI/README.md), kết hợp bố cục ghi chú và màu nhấn của Mộc.


## Thu phóng và độ rộng các cột từ 0.1.6

`useAppZoom` dùng `getCurrentWebview().setZoom()` trên Tauri, với quyền `core:webview:allow-set-webview-zoom`. `AppZoomController` nối tiếp các lời gọi, gộp các yêu cầu trung gian và chỉ công bố mức áp dụng sau khi IPC thành công. Cờ `ready` giữ sở thích đã lưu trong lúc khởi động còn đang chờ IPC. Lỗi giữ mức thành công trước đó. Phím tắt bắt ở capture nhưng bỏ qua composition, key229 và Alt/AltGr; không thay nội dung, selection hoặc focus.

Bản web preview dùng CSS `zoom` trên phần tử gốc. Native page zoom dùng tọa độ CSS nhất quán, còn CSS zoom thay đổi `getBoundingClientRect()` so với kích thước layout. `SmoothCaret`, popover và separator quy đổi bằng tỷ lệ rect/layout thực tế. CSS frame bù `--app-zoom` để góc ngoài luôn khớp radius8 của GTK. Không transform tổ tiên của editor.

`column-layout.ts` giữ hai độ rộng mong muốn (220px thư mục, 300px danh sách mặc định), tính độ rộng thực tế theo vùng app và chừa 280px cho editor khi đủ chỗ. Thư mục có giới hạn160–360px, danh sách200–520px. Dưới640 CSSpx thì thu gọn thư mục; dưới480px phần tối thiểu của editor giảm dần tới240px. Không ghi lại kích thước bị co tạm vào preferences. `ColumnResizer` dùng pointer capture, quy đổi zoom, hỗ trợ bàn phím và dọn drag khi blur/cancel/resize/unmount.

Preferences `moc-notes.preferences.v1` thêm `zoom` và `columnWidths` bên cạnh `theme`, `folders`. Dữ liệu cũ hoặc giá trị không hợp lệ dùng mặc định. Preferences không thuộc workspace SQLite/snapshot ghi chú. Bố cục dùng cùng panel/surface cho ba cột; không còn footer hay branding sidebar. Các nút cài đặt/chọn thư mục đi cùng cột đầu tiên đang hiển thị, còn editor và toolbar portal giữ cùng instance khi đổi zoom/độ rộng.


## Focus và hình học bóng từ 0.1.7

GTK tính shadow extents từ các tham số offset/blur/spread trong `window_chrome.css`; đó cũng là đầu vào cho allocation và input region, không chỉ là màu vẽ. Bản 0.1.6 đổi blur/offset ở trạng thái backdrop, làm tổng extents mỗi chiều đổi khoảng 40px. Với focus follows mouse, chuyển focus ở góc có thể làm vùng cửa sổ thay đổi ngay dưới con trỏ. Bản 0.1.7 giữ cùng hình học và thứ tự từng lớp bóng ở cả hai trạng thái, chỉ đổi alpha; `transition: none` chặn transition kế thừa. Không gọi thủ công set_shadow_width hoặc chỉnh input region. Kiểm thử invariant áp dụng cùng phép kiểm tra cho hai trạng thái và thất bại với CSS 0.1.6.

Trong preedit, WebKit phát compositionupdate trước khi hoàn tất thay thế chữ và đặt lại selection. Caret vì vậy đo ở rAF tiếp theo, tránh ẩn/khởi tạo lại hiệu ứng do khoảng selection tạm. Không có dispatch transaction, marker DOM hoặc lệnh setSelection. Khi composition kết thúc, điều kiện DOM/PM đồng bộ thông thường tiếp tục được áp dụng. Kiểm thử CDP tạo composition thật trong Chromium, không chỉ phát sự kiện tổng hợp; các giới hạn native GTK/Fcitx vẫn được nêu riêng.
