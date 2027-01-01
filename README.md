# Notes

Ứng dụng ghi chú rich text cá nhân, hoạt động ngoại tuyến bằng Rust, Tauri, React và Tiptap. Trong giao diện Pleiades Balanced, thư mục và danh sách ghi chú nằm cùng một bên của trình soạn thảo. Cột thẻ nằm phía đối diện. Notes hỗ trợ chế độ tập trung, giao diện sáng tối, bộ gõ tiếng Việt và SmoothCaret.

**Nâng cấp từ bản dùng kho Markdown.** Hãy giữ bản sao kho cũ. Notes dùng thư viện SQLite riêng và không tự chuyển dữ liệu cũ. Khi mở lần đầu, chọn tạo thư viện hoặc khôi phục tệp `.notesbackup` của bản SQLite. Có thể nhập tệp `.md` thành ghi chú mới. Xem [sao lưu và khôi phục](docs/RECOVERY.md).

## Tải và cập nhật trên x86_64

Tải bộ cài Windows NSIS, DEB hoặc RPM từ [GitHub Releases](https://github.com/T3-project/rs_notes/releases). Chọn tag phiên bản cho stable hoặc prerelease `rolling` cho bản từ `main`. Đối chiếu `SHA256SUMS` trước khi cài.

Trên Arch, làm theo [hướng dẫn kiểm tra khóa và thêm kho Pacman](docs/ARCH_INSTALL.md) một lần. Sau đó `sudo pacman -Syu` cập nhật ứng dụng cùng hệ thống.

Nếu vẫn sử dụng `[rs-notes]`, hãy [chuyển sang kho chung [t3]](https://github.com/T3-project/packages/blob/main/docs/MIGRATION.md) để tiếp tục nhận bản cập nhật.

Xem [quy trình CI và nền tảng đã kiểm thử](docs/CI_CD.md), [phát hành và ký gói](docs/RELEASE.md) và [build Windows](docs/WINDOWS_BUILD.md). Các bước build bên dưới dành cho người phát triển.

## Sử dụng

### Bắt đầu với Hôm nay

- **Ghi nhanh** mở hộp nhập ngay tại chỗ. Dòng đầu làm tiêu đề. Chọn thư mục và thẻ tùy ý rồi nhấn **Ctrl+Enter**. **Ctrl+Alt+N** dùng thư mục đang lọc trong kế hoạch, mặc định là QuickNotes. Trong tab **Tài liệu** hoặc **Quyết định**, nếu có thẻ tương ứng, hộp nhập chọn sẵn thẻ đó. Bấm vào thẻ để bỏ chọn. Cứ viết ý tưởng trước, có thể sắp xếp sau. Mỗi ghi chú ở một thư mục. Ví dụ, đặt bài “Họp thiết kế” trong thư mục **Notes**, rồi gắn thẻ **họp** để tìm cùng các biên bản của dự án khác. Không cần tạo thêm thẻ Notes cho bài đó.
- **Hôm nay** tổng hợp việc và ghi chú của mọi thư mục. Chọn **Ngày mai**, **Tuần này**, **Tháng này** hoặc dùng hai mũi tên để xem kỳ khác. Tuần bắt đầu từ thứ Hai. Lọc theo thư mục để xem riêng một dự án. **Mở Hôm nay khi khởi động** bật sẵn cho thư viện mới. Thư viện cũ có thể bật tại cuối trang.
- Nhập việc ở đầu danh sách để thêm một dòng vào ghi chú kế hoạch của kỳ đó trong thư mục được chọn, mặc định là QuickNotes. Khi đang viết ghi chú bất kỳ, gõ `/check` ở đầu đoạn, chọn dòng cần theo dõi rồi dùng **Lên lịch cho việc này**. Các dòng khác vẫn là checklist bình thường. Chọn tuần hay tháng nếu chưa chốt ngày. Khi đã rõ, đổi lịch ngay trong danh sách. Việc vẫn thuộc bài gốc.
- **Việc dự định làm** và **Hạn của ghi chú** độc lập. Dời lịch của một dòng không đổi hạn của bài. Đánh dấu xong trong Hôm nay cũng cập nhật ô tương ứng trong bài. Việc chưa xong từ kỳ trước ở mục **Còn dở từ trước** cho đến khi được xử lý.
- **Còn dở** bao gồm cả những việc từ kỳ trước. Bấm sao để chọn tối đa ba ưu tiên cho mỗi ngày trên tất cả thư mục. Việc từ kỳ trước có thể được ưu tiên hôm nay mà vẫn giữ lịch gốc. Việc hoàn thành vẫn được tính trong ba ưu tiên. Bấm ô **Ưu tiên** để lọc, bấm lại để xem tất cả.
- Trong **Tiếp tục công việc**, mở lại ghi chú gần đây. Bấm tên việc trong kế hoạch để đến dòng checklist tương ứng. **Trở về kế hoạch** đưa ông về đúng kỳ, bộ lọc và vị trí cuộn. **Alt+←** quay lại từng bước nếu ông đã mở thêm liên kết.
- Cuối ngày chọn **Xem lại ngày**, xem việc đã làm, dời việc còn dở rồi viết nhật ký, nhập việc ngày mai và chọn tối đa ba ưu tiên bằng ☆. **Hoàn tất ngày** ghi thêm phần vừa viết, số liệu và ưu tiên ngày mai, giữ nguyên phần nhật ký trước đó. Đánh dấu **Kèm danh sách việc và ghi chú** để lưu cả chi tiết. Bản nháp tổng kết chỉ được giữ trong cửa sổ đang mở. Mỗi ngày dùng lại cùng một bài trong Journal hoặc Nhật ký nếu có thư mục này, mặc định ở QuickNotes. Danh sách ghi chú lấy theo ngày tạo và lần sửa gần nhất, không phải lịch sử từng phiên bản.
- Thư viện mới chỉ có **QuickNotes** và thu gọn phần thẻ. Notes ẩn các nhãn mặc định chưa dùng. Chọn **Trợ giúp → Thêm thư mục, thẻ và hướng dẫn mẫu** một lần nếu muốn thử bộ mẫu nâng cao. Thư mục trùng tên được dùng lại. Nhóm và thẻ mẫu trùng tên được thêm hậu tố để giữ nguyên dữ liệu cũ.

### Thư mục và thẻ

- Chọn **Xem → Bố cục các cột** để đặt thư mục và danh sách cùng bên trái hoặc phải, cột thẻ ở phía đối diện. Bấm nút trên cùng của cột thư mục để thu về dải biểu tượng hoặc mở rộng. Bấm **Thư mục** để ẩn hoặc hiện riêng danh sách thư mục. Cả hai chuyển động đều theo cài đặt giảm chuyển động của hệ thống. Khi cửa sổ hẹp, dùng **Chọn thư mục** để truy cập cả thư mục lẫn thẻ.
- **Tổng quan dự án** mở kế hoạch tuần của thư mục. Thanh trên cùng tính theo kỳ đang xem. Thanh trong dự án tính trên toàn bộ việc đã lên lịch, kể cả việc từng hoàn thành trong các kỳ khác. Dùng các tab để tìm bài gần đây, bài ghim, tài liệu và quyết định.
- Trong QuickNotes, chọn **Dọn hộp thư đến** để chuyển, lưu trữ, thêm việc hoặc tạm bỏ qua từng bài. Bài có ít nhất một việc đã lên lịch được đưa vào tab **Đã lên lịch**, kể cả khi việc đã xong. **Để sau** chỉ bỏ qua trong lần dọn này. Khi xem một ngày cụ thể, ô ngày dùng đúng ngày đó.
- Chọn thư mục để xem danh sách của thư mục đó. Nhấp phải thư mục đích rồi chọn **Chuyển ghi chú đã chọn vào đây** để chuyển cả nhóm.

- Nút **Ghi chú mới** và **Ctrl+N** tạo ghi chú trong thư mục đang mở. Ở các màn hình khác, bài mới thuộc QuickNotes. Nếu ghi chú đang chọn trong thư mục đích còn trống, con trỏ quay về tiêu đề của bài đó. QuickNotes luôn có sẵn và được bảo vệ.
- Chọn biểu tượng khi tạo thư mục hoặc mở menu **… → Đổi biểu tượng** cạnh tên thư mục, kể cả QuickNotes. Khi chỉ hiện biểu tượng, rê chuột để xem tên hoặc nhấp phải để mở menu thư mục. Chọn **Mặc định** để trở về biểu tượng ban đầu.
- Nhập **Mô tả** khi tạo thẻ hoặc thư mục, hoặc dùng **… → Sửa thẻ** hay **Sửa thư mục** (kể cả QuickNotes). Trỏ chuột vào thẻ hoặc thư mục để đọc nội dung đã viết. Nhấn **Esc** để ẩn nhãn. Xóa nội dung rồi lưu để tắt nhãn cho mục đó.
- Dùng nút ở thanh trạng thái ngay dưới cột thẻ để ẩn hoặc hiện cột. Nút nằm cùng bên với cột, kể cả sau khi đổi bố cục. Kéo thẻ vào vùng soạn thảo hoặc thả lên một bài trong danh sách để gắn riêng cho bài đó. Nhấn **Esc** để hủy kéo.
- Chọn một hoặc nhiều thẻ ở thanh bên để xem các bài có đủ các thẻ đó. Chọn lại để bỏ lọc. Bài mới nhận các thẻ đang lọc. Mỗi thẻ có biểu tượng riêng theo màu, với 7 màu và 3 sắc độ nhạt, chuẩn, đậm.
- Khi tạo hoặc **Sửa thẻ**, chọn **Nhóm thẻ** có sẵn hoặc **+ Nhóm mới…**. Chọn **Chưa có nhóm** để gỡ thẻ khỏi nhóm. Bấm tên nhóm ở thanh bên để thu gọn hoặc mở lại. Nhóm tự biến mất khi không còn thẻ nào.
- Gắn thẻ để phân loại. Dùng **Trạng thái** và **Thời gian** ngay trên ghi chú để theo dõi tiến độ và thời hạn.

  - **Thẻ** cho phép gắn nhiều thẻ cùng nhóm. Bấm tên thẻ để thay nhanh bằng thẻ cùng nhóm, chọn **Nhóm khác** hoặc **Thẻ mới…**.
  - **Trạng thái** cho phép chọn một trạng thái mỗi nhóm. Bấm tên để chọn thủ công, bấm mũi tên để sang bước kế tiếp. Khi bật lặp, chọn điểm quay lại. **Sprint Count** chỉ tăng khi dùng mũi tên hoặc `/next` để đi từ bước cuối về điểm đó. Chọn thủ công không cộng vòng. Tắt đếm sẽ giữ số vòng đã có. Bấm phải thẻ để đặt lại sau khi xác nhận.
  - **Thời gian** có ba chế độ. Chọn **Vô thời hạn** để bỏ hạn hoặc **Thời hạn** để nhập ngày giờ địa phương hay thời lượng như `30m`, `2h`, `3d`, `1w`. Đổi giữa ngày giờ và đếm ngược vẫn giữ nguyên hạn.
  - Chọn **Đếm xuôi → Bắt đầu**. Dùng **Ghi mốc** để lưu thời gian và tên tùy chọn, sau đó có thể đổi tên hoặc xóa mốc. Đồng hồ tính cả thời gian đóng ứng dụng. Bấm **Dừng** trước khi đổi chế độ hay gỡ thẻ. Bắt đầu lại sẽ tạo phiên mới. Lịch sử thuộc về cặp ghi chú và thẻ, gỡ thẻ sẽ xóa lịch sử của thẻ đó.
- Để dừng đếm ngược, đánh dấu **Đã hoàn thành** hoặc chọn một trạng thái ở **Hoàn thành khi**. Chuyển khỏi trạng thái đó sẽ mở lại việc với hạn ban đầu. Mở **Ctrl+Shift+P → Tìm kiếm nâng cao** để lọc hạn chưa hoàn thành, đến hạn trong 24 giờ, quá hạn hoặc đã hoàn thành. Có thể lọc riêng ghi chú vô thời hạn, đang đếm xuôi và đã dừng.
- Nhấn chuột phải trên thẻ để gỡ khỏi ghi chú. Gỡ mốc thời gian cũng xóa hạn tương ứng. Khi xuất `.notes`, các trạng thái và mô tả trong nhóm trạng thái được dùng sẽ đi kèm để bên nhận tiếp tục đổi trạng thái.
- Nhấn **Ctrl** khi chọn từng bài, **Shift** để chọn một khoảng hoặc **Ctrl+A** khi danh sách được lấy nét. Kéo một bài hoặc cả nhóm vào **Kho lưu trữ**. Bấm **Hoàn tác** ở thanh trạng thái trong 8 giây để đưa bài về thư mục cũ. Khi chuyển bài sang thư mục khác, thông báo trong 8 giây cho phép hoàn tác hoặc mở thư mục đích.
- Bật **Tách dòng thời gian, trạng thái và thẻ** trong cài đặt danh sách để xem từng phần trên một dòng riêng.
- Dùng nút **…** hoặc nhấn chuột phải để ghim, nhân bản, gắn thẻ, xuất, lưu trữ hoặc xóa. Tìm kiếm hỗ trợ tiếng Việt không dấu. Trong Kho lưu trữ, có thể đọc trực tiếp, tìm theo tiêu đề và lọc theo thẻ hoặc thư mục. Lấy bài ra trước khi chỉnh sửa.
- Nhập `[[` trong nội dung để tạo liên kết. Chèn ảnh PNG, JPEG, GIF hoặc WebP tối đa 12 MiB bằng nút ảnh, dán hoặc kéo vào trình soạn thảo.
- **Xóa vĩnh viễn** cần xác nhận. Không có thùng rác. Nếu chưa chắc có còn cần nội dung, hãy lưu trữ bài.

### Viết và tìm nhanh

- Dùng các nút bảng, ảnh, tệp, toán học, sơ đồ, liên kết ghi chú, liên kết web và đường phân cách trực tiếp trên thanh công cụ. Nút bảng có lưới chọn kích thước. Trong bảng, dùng menu ngữ cảnh để sửa hàng và cột.
- Gõ `/` ở đầu đoạn hoặc sau khoảng trắng để tìm lệnh bằng tiếng Việt có dấu, không dấu hoặc tiếng Anh. Dùng ↑ ↓ để chọn, **Tab** để hoàn thiện, **Enter** để chạy và **Esc** để giữ nguyên chữ đã gõ. Lệnh đổi kiểu đoạn như `/h2`, `/check`, `/list` và `/code` chỉ dùng ở đầu đoạn.
- Thử `/bang 4x3`, `/anh`, `/tep`, `/sodo`, `/link`, `/date`, `/time`. Để cập nhật ghi chú đang mở, dùng `/tag Linux`, `/status`, `/next`, `/due 3d`, `/start`, `/milestone Hoàn thành UI` và `/stop`. Chọn thẻ đích khi có nhiều lựa chọn.
- Dùng nút gắn thẻ để tìm theo tên hoặc nhóm, kể cả khi gõ không dấu. Có thể gắn nhiều thẻ liên tiếp.
- Ô trên cùng hiện kết quả ngay trong cột danh sách. Bấm **Tìm kiếm nâng cao** để chọn bộ lọc ngay tại đó. Kính lúp trong cột thẻ tìm theo tên thẻ hoặc nhóm. Tìm toàn thư viện bỏ qua Kho lưu trữ và mẫu. Dùng ↑ ↓ để chọn, Enter mở, Esc đóng. Trong bảng lệnh, Tab điền gợi ý. Có thể bỏ `find`. Dấu phẩy là “hoặc”, các điều kiện cách nhau bằng khoảng trắng là “và”. Đặt tên chứa khoảng trắng hoặc dấu phẩy trong ngoặc kép.
- Ví dụ lọc theo một trong hai thư mục và một trong hai trạng thái bằng `note folder:Work,Home status:Doing,Review`. Để yêu cầu đủ hai thẻ, dùng `note tag:Work tag:Important`. Thử `find note deadline:overdue,soon`, `find tag name:Guide` và `find folder name:"Dự án"`.
- Lệnh tạo chỉ ghi khi thực thi. Thử `create folder "Dự án" desc:"Công việc năm nay"`, `create tag "Họp" group:"Công việc"` hoặc `create note folder:"Dự án" template:"Họp tuần"`.

### Writing and search shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl+F | Find in the open note. Enter and Shift+Enter cycle through matches. |
| Ctrl+Shift+F | Search active note bodies. Close to restore the previous view. |
| Ctrl+P | Open recent notes or find titles across folders. |
| Ctrl+Shift+P | Preview commands, use advanced search or revisit recent commands. |
| / and [[ | Use / after a space to insert content or update this note. Use /check or /h2 at paragraph start. Type [[ to link notes. |

Global searches skip templates and archived notes. In the command palette use Tab to complete, Enter to run and Esc to dismiss. Commas mean OR, separate conditions mean AND. Quote spaces and literal commas. Try `note folder:Work,Home tag:Review`, `find tag name:Guide` or `create folder "Reading list" desc:"For later"`.

Use the tag button next to the time to search by name or group. Drag notes to **Template note** to convert them in place. Undo within eight seconds or convert them back later. In a folder, open the arrow beside **New note** to use a template there. From **Template note**, choose **Use template** and a destination. The new note keeps tags and starts unpinned without deadlines. Use local `{{date}}` (DD/MM/YYYY), `{{time}}` and `{{cursor}}`. Append a signed offset such as `+1d`, `-1w`, `+2m` or `+3y` directly to the date. Month and year offsets clamp to the last valid day.

### Cửa sổ, mẫu và sơ đồ

- **Tệp → Cửa sổ mới** mở danh sách trong thư mục hiện tại hoặc Tất cả mà không tạo hay chọn bài. Nhấn vào liên kết để chuyển bài tại chỗ. Bấm phải vào liên kết hoặc liên kết ngược rồi chọn **Mở trong cửa sổ mới** để đọc riêng. Nếu bài đã mở ở cửa sổ khác, Notes đưa cửa sổ đó lên trước.
- Kéo một hoặc nhiều bài vào **Mẫu ghi chú** dưới **Đã ghim**, hoặc nhấp phải và chọn **Chuyển thành mẫu**. Bài rời danh sách và bộ đếm, giữ mã liên kết cũ. Có thể hoàn tác trong 8 giây hoặc chọn **Chuyển lại thành ghi chú** sau đó.
- Mở tab mẫu để tạo, sửa hoặc xóa mẫu. **Dùng mẫu** gợi ý thư mục gốc. Từ thư mục khác, dùng mũi tên cạnh **Ghi chú mới** để tạo bài tại đó. Bài mới có mã riêng, giữ thẻ và bỏ ghim, hạn cùng trạng thái hoàn thành cũ.
- Trong tiêu đề và nội dung, `{{date}}` cho ngày địa phương theo DD/MM/YYYY, `{{time}}` cho giờ và `{{cursor}}` đầu tiên trong nội dung đặt vị trí gõ. Viết liền như `{{date}}+1d`, `{{date}}-1w`, `{{date}}+2m` hoặc `{{date}}+3y` để đổi ngày, tuần, tháng hoặc năm. Ngày 31/01/2028 cộng một tháng cho 29/02/2028.
- Chọn **Sửa → Chèn → Tệp trên máy…**. Nhấp vào tên để mở tệp, mở thư mục chứa, sao chép đường dẫn, chọn lại tệp hoặc gỡ liên kết. Gỡ liên kết giữ tên trong ghi chú và giữ nguyên tệp trên ổ đĩa.
- Bấm **Σ**, có thể chọn văn bản trước, hoặc gõ `/math x^2+y^2` để mở khung dưới đoạn hiện tại. Nhấp đúp công thức để sửa. Chọn ký tự hoặc một trong 12 mẫu, hay dùng `/frac`, `/sqrt` và `/matrix`. **Tab** và **Shift+Tab** chuyển giữa các toán hạng. Chọn **Trong dòng** hoặc **Dòng riêng**, xem trước rồi nhấn **Ctrl+Enter** để áp dụng hoặc **Esc** để hủy. KaTeX hoạt động ngoại tuyến. Markdown dùng `$x^2$` và `$$...$$`.
- Chọn **Sửa → Chèn → Sơ đồ**. Thanh công cụ vẽ nằm ngay trên khung đang chỉnh. Chọn hình rồi bấm hoặc kéo để đặt. Dùng **Đường nối** để kéo giữa các điểm trên hình. Nhấp đúp để sửa chữ. Dùng **Shift** để chọn thêm hình rồi **Sắp xếp** để gom nhóm hoặc căn đều. Bấm **Xong** để tiếp tục viết.
- Bấm phải vào vùng trống để chèn hình, chữ hoặc dán tại con trỏ. Trên một hình, chọn **Nối đến…** rồi bấm vào đích, hoặc **Thêm hình nối tiếp** để tự tạo cả đường nối và hình mới. Bấm phải vào đường nối để đổi hướng mũi tên, chỉnh điểm uốn hoặc **Gắn hình vào cuối** nếu đầu cuối còn tự do.
- Dùng **Shift+F10** để mở menu của vùng chọn, **Ctrl+G** để gom nhóm, **Ctrl+Shift+G** để tách nhóm. Dùng phím mũi tên để dịch chuyển, giữ **Shift** để đi mỗi lần 10 đơn vị. Giữ **Alt** khi kéo đầu nối để bỏ căn tự động.
- Trong **Cài đặt → Phông chữ**, chọn riêng phông và cỡ cho giao diện và ghi chú. Nút tách ở góc trên mở Cài đặt thành cửa sổ riêng. Gắn lại để trở về cùng mục. Kéo vạch dọc để đổi độ rộng từng cột, nhấp đúp để đặt lại.
- Menu **Tệp**, **Sửa**, **Xem**, **Trợ giúp** thu gọn khi thiếu chỗ. Trên GNOME, Notes theo số lượng, vị trí và thứ tự nút cửa sổ do hệ thống đặt.

### Thao tác nhanh

| Phím tắt trong ứng dụng desktop | Thao tác |
| --- | --- |
| `Ctrl+N` | Tạo ghi chú |
| `Ctrl+Shift+N` | Mở cửa sổ mới |
| `Ctrl+,` | Mở Cài đặt |
| `Ctrl+W` | Đóng cửa sổ hiện tại |
| `Ctrl+Q` | Lưu các chỉnh sửa đang chờ và thoát Notes |
| `Ctrl+F` | Tìm trong bài, Enter / Shift+Enter tới kết quả sau / trước, Esc đóng |
| `Ctrl+Shift+F` | Tìm nội dung toàn thư viện, đóng để về màn hình cũ |
| `Ctrl+P` | Mở gần đây hoặc tìm theo tiêu đề trên toàn thư viện |
| `Ctrl+Shift+P` | Bảng lệnh, lịch sử trong phiên và tìm kiếm nâng cao |
| `/` ở đầu đoạn hoặc sau khoảng trắng | Tìm lệnh cho ghi chú đang mở |
| `[[` | Chèn liên kết ghi chú |
| `Alt+←` / `Alt+→` | Trở lại / đi tới sau khi mở liên kết |
| `Ctrl+S` | Lưu ngay |
| `Ctrl+Shift+E` | Chọn định dạng xuất ghi chú hoặc nhóm đang chọn |
| `Ctrl+\` | Thu gọn hoặc mở rộng thanh thư mục |
| `Ctrl+-` / `Ctrl++` hoặc `Ctrl+=` | Thu nhỏ / phóng to toàn bộ giao diện |
| `Ctrl+0` | Đặt lại mức thu phóng 100% |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | Đậm / nghiêng / gạch chân trong nội dung |
| `Esc` | Đóng menu hoặc thoát chế độ tập trung |

## Lưu trữ và chia sẻ

Mọi ghi chú, ảnh, chỉ mục và tùy chọn desktop nằm trong một thư viện SQLite. Trên Linux, đường dẫn mặc định là `~/.local/share/Notes/library.sqlite3`. Cài đặt hiển thị dung lượng và có lệnh **Tối ưu dung lượng**. Trước khi nâng cấp cấu trúc theo dõi tiến độ, Notes tự tạo bản sao `before-workspace-*.notesbackup`. Xuất `.notes` hoặc sao lưu thư viện để giữ lịch sử phiên và số vòng. Nhân bản và tạo từ mẫu bắt đầu lại từ 0, không chạy tiếp đồng hồ của bản gốc.

| Định dạng | Cách dùng |
| --- | --- |
| Markdown | Nhập thành bài mới hoặc xuất kèm đường dẫn tương đối tới ảnh trong `assets/` |
| TXT | Xuất văn bản, chú thích và ảnh kèm theo |
| PDF | Xuất từng bài hoặc gộp. Tùy chọn khổ giấy, chiều trang, màu nền, ngày, thẻ và số trang |
| ZIP | Đóng gói tệp xuất và ảnh đi kèm |
| `.notes` | Nhập thêm bản sao của một bài, nhóm bài hoặc cả thư mục |
| `.notesbackup` | Sao lưu hoặc thay toàn bộ thư viện sau xác nhận và tạo bản dự phòng |

Xem [kiến trúc và giới hạn](docs/architecture.md) cùng [hướng dẫn bảo vệ dữ liệu](docs/RECOVERY.md).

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

Bản xem thử trên trình duyệt dùng vùng lưu trữ riêng trong trình duyệt. In qua hộp thoại của trình duyệt. Sử dụng ứng dụng desktop để sao lưu SQLite, trao đổi gói Notes và xuất ZIP.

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

## Lưu ý riêng cho Wayland / GNOME 51

Cấu hình 0.1.2 tắt native decoration, bật nền native trong suốt và cắt mặt ứng dụng theo góc 8px. Kéo/resize/thu nhỏ dùng API Tauri và compositor. Hãy chạy trực tiếp trong phiên GNOME đang sử dụng; không cần đặt biến ép backend đồ họa trong lệnh chạy thông thường.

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

Chi tiết về cấu trúc module, tải từng trang và hàng đợi lưu nằm trong [tài liệu kiến trúc](docs/architecture.md). Xem [cách đo hiệu năng](bench/README.md).

## Tài liệu tham khảo

1. [Tauri 2 — Prerequisites, Arch Linux](https://v2.tauri.app/start/prerequisites/#linux).
2. [Vite — Getting Started, yêu cầu Node.js](https://vite.dev/guide/).
3. [Arch Linux — gói rustup](https://archlinux.org/packages/extra/x86_64/rustup/).
4. [Tauri 2 — Distribute](https://v2.tauri.app/distribute/) và [CLI reference](https://v2.tauri.app/reference/cli/).
5. [Tauri 2 — AppImage, giới hạn tương thích](https://v2.tauri.app/distribute/appimage/).
6. [Tauri 2 — Path API, appDataDir](https://v2.tauri.app/reference/javascript/api/namespacepath/#appdatadir).
7. [Tauri 2 — Debug](https://v2.tauri.app/develop/debug/).
8. [Tauri 2 — Linux Graphics Issues](https://v2.tauri.app/develop/debug/linux-graphics/).
