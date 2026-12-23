# Ranh giới tích hợp

App đọc preferences một lần. ThemeProvider lấy modernThemeDefaults và override mode được memo hóa. NotesWorkspace nhận theme và setter, giữ nguyên vòng đời editor kể cả khi đổi theme. Provider áp thuộc tính data-pleiades-* và biến CSS trên document, bao phủ startup, toolbar và modal. Không cấu hình shared theme source.

| Package 0.1.0 | Quyết định |
|---|---|
| @pleiades/design | Khóa tarball cùng theme. Theme đọc token từ design, không nhân đôi JSON trong app. |
| @pleiades/theme | Dùng provider, stylesheet và Modern Compact. Tôn trọng reduced motion. |
| @pleiades/ui | Button, IconButton, ToggleButton, Input và CSS công khai. Dùng type submit rõ ràng cho form thư mục. |
| @pleiades/desktop | Giữ WindowFrame, zoom và hook đóng hiện tại. Plugin đòi thay đổi ACL, cơ chế flush và xử lý GTK. |
| @pleiades/editor | Giữ SmoothCaret và Tiptap. Đổi adapter cần xác nhận preedit, selection và zoom trên desktop. |

main.tsx nạp CSS theme, UI rồi CSS Notes. styles.css ánh xạ shell sang --p-bg, list sang --p-surface, editor và dialog sang --p-surface-raised, sidebar pha từ surface và nền. Trạng thái chọn dùng --p-pressed, amber dùng --p-accent-ui. Header 37, nút 28, nút cửa sổ 24, bo panel 8 và control 6 px. Hai nửa khe 3 px nằm trong chiều rộng cột cũ. Inset ngoài 8 px, vùng kéo 8 px vẫn ở tâm khe. UI 13 px, chữ phụ 11 px, nội dung 14 px theo typography SDK.

Giữ Dialog có focus trap, Escape khi composition và đường quay lại từ nút native. SearchField của SDK đặt type search làm thay đổi role textbox và thêm nút clear của browser. Giữ input tìm kiếm với ref và nút xoá sẵn có. Giữ menu tự đo vị trí, SplitView chưa thay được chính sách ẩn hai cột và vị trí WindowControls của Notes.
