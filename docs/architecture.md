# Kiến trúc Notes

Bản desktop dành cho một người dùng với nhiều cửa sổ dùng chung một thư viện ngoại tuyến. Pleiades Balanced phụ trách khung cửa sổ, bảng màu và thu phóng. Tiptap quản lý phiên soạn thảo, kể cả IME và SmoothCaret. Rust phụ trách đọc ghi, kiểm tra tài liệu, giao dịch và in. Identifier vẫn là `dev.moc.notes`.

## Cửa sổ

- `windows.rs` quản lý cửa sổ chính, các cửa sổ `note-*` và một cửa sổ `settings`. Chỉ một cửa sổ được giữ quyền sửa mỗi bài. Khi chuyển bài, ứng dụng ghi các thay đổi đang chờ trước khi nhận quyền. Đóng cửa sổ trả quyền và hủy công việc xuất dở của cửa sổ đó.
- Trước khi sao lưu, khôi phục hoặc thoát, cửa sổ yêu cầu gửi `notes:prepare` đến từng cửa sổ còn lại. Mỗi cửa sổ tạm chặn nhập, ghi thay đổi và xác nhận theo mã phiên. Từ chối hoặc chờ quá 12 giây hủy thao tác. Khôi phục thành công xóa quyền cũ và tải lại các cửa sổ.
- Thiết lập được ghi theo các khóa thay đổi rồi phát cho các cửa sổ khác. Từng cửa sổ giữ riêng lịch sử điều hướng và trạng thái tập trung. Pleiades đọc bố cục điều khiển GTK khi khởi tạo và khi cấu hình thay đổi.

## Thư viện

`src-tauri/src/schema.sql` là lược đồ v1. Tauri dùng thư mục dữ liệu của hệ điều hành và nối `Notes/library.sqlite3`. Trên Linux, đường dẫn mặc định là `~/.local/share/Notes/library.sqlite3`. Biến `XDG_DATA_HOME` được tôn trọng. Không có quy trình tự động chuyển dữ liệu kho cũ.

- `library` phân biệt thư viện và gói trao đổi. SQLite lưu application ID và user version. `preferences` giữ thiết lập ngôn ngữ, hiển thị, bố cục và in.
- `notes` chứa UUID, tiêu đề, thời điểm, trạng thái, bản xem trước tối đa 160 ký tự, revision nội dung và bộ đếm di chuyển. `note_documents` giữ độ dài gốc, codec và BLOB của Tiptap JSON. Tài liệu dưới 512 byte giữ dạng thô. Từ 512 byte, mức 1 chỉ được dùng khi tiết kiệm ít nhất 10%. Mức 6 áp dụng cho tài liệu trong kho nếu nhỏ hơn bản gốc.
- `folders` lưu thứ tự tạo. Hai trigger bảo vệ QuickNotes. `tags` và `note_tags` biểu diễn quan hệ nhiều–nhiều và thứ tự thẻ trên bài.
- `note_links` lập chỉ mục cả chiều đi và chiều đến. Xóa đích vẫn giữ nhãn liên kết trong bài nguồn. Mở liên kết hỏng sẽ báo lỗi.
- `assets` giữ byte gốc, kích thước và khóa SHA-256 kèm đuôi ảnh. `note_assets` ghi nhận mỗi ảnh dùng trong bài. `unused_assets` ghi lại ảnh đã tách để còn dùng được khi hoàn tác trong phiên. Lần mở sau dọn các ứng viên không còn được dùng. Xóa hẳn ghi chú kiểm tra ngay các ảnh của bài đó.
- `workspace.sql` bổ sung `templates` dùng chung toàn thư viện với thư mục gốc và số phiên bản, `template_assets` giữ ảnh trong mẫu, `local_files` ánh xạ UUID tới đường dẫn và `file_uses` theo dõi nơi sử dụng. Chỉ sao lưu riêng giữ ánh xạ. Gói trao đổi xóa UUID liên kết tệp, giữ nhãn và không chép mẫu.
- `diagram` là nút khối Tiptap chứa dữ liệu hình và đường nối. Trình soạn thảo và bản in dựng SVG từ dữ liệu đã kiểm tra. Markdown nhận ảnh PNG và TXT nhận nhãn văn bản. `.notes` giữ dữ liệu hình để sửa tiếp.
- `note_search` dùng FTS5 trigram với `detail=none` và `columnsize=0`. Từ khóa, tiêu đề và văn bản chỉ mục được chuẩn hóa chữ thường, bỏ dấu tiếng Việt, đổi đ thành d. Tìm đoạn con từ ba ký tự dùng GLOB có escape. Truy vấn ngắn dùng instr. Chỉ mục cất cả bản văn đã chuẩn hóa để xác minh kết quả. Chỉ ghi chú đang hoạt động có hàng trong FTS. Lệnh `rebuild` dựng lại chỉ mục trong một giao dịch.

Kết nối SQLite nằm trong `Library` với khóa tuần tự. IPC truy vấn và ghi chạy trên luồng công việc của Tauri. Bật khóa ngoại, synchronous FULL và rollback journal. SQLite có thể tạo tệp nhật ký tạm trong giao dịch. Chỉ sao lưu bằng chức năng của Notes. Không sao chép tệp đang ghi. Lúc rảnh sau các thao tác giải phóng dung lượng, ứng dụng thu hồi từng phần. Người dùng có thể tối ưu chỉ mục và trang trống trong Cài đặt.

## Đường đi của dữ liệu

1. Đọc cấu hình trước khi gắn giao diện. Tải danh mục và trang đầu. Sau đó đọc tài liệu đang mở, kích thước ảnh và trang liên kết ngược. Bản xem thử trên trình duyệt có adapter riêng và dữ liệu thử riêng.
2. `use-library.ts` giữ tối đa năm trang, mỗi trang 100 dòng. Truy vấn nối trang dùng khóa sắp xếp của dòng cuối. Khi nhảy xa, truy vấn dùng vị trí. Giao diện chỉ dựng hàng trong vùng nhìn thấy cùng vùng đệm. Đổi bộ lọc sẽ bỏ kết quả truy vấn cũ. Chỉ tải danh sách ID đầy đủ khi cần thao tác hàng loạt.
3. `RichEditor` gửi hàm đọc ảnh chụp bất biến của tài liệu. `SaveQueue` gom chỉnh sửa theo ID. Lưu sau 350 ms hoặc sau tối đa 5 giây gõ liên tục. Phiên IME và thao tác kéo hoãn ghi. Cập nhật nội dung cần khớp revision và bài phải đang hoạt động. Nếu ghi lỗi, giữ bản nháp trong bộ nhớ và chặn đóng cửa sổ bình thường. Buộc dừng tiến trình vẫn có thể mất phần chưa ghi.
4. Cập nhật nội dung và chỉ mục chung giao dịch. Thay đổi thư mục, ghim hay phân loại chỉ tác động metadata. Khi đưa vào kho, mã hóa lại và gỡ khỏi FTS. Khi lấy ra, dựng lại hàng FTS. Xóa thư mục chuyển bài trong kho về QuickNotes.
5. `use-note-drag.ts` dùng Pointer Events và pointer capture, bắt đầu sau 6 px. Nhận diện đích và tự cuộn tại chỗ. Khi thả, cùng một lệnh `move` xử lý cả menu và kéo. Giao dịch trả ID, nguồn và số lần di chuyển sau ghi. Trong 8 giây, `undo` chỉ trả lại các bài chưa chuyển tiếp và còn thư mục nguồn.

## Kế hoạch và nhật ký

- Trên dòng checklist được chọn, Tiptap lưu `plan` gồm kỳ và ngày đầu kỳ theo lịch địa phương, `checked` và ngày hoàn thành `finished`. Khi lưu bài, Rust lập lại chỉ mục `planned_items` trong cùng giao dịch. Các bản cũ chưa có dòng được lên lịch nên chỉ cần tạo bảng trống khi nâng cấp. Notes sao lưu tự động trước khi thêm bảng. Khi xuất và nhập, dùng phiên bản hỗ trợ bảng mới.
- Lệnh `overview` lấy khoảng ngày từ đầu kỳ đến trước đầu kỳ kế tiếp, trả về việc, hạn của bài và ghi chú tạo mới hoặc sửa lần cuối trong kỳ. Loại mẫu và bài đã lưu trữ. Khi đổi lịch hoặc đánh dấu xong từ tổng quan, kiểm tra phiên bản và thứ tự dòng tính cả checklist lồng nhau rồi lưu qua lệnh ghi chú hiện có. Hạn của ghi chú được quản lý độc lập.
- Tiến độ theo kỳ và bản tổng kết dùng chung `periodTasks`. Đếm mỗi dòng một lần, kể cả việc từ kỳ trước. Tiến độ toàn dự án lấy tổng và số hoàn thành từ `planned_items` của các bài chưa lưu trữ, không giới hạn theo kỳ. Tập mã bài QuickNotes có lịch cũng lấy từ chỉ mục này, không dựa vào tiêu đề hay trạng thái tạm của giao diện. Trước khi thêm việc từ hộp thư, đọc lại bài, kiểm tra phiên bản và duyệt cả checklist lồng nhau.
- Tùy chọn `reading` lưu tối đa 12 mã bài gần đây. Khi mở bài từ kế hoạch, giữ màn hình ẩn để phục hồi kỳ, thư mục, tab và vị trí cuộn. `priorities` lưu tối đa ba khóa mỗi ngày, dựa trên mã bài, thứ tự dòng và dấu vân tay nhãn. Nếu sửa tên hoặc sắp xếp lại checklist, có thể phải chọn lại sao. Nội dung tổng kết chỉ ghi vào nhật ký khi bấm Hoàn tất ngày.
- Nhật ký có mã ổn định theo ngày. Danh sách thêm nhanh có mã theo thư mục và kỳ. Ghi chú tạo từ mẫu bỏ lịch cũ. Sao lưu toàn thư viện giữ các mã này, nhập bản sao qua `.notes` tạo mã mới.

## Bộ nhớ giao diện

- SQLite đặt mục tiêu bộ đệm trang 3 MiB cho kết nối chính. Giới hạn này không bao gồm bộ nhớ của truy vấn, ảnh hay bộ đệm tệp của hệ điều hành.
- Danh sách cuộn theo điểm ảnh của trình duyệt. React cập nhật vùng dựng theo bước ba hàng, bên trong khoảng đệm sáu hàng. Bỏ tập ID dùng tính tổng khi kết thúc chọn nhiều trang. Mỗi phiên trình soạn thảo tạo một bộ extension Tiptap. Gợi ý liên kết chỉ đọc phần cuối đoạn đủ cho `[[` và 120 ký tự.
- Tab mẫu đọc danh mục riêng. `template_tags` giữ thứ tự thẻ, `template_sources` giữ thông tin khôi phục. Chuyển đổi hai chiều dùng một giao dịch, kiểm tra phiên bản khi hoàn tác, giữ mã và chuyển quyền sở hữu ảnh, tệp. Dữ liệu cũ được kiểm tra theo lược đồ ban đầu trước khi bổ sung hai bảng.
- `Ctrl+F` đánh dấu bằng ProseMirror DecorationSet. Tìm nội dung toàn cục dùng FTS5 theo trang và chỉ đọc trích đoạn các dòng đang hiển thị. `Ctrl+P` xếp hạng tối đa 40 tiêu đề. `Ctrl+Shift+P` phân tích lệnh thành các nhóm giá trị, tra tên trong thư viện và truyền tham số vào SQLite.
- Trình xử lý phím tắt được gắn một lần trước khi giao diện xuất hiện. `useEffectEvent` đọc trạng thái của lần hiển thị mới nhất. Khi thư viện đã mở, Ctrl+N dùng được ngay cả tại khung hình đầu tiên.
- SmoothCaret giữ chuyển động 150 ms. Khi con trỏ dừng, bộ hẹn giờ đổi trạng thái nháy lần đầu sau 550 ms, sau đó mỗi 500 ms. WebKit chỉ cần cập nhật lúc trạng thái thay đổi. Khi không còn hiển thị con trỏ tùy chỉnh, bao gồm mất tiêu điểm, chuyển trang hay bật giảm chuyển động, Notes hủy hẹn giờ.
- Trong trình soạn thảo, `VisibleImages` dùng chung một yêu cầu đọc và một URL cho mỗi khóa ảnh còn được quan sát gần màn hình. Tối đa hai lượt đọc chạy đồng thời. Khi hết nơi dùng, hủy URL, bỏ yêu cầu chưa chạy và bỏ qua phản hồi đến muộn. WebKit vẫn có thể giải mã riêng từng vị trí. Tệp gốc, chất lượng hiển thị, in và xuất không đổi.
- WebKitGTK dùng chế độ xem tài liệu một trang, tắt bộ đệm lịch sử trang, WebGL, Web Audio và media. Giữ lựa chọn dựng hình mặc định của hệ thống. Trên Linux, Notes đề xuất `JSC_forceMiniVMMode=true` và `JSC_useDFGJIT=false` nếu từng biến chưa được đặt. Cách này giữ tầng biên dịch nhanh cơ bản của JavaScriptCore và giới hạn phần tối ưu tốn bộ nhớ. Hai tùy chọn phụ thuộc phiên bản WebKit. Đặt `NOTES_JS_PROFILE=system` khi khởi động để so sánh với JavaScriptCore mặc định. Các biến JSC do Notes tự đặt được gỡ khi mở liên kết ngoài.
- Trên Linux dùng glibc, sau khi đọc ảnh từ 1 MiB, yêu cầu trả các trang heap trống cho hệ điều hành trên luồng nền sau khoảng hai giây. Chỉ yêu cầu mới nhất trong đợt được thực hiện. Không có vòng quét định kỳ.

Xem [kết quả đo RAM và độ trễ](../bench/MEMORY.md).

## Trao đổi và in

Xem [sao lưu và khôi phục](RECOVERY.md). Mọi đường dẫn nhập hoặc xuất native do hộp thoại hệ thống chọn. Các tệp xuất được dựng trong thư mục tạm. Tên tệp không được chứa thành phần đường dẫn. Ảnh cho Markdown và TXT nằm trong `assets/`. Đường dẫn ảnh từ Markdown chỉ được đọc trong thư mục assets liền kề, loại bỏ liên kết tượng trưng. HTML lạ và ảnh chưa hỗ trợ được giữ dạng văn bản.

`print.ts` dựng vùng in riêng từ Tiptap JSON, giải mã ảnh và đợi font sẵn sàng. Lề 18 mm, giấy A4 hoặc Letter, có hướng ngang. Bộ chia trang lặp hàng tiêu đề của bảng dài. Hàng hay mục danh sách cao hơn cả trang có thể bị từ chối. Bản xem trước nhiều ghi chú hiển thị bài đầu tiên. Từng bài được in riêng trong WebView đang mở. WebKitGTK dùng PrintOperation, WebView2 dùng PrintToPdf. Trình duyệt dùng hộp thoại in.

`print.rs` kiểm tra số trang thực, ánh xạ lại ID đối tượng PDF, ghi luồng ảnh và phông chữ lần lượt, giữ bảng vị trí, liên kết và từ điển trang tới cuối. Mỗi bài bắt đầu ở trang mới. Liên kết web và liên kết nội bộ có đích trong tài liệu được tạo lại từ tọa độ vùng in. Hủy giữa hai bài sẽ dọn thư mục tạm. Phần đang in có thể phải đợi trình điều khiển hoàn tất.

## Kiểm thử

Chạy các bước trong [Quality](../.github/workflows/ci.yml). Đo bằng [bộ đo Release](../bench/README.md) trên VM, dùng hồ sơ biệt lập. Trước khi phát hành cần kiểm tra PDF trực tiếp trên cả Linux và Windows, gồm chữ tiếng Việt, bảng dài, ảnh, liên kết, màu nền, trang ngang, số trang và ZIP.
