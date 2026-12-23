# Vận hành release

## Kích hoạt trên GitHub

1. Merge migration #13 trước thay đổi CI. Bật Actions và cho phép các action chính thức của GitHub được pin theo SHA. Bảo vệ `main`, file workflow và tag `v*`. Chỉ cho người được tin cậy push tag, vì workflow trên commit được tag có thể đọc signing secrets. Để tag `rolling` di chuyển được. Rolling cần release có thể cập nhật.
2. Trong **Settings → Pages → Build and deployment → Source**, chọn **GitHub Actions**. Giới hạn environment `github-pages` ở nhánh `main`. Không chọn thư mục từ branch. Xem [hướng dẫn Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
3. Cấu hình khóa như dưới đây trước push muốn phát hành có chữ ký. Nếu thiếu một trong hai secret, Releases vẫn có bốn gói và SHA256SUMS, Pages giữ nguyên. Nếu có khóa nhưng import, ký hoặc kiểm tra thất bại, job dừng.
4. Kiểm tra lần chạy **Release** cho `main`. Xác nhận bốn định dạng, SHA256SUMS, file .sig và .asc. Kiểm tra URL từ output `page_url` của deploy. Với tên repo hiện tại, địa chỉ dự kiến là [kho x86_64](https://lehs-dev.github.io/rs_notes/x86_64/). Thử tải file `rs-notes.db` thay vì chờ danh sách thư mục. Kho chỉ sẵn sàng sau deploy thành công.
5. Công bố fingerprint đã kiểm tra qua kênh riêng. Thử [cài trên Arch](ARCH_INSTALL.md). Có thể dùng **Run workflow** để build thử sau khi workflow vào nhánh mặc định, không phát hành.

## Khóa GPG cho Arch

Chủ dự án tạo khóa OpenPGP v4 chuyên ký gói, có passphrase mạnh, ngày hết hạn và bản sao lưu an toàn. Giữ chứng chỉ thu hồi ngoài GitHub. Nếu đã có khóa phù hợp, bỏ qua lệnh tạo. Chọn khóa có khả năng ký.

```bash
gpg --full-generate-key
gpg --list-secret-keys --keyid-format long --fingerprint
```

Đối chiếu fingerprint chính gồm 40 ký tự hex. Kiểm tra UID và hạn dùng. Trong **Settings → Secrets and variables → Actions**, dùng hai repository secrets sau.

| Tên | Giá trị |
| --- | --- |
| `ARCH_GPG_PRIVATE_KEY` | Khóa bí mật ASCII-armored đúng một khóa chính, gồm dòng BEGIN/END, không bọc base64 thêm |
| `ARCH_GPG_PASSPHRASE` | Passphrase một dòng của khóa ký |

Chỉ chủ khóa thực hiện các lệnh sau khi đã quyết định chuyển khóa ký chuyên dụng vào GitHub. Dùng máy tin cậy, không bật shell tracing, không ghi khóa ra repo hoặc gửi vào chat. Lệnh cuối yêu cầu nhập kín.

```bash
set -o pipefail
fpr='THAY_BANG_FINGERPRINT_DA_KIEM_TRA'
gpg --fingerprint "$fpr"
gpg --armor --export-secret-keys "$fpr" | gh secret set ARCH_GPG_PRIVATE_KEY -R lehs-dev/rs_notes
gh secret set ARCH_GPG_PASSPHRASE -R lehs-dev/rs_notes
```

Job ký import vào GNUPGHOME tạm, truyền passphrase qua stdin, kiểm tra chữ ký rồi xóa keyring. Public key nằm ở `rs-notes.asc` trên Releases đã ký và gốc Pages. GPG chỉ ký gói Arch. Windows chưa có Authenticode. SHA256SUMS giúp kiểm tra byte đã tải, không xác thực danh tính người ký.

## Phiên bản và hai kênh

`package.json` giữ version gốc SemVer `X.Y.Z`. CI đối chiếu hai lockfile, Cargo.toml và tauri.conf.json. Dùng ba số nguyên từ 0 đến 65535, không có số 0 thừa. Không hạ version gốc. Workflow không commit ngược.

| Kênh | npm, Cargo, Tauri, DEB, RPM Version | NSIS VIProductVersion | Arch |
| --- | --- | --- | --- |
| Stable `v0.1.7` | `0.1.7` | `0.1.7.0` | `0.1.7-1` |
| Rolling run 42 | `0.1.7+42` | `0.1.7.42` | `0.1.7.42-1` |
| Stable kế tiếp | `0.1.8` | `0.1.8.0` | `0.1.8-1` |

`N` là `github.run_number` của Release. Số có thể nhảy do tag, build thủ công hoặc run lỗi. Rerun giữ nguyên N. Windows dùng thành phần thứ tư kiểu 16 bit. Workflow từ chối N vượt 65535. Trước giới hạn đó phải tăng version gốc và chuyển sang workflow mới có bộ đếm mới, kiểm tra lại thứ tự. Không tự reset bộ đếm khi giữ nguyên version gốc.

SemVer bỏ qua metadata `+N` khi so độ ưu tiên. Pacman so phần số thứ tư bằng vercmp, dpkg và RPM so hậu tố số sau dấu cộng. Rolling lớn hơn stable cùng gốc và nhỏ hơn stable có patch kế tiếp. Chỉ rolling cập nhật Pages. Muốn chuyển từ rolling sang stable mà không hạ phiên bản, chọn stable có version gốc cao hơn và bỏ kho rolling. Xem [cách Tauri tạo phiên bản NSIS](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle/windows/nsis/mod.rs).

### Chuẩn bị stable

Sửa version gốc trong package.json trong PR phát hành. Đồng bộ bản sao và làm mới metadata mẫu trên Arch sau khi đã đưa tất cả đầu vào mới vào Git.

```bash
node .github/scripts/version.mjs sync
node .github/scripts/version.mjs
work=$(mktemp -d)
packaging/arch/prepare.sh "$work"
cp "$work/PKGBUILD" packaging/arch/PKGBUILD
(cd "$work" && makepkg --printsrcinfo) > packaging/arch/.SRCINFO
git diff
```

Sau review và merge, trên đúng commit đã kiểm tra, ví dụ bản 0.2.0, chủ dự án có thể chạy `git tag -a v0.2.0 -m 'rs_notes 0.2.0'` và `git push origin v0.2.0`. Workflow chỉ chấp nhận tag khớp tuyệt đối. Stable đã phát hành được giữ nguyên. Nếu có lỗi, phát hành patch mới.

## Snapshot, khôi phục và chẩn đoán

- Rolling giữ gói Arch hiện hành và tối đa ba gói đã ký trước đó cho client cache cũ. Lịch sử lấy từ asset Releases, không phụ thuộc CDN. Mỗi snapshot kiểm tra từng cặp chữ ký, tên và phiên bản, chạy `repo-add --include-sigs` với đúng gói mới nhất, so SHA256 và chữ ký nhúng trong cả hai database. Các tệp .db và .files là bản sao thường của .tar.gz. Xem [repo-add](https://man.archlinux.org/man/repo-add.8.en).
- Nếu Pages lỗi sau khi Release thành công, sửa Source hoặc quyền environment rồi rerun khi SHA vẫn là HEAD. Nếu artifact hết hạn, rerun toàn bộ. Khi thiếu secrets lúc phát hành rolling, bổ sung cả hai rồi rerun HEAD. Khi có commit mới hơn, dùng run mới nhất. Đừng ép cập nhật tag thủ công.
- Lỗi xác minh lịch sử có thể do thiếu asset hoặc đổi khóa. Khôi phục đúng cặp gói và chữ ký trước đó. Không thay khóa tùy tiện. Khi cần luân chuyển, dừng deploy, công bố fingerprint mới độc lập và chuẩn bị chuyển tiếp keyring cho các gói cũ trước khi bật lại. Workflow hiện chỉ tin một khóa chính.
- Nếu cần hoàn tác code trên main, revert thay đổi ứng dụng qua PR và giữ version gốc không giảm. Run mới có N lớn hơn. Xem [rollback phía người dùng](ARCH_INSTALL.md). Không thay gói đã ký bằng file khác cùng phiên bản.
- Nếu build Linux lỗi, kiểm tra `pkg-config --modversion webkit2gtk-4.1`, lockfile, `ldd`, package metadata và log cài trong container. Nếu lỗi checksum source, tạo lại từ checkout sạch thay vì bỏ kiểm tra.
