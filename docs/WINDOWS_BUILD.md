# Tạo bộ cài Mộc Notes cho Windows

Hướng dẫn này dành cho bản dùng thử trên Windows 10/11 x64. Dự án vẫn dùng
cấu hình Linux hiện có; Tauri tự ghép `src-tauri/tauri.windows.conf.json`
khi build cho Windows. Phần C xử lý Fcitx và CSS cửa sổ GTK chỉ chạy trên Linux.

## Build từ Arch qua GitHub Actions

1. Đưa phiên bản hiện tại của dự án lên một repository GitHub. Có thể dùng
   repository private. `package.json`, `package-lock.json`, `src-tauri/` và
   `.github/` phải nằm ở gốc repository như cấu trúc của dự án này.
   Giữ `src-tauri/Cargo.lock` đã tạo trên máy cùng với mã nguồn.
2. Commit ba tệp trong patch này cùng các thay đổi ứng dụng cần build.
   Đưa workflow lên nhánh mặc định của repository để nút chạy thủ công xuất hiện.
3. Mở repository → **Actions** → **Build Windows installer** → **Run workflow**.
4. Khi job thành công, mở lần chạy đó và tải artifact **moc-notes-windows-x64**.
5. Giải nén ZIP rồi gửi tệp `*-setup.exe` bên trong cho người dùng thử.

Workflow chỉ chạy khi được kích hoạt thủ công. Nó dùng máy Windows của GitHub,
Node.js 24, Rust stable và MSVC; không cần cài Windows trên máy Arch.
Kết quả được đính kèm vào lần chạy trong 14 ngày. Workflow không tạo GitHub Release.

CLI tự build frontend thông qua `beforeBuildCommand`. Bước tạo icon dùng
`public/icon.svg` và đặt các tệp sinh ra trong `src-tauri/target/windows-icons/`,
vốn đã được gitignore. Phải tạo icon trước bước build, vì Windows cần tệp `.ico`.

## Build trực tiếp trên Windows

Cài các công cụ build:

- Node.js 24 và npm.
- Rust qua rustup với toolchain MSVC.
- Microsoft C++ Build Tools, workload **Desktop development with C++** và Windows SDK.
- Microsoft Edge WebView2 Runtime nếu máy chưa có.

Mở PowerShell tại gốc dự án rồi chạy từng lệnh; chỉ tiếp tục khi lệnh trước thành công:

```powershell
npm ci
rustup target add x86_64-pc-windows-msvc
npm run tauri icon -- public/icon.svg --output src-tauri/target/windows-icons
npm run tauri build -- --target x86_64-pc-windows-msvc --bundles nsis
```

Bộ cài nằm tại:

```text
src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/
```

Gửi tệp `*-setup.exe` trong thư mục này. Tên tệp có thể có dấu và khoảng trắng.
Bộ cài dành cho tài khoản người dùng hiện tại và có thể tải WebView2 khi máy chưa có,
vì vậy nên có mạng khi cài lần đầu. Người nhận không cần Node.js, Rust hay mã nguồn.
Sau khi cài, việc ghi chú và lưu nội dung hoạt động trên máy của người nhận.

## Phạm vi kiểm tra

Patch bổ sung quy trình build và cấu hình bộ cài, chưa phải một bản Windows đã được
biên dịch và chạy thử. Cần kiểm tra lần đầu trên Windows: mở/lưu ghi chú, đóng/mở lại,
gõ tiếng Việt bằng bộ gõ đang dùng, caret, kéo/resize cửa sổ và hiển thị ở mức DPI của máy.
Bóng cửa sổ GTK được tinh chỉnh riêng cho Linux, nên hình thức cửa sổ Windows cần được
đánh giá trên máy thật.

Bản dùng thử chưa có chữ ký số. Windows có thể hiển thị cảnh báo nhà phát hành chưa
xác định hoặc SmartScreen; việc ký và tạo uy tín cho bản phát hành là bước riêng.

## Tài liệu

- [Tauri: Windows Installer](https://v2.tauri.app/distribute/windows-installer/)
- [Tauri: GitHub Actions](https://v2.tauri.app/distribute/pipelines/github/)
- [Tauri: platform-specific configuration](https://v2.tauri.app/reference/config/#platform-specific-configuration)
- [Tauri: App Icons](https://v2.tauri.app/develop/icons/)
- [Tauri: Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows)
- [GitHub: run a workflow manually](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
- [Tauri: Windows code signing](https://v2.tauri.app/distribute/sign/windows/)
