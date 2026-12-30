# CI và đóng gói Notes

## Luồng chạy

| Sự kiện | Workflow | Kết quả |
| --- | --- | --- |
| PR vào `main` | `ci.yml` | Quality gate, quyền đọc, không ký |
| Push hoặc merge vào `main` | `release.yml` gọi song song `ci.yml` và `build.yml` | Cập nhật prerelease `rolling`, manifest và SHA256SUMS |
| Push tag `v*` | Cùng luồng, kiểm tra tag | Stable riêng cho `vX.Y.Z` khớp mã nguồn |
| Actions → Release → Run workflow | Cùng gate và build | Artifact thử nghiệm và SHA256SUMS, không ký hoặc phát hành |

Mỗi push build HEAD một lần. Workflow thủ công xuất hiện sau khi file có trên nhánh mặc định. Các job build chỉ ghi artifact trung gian vào Actions. Cả publish và manual-checksums đều chờ Quality và toàn bộ ma trận thành công. Nếu Quality lỗi, build có thể vẫn tiêu tốn phút chạy. Chỉ job này có `contents: write`. Job publish đối chiếu digest của cả sáu asset trên Releases. Kho [t3] ký và triển khai riêng.

Các push dùng chung [hàng đợi concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) với `queue: max`, giữ khóa qua bước kiểm tra sau upload. Một run đã bị thay thế có thể build xong nhưng sẽ từ chối publish nếu SHA khác HEAD hoặc phiên bản lùi. Khi rerun cùng phiên bản, digest của mọi tệp phải khớp bản đã phát hành. Stable đã có sẽ bị chặn.

## Kiểm tra chất lượng

Ubuntu 24.04, Node 24, Rust stable. Quality chạy frontend và Rust song song. Frontend chỉ cần Node và Chromium. Job Rust và build Linux/Windows dùng `.github/actions/setup` để cài công cụ, cache npm và tái sử dụng dependency đã biên dịch theo job, hệ điều hành, toolchain và dependency Rust. Chỉ main ghi cache Rust. Build Arch vẫn chạy trong container sạch. Các gói Pleiades được ghim theo tag của GitHub Releases và SHA-512 trong package-lock.json. Trên npm 12, .npmrc chỉ cho phép URL ở dependency trực tiếp. Cài sạch bằng npm ci. Bản sao Apache-2.0 cho SDK nằm ở packaging/PLEIADES-LICENSE.

Có thể chạy tại root sau khi cài [prerequisites Tauri](https://v2.tauri.app/start/prerequisites/), Node 24 và Rust stable với Clippy. Trên Ubuntu dùng danh sách apt trong composite action. Nếu Chromium đã có sẵn trên Arch có thể đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` và bỏ lệnh tải trình duyệt.

```bash
npm ci
node .github/scripts/version.mjs
npm run check
npm run test
npm run build
npx playwright install chromium
npm run test:e2e -- --workers=2
(cd src-tauri && cargo test --locked && cargo clippy --locked --all-targets -- -D warnings)
```

Bản desktop dùng SQLite đóng gói cùng rusqlite để lưu thư viện, tìm kiếm và sao lưu. Launcher Linux và shortcut Windows hiển thị Notes. Tệp thực thi vẫn là `rs_notes`, gói Linux là `rs-notes`. Adapter C cho IME dùng GTK3 và `webkit2gtk-4.1 >= 2.40` qua pkg-config. Không cần cài riêng SQLite hay daemon Fcitx cho build. Cấu hình Linux bổ sung thư viện runtime cho Tauri, bao gồm GStreamer của plugin đi kèm DEB/RPM. Tauri tự thêm GTK3 và WebKitGTK. Thông báo phân phối kèm gói Linux giới hạn quyền ở phạm vi được chủ dự án cho phép.

## Build x86_64

| Artifact Actions | Môi trường | Kiểm tra |
| --- | --- | --- |
| `packages-windows` | Windows Server 2025 x64, MSVC | Sinh ICO từ SVG, NSIS currentUser, một `*-setup.exe` khác rỗng |
| `packages-linux` | Ubuntu 22.04 amd64 | Một lần biên dịch Tauri cho DEB và RPM. Kiểm tra metadata, dependency, binary, desktop entry và icon. Cài DEB bằng apt và cài RPM trong container chính thức Fedora latest, kiểm tra ldd |
| `packages-arch` | Container chính thức `archlinux:base` trên Ubuntu 24.04 | makepkg dưới user builder, .SRCINFO, vercmp, pacman -Qip/-Qlp, namcap, cài trong container, kiểm tra file và ldd |

Ubuntu 22.04 là nền glibc 2.35 cho build Linux chung. Đối chiếu [Tauri Debian](https://v2.tauri.app/distribute/debian/), [Tauri RPM](https://v2.tauri.app/distribute/rpm/) và [runner images](https://github.com/actions/runner-images). Không suy ra tương thích với mọi Debian, Ubuntu hay họ RPM. Kiểm tra cài đặt không bao gồm khởi động GUI hoặc IME thực tế.

Xem [build Windows](WINDOWS_BUILD.md). Trên Ubuntu 22.04, cài thêm `rpm dpkg-dev` và chạy sau `npm ci` trong checkout sạch.

```bash
npm run tauri build -- --ci --bundles deb,rpm -- --locked
bash .github/scripts/verify-linux.sh "$(node -p "require('./package.json').version")"
```

Trên Arch, cài base-devel, rust (hoặc rustup với stable), nodejs, npm, webkit2gtk-4.1, namcap và desktop-file-utils. Từ root repo, dùng tài khoản thường.

```bash
work=$(mktemp -d)
packaging/arch/prepare.sh "$work"
(
  cd "$work" || exit
  makepkg --printsrcinfo > .SRCINFO
  makepkg --noconfirm
  pacman -Qip ./*.pkg.tar.zst
  pacman -Qlp ./*.pkg.tar.zst
  namcap PKGBUILD ./*.pkg.tar.zst
)
bash .github/scripts/test-versions.sh
```

`prepare.sh` tạo tar từ các file đầu vào Git theo thứ tự cố định, chuẩn hóa mtime, quyền và owner. Chạy trên checkout sạch vì script đọc nội dung working tree, kể cả version vừa được đóng dấu. Tar không chứa .git, cache, target hoặc bản thân PKGBUILD. SHA256 kiểm tra tar, npm và Cargo dùng lockfile. Cần mạng cho các dependency chưa cache. Không cam kết binary giống từng byte giữa toolchain khác nhau. Mỗi lần build tạo lại PKGBUILD và .SRCINFO trong thư mục tạm. Xem [PKGBUILD](https://man.archlinux.org/man/PKGBUILD.5.en).

## Thông báo cho kho T3

Sau khi workflow Release của push lên main hoặc tag phiên bản kết thúc thành công, notify-packages.yml yêu cầu đồng bộ kho. Job không checkout hoặc chạy mã ứng dụng, không tải artifact và không giữ khóa ký. Thông báo chỉ gửi ID repo. Kho T3 tự đọc lại GitHub Releases và xác minh nguồn. Tag stable làm mới danh mục trên web. PR, bản build thử và lần phát hành lỗi không gửi thông báo.

Cài GitHub App riêng thuộc tổ chức T3-project với quyền Actions write trên packages. Dùng workload federation của GitHub Actions, giới hạn tin cậy theo repo rs_notes, workflow notify-packages.yml trên refs/heads/main và sự kiện workflow_run. Đặt biến T3_APP_CLIENT_ID trong rs_notes sau khi thiết lập xong. Job yêu cầu token ngắn hạn chỉ cho packages. Khi biến chưa có, workflow ghi cảnh báo và kho vẫn kiểm tra theo lịch. Nếu API báo lỗi sau ba lần thử, kiểm tra Actions và kích hoạt lại sau khi sửa cấu hình.

## Nâng cấp Balanced SDK

Workflow Update Balanced SDK nhận workflow_dispatch từ SDK và chạy dự phòng hai lần mỗi ngày. Kiểm tra đăng ký đang bật, ID repo SDK, tag, commit cha, nguồn phát hành thành công, manifest, SHA-256 và SHA-512 trong npm lockfile. Tải và xử lý các dependency ở job chỉ đọc với npm --ignore-scripts. Từ chối hạ phiên bản và thay đổi digest ngoài các gói SDK đang có.

Đặt T3_UPDATER_CLIENT_ID cho GitHub App của bot cập nhật. Giới hạn cài đặt vào rs_notes và cấu hình OIDC chỉ cho update-sdk.yml từ main. Cần Contents write và Pull requests write tại rs_notes để tạo nhánh, mở PR và merge. Không cấp quyền ghi mã ở packages cho bot này. T3_APP_CLIENT_ID dùng riêng cho việc thông báo kho.

Plugin Rust ghim theo commit của crate công khai cùng phiên bản. Mỗi lần nâng cấp kiểm tra SHA-256, .cargo_vcs_info.json và giấy phép của crate. Job ghi chỉ nhận bản vá đúng sáu tệp gồm hai manifest npm, Cargo.toml, Cargo.lock, PKGBUILD và .SRCINFO. Nó chờ Quality của đúng SHA và kiểm tra lại main cùng tag SDK trước khi merge. Khi CI lỗi, xem PR và giữ ứng dụng hiện hành. Khi có thay đổi mới, chạy lại workflow từ main. Nếu ứng dụng cần tạm dừng, đặt paused trong registry của packages.
