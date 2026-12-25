# Vận hành release

Bảo vệ main, workflow và tag v*. Chỉ cấp quyền push tag cho maintainer. Cho phép cập nhật tag rolling. Mỗi push main chạy Quality và ma trận đóng gói trước khi thay thế bản rolling. Luồng thủ công chỉ tạo artifact thử, không công bố.

Release có NSIS, DEB, RPM, Arch chưa ký, release-manifest.json và SHA256SUMS. Kiểm tra digest sau upload. Không ghi đè stable hoặc thay byte khi phát hành lại cùng phiên bản. Các cặp gói cũ có chữ ký và khóa công khai được giữ để khôi phục.

[T3 Packages](https://github.com/T3-project/packages) xác minh bản rolling thành công, ký gói Arch và tạo database. Không cấu hình signing secrets hoặc Pages trong rs_notes. Xem [CI/CD](CI_CD.md) để kiểm tra thông báo và [hướng dẫn cài đặt](ARCH_INSTALL.md) để chuyển kho.

## Phiên bản và hai kênh

`package.json` giữ version gốc SemVer `X.Y.Z`. CI đối chiếu hai lockfile, Cargo.toml và tauri.conf.json. Dùng ba số nguyên từ 0 đến 65535, không có số 0 thừa. Không hạ version gốc. Workflow không commit ngược.

| Kênh | npm, Cargo, Tauri, DEB, RPM Version | NSIS VIProductVersion | Arch |
| --- | --- | --- | --- |
| Stable `v0.1.7` | `0.1.7` | `0.1.7.0` | `0.1.7-1` |
| Rolling run 42 | `0.1.7+42` | `0.1.7.42` | `0.1.7.42-1` |
| Stable kế tiếp | `0.1.8` | `0.1.8.0` | `0.1.8-1` |

`N` là `github.run_number` của Release. Số có thể nhảy do tag, build thủ công hoặc run lỗi. Rerun giữ nguyên N. Windows dùng thành phần thứ tư kiểu 16 bit. Workflow từ chối N vượt 65535. Trước giới hạn đó phải tăng version gốc và chuyển sang workflow mới có bộ đếm mới, kiểm tra lại thứ tự. Không tự reset bộ đếm khi giữ nguyên version gốc.

SemVer bỏ qua metadata `+N` khi so độ ưu tiên. Pacman so phần số thứ tư bằng vercmp, dpkg và RPM so hậu tố số sau dấu cộng. Rolling lớn hơn stable cùng gốc và nhỏ hơn stable có patch kế tiếp. Kho [t3] theo kênh rolling. Muốn chuyển từ rolling sang stable mà không hạ phiên bản, chọn stable có version gốc cao hơn và bỏ kho rolling. Xem [cách Tauri tạo phiên bản NSIS](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle/windows/nsis/mod.rs).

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

## Khôi phục

- Nếu GitHub Release đã đúng nhưng kho chưa cập nhật, đối chiếu SHA của main và tag rolling, run Release, release-manifest.json và SHA256SUMS. Chạy đồng bộ trên main của packages. Xem [hướng dẫn vận hành](https://github.com/T3-project/packages/blob/main/docs/CI_CD.md).
- Nếu cùng version có digest khác, không ghi đè. Kiểm tra nguồn và phát hành run mới có số lớn hơn. Dùng revert qua PR cho thay đổi mã lỗi.
