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

Từ 0.1.2, native decoration bị tắt và nền native trong suốt. `WindowFrame` vẽ nền đặc với radius 8px; nền `html/body/#root` trong suốt để phần ngoài góc lộ ra desktop. Khi phóng to/toàn màn hình, khung chuyển về radius 0. Header gọi `startDragging`, nhấp đúp gọi `toggleMaximize`, các vùng cạnh/góc gọi `startResizeDragging`; các thao tác bắt đầu từ sự kiện chuột để Wayland có input serial. Trạng thái maximize/fullscreen được đọc lại theo sự kiện resize, không theo mỗi phím gõ của editor. Hộp thoại và toast định vị trong vùng nội dung để nút cửa sổ vẫn dùng được. Các nút cửa sổ bị vô hiệu hóa khi chạy trong trình duyệt.

Bản Linux giữ inline IME preedit bằng `set_enable_preedit(true)` sau khi Wry tạo webview. Từ 0.1.3, `linux_ime_context.c` triển khai API public `WebKitInputMethodContext` với một `GtkIMMulticontext` thuộc sở hữu của adapter. Các signal commit/preedit/surrounding và virtual key/focus/reset/cursor được chuyển tiếp. Adapter tự gắn GdkWindow nếu webview đã realize, theo dõi realize/unrealize bằng liên kết yếu và ngắt các signal GTK khi dispose. Text preedit được trả nguyên bytes; cursor và underline range được tính theo UTF-16 của WebKit. Range có alpha 0 ngăn nhánh tự vẽ underline của WebKit, không đổi mark underline trong tài liệu.

`linux_ime.rs` nối focus-out-event trước handler mặc định. Chỉ khi GTK context thực tế chọn `fcitx`, nó cho Fcitx nhận focus-out sớm: Fcitx commit khi WebKit còn giữ composition, xóa preedit rồi đánh dấu đã mất focus. Handler mặc định sau đó không còn preedit để xác nhận lần nữa. Không làm vậy với module Wayland vì nó có thể xóa preedit trước khi WebKit chốt, gây mất chữ. Khi dùng context gốc qua công tắc chẩn đoán, một GtkIMMulticontext không được focus dò module mặc định cho cùng GdkWindow; không sửa settings toàn phiên.

Không giả lập compositionend/Space, không chèn lại preedit qua JavaScript và không xóa các từ trùng nhau trong tài liệu. Kiểm chứng chuỗi sự kiện GTK/WebKit/Fcitx thật vẫn cần phiên native với bộ gõ của máy đích.

Các command Rust chỉ nên cung cấp thao tác thực sự cần cho ghi chú. Không thêm quyền shell hoặc filesystem rộng chỉ để làm chức năng xuất tệp; dùng hộp thoại chọn nơi lưu và thao tác ghi do backend quản lý.

Capability cho phép các thao tác window cần thiết: minimize, toggle-maximize, start-dragging, start-resize-dragging, cùng `close` và `destroy`: wrapper `onCloseRequested` của Tauri dùng thao tác `destroy` để hoàn tất đóng cửa sổ sau khi callback cho phép. Nút đóng của `WindowFrame` gọi `close()`, không gọi `destroy()`. Frontend chặn yêu cầu đóng, đợi hàng đợi lưu hoàn tất rồi mới đóng; lỗi lưu giữ cửa sổ mở. Đây là đường thoát bình thường; không bảo đảm giữ những thay đổi chưa ghi khi tiến trình bị cưỡng bức dừng.

## Phạm vi kiểm thử

Build TypeScript/Vite đạt. Đã chạy 22 kiểm thử frontend và 12 kiểm thử Playwright: 8 kiểm tra luồng ứng dụng/IME keyboard guard, 4 kiểm tra API cửa sổ qua IPC giả lập. Các test cửa sổ xác nhận luồng đóng đợi cả lần ghi đang chạy và chỉnh sửa mới nhất, đồng thời không đóng khi lưu lỗi. Có thể lặp lại kiểm thử giao diện bằng `npx playwright install chromium`, sau đó `npm run test:e2e`. Kiểm thử Rust đã được viết nhưng chưa chạy vì môi trường chuẩn bị thiếu Rust/Cargo và thư viện phát triển Linux cần thiết. Bản native cần tiếp tục xác nhận trên Arch, Wayland, Mutter và GNOME 51; kết quả Chromium không thay thế kết quả WebKitGTK.

## Hướng phát triển hợp lý

Sau khi xác nhận bản native chạy ổn trên máy đích, ưu tiên migration cơ sở dữ liệu và quy trình sao lưu trước. Đính kèm có thể lưu thành file riêng, tham chiếu bằng ID trong tài liệu. Đồng bộ nên là một lớp riêng với mô hình xung đột rõ ràng; cấu trúc folder đồng bộ bằng dịch vụ bên ngoài không tự làm cho SQLite đang mở trở thành dữ liệu cộng tác an toàn.
