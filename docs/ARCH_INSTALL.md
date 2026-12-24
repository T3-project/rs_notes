# Cài rs_notes bằng pacman trên Arch Linux x86_64

Kho này theo **rolling trên main**. Chỉ thực hiện sau lần deploy Pages có chữ ký đầu tiên và sau khi chủ dự án công bố fingerprint qua kênh độc lập. Nếu URL trả 404 hoặc chưa có fingerprint, dừng ở đây. Kho chưa sẵn sàng.

## Chuyển kho sau khi dự án xác nhận

Sau transfer, nếu server cũ trả 404, đổi riêng dòng Server của `[rs-notes]` theo mẫu bên dưới. Nếu đã tin cậy đúng khóa thì bỏ qua bước thêm khóa. Khi dự án công bố [T3 Packages](https://github.com/T3-project/packages), dùng [installer và hướng dẫn migration](https://github.com/T3-project/packages/blob/main/docs/MIGRATION.md). Installer kiểm tra database và chữ ký trước khi hỏi chuyển kho. Không gỡ ứng dụng. Tên gói `rs-notes`, identifier `dev.moc.notes` và dữ liệu giữ nguyên.

## Xác minh và tin cậy khóa

Dùng thư mục tạm và tải public key từ gốc Pages. Đối chiếu fingerprint dưới đây với chủ dự án. Không lấy giá trị kỳ vọng từ chính tệp vừa tải. Kiểm tra cả tên, hạn sử dụng và trạng thái thu hồi.

```bash
(
  set -eu
  expected='EB2A222EDC43DDBF276A0DAF99BBEA16A5241423'
  work=$(mktemp -d)
  cd "$work"
  curl -fsSLO https://t3-project.github.io/rs_notes/rs-notes.asc
  gpg --show-keys --fingerprint rs-notes.asc
  actual=$(gpg --show-keys --with-colons rs-notes.asc |
    awk -F: '$1=="pub"{p=1} p && $1=="fpr"{print $10; p=0}')
  [[ $expected =~ ^[0-9A-F]{40}$ && $actual == "$expected" ]]
  sudo pacman-key --add rs-notes.asc
  sudo pacman-key --finger "$expected"
  sudo pacman-key --lsign-key "$expected"
)
```

Chỉ tiếp tục nếu toàn bộ lệnh thành công. Việc ký cục bộ cho phép pacman tin cậy các gói do khóa đó ký. Đặt khối sau ở **cuối** `/etc/pacman.conf`, sau các kho chính thức. Giữ nguyên biến `$arch`.

```ini
[rs-notes]
SigLevel = Required DatabaseOptional
Server = https://t3-project.github.io/rs_notes/$arch
```

## Cài, cập nhật và gỡ

```bash
sudo pacman -Syu rs-notes
sudo pacman -Syu
sudo pacman -Rns rs-notes
```

Dòng đầu dùng khi cài. Dòng thứ hai dùng cho các lần cập nhật. Chỉ chạy dòng cuối khi muốn gỡ. Gói không có script xóa dữ liệu người dùng. Thư mục Markdown đã chọn và dữ liệu ứng dụng `dev.moc.notes` vẫn còn. Xóa khối cấu hình kho nếu ngừng sử dụng.

## Xử lý sự cố và quay lại phiên bản trước

- **404** trên `rs-notes.db` thường do Pages chưa deploy, URL sai hoặc chưa ký gói. Tạm bỏ khối cấu hình nếu kho đang cản trở cập nhật hệ thống. Khi kho đã hoạt động, chạy `sudo pacman -Syyu` một lần nếu database cũ trỏ tới gói hết thời gian lưu.
- **Unknown trust / invalid signature**. Kiểm tra giờ hệ thống và xác minh lại fingerprint độc lập. Dừng cài khi chữ ký sai. SHA256 chỉ kiểm tra nội dung so với danh sách băm. Giữ nguyên yêu cầu chữ ký.
- **Rollback**. Sao lưu ghi chú, đóng ứng dụng và chọn đúng bản cũ trong cache hoặc tải cặp gói và `.sig` từ [Releases](https://github.com/T3-project/rs_notes/releases). Ví dụ sau dùng tên minh họa. Chỉ cài sau khi xác nhận khóa ký đã tin cậy.

```bash
pkg=rs-notes-0.1.7.42-1-x86_64.pkg.tar.zst
sudo pacman-key --verify "$pkg.sig" "$pkg" && sudo pacman -U "./$pkg"
```

Lần `-Syu` kế tiếp sẽ chọn bản mới hơn. Nếu cần tạm giữ bản cũ, dùng `sudo pacman -Syu --ignore rs-notes` trong thời gian khắc phục và kiểm tra tương thích thư viện. Stable chỉ được phát hành trên GitHub Releases. Bỏ khối kho rolling nếu muốn ở lại stable.

Tham khảo [pacman.conf](https://man.archlinux.org/man/pacman.conf.5.en) và [pacman-key](https://man.archlinux.org/man/pacman-key.8.en).
